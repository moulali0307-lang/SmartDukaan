import { sendPasswordResetEmail } from "../services/email.service.js";
import { Router } from "express";
import bcrypt from "bcryptjs";
import rateLimit from "express-rate-limit";
import { randomBytes, randomInt, createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

import { prisma } from "../lib/prisma.js";

import {
  authenticatePlatform,
  hashPlatformToken
} from "../middleware/platformAuth.middleware.js";

import type {
  PlatformAuthenticatedRequest
} from "../middleware/platformAuth.middleware.js";

const router = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many login attempts. Try again later."
  }
});

const loginSchema = z.object({
  email: z.string().trim().email().max(254)
    .transform(value => value.toLowerCase()),
  password: z.string().min(1).max(72)
    .refine(value => Buffer.byteLength(value, "utf8") <= 72)
}).strict();

const publicAdmin = {
  id: true,
  name: true,
  email: true,
  role: true,
  isActive: true,
  lastLoginAt: true
} as const;

const dummyHash = bcrypt.hashSync(
  randomBytes(32).toString("hex"),
  12
);

router.post("/login", loginLimiter, async (req, res, next) => {
  try {
    res.setHeader("Cache-Control", "no-store");

    const parsed = loginSchema.safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: "Invalid login details"
      });
      return;
    }

    const { email, password } = parsed.data;

    const admin = await prisma.platformAdmin.findUnique({
      where: { email }
    });

    const validPassword = await bcrypt.compare(
      password,
      admin?.passwordHash ?? dummyHash
    );

    if (!admin || !admin.isActive || !validPassword) {
      res.status(401).json({
        success: false,
        message: "Invalid email or password"
      });
      return;
    }

    const token = randomBytes(32).toString("hex");
    const now = new Date();

    const expiresAt = new Date(
      now.getTime() + 60 * 60 * 1000
    );

    const result = await prisma.$transaction(async tx => {
      const updatedAdmin = await tx.platformAdmin.updateMany({
        where: {
          id: admin.id,
          isActive: true,
          passwordHash: admin.passwordHash
        },
        data: {
          lastLoginAt: now
        }
      });

      if (updatedAdmin.count !== 1) {
        return null;
      }

      await tx.platformAdminSession.create({
        data: {
          adminId: admin.id,
          tokenHash: hashPlatformToken(token),
          expiresAt
        }
      });

      await tx.platformAuditLog.create({
        data: {
          adminId: admin.id,
          action: "PLATFORM_LOGIN",
          entityType: "PlatformAdmin",
          entityId: admin.id
        }
      });

      return tx.platformAdmin.findUnique({
        where: { id: admin.id },
        select: publicAdmin
      });
    });

    if (!result) {
      res.status(401).json({
        success: false,
        message: "Authentication failed"
      });
      return;
    }

    res.json({
      success: true,
      data: {
        accessToken: token,
        expiresAt,
        admin: result
      }
    });

  } catch (error) {
    next(error);
  }
});

router.get(
  "/me",
  authenticatePlatform,
  async (req: PlatformAuthenticatedRequest, res, next) => {
    try {
      res.setHeader("Cache-Control", "no-store");

      if (!req.platformAuth) {
        res.status(401).json({
          success: false,
          message: "Authentication required"
        });
        return;
      }

      const admin = await prisma.platformAdmin.findFirst({
        where: {
          id: req.platformAuth.adminId,
          isActive: true
        },
        select: publicAdmin
      });

      if (!admin) {
        res.status(401).json({
          success: false,
          message: "Invalid admin account"
        });
        return;
      }

      res.json({
        success: true,
        data: admin
      });

    } catch (error) {
      next(error);
    }
  }
);

router.post(
  "/logout",
  authenticatePlatform,
  async (req: PlatformAuthenticatedRequest, res, next) => {
    try {
      res.setHeader("Cache-Control", "no-store");

      const auth = req.platformAuth;

      if (!auth) {
        res.status(401).json({
          success: false,
          message: "Authentication required"
        });
        return;
      }

      await prisma.$transaction(async tx => {
        await tx.platformAdminSession.updateMany({
          where: {
            id: auth.sessionId,
            adminId: auth.adminId,
            revokedAt: null
          },
          data: {
            revokedAt: new Date()
          }
        });

        await tx.platformAuditLog.create({
          data: {
            adminId: auth.adminId,
            action: "PLATFORM_LOGOUT",
            entityType: "PlatformAdmin",
            entityId: auth.adminId
          }
        });
      });

      res.json({
        success: true,
        message: "Logged out successfully"
      });

    } catch (error) {
      next(error);
    }
  }
);


const adminForgotLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 3,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many requests. Try again after 15 minutes."
  }
});

const adminResetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many verification attempts."
  }
});

const adminResetEmail = z.string()
  .trim()
  .email()
  .max(254)
  .transform(value => value.toLowerCase());

const adminForgotSchema = z.object({
  email: adminResetEmail
}).strict();

const adminResetSchema = z.object({
  email: adminResetEmail,
  otp: z.string().regex(/^\d{6}$/),
  password: z.string().min(12).max(72)
    .refine(value => Buffer.byteLength(value, "utf8") <= 72)
}).strict();

function adminOtpHash(adminId: string, otp: string) {
  const secret = process.env.JWT_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error("ADMIN_RESET_SECRET_NOT_CONFIGURED");
  }

  return createHmac("sha256", secret)
    .update(`platform-admin-reset:${adminId}:${otp}`)
    .digest("hex");
}

router.post("/forgot-password", adminForgotLimiter,
  async (req, res, next) => {
    try {
      res.setHeader("Cache-Control", "no-store");

      const parsed = adminForgotSchema.safeParse(req.body);

      if (!parsed.success) {
        res.status(400).json({
          success: false,
          message: "Enter a valid email address."
        });
        return;
      }

      const genericResponse = {
        success: true,
        message: "If the account is eligible, a verification code will be sent."
      };

      const admin = await prisma.platformAdmin.findFirst({
        where: {
          email: parsed.data.email,
          isActive: true,
          role: "SUPER_ADMIN"
        }
      });

      if (!admin) {
        res.json(genericResponse);
        return;
      }

      const otp = randomInt(0, 1000000)
        .toString()
        .padStart(6, "0");

      const now = new Date();

      const record = await prisma.$transaction(async tx => {

        const recent = await tx.platformAdminPasswordReset.findMany({
          where: {
            adminId: admin.id,
            createdAt: {
              gte: new Date(now.getTime() - 15 * 60 * 1000)
            }
          },
          orderBy: { createdAt: "desc" },
          take: 3
        });

        if (
          recent.length >= 3 ||
          (recent[0] &&
            now.getTime() - recent[0].createdAt.getTime() < 60000)
        ) {
          return null;
        }

        await tx.platformAdminPasswordReset.updateMany({
          where: {
            adminId: admin.id,
            usedAt: null
          },
          data: { usedAt: now }
        });

        return tx.platformAdminPasswordReset.create({
          data: {
            adminId: admin.id,
            otpHash: adminOtpHash(admin.id, otp),
            expiresAt: new Date(now.getTime() + 10 * 60 * 1000)
          }
        });

      }, { isolationLevel: "Serializable" });

      if (record) {
        try {
          await sendPasswordResetEmail(admin.email, otp);
        } catch {
          await prisma.platformAdminPasswordReset.updateMany({
            where: { id: record.id, usedAt: null },
            data: { usedAt: new Date() }
          });

          console.error("Platform password reset email delivery failed");
        }
      }

      res.json(genericResponse);

    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "P2034"
      ) {
        res.status(409).json({
          success: false,
          message: "Please wait and retry."
        });
        return;
      }

      next(error);
    }
  }
);

router.post("/reset-password", adminResetLimiter,
  async (req, res, next) => {
    try {
      res.setHeader("Cache-Control", "no-store");

      const parsed = adminResetSchema.safeParse(req.body);

      if (!parsed.success) {
        res.status(400).json({
          success: false,
          message: "Enter a valid OTP and password of at least 12 characters."
        });
        return;
      }

      const { email, otp, password } = parsed.data;

      const result = await prisma.$transaction(async tx => {

        const admin = await tx.platformAdmin.findFirst({
          where: {
            email,
            isActive: true,
            role: "SUPER_ADMIN"
          }
        });

        if (!admin) return false;

        const record = await tx.platformAdminPasswordReset.findFirst({
          where: {
            adminId: admin.id,
            usedAt: null,
            expiresAt: { gt: new Date() },
            attempts: { lt: 5 }
          },
          orderBy: { createdAt: "desc" }
        });

        if (!record) return false;

        const expected = Buffer.from(record.otpHash, "hex");
        const actual = Buffer.from(
          adminOtpHash(admin.id, otp), "hex"
        );

        const valid = expected.length === actual.length &&
          timingSafeEqual(expected, actual);

        if (!valid) {
          await tx.platformAdminPasswordReset.update({
            where: { id: record.id },
            data: { attempts: { increment: 1 } }
          });

          return false;
        }

        const passwordHash = await bcrypt.hash(password, 12);
        const now = new Date();

        const consumed = await tx.platformAdminPasswordReset.updateMany({
          where: {
            id: record.id,
            usedAt: null,
            attempts: { lt: 5 },
            expiresAt: { gt: now }
          },
          data: { usedAt: now }
        });

        if (consumed.count !== 1) return false;

        await tx.platformAdmin.update({
          where: { id: admin.id },
          data: { passwordHash }
        });

        await tx.platformAdminPasswordReset.updateMany({
          where: {
            adminId: admin.id,
            usedAt: null
          },
          data: { usedAt: now }
        });

        await tx.platformAdminSession.updateMany({
          where: {
            adminId: admin.id,
            revokedAt: null
          },
          data: { revokedAt: now }
        });

        await tx.platformAuditLog.create({
          data: {
            adminId: admin.id,
            action: "PLATFORM_PASSWORD_RESET",
            entityType: "PlatformAdmin",
            entityId: admin.id
          }
        });

        return true;

      }, {
        isolationLevel: "Serializable",
        timeout: 15000
      });

      if (!result) {
        res.status(400).json({
          success: false,
          message: "Invalid or expired OTP. Request a new code if needed."
        });
        return;
      }

      res.json({
        success: true,
        message: "Password reset successfully. Sign in again."
      });

    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "P2034"
      ) {
        res.status(409).json({
          success: false,
          message: "Concurrent request. Please retry."
        });
        return;
      }

      next(error);
    }
  }
);

export default router;
