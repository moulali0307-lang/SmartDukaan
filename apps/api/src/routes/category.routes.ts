import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { Prisma } from "../generated/prisma/index.js";

import {
  authenticate,
  authorize,
  type AuthenticatedRequest,
} from "../middleware/auth.middleware.js";

const router = Router();

router.use(authenticate);

const categorySchema = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(500)
    .nullable().optional(),
}).strict();

router.get(
  "/",
  authorize("OWNER"),
  async (req: AuthenticatedRequest, res) => {
    if (!req.auth) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    try {
      const storeId = req.auth.storeId;

      const categories = await prisma.category.findMany({
        where: {
          storeId,
        },
        select: {
          id: true,
          name: true,
          description: true,
          isActive: true,
          createdAt: true,
          _count: {
            select: {
              products: {
                where: {
                  storeId,
                  isActive: true,
                },
              },
            },
          },
        },
        orderBy: [
          { name: "asc" },
          { id: "asc" },
        ],
        take: 200,
      });

      res.setHeader("Cache-Control", "no-store");

      return res.json({
        success: true,
        data: categories.map(category => ({
          id: category.id,
          name: category.name,
          description: category.description,
          isActive: category.isActive,
          createdAt: category.createdAt,
          productCount: category._count.products,
        })),
      });

    } catch (error) {
      console.error("Category listing error:", error);

      return res.status(500).json({
        success: false,
        message: "Unable to load categories",
      });
    }
  }
);

router.post(
  "/",
  authorize("OWNER"),
  async (req: AuthenticatedRequest, res) => {
    if (!req.auth) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    const parsed = categorySchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid category details",
      });
    }

    try {
      const storeId = req.auth.storeId;

      const existing = await prisma.category.findFirst({
        where: {
          storeId,
          name: {
            equals: parsed.data.name,
            mode: "insensitive",
          },
        },
      });

      if (existing) {
        return res.status(409).json({
          success: false,
          message: "Category already exists",
        });
      }

      const category = await prisma.category.create({
        data: {
          storeId,
          name: parsed.data.name,
          description: parsed.data.description || null,
          isActive: true,
        },
      });

      return res.status(201).json({
        success: true,
        message: "Category created successfully",
        data: category,
      });

    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        return res.status(409).json({
          success: false,
          message: "Category already exists",
        });
      }

      console.error("Category creation error:", error);

      return res.status(500).json({
        success: false,
        message: "Unable to create category",
      });
    }
  }
);


const categoryUpdateSchema = categorySchema.partial()
  .refine(value => Object.keys(value).length > 0);

const categoryStatusSchema = z.object({
  isActive: z.boolean(),
}).strict();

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

    const categoryId = req.params.id;

    if (
      typeof categoryId !== "string" ||
      !categoryId.trim() ||
      categoryId.length > 100
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid category ID",
      });
    }

    const parsed = categoryUpdateSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid category details",
      });
    }

    const storeId = req.auth.storeId;

    try {
      const data = await prisma.$transaction(async tx => {
        const category = await tx.category.findFirst({
          where: {
            id: categoryId,
            storeId,
          },
        });

        if (!category) {
          throw new Error("Category not found");
        }

        if (parsed.data.name !== undefined) {
          const duplicate = await tx.category.findFirst({
            where: {
              storeId,
              id: { not: categoryId },
              name: {
                equals: parsed.data.name,
                mode: "insensitive",
              },
            },
          });

          if (duplicate) {
            throw new Error("Category already exists");
          }
        }

        const updated = await tx.category.updateMany({
          where: {
            id: categoryId,
            storeId,
            updatedAt: category.updatedAt,
          },
          data: {
            ...(parsed.data.name !== undefined
              ? { name: parsed.data.name }
              : {}),
            ...(parsed.data.description !== undefined
              ? {
                  description:
                    parsed.data.description || null,
                }
              : {}),
          },
        });

        if (updated.count !== 1) {
          throw new Error("Category changed. Refresh and try again.");
        }

        return tx.category.findFirstOrThrow({
          where: {
            id: categoryId,
            storeId,
          },
        });
      });

      return res.json({
        success: true,
        message: "Category updated successfully",
        data,
      });

    } catch (error) {
      const message = error instanceof Error
        ? error.message
        : "";

      if (message === "Category not found") {
        return res.status(404).json({
          success: false,
          message,
        });
      }

      if (
        message === "Category already exists" ||
        message === "Category changed. Refresh and try again." ||
        (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === "P2002"
        )
      ) {
        return res.status(409).json({
          success: false,
          message: message === "Category changed. Refresh and try again."
            ? message
            : "Category already exists",
        });
      }

      console.error("Category update error:", error);

      return res.status(500).json({
        success: false,
        message: "Unable to update category",
      });
    }
  }
);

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

    const categoryId = req.params.id;

    if (
      typeof categoryId !== "string" ||
      !categoryId.trim() ||
      categoryId.length > 100
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid category ID",
      });
    }

    const parsed = categoryStatusSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid category status",
      });
    }

    const storeId = req.auth.storeId;
    const isActive = parsed.data.isActive;

    try {
      const data = await prisma.$transaction(async tx => {
        const category = await tx.category.findFirst({
          where: {
            id: categoryId,
            storeId,
          },
        });

        if (!category) {
          throw new Error("Category not found");
        }

        if (category.isActive === isActive) {
          return category;
        }

        if (!isActive) {
          const activeProducts = await tx.product.count({
            where: {
              storeId,
              categoryId,
              isActive: true,
            },
          });

          if (activeProducts > 0) {
            throw new Error(
              "Move active products to another category first"
            );
          }
        }

        const updated = await tx.category.updateMany({
          where: {
            id: categoryId,
            storeId,
            isActive: category.isActive,
            ...(!isActive
              ? {
                  products: {
                    none: { isActive: true },
                  },
                }
              : {}),
          },
          data: { isActive },
        });

        if (updated.count !== 1) {
          throw new Error("Category changed. Refresh and try again.");
        }

        return tx.category.findFirstOrThrow({
          where: {
            id: categoryId,
            storeId,
          },
        });
      }, {
        isolationLevel:
          Prisma.TransactionIsolationLevel.Serializable,
      });

      return res.json({
        success: true,
        message: isActive
          ? "Category activated successfully"
          : "Category deactivated successfully",
        data,
      });

    } catch (error) {
      const message = error instanceof Error
        ? error.message
        : "";

      if (message === "Category not found") {
        return res.status(404).json({
          success: false,
          message,
        });
      }

      if (
        message ===
        "Move active products to another category first"
      ) {
        return res.status(400).json({
          success: false,
          message,
        });
      }

      if (
        message === "Category changed. Refresh and try again." ||
        (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === "P2034"
        )
      ) {
        return res.status(409).json({
          success: false,
          message: "Category changed. Refresh and try again.",
        });
      }

      console.error("Category status error:", error);

      return res.status(500).json({
        success: false,
        message: "Unable to update category status",
      });
    }
  }
);

export default router;