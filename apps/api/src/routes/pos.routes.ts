import { prisma } from "../lib/prisma.js";

import { Router } from "express";
import type { Response } from "express";

import {
  authenticate,
  authorize,
  type AuthenticatedRequest,
} from "../middleware/auth.middleware.js";

import {
  createSaleSchema,
  productSearchSchema,
} from "../validators/pos.validator.js";

import {
  createSale,
  searchProducts,
  CheckoutConflictError,
} from "../services/pos.service.js";

const router = Router();

router.use(authenticate);

// Search products for POS billing.
router.get(
  "/products",
  authorize("OWNER", "MANAGER", "CASHIER"),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const parsed = productSearchSchema.safeParse(req.query);

      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          message: "Invalid product search",
          errors: parsed.error.flatten(),
        });
      }

      const products = await searchProducts(
        req.auth!.storeId,
        parsed.data.search
      );

      return res.json({
        success: true,
        data: products,
      });
    } catch (error) {
      console.error("POS product search error:", error);

      return res.status(500).json({
        success: false,
        message: "Unable to search products",
      });
    }
  }
);

// Create a sale and generate an invoice.
router.post(
  "/sales",
  authorize("OWNER", "MANAGER", "CASHIER"),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      res.setHeader("Cache-Control", "no-store");

      if (!req.auth) {
        return res.status(401).json({
          success: false,
          message: "Authentication required",
        });
      }

      const parsed = createSaleSchema.safeParse(req.body);

      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          message: "Invalid sale details",
          errors: parsed.error.flatten(),
        });
      }

      const sale = await createSale(
        req.auth!.storeId,
        req.auth!.userId,
        parsed.data
      );

      return res.status(201).json({
        success: true,
        message: "Sale completed successfully",
        data: sale,
      });
    } catch (error) {
      if (error instanceof CheckoutConflictError) {
        return res.status(409).json({
          success: false,
          code: "CHECKOUT_REQUEST_CONFLICT",
          message: error.message,
        });
      }

      console.error("POS sale creation error:", error);

      const message =
        error instanceof Error ? error.message : "";

      const clientErrors = [
        "Selected payment method is disabled.",
        "One or more products are unavailable.",
        "Selected customer is unavailable.",
        "Discount cannot exceed the subtotal.",
        "Stock changed during checkout. Please try again.",
      ];

      if (
        clientErrors.includes(message) ||
        message.startsWith("Insufficient stock for ") ||
        message.startsWith("Invalid sale quantity for ")
      ) {
        return res.status(400).json({
          success: false,
          message,
        });
      }

      return res.status(500).json({
        success: false,
        code: "CHECKOUT_RESULT_UNCERTAIN",
        message: "Unable to confirm sale result. Verify the invoice or retry using the same request ID.",
      });
    }
  }
);


router.get(
  "/config",
  authorize("OWNER", "MANAGER", "CASHIER"),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const store = await prisma.store.findUnique({
        where: { id: req.auth!.storeId },
        select: {
          currency: true,
          settings: {
            select: {
              taxEnabled: true,
              taxPercentage: true,
              paymentCash: true,
              paymentUPI: true,
              paymentCard: true
            }
          }
        }
      });

      if (!store || !store.settings) {
        return res.status(404).json({
          success: false,
          message: "Store billing settings not found"
        });
      }

      return res.json({
        success: true,
        data: {
          currency: store.currency,
          taxEnabled: store.settings.taxEnabled,
          taxRate: store.settings.taxEnabled
            ? Number(store.settings.taxPercentage)
            : 0,
          paymentCash: store.settings.paymentCash,
          paymentUPI: store.settings.paymentUPI,
          paymentCard: store.settings.paymentCard
        }
      });
    } catch (error) {
      console.error("POS configuration error:", error);

      return res.status(500).json({
        success: false,
        message: "Unable to load billing configuration"
      });
    }
  }
);

// Exact barcode lookup for POS.
router.get(
  "/barcode",
  authorize("OWNER", "MANAGER", "CASHIER"),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!req.auth) {
        return res.status(401).json({
          success: false,
          message: "Authentication required"
        });
      }

      const barcode =
        typeof req.query.barcode === "string"
          ? req.query.barcode.trim()
          : "";

      if (!barcode || barcode.length > 100) {
        return res.status(400).json({
          success: false,
          message: "Invalid barcode"
        });
      }

      const product = await prisma.product.findFirst({
        where: {
          storeId: req.auth.storeId,
          barcode
        },
        select: {
          id: true,
          name: true,
          sku: true,
          barcode: true,
          sellingPrice: true,
          stock: true,
          unit: true, isActive: true
        }
      });

      res.setHeader("Cache-Control", "no-store");

      if (!product) {
        return res.status(404).json({
          success: false,
          code: "BARCODE_NOT_REGISTERED", message: "Barcode not registered in this store."
        });
      }

      if (!product.isActive) {
        return res.status(409).json({
          success: false,
          code: "BARCODE_INACTIVE",
          message: "This product is inactive. Contact the store owner."
        });
      }

      return res.json({
        success: true,
        data: product
      });
    } catch (error) {
      console.error("POS barcode lookup error:", error);

      return res.status(500).json({
        success: false,
        message: "Unable to identify barcode."
      });
    }
  }
);

export default router;


