import { getLaunchAccess } from "../services/launchAccess.service.js";
import type { Request, Response } from "express";
import {
  createRefreshSession,
  rotateRefreshSession,
  revokeRefreshSession,
} from "../services/refresh.service.js";

import { Router } from "express";
import { ZodError } from "zod";
import jwt from "jsonwebtoken";
import rateLimit from "express-rate-limit";

import {
  registerSchema,
  loginSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
} from "../validators/auth.validator.js";

import {
  registerStore,
  loginUser,
  requestPasswordReset,
  resetPassword,
} from "../services/auth.service.js";

import {
  authenticate,
  type AuthenticatedRequest,
} from "../middleware/auth.middleware.js";

import { prisma } from "../lib/prisma.js";

const router = Router();

const REFRESH_COOKIE = "sd_refresh";

const refreshCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "strict" as const,
  path: "/api/auth",
};

function trustedOrigin(req: Request): boolean {
  const origins = (
    process.env.WEB_ORIGIN || "http://localhost:5173"
  ).split(",").map((origin) => origin.trim());

  const origin = req.get("origin");

  return Boolean(origin && origins.includes(origin));
}

function readRefreshCookie(req: Request): string {
  const cookies = (req.headers.cookie || "").split(";");

  for (const cookie of cookies) {
    const value = cookie.trim();

    if (value.startsWith(`${REFRESH_COOKIE}=`)) {
      return value.slice(REFRESH_COOKIE.length + 1);
    }
  }

  return "";
}

async function issueRefreshCookie(
  res: Response,
  userId: string
) {
  const session = await createRefreshSession(userId);

  res.cookie(REFRESH_COOKIE, session.token, {
    ...refreshCookieOptions,
    expires: session.expiresAt,
  });

  res.setHeader("Cache-Control", "no-store");
}

const refreshLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: "draft-8",
  legacyHeaders: false,
});


const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many login attempts. Please try again after 15 minutes.",
  },
});

const forgotPasswordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 3,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many OTP requests. Please try again after 15 minutes.",
  },
});

const resetPasswordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many verification attempts. Please try again later.",
  },
});
// AVAILABLE BUSINESS TYPES
router.get("/business-types", async (_req, res) => {
  try {
    const businessTypes = await prisma.businessType.findMany({
      where: {
        isActive: true,
        registrationEnabled: true,
      },
      select: {
        id: true,
        code: true,
        name: true,
        description: true,
        icon: true,
      },
      orderBy: [
        { sortOrder: "asc" },
        { name: "asc" },
      ],
    });

    return res.status(200).json({
      success: true,
      data: businessTypes,
    });
  } catch (error) {
    console.error("Business types error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve business types",
    });
  }
});
// REGISTER SHOP AND OWNER
router.post("/register", async (req, res) => {
  try {
    const input = registerSchema.parse(req.body);

    const secret = process.env.JWT_SECRET;

    if (!secret || secret.length < 32) {
      return res.status(500).json({
        success: false,
        message: "Authentication service is not configured",
      });
    }

    const result = await registerStore(input);

    if (!result.owner) {
      console.error("Registration failed: owner account was not created");

      return res.status(500).json({
        success: false,
        message: "Unable to create owner account",
      });
    }

    const accessToken = jwt.sign(
      {
        userId: result.owner.id,
        storeId: result.store.id,
        role: "OWNER",
      },
      secret,
      {
        algorithm: "HS256",
        expiresIn: "15m",
        issuer: "smart-dukaan-api",
        audience: "smart-dukaan-app",
      }
    );

    if (trustedOrigin(req)) {
      await issueRefreshCookie(res, result.owner.id);
    }

    return res.status(201).json({
      success: true,
      message: "Store registered successfully",
      data: {
        ...result,
        accessToken,
        tokenType: "Bearer",
        expiresIn: 900,
      },
    });
  } catch (error) {
    if (error instanceof ZodError) {
      return res.status(400).json({
        success: false,
        message: "Validation failed",
        errors: error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        })),
      });
    }

    if (error instanceof Error) {
      if (
        error.message === "EMAIL_ALREADY_REGISTERED" ||
        error.message === "EMAIL_OR_STORE_ALREADY_EXISTS"
      ) {
        return res.status(409).json({
          success: false,
          message: "This email is already registered",
        });
      }
    }

    if (
      error instanceof Error &&
      ["COUNTRY_REGISTRATION_DISABLED", "GLOBAL_REGISTRATION_DISABLED"].includes(error.message)
    ) {
      return res.status(403).json({
        success: false,
        message: "New shop registration is currently unavailable."
      });
    }

    if (
      error instanceof Error &&
      error.message === "SUBSCRIPTION_PLAN_UNAVAILABLE"
    ) {
      return res.status(400).json({
        success: false,
        message: "Selected subscription plan is unavailable."
      });
    }

    if (
      error instanceof Error &&
      error.message === "INVALID_COUNTRY_PHONE"
    ) {
      return res.status(400).json({
        success: false,
        message: "Enter a valid phone number for your country."
      });
    }
      if (
      error instanceof Error &&
      error.message === "BUSINESS_TYPE_UNAVAILABLE"
    ) {
      return res.status(400).json({
        success: false,
        message: "Selected business type is currently unavailable.",
      });
    }
    console.error("Registration error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to register store",
    });
  }
});

// LOGIN
router.post("/login", loginLimiter, async (req, res) => {
  try {
    const input = loginSchema.parse(req.body);
    const result = await loginUser(input);

    if (trustedOrigin(req)) {
      await issueRefreshCookie(res, result.user.id);
    }

    return res.status(200).json({
      success: true,
      message: "Login successful",
      data: result,
    });
  } catch (error) {
    if (error instanceof ZodError) {
      return res.status(400).json({
        success: false,
        message: "Validation failed",
        errors: error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        })),
      });
    }

    if (error instanceof Error) {
      if (error.message === "INVALID_CREDENTIALS") {
        return res.status(401).json({
          success: false,
          message: "Invalid email or password",
        });
      }

      if (error.message === "JWT_SECRET_NOT_CONFIGURED") {
        return res.status(500).json({
          success: false,
          message: "Authentication service is not configured",
        });
      }
    }

    console.error("Login error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to login",
    });
  }
});

// REQUEST PASSWORD RESET OTP
router.post(
  "/forgot-password",
  forgotPasswordLimiter,
  async (req, res) => {
    try {
      const input = forgotPasswordSchema.parse(req.body);

      await requestPasswordReset(input);

      // Same response whether the account exists or not.
      return res.status(200).json({
        success: true,
        message:
          "If an account matches those details, a password reset code will be sent to its registered email.",
      });
    } catch (error) {
      if (error instanceof ZodError) {
        return res.status(400).json({
          success: false,
          message: "Validation failed",
          errors: error.issues.map((issue) => ({
            field: issue.path.join("."),
            message: issue.message,
          })),
        });
      }

      if (error instanceof Error) {
        if (error.message === "PASSWORD_RESET_EMAIL_FAILED") {
          return res.status(503).json({
            success: false,
            message: "Unable to send the reset email. Please try again later.",
          });
        }

        if (error.message === "OTP_HASH_SECRET_NOT_CONFIGURED") {
          console.error("OTP_HASH_SECRET is not configured");

          return res.status(500).json({
            success: false,
            message: "Password reset service is not configured",
          });
        }
      }

      console.error("Forgot password error:", error);

      return res.status(500).json({
        success: false,
        message: "Unable to process password reset request",
      });
    }
  }
);

// VERIFY OTP AND RESET PASSWORD
router.post(
  "/reset-password",
  resetPasswordLimiter,
  async (req, res) => {
    try {
      const input = resetPasswordSchema.parse(req.body);

      await resetPassword(input);

      return res.status(200).json({
        success: true,
        message: "Password reset successfully. Please login with your new password.",
      });
    } catch (error) {
      if (error instanceof ZodError) {
        return res.status(400).json({
          success: false,
          message: "Validation failed",
          errors: error.issues.map((issue) => ({
            field: issue.path.join("."),
            message: issue.message,
          })),
        });
      }

      if (error instanceof Error) {
        if (error.message === "OTP_ATTEMPTS_EXCEEDED") {
          return res.status(429).json({
            success: false,
            message: "Too many incorrect OTP attempts. Request a new code.",
          });
        }

        if (error.message === "INVALID_OR_EXPIRED_OTP") {
          return res.status(400).json({
            success: false,
            message: "Invalid or expired OTP. Please request a new code.",
          });
        }
      }

      console.error("Reset password error:", error);

      return res.status(500).json({
        success: false,
        message: "Unable to reset password",
      });
    }
  }
);

// CURRENT USER PROFILE
router.get(
  "/me",
  authenticate,
  async (req: AuthenticatedRequest, res) => {
    try {
      if (!req.auth) {
        return res.status(401).json({
          success: false,
          message: "Authentication required",
        });
      }

      const user = await prisma.user.findFirst({
        where: {
          id: req.auth.userId,
          storeId: req.auth.storeId,
          isActive: true,
          store: {
            status: "ACTIVE",
          },
        },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          store: {
            select: {
              id: true,
              name: true,
              slug: true,
              currency: true,
              country: true,
              address: true,
              phone: true,
              gstin: true,
              businessType: {
                select: {
                  id: true,
                  code: true,
                  name: true,
                },
              },
            },
          },
        },
      });

      if (!user) {
        return res.status(404).json({
          success: false,
          message: "User not found",
        });
      }

      return res.status(200).json({
        success: true,
        data: user,
      });
    } catch (error) {
      console.error("Profile error:", error);

      return res.status(500).json({
        success: false,
        message: "Unable to retrieve profile",
      });
    }
  }
);


router.post("/refresh", refreshLimiter, async (req, res) => {
  res.setHeader("Cache-Control", "no-store");

  if (!trustedOrigin(req)) {
    return res.status(403).json({
      success: false,
      message: "Untrusted request origin",
    });
  }

  try {
    const secret = process.env.JWT_SECRET;

    if (!secret || secret.length < 32) {
      return res.status(500).json({
        success: false,
        message: "Authentication service is not configured",
      });
    }

    const session = await rotateRefreshSession(
      readRefreshCookie(req)
    );

    if (!session) {
      return res.status(401).json({
        success: false,
        message: "Session expired. Please sign in again.",
      });
    }

    const accessToken = jwt.sign(
      {
        userId: session.userId,
        storeId: session.storeId,
        role: session.role,
      },
      secret,
      {
        algorithm: "HS256",
        expiresIn: "15m",
        issuer: "smart-dukaan-api",
        audience: "smart-dukaan-app",
      }
    );

    res.cookie(REFRESH_COOKIE, session.token, {
      ...refreshCookieOptions,
      expires: session.expiresAt,
    });

    return res.json({
      success: true,
      data: {
        accessToken,
        tokenType: "Bearer",
        expiresIn: 900,
      },
    });
  } catch {
    return res.status(500).json({
      success: false,
      message: "Unable to renew session",
    });
  }
});

router.post("/logout", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");

  if (!trustedOrigin(req)) {
    return res.status(403).json({
      success: false,
      message: "Untrusted request origin",
    });
  }

  try {
    await revokeRefreshSession(readRefreshCookie(req));

    res.clearCookie(
      REFRESH_COOKIE,
      refreshCookieOptions
    );

    return res.json({
      success: true,
      message: "Logged out successfully",
    });
  } catch {
    return res.status(500).json({
      success: false,
      message: "Unable to revoke session",
    });
  }
});


// CUSTOMER LAUNCH APPROVAL STATUS

router.get(
  "/launch-status",
  authenticate,
  async (req: AuthenticatedRequest, res) => {
    res.setHeader("Cache-Control", "no-store");

    if (!req.auth) {
      return res.status(401).json({
        success: false,
        message: "Authentication required."
      });
    }

    try {
      const access = await getLaunchAccess(req.auth.storeId);

      return res.json({
        success: true,
        data: access
      });
    } catch {
      return res.status(503).json({
        success: false,
        code: "LAUNCH_ACCESS_UNAVAILABLE",
        message: "Unable to verify approval status."
      });
    }
  }
);

router.get(
  "/subscription-status",
  authenticate,
  async (req: AuthenticatedRequest, res) => {
    try {
      if (!req.auth) {
        return res.status(401).json({
          success: false,
          message: "Authentication required."
        });
      }

      const { getMandatorySubscriptionAccess } =
        await import("../services/subscriptionGate.service.js");

      const data = await getMandatorySubscriptionAccess(
        req.auth.storeId
      );

      res.setHeader("Cache-Control", "no-store");

      return res.json({
        success: true,
        data
      });
    } catch {
      return res.status(503).json({
        success: false,
        message: "Unable to verify subscription status."
      });
    }
  }
);

export default router;
