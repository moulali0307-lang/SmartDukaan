import {
  approveProductRequest
} from "../services/product-request-approval.service.js";

import {
  rejectProductRequest
} from "../services/product-request-rejection.service.js";

import {
  productRequestIdSchema,
  approveProductRequestSchema,
  rejectProductRequestSchema
} from "../validators/product-request-review.validator.js";

import { Router } from "express";
import type { Response } from "express";

import {
  authenticate,
  authorize
} from "../middleware/auth.middleware.js";

import type {
  AuthenticatedRequest
} from "../middleware/auth.middleware.js";

import {
  createProductRequestSchema,
  productRequestListSchema
} from "../validators/product-request.validator.js";

import {
  createProductRequest,
  listProductRequests,
  ProductRequestError
} from "../services/product-request.service.js";

const router = Router();

router.use(authenticate);

router.use((_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});

function handleError(error: unknown, res: Response) {

  if (error instanceof ProductRequestError) {
    return res.status(error.status).json({
      success: false,
      message: error.message
    });
  }

  const code =
    typeof error === "object" &&
    error !== null &&
    "code" in error
      ? error.code
      : undefined;

  if (code === "P2002") {
    return res.status(409).json({
      success: false,
      message: "A pending request already exists for this barcode."
    });
  }

  if (code === "P2034") {
    return res.status(409).json({
      success: false,
      message: "Concurrent update detected. Please try again."
    });
  }

  console.error("Product request error:", error);

  return res.status(500).json({
    success: false,
    message: "Unable to process product registration request."
  });
}

// CREATE REQUEST
router.post(
  "/",
  authorize("OWNER", "MANAGER", "CASHIER"),
  async (req: AuthenticatedRequest, res: Response) => {

    if (!req.auth) {
      return res.status(401).json({
        success: false,
        message: "Authentication required"
      });
    }

    const parsed = createProductRequestSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid product request details."
      });
    }

    try {
      const request = await createProductRequest(
        req.auth.storeId,
        req.auth.userId,
        parsed.data
      );

      return res.status(201).json({
        success: true,
        message: "Registration request submitted.",
        data: request
      });

    } catch (error) {
      return handleError(error, res);
    }
  }
);

// CURRENT USER REQUESTS
router.get(
  "/mine",
  authorize("OWNER", "MANAGER", "CASHIER"),
  async (req: AuthenticatedRequest, res: Response) => {

    if (!req.auth) {
      return res.status(401).json({
        success: false,
        message: "Authentication required"
      });
    }

    const parsed = productRequestListSchema.safeParse(req.query);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid request filters."
      });
    }

    try {
      const result = await listProductRequests(
        req.auth.storeId,
        parsed.data,
        req.auth.userId
      );

      return res.json({
        success: true,
        data: result
      });

    } catch (error) {
      return handleError(error, res);
    }
  }
);

// OWNER: ALL STORE REQUESTS
router.get(
  "/",
  authorize("OWNER"),
  async (req: AuthenticatedRequest, res: Response) => {

    if (!req.auth) {
      return res.status(401).json({
        success: false,
        message: "Authentication required"
      });
    }

    const parsed = productRequestListSchema.safeParse(req.query);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid request filters."
      });
    }

    try {
      const result = await listProductRequests(
        req.auth.storeId,
        parsed.data
      );

      return res.json({
        success: true,
        data: result
      });

    } catch (error) {
      return handleError(error, res);
    }
  }
);


// OWNER: APPROVE PRODUCT REQUEST
router.post(
  "/:id/approve",
  authorize("OWNER"),
  async (req: AuthenticatedRequest, res: Response) => {

    if (!req.auth) {
      return res.status(401).json({
        success: false,
        message: "Authentication required"
      });
    }

    const requestId =
      productRequestIdSchema.safeParse(req.params.id);

    if (!requestId.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid registration request ID."
      });
    }

    const parsed =
      approveProductRequestSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid product approval details.",
        errors: parsed.error.issues.map(issue => ({
          field: issue.path.join("."),
          message: issue.message
        }))
      });
    }

    try {
      const result = await approveProductRequest(
        req.auth.storeId,
        req.auth.userId,
        requestId.data,
        parsed.data
      );

      return res.status(200).json({
        success: true,
        message:
          "Request approved and product registered successfully.",
        data: result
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
          message:
            "A product with this barcode or SKU already exists."
        });
      }

      return handleError(error, res);
    }
  }
);

// OWNER: REJECT PRODUCT REQUEST
router.post(
  "/:id/reject",
  authorize("OWNER"),
  async (req: AuthenticatedRequest, res: Response) => {

    if (!req.auth) {
      return res.status(401).json({
        success: false,
        message: "Authentication required"
      });
    }

    const requestId =
      productRequestIdSchema.safeParse(req.params.id);

    if (!requestId.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid registration request ID."
      });
    }

    const parsed =
      rejectProductRequestSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message:
          "Rejection reason must contain 3 to 500 characters."
      });
    }

    try {
      const result = await rejectProductRequest(
        req.auth.storeId,
        req.auth.userId,
        requestId.data,
        parsed.data
      );

      return res.status(200).json({
        success: true,
        message: "Product registration request rejected.",
        data: result
      });

    } catch (error) {
      return handleError(error, res);
    }
  }
);

export default router;
