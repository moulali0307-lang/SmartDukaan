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


// OWNER: PENDING PRODUCT REGISTRATION NOTIFICATIONS
router.get(
  "/product-requests",
  authorize("OWNER"),
  async (req: AuthenticatedRequest, res) => {

    res.setHeader("Cache-Control", "no-store");

    if (!req.auth) {
      return res.status(401).json({
        success: false,
        message: "Authentication required"
      });
    }

    try {
      const storeId = req.auth.storeId;

      const where = {
        storeId,
        status: "PENDING" as const
      };

      const [total, requests] = await prisma.$transaction(
        [
          prisma.productRegistrationRequest.count({
            where
          }),

          prisma.productRegistrationRequest.findMany({
            where,
            select: {
              id: true,
              barcode: true,
              suggestedName: true,
              notes: true,
              status: true,
              createdAt: true,
              requestedBy: {
                select: {
                  id: true,
                  name: true,
                  role: true
                }
              }
            },
            orderBy: [
              { createdAt: "desc" },
              { id: "desc" }
            ],
            take: 20
          })
        ],
        {
          isolationLevel: "RepeatableRead"
        }
      );

      const notifications = requests.map(request => ({
        id: request.id,
        type: "PRODUCT_REGISTRATION_REQUEST",
        title: "New Product Registration Request",
        barcode: request.barcode,
        productName:
          request.suggestedName || "Unknown product",
        notes: request.notes,
        status: request.status,
        requestedBy: request.requestedBy,
        createdAt: request.createdAt
      }));

      return res.json({
        success: true,
        data: {
          total,
          pending: total,
          notifications,
          hasMore: total > notifications.length
        }
      });

    } catch (error) {
      console.error(
        "Product request notifications error:",
        error
      );

      return res.status(500).json({
        success: false,
        message: "Unable to load product request notifications."
      });
    }
  }
);

export default router;