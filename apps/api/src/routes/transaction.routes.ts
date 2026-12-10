import {
  getBusinessDate,
  getBusinessDayStart,
  addBusinessDays,
  validateTimezone
} from "../lib/timezone.js";

import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import {
  authenticate,
  type AuthenticatedRequest,
} from "../middleware/auth.middleware.js";

const router = Router();

interface TransactionRow {
  id: string;
  type: string;
  direction: string;
  title: string;
  reference: string | null;
  paymentMethod: string;
  amount: string;
  transactionDate: Date;
}

router.get("/", authenticate, async (
  req: AuthenticatedRequest, res
) => {
  try {
    if (!req.auth || !["OWNER", "MANAGER"].includes(req.auth.role)) {
      return res.status(403).json({
        success: false,
        message: "Access denied",
      });
    }

    const storeId = req.auth.storeId;
    const storeCurrency = await prisma.store.findUniqueOrThrow({
      where: { id: storeId },
      select: { currency: true }
    });


    const settings = await prisma.storeSetting.findUniqueOrThrow({
      where: { storeId },
      select: { timezone: true }
    });

    const timezone = validateTimezone(settings.timezone);
    const today = getBusinessDate(timezone);

    const from = req.query.from ?? today.slice(0, 7) + "-01";
    const to = req.query.to ?? today;

    function validDate(value: unknown): value is string {
      if (
        typeof value !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(value)
      ) return false;

      const date = new Date(value + "T00:00:00Z");

      return Number.isFinite(date.getTime()) &&
        date.toISOString().slice(0, 10) === value;
    }

    if (!validDate(from) || !validDate(to)) {
      return res.status(400).json({
        success: false,
        message: "Invalid dates",
      });
    }

    const start = getBusinessDayStart(from, timezone);
    const end = getBusinessDayStart(
      addBusinessDays(to, 1), timezone
    );

    if (
      end <= start ||
      Date.parse(to) - Date.parse(from) >= 366 * 86400000
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid date range",
      });
    }

    const direction = req.query.direction ?? "ALL";
    const method = req.query.method ?? "ALL";

    if (
      typeof direction !== "string" ||
      !["ALL", "IN", "OUT"].includes(direction) ||
      typeof method !== "string" ||
      !["ALL", "CASH", "UPI", "CARD"].includes(method)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid transaction filters",
      });
    }

    const result = await prisma.$transaction(async tx => {

      const rows = await tx.$queryRaw<TransactionRow[]>`
        WITH transactions AS (

          SELECT
            'SALE-' || p."id" AS id,
            'SALE_COLLECTION' AS type,
            'IN' AS direction,
            'Sales collection' AS title,
            s."invoiceNumber" AS reference,
            p."method"::text AS method,
            p."amount" AS amount,
            p."createdAt" AS transaction_date

          FROM "Payment" p
          INNER JOIN "Sale" s
            ON s."id" = p."saleId"

          WHERE s."storeId" = ${storeId}
            AND s."status" = 'COMPLETED'
            AND p."createdAt" >= ${start}
            AND p."createdAt" < ${end}

          UNION ALL

          SELECT
            'PURCHASE-' || pp."id",
            'SUPPLIER_PAYMENT',
            'OUT',
            'Supplier payment - ' || sp."name",
            p."invoiceNumber",
            pp."method"::text,
            pp."amount",
            pp."createdAt"

          FROM "PurchasePayment" pp
          INNER JOIN "Purchase" p
            ON p."id" = pp."purchaseId"
          INNER JOIN "Supplier" sp
            ON sp."id" = p."supplierId"
            AND sp."storeId" = p."storeId"

          WHERE p."storeId" = ${storeId}
            AND p."status" = 'RECEIVED'
            AND pp."createdAt" >= ${start}
            AND pp."createdAt" < ${end}

          UNION ALL

          SELECT
            'CREDIT-' || e."id",
            'CUSTOMER_REPAYMENT',
            'IN',
            'Customer repayment - ' || c."name",
            e."reference"::text,
            COALESCE(e."paymentMethod"::text, 'UNKNOWN'),
            e."amount",
            e."createdAt"

          FROM "CustomerCreditEntry" e
          INNER JOIN "Customer" c
            ON c."id" = e."customerId"
            AND c."storeId" = e."storeId"

          WHERE e."storeId" = ${storeId}
            AND e."type" = 'REPAYMENT'
            AND e."createdAt" >= ${start}
            AND e."createdAt" < ${end}

          UNION ALL

          SELECT
            'EXPENSE-' || e."id",
            'OPERATING_EXPENSE',
            'OUT',
            e."title",
            e."reference",
            e."paymentMethod"::text,
            e."amount",
            e."expenseDate"

          FROM "Expense" e

          WHERE e."storeId" = ${storeId}
            AND e."isVoided" = false
            AND e."expenseDate" >= ${start}
            AND e."expenseDate" < ${end}
        )

        SELECT
          id,
          type,
          direction,
          title,
          reference,
          method AS "paymentMethod",
          ROUND(amount, 2)::text AS amount,
          transaction_date AS "transactionDate"

        FROM transactions

        WHERE
          (${direction} = 'ALL' OR direction = ${direction})
          AND (${method} = 'ALL' OR method = ${method})

        ORDER BY transaction_date DESC, id DESC
        LIMIT 10001
      `;

      if (rows.length > 10000) {
        return null;
      }

      function paise(value: string): bigint {
        const negative = value.startsWith("-");
        const [whole = "0", fraction = ""] =
          value.replace(/^-/, "").split(".");

        const amount = BigInt(whole) * 100n +
          BigInt(fraction.padEnd(2, "0").slice(0, 2));

        return negative ? -amount : amount;
      }

      function format(value: bigint): string {
        const negative = value < 0n;
        const absolute = negative ? -value : value;

        return (negative ? "-" : "") +
          (absolute / 100n).toString() + "." +
          (absolute % 100n).toString().padStart(2, "0");
      }

      let moneyIn = 0n;
      let moneyOut = 0n;

      const methods = new Map<string, {
        incoming: bigint;
        outgoing: bigint;
        count: number;
      }>();

      for (const row of rows) {
        const amount = paise(row.amount);

        const totals = methods.get(row.paymentMethod) ?? {
          incoming: 0n,
          outgoing: 0n,
          count: 0,
        };

        if (row.direction === "IN") {
          moneyIn += amount;
          totals.incoming += amount;
        } else {
          moneyOut += amount;
          totals.outgoing += amount;
        }

        totals.count++;
        methods.set(row.paymentMethod, totals);
      }

      return {
        period: { from, to },

        summary: {
          moneyIn: format(moneyIn),
          moneyOut: format(moneyOut),
          netCashFlow: format(moneyIn - moneyOut),
          totalTransactions: rows.length,
        },

        paymentBreakdown: [...methods.entries()].map(
          ([paymentMethod, totals]) => ({
            paymentMethod,
            moneyIn: format(totals.incoming),
            moneyOut: format(totals.outgoing),
            count: totals.count,
          })
        ),

        transactions: rows.slice(0, 500),
        truncated: rows.length > 500,

        currency: storeCurrency.currency,
        timezone,
        businessDate: today,

        warnings: [
          "Totals reflect the selected filters.",
          "Only recorded collections and payments are included.",
          "Net cash flow is not profit or bank balance.",
          "Opening balances and separate refunds are not included.",
        ],
      };

    }, {
      isolationLevel: "RepeatableRead",
    });

    if (!result) {
      return res.status(400).json({
        success: false,
        message: "Too many transactions. Select a shorter date range.",
      });
    }

    return res.json({
      success: true,
      data: result,
    });

  } catch (error) {
    console.error("Transactions report error", error);

    return res.status(500).json({
      success: false,
      message: "Unable to load transactions",
    });
  }
});

export default router;
