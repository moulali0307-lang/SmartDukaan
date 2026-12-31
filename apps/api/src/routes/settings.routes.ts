
import { Router } from "express";
import { ZodError } from "zod";

import {
  authenticate,
  authorize,
  type AuthenticatedRequest,
} from "../middleware/auth.middleware.js";

import {
  updateSettingsSchema,
  merchantUpiSettingsSchema,
} from "../validators/settings.validator.js";

import {
  getStoreSettings,
  getMerchantUpiSettings,
  updateMerchantUpiSettings,
  updateStoreSettings,
} from "../services/settings.service.js";

const router = Router();

router.get("/merchant-upi", authenticate, authorize("OWNER"), async (req: AuthenticatedRequest, res) => {
  try {
    return res.json({ success: true, data: await getMerchantUpiSettings(req.auth!.storeId) });
  } catch (error) {
    if (error instanceof Error && error.message === "STORE_SETTINGS_NOT_FOUND") {
      return res.status(404).json({ success: false, message: "Store settings not found" });
    }
    return res.status(500).json({ success: false, message: "Unable to load merchant payment settings" });
  }
});

router.put("/merchant-upi", authenticate, authorize("OWNER"), async (req: AuthenticatedRequest, res) => {
  const parsed = merchantUpiSettingsSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ success: false, message: "Invalid merchant UPI settings" });
  try {
    const data = await updateMerchantUpiSettings(req.auth!.storeId, req.auth!.userId, parsed.data.upiVpa);
    return res.json({ success: true, data });
  } catch (error) {
    if (error instanceof Error && error.message === "MERCHANT_UPI_COUNTRY_UNAVAILABLE") {
      return res.status(409).json({ success: false, message: "Merchant UPI is available only for India INR shops" });
    }
    return res.status(500).json({ success: false, message: "Unable to save merchant payment settings" });
  }
});

// GET /api/settings
// Load settings for the authenticated store.
router.get(
  "/",
  authenticate,
  authorize("OWNER", "MANAGER"),
  async (req: AuthenticatedRequest, res) => {
    try {
      const storeId = req.auth!.storeId;

      const settings = await getStoreSettings(storeId);

      return res.status(200).json({
        success: true,
        message: "Settings loaded successfully",
        data: settings,
      });
    } catch (error) {
      if (
        error instanceof Error &&
        error.message === "STORE_SETTINGS_NOT_FOUND"
      ) {
        return res.status(404).json({
          success: false,
          message: "Store settings not found",
        });
      }

      console.error("Get settings error:", error);

      return res.status(500).json({
        success: false,
        message: "Unable to load store settings",
      });
    }
  }
);

// PATCH /api/settings
// Update settings for the authenticated store.
router.patch(
  "/",
  authenticate,
  authorize("OWNER", "MANAGER"),
  async (req: AuthenticatedRequest, res) => {
    try {
      const regionalFields = ["country", "currency", "timezone"];

      if (
        req.body &&
        typeof req.body === "object" &&
        regionalFields.some(field =>
          Object.prototype.hasOwnProperty.call(req.body, field)
        )
      ) {
        return res.status(409).json({
          success: false,
          message: "Regional settings are locked. Country, currency and timezone cannot be changed through general settings.",
          code: "REGIONAL_SETTINGS_LOCKED"
        });
      }

      const validation = updateSettingsSchema.safeParse(req.body);

      if (!validation.success) {
        return res.status(400).json({
          success: false,
          message: "Invalid settings data",
          errors: validation.error.issues.map((issue) => ({
            field: issue.path.join("."),
            message: issue.message,
          })),
        });
      }

      const storeId = req.auth!.storeId;
      const input = validation.data;

      // Only the OWNER can change the owner's name.
      if (
        input.ownerName !== undefined &&
        req.auth!.role !== "OWNER"
      ) {
        return res.status(403).json({
          success: false,
          message: "Only the store owner can update the owner name",
        });
      }

      const settings = await updateStoreSettings(storeId, input);

      return res.status(200).json({
        success: true,
        message: "Settings saved successfully",
        data: settings,
      });
    } catch (error) {
      if (error instanceof ZodError) {
        return res.status(400).json({
          success: false,
          message: "Invalid settings data",
        });
      }

      console.error("Update settings error:", error);

      return res.status(500).json({
        success: false,
        message: "Unable to save store settings",
      });
    }
  }
);

export default router;
