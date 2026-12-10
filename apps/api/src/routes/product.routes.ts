import multer from "multer";
import sharp from "sharp";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile, unlink } from "node:fs/promises";
import path from "node:path";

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
            sellingPrice: true, imageUrl: true,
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
          sellingPrice: true, imageUrl: true,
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


const productImageSchema = z.object({
  imageUrl: z.string().trim().max(2048).url()
    .refine(
      (value) => value.startsWith("https://"),
      "Only HTTPS image URLs are allowed."
    )
    .nullable(),
}).strict();

router.patch(
  "/:id/image",
  authorize("OWNER"),
  async (req: AuthenticatedRequest, res) => {
    try {
      if (!req.auth) {
        return res.status(401).json({
          success: false,
          message: "Authentication required.",
        });
      }

      const parsed = productImageSchema.safeParse(req.body);

      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          message: "Invalid product image URL.",
        });
      }

      const productId = req.params.id;

      if (typeof productId !== "string") {
        return res.status(400).json({
          success: false,
          message: "Invalid product ID.",
        });
      }

      const result = await prisma.product.updateMany({
        where: {
          id: productId,
          storeId: req.auth.storeId,
        },
        data: {
          imageUrl: parsed.data.imageUrl,
        },
      });

      if (result.count !== 1) {
        return res.status(404).json({
          success: false,
          message: "Product not found.",
        });
      }

      return res.json({
        success: true,
        message: "Product image updated successfully.",
        data: {
          id: productId,
          imageUrl: parsed.data.imageUrl,
        },
      });
    } catch {
      return res.status(500).json({
        success: false,
        message: "Unable to update product image.",
      });
    }
  }
);


const productImageDirectory = path.resolve(
  process.cwd(),
  "uploads",
  "products"
);

const productPhotoUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 1,
    fields: 0,
    parts: 1,
  },
  fileFilter: (_req, file, callback) => {
    const allowed = [
      "image/jpeg",
      "image/png",
      "image/webp",
    ];

    callback(null, allowed.includes(file.mimetype));
  },
});

router.post(
  "/:id/image/upload",
  authorize("OWNER"),
  (req, res, next) => {
    productPhotoUpload.single("image")(req, res, (error) => {
      if (error) {
        return res.status(400).json({
          success: false,
          message: "Invalid image or file exceeds 5 MB.",
        });
      }

      next();
    });
  },
  async (req: AuthenticatedRequest, res: Response) => {
    let savedPath: string | undefined;

    try {
      if (!req.auth) {
        return res.status(401).json({
          success: false,
          message: "Authentication required.",
        });
      }

      const productId = req.params.id;

      if (typeof productId !== "string" || !req.file) {
        return res.status(400).json({
          success: false,
          message: "Select a valid JPG, PNG or WebP image.",
        });
      }

      const storeId = req.auth.storeId;

      const product = await prisma.product.findFirst({
        where: {
          id: productId,
          storeId,
        },
        select: {
          id: true,
        },
      });

      if (!product) {
        return res.status(404).json({
          success: false,
          message: "Product not found.",
        });
      }

      let compressed: Buffer;

      try {
        const processor = sharp(req.file.buffer, {
          limitInputPixels: 25000000,
          failOn: "error",
        });

        const metadata = await processor.metadata();

        if (
          !metadata.format ||
          !["jpeg", "png", "webp"].includes(metadata.format)
        ) {
          throw new Error("Unsupported image format");
        }

        compressed = await processor
          .rotate()
          .resize(600, 600, {
            fit: "inside",
            withoutEnlargement: true,
          })
          .webp({ quality: 80 })
          .toBuffer();

      } catch {
        return res.status(400).json({
          success: false,
          message: "Invalid or unsupported image.",
        });
      }

      const filename = `${randomUUID()}.webp`;

      await mkdir(productImageDirectory, {
        recursive: true,
      });

      savedPath = path.join(
        productImageDirectory,
        filename
      );

      await writeFile(savedPath, compressed, {
        flag: "wx",
      });

      const imageUrl =
        `/uploads/products/${filename}`;

      const result = await prisma.product.updateMany({
        where: {
          id: productId,
          storeId,
        },
        data: {
          imageUrl,
        },
      });

      if (result.count !== 1) {
        await unlink(savedPath).catch(() => undefined);

        return res.status(404).json({
          success: false,
          message: "Product not found.",
        });
      }

      savedPath = undefined;

      return res.json({
        success: true,
        message: "Product photo uploaded successfully.",
        data: {
          id: productId,
          imageUrl,
        },
      });

    } catch (error) {
      if (savedPath) {
        await unlink(savedPath).catch(() => undefined);
      }

      console.error("Product photo upload error:", error);

      return res.status(500).json({
        success: false,
        message: "Unable to upload product photo.",
      });
    }
  }
);


router.get(
  "/images/:filename",
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!req.auth) {
        return res.status(401).json({
          success: false,
          message: "Authentication required.",
        });
      }

      const filename = req.params.filename;

      if (
        typeof filename !== "string" ||
        !/^[a-f0-9-]{36}\.webp$/i.test(filename)
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid image filename.",
        });
      }

      const imageUrl = `/uploads/products/${filename}`;

      const product = await prisma.product.findFirst({
        where: {
          storeId: req.auth.storeId,
          imageUrl,
        },
        select: {
          id: true,
        },
      });

      if (!product) {
        return res.status(404).json({
          success: false,
          message: "Image not found.",
        });
      }

      res.setHeader("Cache-Control", "private, no-store");
      res.setHeader("Content-Type", "image/webp");
      res.setHeader("X-Content-Type-Options", "nosniff");

      return res.sendFile(
        path.join(productImageDirectory, filename),
        (error) => {
          if (error && !res.headersSent) {
            res.status(404).json({
              success: false,
              message: "Image file unavailable.",
            });
          }
        }
      );

    } catch (error) {
      console.error("Product image access error:", error);

      if (!res.headersSent) {
        return res.status(500).json({
          success: false,
          message: "Unable to load image.",
        });
      }
    }
  }
);

export default router;
