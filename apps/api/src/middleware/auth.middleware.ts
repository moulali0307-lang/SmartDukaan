import { getMandatorySubscriptionAccess } from "../services/subscriptionGate.service.js";
import { getLaunchAccess } from "../services/launchAccess.service.js";
import { businessFeatureFor, hasBusinessPermission } from "../services/businessPermissions.service.js";
import { getEntitlements, featureFor } from "../services/planEntitlements.service.js";

import type { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { getSubscriptionAccess } from "../services/subscriptionAccess.service.js";
import { prisma } from "../lib/prisma.js";

export interface AuthenticatedRequest extends Request {
  auth?: {
    userId: string;
    storeId: string;
    role: "OWNER" | "MANAGER" | "CASHIER" | "STAFF";
  };
}

interface AccessTokenPayload {
  userId: string;
  storeId: string;
  role: "OWNER" | "MANAGER" | "CASHIER" | "STAFF";
}

function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error("JWT_SECRET must contain at least 32 characters");
  }

  return secret;
}

export async function authenticate(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const authorization = req.headers.authorization;

    if (!authorization?.startsWith("Bearer ")) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    const token = authorization.slice(7).trim();

    if (!token) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    const decoded = jwt.verify(token, getJwtSecret(), {
      algorithms: ["HS256"],
      issuer: "smart-dukaan-api",
      audience: "smart-dukaan-app",
    }) as AccessTokenPayload;

    if (
      !decoded.userId ||
      !decoded.storeId ||
      !["OWNER", "MANAGER", "CASHIER", "STAFF"].includes(decoded.role)
    ) {
      return res.status(401).json({
        success: false,
        message: "Invalid authentication token",
      });
    }

    const user = await prisma.user.findFirst({
      where: {
        id: decoded.userId,
        storeId: decoded.storeId,
        isActive: true,
        role: decoded.role,
        store: {
          status: "ACTIVE",
        },
      },
      select: {
        id: true,
        storeId: true,
        role: true,
        store: {
          select: {
            businessType: {
              select: {
                code: true,
                isActive: true,
              },
            },
          },
        },
      },
    });

    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Account is inactive or no longer available",
      });
    }

    req.auth = {
      userId: user.id,
      storeId: user.storeId,
      role: user.role,
    };

    const path = (req.originalUrl.split("?")[0] ?? "").toLowerCase().replace(/\/+$/, "");

    // Only the authenticated approval-status endpoint
    // is available while shop access is on hold.
    if (
      req.method === "GET" &&
      path === "/api/auth/launch-status"
    ) {
      return next();
    }

    try {
      const launchAccess = await getLaunchAccess(user.storeId);

      if (!launchAccess.allowed) {
        res.setHeader("Cache-Control", "no-store");

        return res.status(403).json({
          success: false,
          code: launchAccess.code,
          message: launchAccess.message
        });
      }
    } catch {
      return res.status(503).json({
        success: false,
        code: "LAUNCH_ACCESS_UNAVAILABLE",
        message: "Unable to verify shop access. Please try again."
      });
    }


    // Subscription management remains available
    // to authenticated customers who need to renew.

    const subscriptionSetupAllowed =
      (req.method === "GET" &&
        /^\/api\/subscriptions\/checkout\/(?:status|request)\/[a-z0-9_-]{8,100}$/.test(path)) ||
      (req.method === "GET" &&
        [
          "/api/auth/me",
          "/api/subscriptions/current",
          "/api/subscriptions/plans",
          "/api/subscriptions/payments",
          "/api/subscriptions/checkout/quote",
          "/api/subscription-access/current",
          "/api/auth/subscription-status"
        ].includes(path)) ||
      (req.method === "POST" &&
        [
          "/api/subscriptions/select",
          "/api/subscriptions/mock/activate",
          "/api/subscriptions/mock/cancel",
          "/api/subscriptions/checkout/order",
          "/api/subscriptions/checkout/verify",
          "/api/subscriptions/checkout/recovery"
        ].includes(path));

    if (!subscriptionSetupAllowed) {
      try {
        const access =
          await getMandatorySubscriptionAccess(user.storeId);

        if (!access.allowed) {
          res.setHeader("Cache-Control", "no-store");

          return res.status(403).json({
            success: false,
            code: access.code,
            message: access.message
          });
        }
      } catch {
        return res.status(503).json({
          success: false,
          code: "SUBSCRIPTION_CHECK_UNAVAILABLE",
          message: "Unable to verify subscription access."
        });
      }
    }

    if (
      req.method === "GET" &&
      path === "/api/auth/subscription-status"
    ) {
      try {
        const access = await getMandatorySubscriptionAccess(user.storeId);
        return res.json({ success: true, data: access });
      } catch {
        return res.status(503).json({
          success: false,
          message: "Unable to verify subscription status."
        });
      }
    }

    const industryFeature = businessFeatureFor(path);

    if (industryFeature) {
      const businessType = user.store.businessType;

      const allowed = hasBusinessPermission(
        businessType?.code,
        businessType?.isActive ?? true,
        industryFeature
      );

      if (!allowed) {
        return res.status(403).json({
          success: false,
          code: "BUSINESS_FEATURE_UNAVAILABLE",
          message: "This feature is unavailable for your business type.",
        });
      }
    }

    const feature = featureFor(path, req.method);
    if (feature && process.env.SUBSCRIPTION_FEATURE_ENFORCEMENT === "true") {
      try {
        const e = await getEntitlements(user.storeId);
        if (!e.eligible || e.features[feature] !== true) return res.status(403).json({ success: false, code: "PLAN_FEATURE_REQUIRED", message: "Your subscription does not include this feature." });
      } catch { return res.status(503).json({ success: false, message: "Plan check unavailable." }); }
    }
    const exempt = ["/api/auth", "/api/subscriptions", "/api/subscription-access"].some(p => path === p || path.startsWith(p + "/"));
    if (process.env.SUBSCRIPTION_STRICT_ACCESS === "true" && !exempt && !["GET", "HEAD", "OPTIONS"].includes(req.method)) {
      try {
        const access = await getSubscriptionAccess(user.storeId);
        if (!access.canWrite) return res.status(403).json({ success: false, code: "SUBSCRIPTION_READ_ONLY", message: "Subscription renewal required." });
      } catch {
        return res.status(503).json({ success: false, message: "Subscription check unavailable." });
      }
    }
    next();
  } catch {
    return res.status(401).json({
      success: false,
      message: "Invalid or expired authentication token",
    });
  }
}

export function authorize(...allowedRoles: AccessTokenPayload["role"][]) {
  return (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ) => {
    if (!req.auth) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    if (!allowedRoles.includes(req.auth.role)) {
      return res.status(403).json({
        success: false,
        message: "You do not have permission to access this resource",
      });
    }

    next();
  };
}
