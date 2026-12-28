import { adjustStock } from "../services/stock-adjustment.service.js";
import { prisma } from "../lib/prisma.js";
import { stockMovementSchema } from "../validators/stock-movement.validator.js";
import { createStockMovement } from "../services/stock-movement.service.js";

import { z } from "zod";
import { listInventoryProducts } from "../services/inventory.service.js";

import { Router } from "express";

import {
  authenticate,
  authorize,
  type AuthenticatedRequest,
} from "../middleware/auth.middleware.js";

import {
  getInventoryOverview,
} from "../services/inventory.service.js";

const router = Router();

router.use(authenticate);

router.get(
  "/overview",
  authorize("OWNER"),
  async (req: AuthenticatedRequest, res) => {
    try {
      const data = await getInventoryOverview(
        req.auth!.storeId
      );

      return res.json({
        success: true,
        data,
      });
    } catch (error) {
      console.error("Inventory overview error:", error);

      return res.status(500).json({
        success: false,
        message: "Unable to load inventory overview",
      });
    }
  }
);


router.get(
  "/products",
  authorize("OWNER"),
  async (req: AuthenticatedRequest, res) => {
    try {
      const parsed = z.object({
        search: z.string().trim().max(100).optional(),
      }).strict().safeParse(req.query);

      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          message: "Invalid inventory search",
        });
      }

      const data = await listInventoryProducts(
        req.auth!.storeId,
        parsed.data.search
      );

      return res.json({
        success: true,
        data,
      });
    } catch (error) {
      console.error("Inventory products error:", error);

      return res.status(500).json({
        success: false,
        message: "Unable to load inventory products",
      });
    }
  }
);


router.post(
  "/movements",
  authorize("OWNER"),
  async (req: AuthenticatedRequest, res) => {
    const parsed = stockMovementSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid stock movement details",
      });
    }

    if (!req.auth) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    try {
      const data = await createStockMovement(
        req.auth.storeId,
        req.auth.userId,
        parsed.data
      );

      return res.status(201).json({
        success: true,
        message: "Stock updated successfully",
        data,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "";

      const validationErrors = [
        "Invalid stock quantity",
        "Whole quantity required",
        "Insufficient available stock",
        "Maximum stock limit exceeded",
      ];

      if (validationErrors.includes(message)) {
        return res.status(400).json({
          success: false,
          message,
        });
      }

      if (message === "Product not found") {
        return res.status(404).json({
          success: false,
          message,
        });
      }

      if (["Stock changed. Refresh and try again.", "Stock movement request ID already used"].includes(message)) {
        return res.status(409).json({
          success: false,
          message,
        });
      }

      console.error("Stock movement error:", error);

      return res.status(500).json({
        success: false,
        message: "Unable to update stock",
      });
    }
  }
);


router.get(
  "/history",
  authorize("OWNER"),
  async (req: AuthenticatedRequest, res) => {
    if (!req.auth) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    try {
      const data = await prisma.stockMovement.findMany({
        where: {
          storeId: req.auth.storeId,
        },
        select: {
          id: true,
          type: true,
          quantity: true,
          previousStock: true,
          newStock: true,
          reason: true,
          reference: true,
          createdAt: true,
          product: {
            select: {
              id: true,
              name: true,
              unit: true,
            },
          },
          user: {
            select: {
              name: true,
            },
          },
        },
        orderBy: [
          { createdAt: "desc" },
          { id: "desc" },
        ],
        take: 100,
      });

      return res.json({
        success: true,
        data,
      });
    } catch (error) {
      console.error("Stock history error:", error);

      return res.status(500).json({
        success: false,
        message: "Unable to load stock history",
      });
    }
  }
);


const stockAdjustmentSchema = z.object({
  productId: z.string().trim().min(1).max(100),
  expectedStock: z.number().finite().min(0).max(999999999.999),
  actualStock: z.number().finite().min(0).max(999999999.999),
  reason: z.string().trim().min(3).max(500),
}).strict();

router.post(
  "/adjustments",
  authorize("OWNER"),
  async (req: AuthenticatedRequest, res) => {
    const parsed = stockAdjustmentSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid adjustment details",
      });
    }

    if (!req.auth) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    try {
      const data = await adjustStock(
        req.auth.storeId,
        req.auth.userId,
        parsed.data
      );

      return res.status(201).json({
        success: true,
        message: "Stock adjusted successfully",
        data,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "";

      if (message === "Product not found") {
        return res.status(404).json({
          success: false,
          message,
        });
      }

      if (
        message === "Stock changed. Refresh and count again."
      ) {
        return res.status(409).json({
          success: false,
          message,
        });
      }

      if ([
        "Invalid physical stock",
        "Whole quantity required",
        "No stock adjustment required",
      ].includes(message)) {
        return res.status(400).json({
          success: false,
          message,
        });
      }

      console.error("Stock adjustment error:", error);

      return res.status(500).json({
        success: false,
        message: "Unable to adjust stock",
      });
    }
  }
);


router.get(
  "/export",
  authorize("OWNER"),
  async (req: AuthenticatedRequest, res) => {
    if (!req.auth) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    try {
      const products = await prisma.product.findMany({
        where: {
          storeId: req.auth.storeId,
          isActive: true,
        },
        select: {
          id: true,
          name: true,
          sku: true,
          barcode: true,
          unit: true,
          stock: true,
          minStock: true,
          purchasePrice: true,
          sellingPrice: true,
        },
        orderBy: [
          { name: "asc" },
          { id: "asc" },
        ],
        take: 10001,
      });

      if (products.length > 10000) {
        return res.status(400).json({
          success: false,
          message: "Export exceeds 10000 products",
        });
      }

      const data = products.map((product) => ({
        ...product,
        stock: product.stock.toString(),
        minStock: product.minStock.toString(),
        purchasePrice: product.purchasePrice.toFixed(2),
        sellingPrice: product.sellingPrice.toFixed(2),
        stockValue: product.stock
          .mul(product.purchasePrice)
          .toFixed(2),
        status: product.stock.lte(0)
          ? "OUT_OF_STOCK"
          : product.stock.lte(product.minStock)
            ? "LOW_STOCK"
            : "IN_STOCK",
      }));

      res.setHeader("Cache-Control", "no-store");

      return res.json({
        success: true,
        data,
      });
    } catch (error) {
      console.error("Inventory export error:", error);

      return res.status(500).json({
        success: false,
        message: "Unable to export inventory",
      });
    }
  }
);

export default router;
