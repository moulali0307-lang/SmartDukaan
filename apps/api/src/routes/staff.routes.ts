import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { Prisma } from "../generated/prisma/index.js";

import {
  authenticate,
  authorize,
  type AuthenticatedRequest,
} from "../middleware/auth.middleware.js";

const router = Router();

router.use(authenticate, authorize("OWNER"));

const roleSchema = z.enum([
  "MANAGER",
  "CASHIER",
  "STAFF",
]);

const createSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(254),
  password: z.string().min(12).max(72).refine(
    value => Buffer.byteLength(value, "utf8") <= 72,
    "Password exceeds bcrypt byte limit"
  ),
  role: roleSchema,
}).strict();

const updateSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  role: roleSchema.optional(),
  isActive: z.boolean().optional(),
}).strict().refine(
  value => Object.keys(value).length > 0,
  "No changes supplied"
);

const publicFields = {
  id: true,
  name: true,
  email: true,
  role: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
} as const;

router.get("/", async (req: AuthenticatedRequest, res) => {
  try {
    const data = await prisma.user.findMany({
      where: {
        storeId: req.auth!.storeId,
      },
      select: publicFields,
      orderBy: { createdAt: "desc" },
    });

    return res.json({ success: true, data });
  } catch {
    return res.status(500).json({
      success: false,
      message: "Unable to load staff",
    });
  }
});

router.post("/", async (req: AuthenticatedRequest, res) => {
  const parsed = createSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: parsed.error.issues[0]?.message || "Invalid staff details",
    });
  }

  try {
    const input = parsed.data;

    const passwordHash = await bcrypt.hash(
      input.password,
      12
    );

    const data = await prisma.user.create({
      data: {
        storeId: req.auth!.storeId,
        name: input.name,
        email: input.email.toLowerCase(),
        passwordHash,
        role: input.role,
        isActive: true,
      },
      select: publicFields,
    });

    return res.status(201).json({
      success: true,
      data,
      message: "Staff account created",
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return res.status(409).json({
        success: false,
        message: "Email already exists in this store",
      });
    }

    return res.status(500).json({
      success: false,
      message: "Unable to create staff account",
    });
  }
});

router.patch("/:id", async (req: AuthenticatedRequest, res) => {
  const parsed = updateSchema.safeParse(req.body);
  const id = req.params.id;

  if (!parsed.success || typeof id !== "string") {
    return res.status(400).json({
      success: false,
      message: "Invalid staff update",
    });
  }

  const storeId = req.auth!.storeId;

  try {
    const data = await prisma.$transaction(async tx => {
      const input = parsed.data;

      const updated = await tx.user.updateMany({
        where: {
          id,
          storeId,
          role: { not: "OWNER" },
        },
        data: {
          ...(input.name !== undefined
            ? { name: input.name } : {}),
          ...(input.role !== undefined
            ? { role: input.role } : {}),
          ...(input.isActive !== undefined
            ? { isActive: input.isActive } : {}),
        },
      });

      if (updated.count !== 1) return null;

      if (
        input.role !== undefined ||
        input.isActive !== undefined
      ) {
        await tx.refreshSession.updateMany({
          where: {
            userId: id,
            revokedAt: null,
          },
          data: { revokedAt: new Date() },
        });

        await tx.passwordResetOtp.updateMany({
          where: {
            userId: id,
            usedAt: null,
          },
          data: { usedAt: new Date() },
        });
      }

      return tx.user.findFirst({
        where: { id, storeId },
        select: publicFields,
      });
    });

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Staff account not found or protected",
      });
    }

    return res.json({
      success: true,
      data,
      message: "Staff updated successfully",
    });
  } catch {
    return res.status(500).json({
      success: false,
      message: "Unable to update staff",
    });
  }
});

export default router;