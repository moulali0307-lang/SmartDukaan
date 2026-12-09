import type {
  Request,
  Response,
  NextFunction
} from "express";

import { createHash } from "node:crypto";
import { prisma } from "../lib/prisma.js";

export interface PlatformAuthenticatedRequest extends Request {
  platformAuth?: {
    adminId: string;
    sessionId: string;
    role: "SUPER_ADMIN" | "SUPPORT";
  };
}

export function hashPlatformToken(token: string): string {
  return createHash("sha256")
    .update(token)
    .digest("hex");
}

export async function authenticatePlatform(
  req: PlatformAuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authorization = req.headers.authorization;

    const match = authorization?.match(
      /^Bearer ([a-f0-9]{64})$/
    );

    const token = match?.[1];

    if (!token) {
      res.status(401).json({
        success: false,
        message: "Platform authentication required"
      });
      return;
    }

    const session = await prisma.platformAdminSession.findUnique({
      where: {
        tokenHash: hashPlatformToken(token)
      },
      select: {
        id: true,
        adminId: true,
        expiresAt: true,
        revokedAt: true,
        admin: {
          select: {
            isActive: true,
            role: true
          }
        }
      }
    });

    if (
      !session ||
      session.revokedAt ||
      session.expiresAt <= new Date() ||
      !session.admin.isActive
    ) {
      res.status(401).json({
        success: false,
        message: "Invalid or expired platform session"
      });
      return;
    }

    req.platformAuth = {
      adminId: session.adminId,
      sessionId: session.id,
      role: session.admin.role
    };

    next();

  } catch (error) {
    next(error);
  }
}

export function requireSuperAdmin(
  req: PlatformAuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  if (!req.platformAuth) {
    res.status(401).json({
      success: false,
      message: "Platform authentication required"
    });
    return;
  }

  if (req.platformAuth.role !== "SUPER_ADMIN") {
    res.status(403).json({
      success: false,
      message: "Super Admin permission required"
    });
    return;
  }

  next();
}