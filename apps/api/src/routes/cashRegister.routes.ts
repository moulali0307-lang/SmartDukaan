import {
  getBusinessDate,
  getBusinessDayStart,
  addBusinessDays,
  validateTimezone
} from "../lib/timezone.js";

import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import {
  authenticate,
  type AuthenticatedRequest,
} from "../middleware/auth.middleware.js";

const router = Router();

router.use(authenticate);

router.use((req: AuthenticatedRequest, res, next) => {
  if (!req.auth || !["OWNER", "MANAGER"].includes(req.auth.role)) {
    return res.status(403).json({
      success: false,
      message: "Access denied",
    });
  }

  next();
});

async function getRegisterTimezone(
  storeId: string,
  client: CashTransactionClient = prisma
): Promise<string> {
  const settings = await client.storeSetting.findUniqueOrThrow({
    where: { storeId },
    select: { timezone: true }
  });

  return validateTimezone(settings.timezone);
}

const amountSchema = z.string()
  .regex(/^\d{1,10}(\.\d{1,2})?$/);

const openSchema = z.object({
  openingCash: amountSchema,
  notes: z.string().trim().max(500).optional(),
});

const movementSchema = z.object({
  type: z.enum(["CASH_IN", "CASH_OUT"]),
  amount: amountSchema.refine(value => Number(value) > 0),
  reason: z.string().trim().min(3).max(500),
  requestId: z.string().uuid(),
});

const registerInclude = {
  openedBy: {
    select: { id: true, name: true },
  },
  closedBy: {
    select: { id: true, name: true },
  },
  movements: {
    orderBy: { createdAt: "desc" as const },
    take: 500,
    include: {
      user: {
        select: { id: true, name: true },
      },
    },
  },
};

function errorCode(error: unknown) {
  return typeof error === "object" &&
    error !== null && "code" in error
      ? String(error.code)
      : "";
}

// TODAY'S CASH REGISTER

router.get("/today", async (
  req: AuthenticatedRequest, res
) => {
  try {
    const timezone = await getRegisterTimezone(req.auth!.storeId);
    const date = getBusinessDate(timezone);
    const register = await prisma.cashRegister.findUnique({
      where: {
        storeId_businessDate: {
          storeId: req.auth!.storeId,
          businessDate: date,
        },
      },
      include: registerInclude,
    });

    return res.json({
      success: true,
      data: register,
      businessDate: date,
      timezone,
    });

  } catch (error) {
    console.error("Cash register load error", error);

    return res.status(500).json({
      success: false,
      message: "Unable to load cash register",
    });
  }
});

// OPEN CASH REGISTER

router.post("/open", async (
  req: AuthenticatedRequest, res
) => {
  const parsed = openSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid opening cash or notes",
    });
  }

  try {
    const storeId = req.auth!.storeId;
    const userId = req.auth!.userId;
    const date = getBusinessDate(await getRegisterTimezone(storeId));

    const register = await prisma.$transaction(async tx => {

      const existing = await tx.cashRegister.findFirst({
        where: {
          storeId,
          OR: [
            { businessDate: date },
            { status: "OPEN" },
          ],
        },
      });

      if (existing) return null;

      return tx.cashRegister.create({
        data: {
          storeId,
          openedById: userId,
          businessDate: date,
          openingCash: parsed.data.openingCash,
          openingNotes: parsed.data.notes ?? null,
          status: "OPEN",
        },
        include: registerInclude,
      });

    }, {
      isolationLevel: "Serializable",
    });

    if (!register) {
      return res.status(409).json({
        success: false,
        message: "A register already exists today or a previous register is still open",
      });
    }

    return res.status(201).json({
      success: true,
      message: "Cash register opened",
      data: register,
    });

  } catch (error) {
    if (["P2002", "P2034"].includes(errorCode(error))) {
      return res.status(409).json({
        success: false,
        message: "Register changed concurrently. Refresh and retry.",
      });
    }

    console.error("Cash register open error", error);

    return res.status(500).json({
      success: false,
      message: "Unable to open cash register",
    });
  }
});

// CASH DEPOSIT OR WITHDRAWAL

router.post("/movement", async (
  req: AuthenticatedRequest, res
) => {
  const parsed = movementSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid cash movement details",
    });
  }

  try {
    const storeId = req.auth!.storeId;
    const userId = req.auth!.userId;
    const input = parsed.data;

    const result = await prisma.$transaction(async tx => {

      const date = getBusinessDate(await getRegisterTimezone(storeId, tx));

      const register = await tx.cashRegister.findUnique({
        where: {
          storeId_businessDate: {
            storeId,
            businessDate: date,
          },
        },
      });

      if (!register) {
        return { status: "NOT_FOUND" as const };
      }

      const existing =
        await tx.cashRegisterMovement.findUnique({
          where: {
            cashRegisterId_requestId: {
              cashRegisterId: register.id,
              requestId: input.requestId,
            },
          },
        });

      if (existing) {
        const matches =
          existing.userId === userId &&
          existing.type === input.type &&
          existing.amount.equals(input.amount) &&
          existing.reason === input.reason;

        if (!matches) {
          return { status: "CONFLICT" as const };
        }

        return {
          status: "SUCCESS" as const,
          movement: existing,
        };
      }

      if (register.status !== "OPEN") {
        return { status: "CLOSED" as const };
      }

      const locked = await tx.cashRegister.updateMany({
        where: {
          id: register.id,
          storeId,
          status: "OPEN",
        },
        data: {
          updatedAt: new Date(),
        },
      });

      if (locked.count !== 1) {
        return { status: "CLOSED" as const };
      }

      const movement =
        await tx.cashRegisterMovement.create({
          data: {
            cashRegisterId: register.id,
            userId,
            type: input.type,
            amount: input.amount,
            reason: input.reason,
            requestId: input.requestId,
          },
        });

      return {
        status: "SUCCESS" as const,
        movement,
      };

    }, {
      isolationLevel: "Serializable",
    });

    if (result.status === "NOT_FOUND") {
      return res.status(404).json({
        success: false,
        message: "Open today's cash register first",
      });
    }

    if (result.status === "CLOSED") {
      return res.status(409).json({
        success: false,
        message: "Cash register is closed",
      });
    }

    if (result.status === "CONFLICT") {
      return res.status(409).json({
        success: false,
        message: "Request ID already used for different details",
      });
    }

    return res.json({
      success: true,
      message: "Cash movement recorded",
      data: result.movement,
    });

  } catch (error) {
    if (["P2002", "P2034"].includes(errorCode(error))) {
      return res.status(409).json({
        success: false,
        message: "Concurrent update. Retry with the same request ID.",
      });
    }

    console.error("Cash movement error", error);

    return res.status(500).json({
      success: false,
      message: "Unable to record cash movement",
    });
  }
});

// CASH REGISTER HISTORY

router.get("/history", async (
  req: AuthenticatedRequest, res
) => {
  try {
    const records = await prisma.cashRegister.findMany({
      where: {
        storeId: req.auth!.storeId,
      },
      orderBy: {
        businessDate: "desc",
      },
      take: 101,
      include: {
        openedBy: {
          select: { name: true },
        },
        closedBy: {
          select: { name: true },
        },
      },
    });

    return res.json({
      success: true,
      data: records.slice(0, 100),
      truncated: records.length > 100,
    });

  } catch (error) {
    console.error("Cash register history error", error);

    return res.status(500).json({
      success: false,
      message: "Unable to load cash register history",
    });
  }
});


// CASH RECONCILIATION ENGINE

type CashTransactionClient = import("../generated/prisma/index.js").Prisma.TransactionClient;

interface CashTotals {
  cashSales: string;
  customerRepayments: string;
  supplierPayments: string;
  cashExpenses: string;
  cashRefunds: string;
  manualCashIn: string;
  manualCashOut: string;
}

export async function calculateCash(
  tx: CashTransactionClient,
  storeId: string,
  registerId: string,
  date: string,
  openingCash: string,
  cutoff: Date
) {
  const timezone = await getRegisterTimezone(storeId, tx);
  const start = getBusinessDayStart(date, timezone);
  const end = getBusinessDayStart(
    addBusinessDays(date, 1), timezone
  );

  const upper = cutoff < end ? cutoff : end;

  const rows = await tx.$queryRaw<CashTotals[]>`
    SELECT

      COALESCE((
        SELECT SUM(p."amount")
        FROM "Payment" p
        INNER JOIN "Sale" s
          ON s."id" = p."saleId"
        WHERE s."storeId" = ${storeId}
          AND s."status" = 'COMPLETED'
          AND p."method" = 'CASH'
          AND p."createdAt" >= ${start}
          AND p."createdAt" < ${upper}
      ), 0)::text AS "cashSales",

      COALESCE((
        SELECT SUM(e."amount")
        FROM "CustomerCreditEntry" e
        WHERE e."storeId" = ${storeId}
          AND e."type" = 'REPAYMENT'
          AND e."paymentMethod" = 'CASH'
          AND e."createdAt" >= ${start}
          AND e."createdAt" < ${upper}
      ), 0)::text AS "customerRepayments",

      COALESCE((
        SELECT SUM(pp."amount")
        FROM "PurchasePayment" pp
        INNER JOIN "Purchase" p
          ON p."id" = pp."purchaseId"
        WHERE p."storeId" = ${storeId}
          AND p."status" = 'RECEIVED'
          AND pp."method" = 'CASH'
          AND pp."createdAt" >= ${start}
          AND pp."createdAt" < ${upper}
      ), 0)::text AS "supplierPayments",

      COALESCE((
        SELECT SUM(e."amount")
        FROM "Expense" e
        WHERE e."storeId" = ${storeId}
          AND e."isVoided" = false
          AND e."paymentMethod" = 'CASH'
          AND e."expenseDate" >= ${start}
          AND e."expenseDate" < ${end}
          AND e."createdAt" < ${cutoff}
      ), 0)::text AS "cashExpenses",

      COALESCE((
        SELECT SUM(m."amount")
        FROM "CashRegisterMovement" m
        WHERE m."cashRegisterId" = ${registerId}
          AND m."type" = 'CASH_IN'
          AND m."createdAt" < ${cutoff}
      ), 0)::text AS "manualCashIn",

      COALESCE((
        SELECT SUM(m."amount")
        FROM "CashRegisterMovement" m
        WHERE m."cashRegisterId" = ${registerId}
          AND m."type" = 'CASH_OUT'
          AND m."createdAt" < ${cutoff}
      ), 0)::text AS "manualCashOut",

      COALESCE((
        SELECT SUM(r."amount")
        FROM "SaleRefund" r
        INNER JOIN "SaleReturn" sr
          ON sr."id" = r."saleReturnId"
        WHERE sr."storeId" = ${storeId}
          AND r."cashRegisterId" = ${registerId}
          AND r."method" = 'CASH'
          AND r."status" = 'COMPLETED'
          AND r."refundedAt" < ${cutoff}
      ), 0)::text AS "cashRefunds"
  `;

  const totals = rows[0];

  if (!totals) {
    throw new Error("Unable to calculate cash totals");
  }

  const collections =
    cashPaise(totals.cashSales) +
    cashPaise(totals.customerRepayments);

  const payments =
    cashPaise(totals.supplierPayments) +
    cashPaise(totals.cashExpenses) +
    cashPaise(totals.cashRefunds);

  const expected =
    cashPaise(openingCash) +
    collections -
    payments +
    cashPaise(totals.manualCashIn) -
    cashPaise(totals.manualCashOut);

  return {
    ...totals,
    openingCash,
    cashCollections: cashFormat(collections),
    cashPayments: cashFormat(payments),
    expectedCash: cashFormat(expected),
    calculatedAt: cutoff.toISOString(),
  };
}

function cashPaise(value: string): bigint {
  const negative = value.startsWith("-");

  const [whole = "0", fraction = ""] =
    value.replace(/^-/, "").split(".");

  const result =
    BigInt(whole) * 100n +
    BigInt(fraction.padEnd(2, "0").slice(0, 2));

  return negative ? -result : result;
}

function cashFormat(value: bigint): string {
  const negative = value < 0n;
  const absolute = negative ? -value : value;

  return (negative ? "-" : "") +
    (absolute / 100n).toString() + "." +
    (absolute % 100n).toString().padStart(2, "0");
}

// LIVE CASH BALANCE

router.get("/balance", async (
  req: AuthenticatedRequest, res
) => {
  try {
    const storeId = req.auth!.storeId;

    const result = await prisma.$transaction(async tx => {

      const register = await tx.cashRegister.findFirst({
        where: {
          storeId,
          status: "OPEN",
        },
        orderBy: { businessDate: "asc" },
      });

      if (!register) return null;

      const balance = await calculateCash(
        tx,
        storeId,
        register.id,
        register.businessDate,
        register.openingCash.toString(),
        new Date()
      );

      const timezone = await getRegisterTimezone(storeId, tx);

      const storeCurrency = await tx.store.findUniqueOrThrow({
        where: { id: storeId },
        select: { currency: true }
      });

      return {
        register,
        balance,
        currency: storeCurrency.currency,
        timezone,
        warnings: [
          "Opening cash must represent the start-of-day drawer balance.",
          "Only recorded cash transactions are included.",
          "Do not duplicate sales or expenses as manual movements.",
          "Late or modified transactions may require reconciliation.",
        ],
      };

    }, {
      isolationLevel: "RepeatableRead",
    });

    if (!result) {
      return res.status(404).json({
        success: false,
        message: "No open cash register",
      });
    }

    return res.json({
      success: true,
      data: result,
    });

  } catch (error) {
    console.error("Cash balance error", error);

    return res.status(500).json({
      success: false,
      message: "Unable to calculate cash balance",
    });
  }
});

// CLOSE CASH REGISTER

const closeSchema = z.object({
  registerId: z.string().min(1).max(100),
  actualCash: amountSchema,
  notes: z.string().trim().max(500).optional(),
});

router.post("/close", async (
  req: AuthenticatedRequest, res
) => {
  const parsed = closeSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid cash closing details",
    });
  }

  try {
    const storeId = req.auth!.storeId;
    const userId = req.auth!.userId;
    const input = parsed.data;

    const result = await prisma.$transaction(async tx => {

      const register = await tx.cashRegister.findFirst({
        where: {
          id: input.registerId,
          storeId,
        },
      });

      if (!register) {
        return { status: "NOT_FOUND" as const };
      }

      if (register.status === "CLOSED") {

        const sameClosing =
          register.closedById === userId &&
          register.actualCash?.equals(input.actualCash) &&
          register.closingNotes === (input.notes ?? null);

        if (sameClosing) {
          return {
            status: "SUCCESS" as const,
            register,
          };
        }

        return { status: "CLOSED" as const };
      }

      const cutoff = new Date();

      const locked = await tx.cashRegister.updateMany({
        where: {
          id: register.id,
          storeId,
          status: "OPEN",
        },
        data: {
          updatedAt: cutoff,
        },
      });

      if (locked.count !== 1) {
        return { status: "CLOSED" as const };
      }

      const balance = await calculateCash(
        tx,
        storeId,
        register.id,
        register.businessDate,
        register.openingCash.toString(),
        cutoff
      );

      const difference =
        cashPaise(input.actualCash) -
        cashPaise(balance.expectedCash);

      if (
        difference !== 0n &&
        (!input.notes || input.notes.length < 3)
      ) {
        return { status: "NOTES_REQUIRED" as const };
      }

      const closed = await tx.cashRegister.update({
        where: { id: register.id },
        data: {
          status: "CLOSED",
          closedById: userId,
          closedAt: cutoff,
          cashCollections: balance.cashCollections,
          cashPayments: balance.cashPayments,
          manualCashIn: balance.manualCashIn,
          manualCashOut: balance.manualCashOut,
          expectedCash: balance.expectedCash,
          actualCash: input.actualCash,
          difference: cashFormat(difference),
          closingNotes: input.notes ?? null,
        },
        include: registerInclude,
      });

      return {
        status: "SUCCESS" as const,
        register: closed,
      };

    }, {
      isolationLevel: "Serializable",
    });

    if (result.status === "NOT_FOUND") {
      return res.status(404).json({
        success: false,
        message: "Cash register not found",
      });
    }

    if (result.status === "CLOSED") {
      return res.status(409).json({
        success: false,
        message: "Cash register already closed",
      });
    }

    if (result.status === "NOTES_REQUIRED") {
      return res.status(400).json({
        success: false,
        message: "Explain the cash shortage or excess",
      });
    }

    return res.json({
      success: true,
      message: "Cash register closed successfully",
      data: result.register,
    });

  } catch (error) {

    if (errorCode(error) === "P2034") {
      return res.status(409).json({
        success: false,
        message: "Concurrent update. Refresh balance and retry.",
      });
    }

    console.error("Cash closing error", error);

    return res.status(500).json({
      success: false,
      message: "Unable to close cash register",
    });
  }
});

export default router;
