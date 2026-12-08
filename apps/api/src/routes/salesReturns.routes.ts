import { confirmSalesRefund } from "../services/salesRefundConfirmation.service.js";
import { Router } from "express";
import type { Response } from "express";

import {
  authenticate,
} from "../middleware/auth.middleware.js";

import type {
  AuthenticatedRequest,
} from "../middleware/auth.middleware.js";

import {
  invoiceSearchSchema,
  returnPreviewSchema,
  createSaleReturnSchema,
  returnHistorySchema,
} from "../validators/salesReturns.validator.js";

import {
  searchReturnInvoices,
  getReturnInvoice,
} from "../services/salesReturns.service.js";

import {
  calculateReturnPreview,
  SalesReturnError,
} from "../services/salesReturnCalculation.service.js";

import {
  createSalesReturn,
} from "../services/salesReturnTransaction.service.js";

import {
  getSalesReturnHistory,
  getSalesReturnDetails,
} from "../services/salesReturnHistory.service.js";

import { prisma } from "../lib/prisma.js";

const router = Router();

router.use(authenticate);

router.use(async (req: AuthenticatedRequest, res, next) => {
  try {
    if (!req.auth) {
      return res.status(401).json({
        success: false,
        message: "Authentication required.",
      });
    }

    const user = await prisma.user.findFirst({
      where: {
        id: req.auth.userId,
        storeId: req.auth.storeId,
        isActive: true,
        role: {
          in: ["OWNER", "MANAGER"],
        },
        store: {
          status: "ACTIVE",
        },
      },
      select: {
        id: true,
      },
    });

    if (!user) {
      return res.status(403).json({
        success: false,
        message: "Sales return permission denied.",
      });
    }

    next();
  } catch (error) {
    handleError(res, error);
  }
});

function handleError(
  res: Response,
  error: unknown
) {
  if (error instanceof SalesReturnError) {
    return res.status(error.status).json({
      success: false,
      message: error.message,
    });
  }

  console.error("Sales return error:", error);

  return res.status(500).json({
    success: false,
    message: "Unable to process sales return.",
  });
}

// SEARCH ORIGINAL INVOICES
router.get(
  "/invoices",
  async (req: AuthenticatedRequest, res) => {
    try {
      const parsed =
        invoiceSearchSchema.safeParse(req.query);

      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          message: "Invalid invoice search.",
          errors: parsed.error.flatten(),
        });
      }

      const data = await searchReturnInvoices(
        req.auth!.storeId,
        parsed.data.q,
        parsed.data.limit
      );

      return res.json({
        success: true,
        data,
      });
    } catch (error) {
      return handleError(res, error);
    }
  }
);

// ORIGINAL INVOICE DETAILS
router.get(
  "/invoices/:id",
  async (req: AuthenticatedRequest, res) => {
    try {
      const data = await getReturnInvoice(
        req.auth!.storeId,
        String(req.params.id)
      );

      if (!data) {
        return res.status(404).json({
          success: false,
          message: "Invoice not found.",
        });
      }

      return res.json({
        success: true,
        data,
      });
    } catch (error) {
      return handleError(res, error);
    }
  }
);

// REFUND PREVIEW
router.post(
  "/preview",
  async (req: AuthenticatedRequest, res) => {
    try {
      const parsed =
        returnPreviewSchema.safeParse(req.body);

      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          message: "Invalid return details.",
          errors: parsed.error.flatten(),
        });
      }

      const data = await calculateReturnPreview(
        req.auth!.storeId,
        parsed.data
      );

      return res.json({
        success: true,
        data,
      });
    } catch (error) {
      return handleError(res, error);
    }
  }
);

// CREATE SALES RETURN
router.post(
  "/",
  async (req: AuthenticatedRequest, res) => {
    try {
      const parsed =
        createSaleReturnSchema.safeParse(req.body);

      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          message: "Invalid sales return request.",
          errors: parsed.error.flatten(),
        });
      }

      const data = await createSalesReturn(
        req.auth!.storeId,
        req.auth!.userId,
        parsed.data
      );

      return res.status(200).json({
        success: true,
        message: "Sales return recorded.",
        data,
      });
    } catch (error) {
      return handleError(res, error);
    }
  }
);

// RETURN HISTORY
router.get(
  "/history",
  async (req: AuthenticatedRequest, res) => {
    try {
      const parsed =
        returnHistorySchema.safeParse(req.query);

      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          message: "Invalid history filters.",
          errors: parsed.error.flatten(),
        });
      }

      const data = await getSalesReturnHistory(
        req.auth!.storeId,
        parsed.data.q ?? "",
        parsed.data.page,
        parsed.data.limit
      );

      return res.json({
        success: true,
        data,
      });
    } catch (error) {
      return handleError(res, error);
    }
  }
);

// RETURN RECEIPT DETAILS
router.get(
  "/:id",
  async (req: AuthenticatedRequest, res) => {
    try {
      const data = await getSalesReturnDetails(
        req.auth!.storeId,
        String(req.params.id)
      );

      if (!data) {
        return res.status(404).json({
          success: false,
          message: "Sales return not found.",
        });
      }

      return res.json({
        success: true,
        data,
      });
    } catch (error) {
      return handleError(res, error);
    }
  }
);


// CONFIRM EXTERNAL UPI OR CARD REFUND

router.post(
  "/refunds/:refundId/confirm",
  async (req: AuthenticatedRequest, res) => {
    try {

      if (!req.auth) {
        return res.status(401).json({
          success: false,
          message: "Authentication required.",
        });
      }

      const refundId = String(
        req.params.refundId ?? ""
      ).trim();

      const reference =
        typeof req.body?.reference === "string"
          ? req.body.reference.trim()
          : "";

      if (!refundId || refundId.length > 100) {
        return res.status(400).json({
          success: false,
          message: "Invalid refund ID.",
        });
      }

      if (
        reference.length < 3 ||
        reference.length > 150
      ) {
        return res.status(400).json({
          success: false,
          message: "Enter a valid payment reference.",
        });
      }

      const refund = await confirmSalesRefund(
        req.auth.storeId,
        req.auth.userId,
        refundId,
        reference
      );

      return res.json({
        success: true,
        message: "External refund confirmation recorded.",
        data: refund,
      });

    } catch (error) {
      return handleError(res, error);
    }
  }
);

export default router;