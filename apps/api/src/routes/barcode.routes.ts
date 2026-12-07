import { Router } from "express";

import {
  authenticate,
  authorize,
  type AuthenticatedRequest,
} from "../middleware/auth.middleware.js";

import {
  generateAvailableBarcode,
} from "../services/barcode.service.js";

const router = Router();

router.post(
  "/generate",
  authenticate,
  authorize("OWNER"),
  async (req: AuthenticatedRequest, res) => {
    res.setHeader("Cache-Control", "no-store");

    try {
      if (!req.auth) {
        return res.status(401).json({
          success: false,
          message: "Authentication required",
        });
      }

      const barcode = await generateAvailableBarcode(
        req.auth.storeId
      );

      return res.status(200).json({
        success: true,
        message: "Barcode generated successfully",
        data: {
          barcode,
          format: "CODE128",
          type: "INTERNAL",
        },
      });
    } catch (error) {
      console.error("Barcode generation failed:", error);

      return res.status(500).json({
        success: false,
        message: "Unable to generate barcode",
      });
    }
  }
);

export default router;