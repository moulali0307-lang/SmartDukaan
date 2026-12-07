import { prisma } from "../lib/prisma.js";
import { updateProductStatus } from "../services/product-status.service.js";

import { z } from "zod";
import { updateProductSchema } from "../validators/product-update.validator.js";
import { updateProduct } from "../services/product-update.service.js";
import { Prisma } from "../generated/prisma/index.js";

import { Router } from "express";
import type { Response } from "express";

import {
  authenticate,
  authorize,
  type AuthenticatedRequest
} from "../middleware/auth.middleware.js";

import {
  createProductSchema,
  productListSchema
} from "../validators/product.validator.js";

import {
  createProduct,
  listProducts
} from "../services/product.service.js";

const router = Router();

router.use(authenticate);

router.get(
  "/",
  authorize("OWNER"),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const parsed = productListSchema.safeParse(req.query);

      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          message: "Invalid search"
        });
      }

      const products = await listProducts(
        req.auth!.storeId,
        parsed.data.search
      );

      return res.json({
        success: true,
        data: products
      });
    } catch (error) {
      console.error("Product list error:", error);

      return res.status(500).json({
        success: false,
        message: "Unable to load products"
      });
    }
  }
);

router.post(
  "/",
  authorize("OWNER"),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const parsed = createProductSchema.safeParse(req.body);

      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          message: "Invalid product details",
          errors: parsed.error.flatten()
        });
      }

      const product = await createProduct(
        req.auth!.storeId,
        parsed.data
      );

      return res.status(201).json({
        success: true,
        message: "Product created successfully",
        data: product
      });
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "P2002"
      ) {
        return res.status(409).json({
          success: false,
          message: "Barcode or SKU already exists in this store"
        });
      }

      if (
        error instanceof Error &&
        error.message === "Invalid or inactive category"
      ) {
        return res.status(400).json({
          success: false,
          message: error.message,
        });
      }

      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2034"
      ) {
        return res.status(409).json({
          success: false,
          message: "Product or category changed. Refresh and try again.",
        });
      }

console.error("Product creation error:", error);

      return res.status(500).json({
        success: false,
        message: "Unable to create product"
      });
    }
  }
);


router.patch(
  "/:id",
  authorize("OWNER"),
  async (req: AuthenticatedRequest, res) => {
    if (!req.auth) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    const productId = req.params.id;

    if (
      typeof productId !== "string" ||
      !productId.trim() ||
      productId.length > 100
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid product ID",
      });
    }

    const parsed = updateProductSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid product details",
      });
    }

    try {
      const data = await updateProduct(
        req.auth.storeId,
        productId,
        parsed.data
      );

      return res.json({
        success: true,
        message: "Product updated successfully",
        data,
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        return res.status(409).json({
          success: false,
          message: "Barcode or SKU already exists",
        });
      }

      if (
        error instanceof Error &&
        error.message === "Product not found"
      ) {
        return res.status(404).json({
          success: false,
          message: error.message,
        });
      }

      if (
        error instanceof Error &&
        error.message === "Whole minimum stock required"
      ) {
        return res.status(400).json({
          success: false,
          message: error.message,
        });
      }

      if (
        error instanceof Error &&
        error.message === "Invalid or inactive category"
      ) {
        return res.status(400).json({
          success: false,
          message: error.message,
        });
      }

      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2034"
      ) {
        return res.status(409).json({
          success: false,
          message: "Product or category changed. Refresh and try again.",
        });
      }

console.error("Product update error:", error);

      return res.status(500).json({
        success: false,
        message: "Unable to update product",
      });
    }
  }
);


const productStatusSchema = z.object({
  isActive: z.boolean(),
}).strict();

router.patch(
  "/:id/status",
  authorize("OWNER"),
  async (req: AuthenticatedRequest, res) => {
    if (!req.auth) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    const productId = req.params.id;

    if (
      typeof productId !== "string" ||
      !productId.trim() ||
      productId.length > 100
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid product ID",
      });
    }

    const parsed = productStatusSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid product status",
      });
    }

    try {
      const data = await updateProductStatus(
        req.auth.storeId,
        productId,
        parsed.data.isActive
      );

      return res.json({
        success: true,
        message: data.isActive
          ? "Product activated successfully"
          : "Product deactivated successfully",
        data,
      });
    } catch (error) {
      const message = error instanceof Error
        ? error.message
        : "";

      if (message === "Product not found") {
        return res.status(404).json({
          success: false,
          message,
        });
      }

      if (
        message ===
        "Only products with zero stock can be deactivated"
      ) {
        return res.status(400).json({
          success: false,
          message,
        });
      }

      if (
        message ===
        "Product changed. Refresh and try again."
      ) {
        return res.status(409).json({
          success: false,
          message,
        });
      }

      if (
        error instanceof Error &&
        error.message === "Invalid or inactive category"
      ) {
        return res.status(400).json({
          success: false,
          message: error.message,
        });
      }

      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2034"
      ) {
        return res.status(409).json({
          success: false,
          message: "Product or category changed. Refresh and try again.",
        });
      }

console.error("Product status error:", error);

      return res.status(500).json({
        success: false,
        message: "Unable to update product status",
      });
    }
  }
);


const manageProductsSchema = z.object({
  category: z.string().trim().min(1).max(100).default("ALL"),
  search: z.string().trim().max(100).optional(),

  status: z.enum([
    "ALL",
    "ACTIVE",
    "INACTIVE",
  ]).default("ALL"),

  page: z.coerce.number()
    .int().min(1).max(10000).default(1),

  limit: z.coerce.number()
    .int().min(1).max(100).default(50),
}).strict();

router.get(
  "/manage",
  authorize("OWNER"),
  async (req: AuthenticatedRequest, res) => {
    if (!req.auth) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    const parsed = manageProductsSchema.safeParse(req.query);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid product filters",
      });
    }

    const { search, status, page, limit, category } = parsed.data;
    const storeId = req.auth.storeId;

    try {
      const categoryWhere: Prisma.ProductWhereInput =
        category === "ALL"
          ? {}
          : category === "UNCATEGORIZED"
            ? { categoryId: null }
            : {
                categoryId: category,
                category: {
                  is: { storeId },
                },
              };

      const baseWhere: Prisma.ProductWhereInput = {
        ...categoryWhere,
        storeId,
        ...(search ? {
          OR: [
            {
              name: {
                contains: search,
                mode: "insensitive" as const,
              },
            },
            {
              sku: {
                contains: search,
                mode: "insensitive" as const,
              },
            },
            {
              barcode: {
                contains: search,
                mode: "insensitive" as const,
              },
            },
          ],
        } : {}),
      };

      const where = {
        ...baseWhere,
        ...(status === "ALL"
          ? {}
          : { isActive: status === "ACTIVE" }),
      };

      const [
        products,
        total,
        activeCount,
        inactiveCount,
      ] = await prisma.$transaction([
        prisma.product.findMany({
          where,
          select: {
            id: true,
            name: true,
            sku: true,
            barcode: true,
            description: true,
            categoryId: true,
            category: {
              select: {
                id: true,
                name: true,
                isActive: true,
              },
            },
            purchasePrice: true,
            sellingPrice: true,
            stock: true,
            minStock: true,
            unit: true,
            isActive: true,
            createdAt: true,
            updatedAt: true,
          },
          orderBy: [
            { name: "asc" },
            { id: "asc" },
          ],
          skip: (page - 1) * limit,
          take: limit,
        }),

        prisma.product.count({ where }),

        prisma.product.count({
          where: {
            ...baseWhere,
            isActive: true,
          },
        }),

        prisma.product.count({
          where: {
            ...baseWhere,
            isActive: false,
          },
        }),
      ]);

      res.setHeader("Cache-Control", "no-store");

      return res.json({
        success: true,

        data: products,

        summary: {
          totalProducts: activeCount + inactiveCount,
          activeProducts: activeCount,
          inactiveProducts: inactiveCount,
        },

        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
          hasNextPage: page * limit < total,
          hasPreviousPage: page > 1,
        },
      });

    } catch (error) {
      console.error("Product management error:", error);

      return res.status(500).json({
        success: false,
        message: "Unable to load products",
      });
    }
  }
);

router.get(
  "/export",
  authorize("OWNER"),
  async (req: AuthenticatedRequest, res: Response) => {
    res.setHeader("Cache-Control", "no-store");

    if (!req.auth) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    if (Object.keys(req.query).length > 0) {
      return res.status(400).json({
        success: false,
        message: "Export filters are not supported.",
      });
    }

    try {
      const storeId = req.auth.storeId;
      const MAX_EXPORT_PRODUCTS = 10000;

      const products = await prisma.product.findMany({
        where: { storeId },
        select: {
          id: true,
          name: true,
          sku: true,
          barcode: true,
          description: true,
          purchasePrice: true,
          sellingPrice: true,
          stock: true,
          minStock: true,
          unit: true,
          isActive: true,
          categoryId: true,
          category: {
            select: {
              name: true,
              storeId: true,
            },
          },
        },
        orderBy: [
          { name: "asc" },
          { id: "asc" },
        ],
        take: MAX_EXPORT_PRODUCTS + 1,
      });

      if (products.length > MAX_EXPORT_PRODUCTS) {
        return res.status(422).json({
          success: false,
          message: "Export exceeds the 10000 product limit.",
        });
      }

      if (products.some(product =>
        product.categoryId &&
        product.category?.storeId !== storeId
      )) {
        return res.status(409).json({
          success: false,
          message: "Product category data requires review.",
        });
      }

      const data = products.map(product => ({
        id: product.id,
        name: product.name,
        category: product.category?.name ?? "",
        sku: product.sku ?? "",
        barcode: product.barcode ?? "",
        description: product.description ?? "",
        purchasePrice: product.purchasePrice.toString(),
        sellingPrice: product.sellingPrice.toString(),
        stock: product.stock.toString(),
        minStock: product.minStock.toString(),
        unit: product.unit,
        isActive: product.isActive,
      }));

      return res.json({
        success: true,
        data,
        total: data.length,
      });
    } catch (error) {
      console.error("Product export error:", error);

      return res.status(500).json({
        success: false,
        message: "Unable to export products.",
      });
    }
  }
);

export default router;
