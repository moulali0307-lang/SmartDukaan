import { Router } from "express";
import { prisma } from "../lib/prisma.js";

import {
  authenticate,
  authorize,
  type AuthenticatedRequest,
} from "../middleware/auth.middleware.js";

const router = Router();

router.use(authenticate);

router.get(
  "/",
  authorize("OWNER", "MANAGER"),
  async (req: AuthenticatedRequest, res) => {
    if (!req.auth) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    try {
      const storeId = req.auth.storeId;

      const settings = await prisma.storeSetting.findUnique({
        where: { storeId },
        select: { lowStockAlert: true },
      });

      if (settings?.lowStockAlert === false) {
        return res.json({
          success: true,
          data: {
            total: 0,
            lowStock: 0,
            outOfStock: 0,
            notifications: [],
          },
        });
      }

      const products = await prisma.product.findMany({
        where: {
          storeId,
          isActive: true,
        },
        select: {
          id: true,
          name: true,
          stock: true,
          minStock: true,
          unit: true,
        },
        orderBy: [
          { stock: "asc" },
          { name: "asc" },
          { id: "asc" },
        ],
      });

      const notifications = products
        .filter(
          (product) =>
            product.stock.lte(0) ||
            product.stock.lte(product.minStock)
        )
        .map((product) => ({
          id: product.id,
          productName: product.name,
          stock: product.stock.toString(),
          minStock: product.minStock.toString(),
          unit: product.unit,
          type: product.stock.lte(0)
            ? "OUT_OF_STOCK"
            : "LOW_STOCK",
        }));

      const outOfStock = notifications.filter(
        (item) => item.type === "OUT_OF_STOCK"
      ).length;

      return res.json({
        success: true,
        data: {
          total: notifications.length,
          lowStock: notifications.length - outOfStock,
          outOfStock,
          notifications: notifications.slice(0, 50),
        },
      });
    } catch (error) {
      console.error("Notifications error:", error);

      return res.status(500).json({
        success: false,
        message: "Unable to load notifications",
      });
    }
  }
);

export default router;