import {
  getBusinessDate,
  getBusinessDayStart,
  addBusinessDays,
  validateTimezone
} from "../lib/timezone.js";

import { Router } from "express";
import { z } from "zod";
import { Prisma } from "../generated/prisma/index.js";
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

const categories = [
  "RENT", "SALARY", "ELECTRICITY", "WATER",
  "INTERNET", "TRANSPORT", "MAINTENANCE",
  "MARKETING", "PACKAGING", "BANK_CHARGES",
  "OTHER",
] as const;

const dateSchema = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(value => {
    const date = new Date(value + "T00:00:00Z");
    return Number.isFinite(date.getTime()) &&
      date.toISOString().slice(0, 10) === value;
  }, "Invalid date");

const expenseSchema = z.object({
  title: z.string().trim().min(2).max(150),
  category: z.enum(categories),
  amount: z.string()
    .regex(/^\d{1,10}(\.\d{1,2})?$/)
    .refine(value => new Prisma.Decimal(value).gt(0)),
  paymentMethod: z.enum(["CASH", "UPI", "CARD"]),
  expenseDate: dateSchema,
  reference: z.string().trim().max(100).optional(),
  notes: z.string().trim().max(1000).optional(),
  requestId: z.string().uuid(),
});

async function getExpenseTimezone(storeId: string) {
  const settings = await prisma.storeSetting.findUniqueOrThrow({
    where: { storeId },
    select: { timezone: true }
  });

  return validateTimezone(settings.timezone);
}

function getRange(from: unknown, to: unknown, timezone: string) {
  const today = getBusinessDate(timezone);

  const parsed = z.object({
    from: dateSchema,
    to: dateSchema,
  }).safeParse({
    from: from ?? today.slice(0, 7) + "-01",
    to: to ?? today,
  });

  if (!parsed.success) return null;

  const start = getBusinessDayStart(parsed.data.from, timezone);
  const end = getBusinessDayStart(
    addBusinessDays(parsed.data.to, 1), timezone
  );

  if (end <= start || Date.parse(parsed.data.to) - Date.parse(parsed.data.from) >= 366 * 86400000) {
    return null;
  }

  return { gte: start, lt: end };
}

// EXPENSE HISTORY
router.get("/", async (req: AuthenticatedRequest, res) => {
  try {
    const timezone = await getExpenseTimezone(req.auth!.storeId);
    const range = getRange(req.query.from, req.query.to, timezone);

    if (!range) {
      return res.status(400).json({
        success: false,
        message: "Invalid date range",
      });
    }

    const where = {
      storeId: req.auth!.storeId,
      expenseDate: range,
      isVoided: false,
    };

    const [expenses, count] = await prisma.$transaction([
      prisma.expense.findMany({
        where,
        orderBy: [
          { expenseDate: "desc" },
          { id: "desc" },
        ],
        take: 500,
      }),
      prisma.expense.count({ where }),
    ], {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    });

    return res.json({
      success: true,
      data: expenses, timezone, businessDate: getBusinessDate(timezone),
      total: count,
      truncated: count > expenses.length,
    });
  } catch (error) {
    console.error("Expense list error", error);
    return res.status(500).json({
      success: false,
      message: "Unable to load expenses",
    });
  }
});

// EXPENSE SUMMARY
router.get("/summary", async (req: AuthenticatedRequest, res) => {
  try {
    const timezone = await getExpenseTimezone(req.auth!.storeId);
    const range = getRange(req.query.from, req.query.to, timezone);

    if (!range) {
      return res.status(400).json({
        success: false,
        message: "Invalid date range",
      });
    }

    const where = {
      storeId: req.auth!.storeId,
      expenseDate: range,
      isVoided: false,
    };

    const [summary, breakdown] = await prisma.$transaction([
      prisma.expense.aggregate({
        where,
        _sum: { amount: true },
        _count: { id: true },
      }),
      prisma.expense.groupBy({
        by: ["category"],
        where,
        _sum: { amount: true },
        _count: { id: true },
      }),
    ], {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    });

    return res.json({
      success: true,
      data: {
        timezone, businessDate: getBusinessDate(timezone), totalExpenses: summary._sum.amount ?? "0",
        expenseCount: summary._count.id,
        categories: breakdown.map(item => ({
          category: item.category,
          amount: item._sum.amount ?? "0",
          count: item._count.id,
        })),
      },
    });
  } catch (error) {
    console.error("Expense summary error", error);
    return res.status(500).json({
      success: false,
      message: "Unable to load expense summary",
    });
  }
});

// ADD EXPENSE
router.post("/", async (req: AuthenticatedRequest, res) => {
  const parsed = expenseSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid expense details",
    });
  }

  const input = parsed.data;
  const storeId = req.auth!.storeId;
  const userId = req.auth!.userId;
  const amount = new Prisma.Decimal(input.amount);
  let expenseDate: Date | undefined;

  try {
    const timezone = await getExpenseTimezone(storeId);
    expenseDate = getBusinessDayStart(input.expenseDate, timezone);
    if (!(expenseDate instanceof Date) ||
        !Number.isFinite(expenseDate.getTime())) {
      throw new Error("Invalid expense business date");
    }

    const expense = await prisma.expense.create({
      data: {
        storeId,
        userId,
        title: input.title,
        category: input.category,
        amount,
        paymentMethod: input.paymentMethod,
        expenseDate: expenseDate as Date,
        reference: input.reference ?? null,
        notes: input.notes ?? null,
        requestId: input.requestId,
      },
    });

    return res.status(201).json({
      success: true,
      data: expense,
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      const previous = await prisma.expense.findUnique({
        where: {
          storeId_requestId: {
            storeId,
            requestId: input.requestId,
          },
        },
      });

      if (
        previous &&
        previous.userId === userId &&
        previous.title === input.title &&
        previous.category === input.category &&
        previous.amount.equals(amount) &&
        previous.paymentMethod === input.paymentMethod &&
        expenseDate !== undefined && previous.expenseDate.getTime() === expenseDate.getTime() &&
        previous.reference === (input.reference ?? null) &&
        previous.notes === (input.notes ?? null)
      ) {
        return res.json({
          success: true,
          data: previous,
        });
      }

      return res.status(409).json({
        success: false,
        message: "Expense request ID already used",
      });
    }

    console.error("Expense creation error", error);
    return res.status(500).json({
      success: false,
      message: "Unable to save expense",
    });
  }
});

// VOID EXPENSE
router.patch("/:id/void", async (req: AuthenticatedRequest, res) => {
  const parsed = z.object({
    reason: z.string().trim().min(3).max(500),
  }).safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Enter a valid cancellation reason",
    });
  }

  try {
    const result = await prisma.expense.updateMany({
      where: {
        id: String(req.params.id),
        storeId: req.auth!.storeId,
        isVoided: false,
      },
      data: {
        isVoided: true,
        voidReason: parsed.data.reason,
        voidedAt: new Date(),
      },
    });

    if (result.count !== 1) {
      return res.status(404).json({
        success: false,
        message: "Expense not found or already cancelled",
      });
    }

    return res.json({
      success: true,
      message: "Expense cancelled successfully",
    });
  } catch (error) {
    console.error("Expense cancellation error", error);
    return res.status(500).json({
      success: false,
      message: "Unable to cancel expense",
    });
  }
});

export default router;
