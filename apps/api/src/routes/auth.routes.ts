
import { Router } from "express";
import { ZodError } from "zod";
import jwt from "jsonwebtoken";

import {
  registerSchema,
  loginSchema,
} from "../validators/auth.validator.js";

import {
  registerStore,
  loginUser,
} from "../services/auth.service.js";

import {
  authenticate,
  type AuthenticatedRequest,
} from "../middleware/auth.middleware.js";

import { prisma } from "../lib/prisma.js";
import rateLimit from "express-rate-limit";

const router = Router();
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

// REGISTER SHOP AND OWNER
router.post("/register", async (req, res) => {
  try {
    const input = registerSchema.parse(req.body);

    // Validate JWT configuration BEFORE creating the shop.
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

export default router;
