import { z } from "zod";
import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import {
  authenticate,
  type AuthenticatedRequest,
} from "../middleware/auth.middleware.js";

const router = Router();

router.use(authenticate);

// CUSTOMER CREDIT SUMMARY
router.get("/summary", async (req: AuthenticatedRequest, res) => {
  try {
    if (!req.auth) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    const storeId = req.auth.storeId;

    const entries = await prisma.customerCreditEntry.groupBy({
      by: ["customerId", "type"],
      where: { storeId },
      _sum: { amount: true },
    });

    const customers = await prisma.customer.findMany({
      where: { storeId },
      select: {
        id: true,
        name: true,
        phone: true,
        isActive: true,
      },
    });

    const balances = customers.map((customer) => {
      const credit = entries.find(
        (e) => e.customerId === customer.id && e.type === "CREDIT"
      );

      const repayment = entries.find(
        (e) => e.customerId === customer.id && e.type === "REPAYMENT"
      );

      const totalCredit = Number(credit?._sum.amount ?? 0);
      const totalPaid = Number(repayment?._sum.amount ?? 0);

      return {
        ...customer,
        totalCredit,
        totalPaid,
        outstanding: Number((totalCredit - totalPaid).toFixed(2)),
      };
    });

    const outstandingCustomers = balances
      .filter((c) => c.outstanding > 0)
      .sort((a, b) => b.outstanding - a.outstanding);

    return res.json({
      success: true,
      data: {
        totalOutstanding: Number(
          outstandingCustomers
            .reduce((sum, c) => sum + c.outstanding, 0)
            .toFixed(2)
        ),
        totalCreditCustomers: outstandingCustomers.length,
        customers: outstandingCustomers,
      },
    });
  } catch (error) {
    console.error("Credit summary error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to load credit summary",
    });
  }
});

// CUSTOMER CREDIT HISTORY
router.get(
  "/customers/:id",
  async (req: AuthenticatedRequest, res) => {
    try {
      if (!req.auth) {
        return res.status(401).json({
          success: false,
          message: "Authentication required",
        });
      }

      const storeId = req.auth.storeId;
      const customerId = String(req.params.id);

      const customer = await prisma.customer.findFirst({
        where: { id: customerId, storeId },
      });

      if (!customer) {
        return res.status(404).json({
          success: false,
          message: "Customer not found",
        });
      }

      const where = { storeId, customerId };

      const entries = await prisma.customerCreditEntry.findMany({
        where,
        orderBy: { createdAt: "desc" },
        take: 100,
      });

      const totals = await prisma.customerCreditEntry.groupBy({
        by: ["type"],
        where,
        _sum: { amount: true },
      });

      const totalCredit = Number(
        totals.find((e) => e.type === "CREDIT")?._sum.amount ?? 0
      );

      const totalPaid = Number(
        totals.find((e) => e.type === "REPAYMENT")?._sum.amount ?? 0
      );

      return res.json({
        success: true,
        data: {
          customer,
          totalCredit,
          totalPaid,
          outstanding: Number((totalCredit - totalPaid).toFixed(2)),
          entries,
        },
      });
    } catch (error) {
      console.error("Credit history error:", error);
      return res.status(500).json({
        success: false,
        message: "Unable to load credit history",
      });
    }
  }
);


// RECORD CREDIT OR REPAYMENT
router.post("/entries", async (req: AuthenticatedRequest, res) => {
  try {
    if (!req.auth) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    if (!["OWNER", "MANAGER"].includes(req.auth.role)) {
      return res.status(403).json({
        success: false,
        message: "Permission denied",
      });
    }

    const { storeId, userId } = req.auth;

    const parsed = z.object({
      customerId: z.string().min(1),
      type: z.enum(["CREDIT", "REPAYMENT"]),
      amount: z.number().positive().max(9999999999.99)
        .refine(n => Math.abs(n * 100 - Math.round(n * 100)) < 0.001),
      paymentMethod: z.enum(["CASH", "UPI", "CARD"]).optional(),
      reference: z.string().uuid(),
      notes: z.string().trim().max(500).optional(),
      dueDate: z.string().datetime().optional(),
    }).safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid credit transaction",
      });
    }

    const input = parsed.data;

    if (input.type === "REPAYMENT" && !input.paymentMethod) {
      return res.status(400).json({
        success: false,
        message: "Select a payment method",
      });
    }

    const result = await prisma.$transaction(async (tx) => {

      const customer = await tx.customer.findFirst({
        where: {
          id: input.customerId,
          storeId,
        },
      });

      if (!customer) {
        throw new Error("CUSTOMER_NOT_FOUND");
      }

      const existing = await tx.customerCreditEntry.findFirst({
        where: {
          storeId,
          reference: input.reference,
        },
      });

      if (existing) {
        if (
          existing.customerId !== input.customerId ||
          existing.type !== input.type ||
          Number(existing.amount) !== input.amount ||
          existing.paymentMethod !== (input.paymentMethod ?? null) ||
          existing.notes !== (input.notes ?? null) ||
          (existing.dueDate?.toISOString() ?? null) !==
            (input.dueDate ? new Date(input.dueDate).toISOString() : null)
        ) {
          throw new Error("REFERENCE_CONFLICT");
        }

        return existing;
      }

      if (input.type === "CREDIT" && !customer.isActive) {
        throw new Error("CUSTOMER_INACTIVE");
      }

      const totals = await tx.customerCreditEntry.groupBy({
        by: ["type"],
        where: {
          storeId,
          customerId: input.customerId,
        },
        _sum: { amount: true },
      });

      const credit = Number(
        totals.find(e => e.type === "CREDIT")?._sum.amount ?? 0
      );

      const paid = Number(
        totals.find(e => e.type === "REPAYMENT")?._sum.amount ?? 0
      );

      const outstanding = Math.round((credit - paid) * 100);

      if (
        input.type === "REPAYMENT" &&
        Math.round(input.amount * 100) > outstanding
      ) {
        throw new Error("EXCESS_REPAYMENT");
      }

      return tx.customerCreditEntry.create({
        data: {
          storeId,
          userId,
          customerId: input.customerId,
          type: input.type,
          amount: input.amount,
          paymentMethod: input.paymentMethod ?? null,
          reference: input.reference,
          notes: input.notes ?? null,
          dueDate: input.dueDate
            ? new Date(input.dueDate)
            : null,
        },
      });

    }, {
      isolationLevel: "Serializable",
    });

    return res.json({
      success: true,
      message: "Credit transaction recorded",
      data: result,
    });

  } catch (error) {

    const message = error instanceof Error ? error.message : "";

    const messages: Record<string, string> = {
      CUSTOMER_NOT_FOUND: "Customer not found",
      CUSTOMER_INACTIVE: "Customer is inactive",
      EXCESS_REPAYMENT: "Payment exceeds outstanding balance",
      REFERENCE_CONFLICT: "Transaction reference already used",
    };

    if (messages[message]) {
      return res.status(400).json({
        success: false,
        message: messages[message],
      });
    }

    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2034"
    ) {
      return res.status(409).json({
        success: false,
        message: "Concurrent transaction. Retry with the same reference.",
      });
    }

    if (
  typeof error === "object" &&
  error !== null &&
  "code" in error &&
  error.code === "P2002"
) {
  return res.status(409).json({
    success: false,
    message: "Transaction reference already exists. Retry with the same reference to verify the transaction.",
  });
}

console.error("Credit transaction error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to record credit transaction",
    });
  }
});

export default router;