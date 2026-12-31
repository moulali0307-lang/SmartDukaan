import { Prisma } from "../generated/prisma/index.js";

// Recognize a credit on its own business date, preserving the original invoice count.
const salesEvents = Prisma.sql`(
  SELECT "id", "storeId", "createdAt", "totalAmount", "taxAmount", "discountAmount",
         "taxRate", "status", false AS reversal
  FROM "Sale"
  UNION ALL
  SELECT r."id", r."storeId", r."createdAt", -r."totalAmount", -r."taxAmount",
         -r."discountAmount", s."taxRate", s."status", true
  FROM "SaleReturn" r JOIN "Sale" s
    ON s.id = r."saleId" AND s."storeId" = r."storeId"
) events`;

// Only goods restored to inventory reverse their checkout cost.
const costEvents = Prisma.sql`(
  SELECT "saleId", "unitCost", quantity, false AS reversal FROM "SaleItem"
  UNION ALL
  SELECT ri."saleReturnId", i."unitCost", -ri.quantity, true
  FROM "SaleReturnItem" ri JOIN "SaleItem" i ON i.id = ri."saleItemId"
  JOIN "SaleReturn" r ON r.id = ri."saleReturnId" AND r."saleId" = i."saleId"
  WHERE ri.restocked
) i`;

const collectionEvents = Prisma.sql`(
  SELECT "saleId", "createdAt", method, amount, false AS reversal FROM "Payment"
  UNION ALL
  SELECT r."saleId", f."refundedAt", f.method, -f.amount, true
  FROM "SaleRefund" f JOIN "SaleReturn" r ON r.id = f."saleReturnId"
  JOIN "Sale" original ON original.id = r."saleId" AND original."storeId" = r."storeId"
  WHERE f.status = 'COMPLETED' AND f."refundedAt" IS NOT NULL
) p`;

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
  type AuthenticatedRequest
} from "../middleware/auth.middleware.js";

const router = Router();

router.get("/inventory", authenticate, async (
  req: AuthenticatedRequest, res
) => {
  try {

    if (!req.auth ||
        !["OWNER", "MANAGER"].includes(req.auth.role)) {
      return res.status(403).json({
        success: false,
        message: "Access denied"
      });
    }

    const storeId = req.auth.storeId;

    const result = await prisma.$transaction(async tx => {

      const summary = await tx.$queryRaw<{
        totalProducts: number;
        inStockProducts: number;
        lowStockProducts: number;
        outOfStockProducts: number;
        stockCostValue: string;
        stockSellingValue: string;
        potentialMargin: string;
      }[]>`

        SELECT
          COUNT(*)::int AS "totalProducts",

          COUNT(*) FILTER (
            WHERE "stock" > 0
          )::int AS "inStockProducts",

          COUNT(*) FILTER (
            WHERE "stock" > 0
              AND "stock" <= "minStock"
          )::int AS "lowStockProducts",

          COUNT(*) FILTER (
            WHERE "stock" <= 0
          )::int AS "outOfStockProducts",

          ROUND(COALESCE(SUM(
            "stock" * "purchasePrice"
          ), 0), 2)::text AS "stockCostValue",

          ROUND(COALESCE(SUM(
            "stock" * "sellingPrice"
          ), 0), 2)::text AS "stockSellingValue",

          ROUND(COALESCE(SUM(
            "stock" * ("sellingPrice" - "purchasePrice")
          ), 0), 2)::text AS "potentialMargin"

        FROM "Product"

        WHERE "storeId" = ${storeId}
          AND "isActive" = true
      `;

      const inventorySummary = summary[0];

      if (!inventorySummary) {
        throw new Error("Inventory summary unavailable");
      }

      const products = await tx.$queryRaw<{
        id: string;
        name: string;
        sku: string | null;
        unit: string;
        stock: string;
        minStock: string;
        purchasePrice: string;
        sellingPrice: string;
        stockValue: string;
        status: string;
      }[]>`

        SELECT
          "id",
          "name",
          "sku",
          "unit",
          "stock"::text AS stock,
          "minStock"::text AS "minStock",
          "purchasePrice"::text AS "purchasePrice",
          "sellingPrice"::text AS "sellingPrice",

          ROUND(
            "stock" * "purchasePrice", 2
          )::text AS "stockValue",

          CASE
            WHEN "stock" <= 0 THEN 'OUT_OF_STOCK'
            WHEN "stock" <= "minStock" THEN 'LOW_STOCK'
            ELSE 'IN_STOCK'
          END AS status

        FROM "Product"

        WHERE "storeId" = ${storeId}
          AND "isActive" = true

        ORDER BY
          CASE
            WHEN "stock" <= 0 THEN 0
            WHEN "stock" <= "minStock" THEN 1
            ELSE 2
          END,
          "name" ASC

        LIMIT 500
      `;

      return {
        summary: inventorySummary,
        products,
        returnedProducts: products.length,
        truncated:
          inventorySummary.totalProducts > products.length
      };

    }, {
      isolationLevel: "RepeatableRead"
    });

    return res.json({
      success: true,
      data: result
    });

  } catch (error) {

    console.error("Inventory report error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to load inventory report"
    });
  }
});


// SALES REPORT API

router.get("/sales", authenticate, async (
  req: AuthenticatedRequest, res
) => {
  try {

    if (!req.auth ||
        !["OWNER", "MANAGER"].includes(req.auth.role)) {
      return res.status(403).json({
        success: false,
        message: "Access denied"
      });
    }

    const storeId = req.auth.storeId;

    const settings = await prisma.storeSetting.findUniqueOrThrow({
      where: { storeId },
      select: { timezone: true }
    });

    const timezone = validateTimezone(settings.timezone);
    const today = getBusinessDate(timezone);

    const from = String(
      req.query.from || today.slice(0, 7) + "-01"
    );

    const to = String(req.query.to || today);

    function validDate(value: string) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return false;
      }

      const date = new Date(value + "T00:00:00Z");

      return Number.isFinite(date.getTime()) &&
        date.toISOString().slice(0, 10) === value;
    }

    if (!validDate(from) ||
        !validDate(to) ||
        from > to) {
      return res.status(400).json({
        success: false,
        message: "Invalid report date range"
      });
    }

    const start = getBusinessDayStart(from, timezone);

    const end = getBusinessDayStart(
      addBusinessDays(to, 1), timezone
    );

    if (Date.parse(to) - Date.parse(from) >= 366 * 86400000) {
      return res.status(400).json({
        success: false,
        message: "Maximum report period is 366 days"
      });
    }

    const result = await prisma.$transaction(async tx => {

      const summaries = await tx.$queryRaw<{
        totalSales: string;
        totalOrders: number;
        averageBill: string;
      }[]>`

        SELECT
          COALESCE(
            SUM("totalAmount"), 0
          )::text AS "totalSales",

          COUNT(*) FILTER (WHERE NOT reversal)::int AS "totalOrders",

          ROUND(COALESCE(
            SUM("totalAmount") / NULLIF(COUNT(*) FILTER (WHERE NOT reversal), 0), 0
          ), 2)::text AS "averageBill"

        FROM ${salesEvents}

        WHERE "storeId" = ${storeId} AND "status" = 'COMPLETED'
          AND "createdAt" >= ${start}
          AND "createdAt" < ${end}
      `;

      const summary = summaries[0];

      if (!summary) {
        throw new Error("Sales summary unavailable");
      }

      const dailySales = await tx.$queryRaw<{
        date: string;
        totalSales: string;
        totalOrders: number;
      }[]>`

        SELECT

          (
            (CASE WHEN pg_typeof("createdAt") = 'timestamp with time zone'::regtype THEN timezone(${timezone}::text, "createdAt"::timestamptz) ELSE timezone(${timezone}::text, timezone('UTC', "createdAt"::timestamp)) END)
          )::date::text AS date,

          COALESCE(
            SUM("totalAmount"), 0
          )::text AS "totalSales",

          COUNT(*) FILTER (WHERE NOT reversal)::int AS "totalOrders"

        FROM ${salesEvents}

        WHERE "storeId" = ${storeId} AND "status" = 'COMPLETED'
          AND "createdAt" >= ${start}
          AND "createdAt" < ${end}

        GROUP BY 1
        ORDER BY 1 ASC
      `;

      const monthlySales = await tx.$queryRaw<{
        month: string;
        totalSales: string;
        totalOrders: number;
      }[]>`

        SELECT

          TO_CHAR(
            (CASE WHEN pg_typeof("createdAt") = 'timestamp with time zone'::regtype THEN timezone(${timezone}::text, "createdAt"::timestamptz) ELSE timezone(${timezone}::text, timezone('UTC', "createdAt"::timestamp)) END),
            'YYYY-MM'
          ) AS month,

          COALESCE(
            SUM("totalAmount"), 0
          )::text AS "totalSales",

          COUNT(*) FILTER (WHERE NOT reversal)::int AS "totalOrders"

        FROM ${salesEvents}

        WHERE "storeId" = ${storeId} AND "status" = 'COMPLETED'
          AND "createdAt" >= ${start}
          AND "createdAt" < ${end}

        GROUP BY 1
        ORDER BY 1 ASC
      `;

      return {
        period: {
          from,
          to,
          timezone
        },
        summary,
        dailySales,
        monthlySales
      };

    }, {
      isolationLevel: "RepeatableRead"
    });

    return res.json({
      success: true,
      data: result
    });

  } catch (error) {

    console.error("Sales report error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to load sales report"
    });
  }
});


// PAYMENT REPORT API

router.get("/payments", authenticate, async (
  req: AuthenticatedRequest, res
) => {
  try {

    if (!req.auth ||
        !["OWNER", "MANAGER"].includes(req.auth.role)) {
      return res.status(403).json({
        success: false,
        message: "Access denied"
      });
    }

    const storeId = req.auth.storeId;

    const settings = await prisma.storeSetting.findUniqueOrThrow({
      where: { storeId },
      select: { timezone: true }
    });

    const timezone = validateTimezone(settings.timezone);
    const today = getBusinessDate(timezone);

    const from = String(
      req.query.from || today.slice(0, 7) + "-01"
    );

    const to = String(req.query.to || today);

    function validDate(value: string) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return false;
      }

      const date = new Date(value + "T00:00:00Z");

      return Number.isFinite(date.getTime()) &&
        date.toISOString().slice(0, 10) === value;
    }

    if (!validDate(from) ||
        !validDate(to) ||
        from > to) {
      return res.status(400).json({
        success: false,
        message: "Invalid date range"
      });
    }

    const start = getBusinessDayStart(from, timezone);

    const end = getBusinessDayStart(
      addBusinessDays(to, 1), timezone
    );

    if (Date.parse(to) - Date.parse(from) >= 366 * 86400000) {
      return res.status(400).json({
        success: false,
        message: "Maximum report period is 366 days"
      });
    }

    const result = await prisma.$transaction(async tx => {

      const summaries = await tx.$queryRaw<{
        totalCollections: string;
        totalSupplierPayments: string;
        netPaymentFlow: string;
        collectionCount: number;
        supplierPaymentCount: number;
      }[]>`

        WITH collections AS (

          SELECT
            COALESCE(SUM(p."amount"), 0) AS amount,
            COUNT(*) FILTER (WHERE NOT p.reversal)::int AS count

          FROM ${collectionEvents}

          INNER JOIN "Sale" s
            ON s."id" = p."saleId"

          WHERE s."storeId" = ${storeId}
            AND s."status" = 'COMPLETED'
            AND p."createdAt" >= ${start}
            AND p."createdAt" < ${end}
        ),

        outgoing AS (

          SELECT
            COALESCE(SUM(pp."amount"), 0) AS amount,
            COUNT(*)::int AS count

          FROM "PurchasePayment" pp

          INNER JOIN "Purchase" p
            ON p."id" = pp."purchaseId"

          WHERE p."storeId" = ${storeId}
            AND p."status" = 'RECEIVED'
            AND pp."createdAt" >= ${start}
            AND pp."createdAt" < ${end}
        )

        SELECT
          collections.amount::text AS "totalCollections",

          outgoing.amount::text AS "totalSupplierPayments",

          (
            collections.amount - outgoing.amount
          )::text AS "netPaymentFlow",

          collections.count AS "collectionCount",

          outgoing.count AS "supplierPaymentCount"

        FROM collections
        CROSS JOIN outgoing
      `;

      const summary = summaries[0];

      if (!summary) {
        throw new Error("Payment summary unavailable");
      }

      const paymentMethods = await tx.$queryRaw<{
        method: string;
        collections: string;
        supplierPayments: string;
        netFlow: string;
      }[]>`

        WITH entries AS (

          SELECT
            p."method"::text AS method,
            p."amount" AS received,
            0::numeric AS paid

          FROM ${collectionEvents}

          INNER JOIN "Sale" s
            ON s."id" = p."saleId"

          WHERE s."storeId" = ${storeId}
            AND s."status" = 'COMPLETED'
            AND p."createdAt" >= ${start}
            AND p."createdAt" < ${end}

          UNION ALL

          SELECT
            pp."method"::text AS method,
            0::numeric AS received,
            pp."amount" AS paid

          FROM "PurchasePayment" pp

          INNER JOIN "Purchase" p
            ON p."id" = pp."purchaseId"

          WHERE p."storeId" = ${storeId}
            AND p."status" = 'RECEIVED'
            AND pp."createdAt" >= ${start}
            AND pp."createdAt" < ${end}
        ),

        methods AS (
          SELECT unnest(
            ARRAY['CASH', 'UPI', 'CARD']::text[]
          ) AS method
        )

        SELECT
          m.method,

          COALESCE(
            SUM(e.received), 0
          )::text AS collections,

          COALESCE(
            SUM(e.paid), 0
          )::text AS "supplierPayments",

          COALESCE(
            SUM(e.received - e.paid), 0
          )::text AS "netFlow"

        FROM methods m

        LEFT JOIN entries e
          ON e.method = m.method

        GROUP BY m.method
        ORDER BY m.method
      `;

      const merchantLedger = await tx.payment.findMany({
        where: { sale: { storeId, status: "COMPLETED" }, createdAt: { gte: start, lt: end } },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 1000,
        select: {
          transactionReference: true, method: true, amount: true, confirmationStatus: true,
          settlementStatus: true, confirmationMode: true, merchantDestination: true,
          providerReference: true, settlementReference: true, settlementMode: true, settledAt: true, createdAt: true,
          sale: { select: { invoiceNumber: true, currency: true } }
        }
      });

      const paymentStateSummary = await tx.payment.groupBy({
        by: ["confirmationStatus", "settlementStatus"],
        where: { sale: { storeId, status: "COMPLETED" }, createdAt: { gte: start, lt: end } },
        _count: { _all: true }, _sum: { amount: true }
      });
      const paymentAuditEvents = await tx.merchantPaymentAudit.findMany({
        where: { storeId, createdAt: { gte: start, lt: end } },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 1000,
        select: { action: true, details: true, createdAt: true, user: { select: { name: true } } }
      });

      const dailyPayments = await tx.$queryRaw<{
        date: string;
        collections: string;
        supplierPayments: string;
        netFlow: string;
      }[]>`

        WITH entries AS (

          SELECT
            (
              (CASE WHEN pg_typeof(p."createdAt") = 'timestamp with time zone'::regtype THEN timezone(${timezone}::text, p."createdAt"::timestamptz) ELSE timezone(${timezone}::text, timezone('UTC', p."createdAt"::timestamp)) END)
            )::date AS day,

            p."amount" AS received,
            0::numeric AS paid

          FROM ${collectionEvents}

          INNER JOIN "Sale" s
            ON s."id" = p."saleId"

          WHERE s."storeId" = ${storeId}
            AND s."status" = 'COMPLETED'
            AND p."createdAt" >= ${start}
            AND p."createdAt" < ${end}

          UNION ALL

          SELECT
            (
              (CASE WHEN pg_typeof(pp."createdAt") = 'timestamp with time zone'::regtype THEN timezone(${timezone}::text, pp."createdAt"::timestamptz) ELSE timezone(${timezone}::text, timezone('UTC', pp."createdAt"::timestamp)) END)
            )::date AS day,

            0::numeric AS received,
            pp."amount" AS paid

          FROM "PurchasePayment" pp

          INNER JOIN "Purchase" p
            ON p."id" = pp."purchaseId"

          WHERE p."storeId" = ${storeId}
            AND p."status" = 'RECEIVED'
            AND pp."createdAt" >= ${start}
            AND pp."createdAt" < ${end}
        )

        SELECT
          day::text AS date,

          SUM(received)::text AS collections,

          SUM(paid)::text AS "supplierPayments",

          SUM(received - paid)::text AS "netFlow"

        FROM entries

        GROUP BY day
        ORDER BY day ASC
      `;

      return {
        period: {
          from,
          to,
          timezone
        },
        summary,
        paymentMethods,
        merchantLedger,
        paymentStateSummary,
        paymentAuditEvents,
        dailyPayments,
        scope: {
          includesSalePayments: true,
          includesSupplierPayments: true,
          includesUdhaarRepayments: false,
          includesOperatingExpenses: false
        }
      };

    }, {
      isolationLevel: "RepeatableRead"
    });

    return res.json({
      success: true,
      data: result
    });

  } catch (error) {

    console.error("Payment report error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to load payment report"
    });
  }
});


// GST AND TAX REPORT API

router.get("/gst", authenticate, async (
  req: AuthenticatedRequest, res
) => {
  try {

    if (!req.auth ||
        !["OWNER", "MANAGER"].includes(req.auth.role)) {
      return res.status(403).json({
        success: false,
        message: "Access denied"
      });
    }

    const storeId = req.auth.storeId;

    const settings = await prisma.storeSetting.findUniqueOrThrow({
      where: { storeId },
      select: { timezone: true }
    });

    const timezone = validateTimezone(settings.timezone);
    const today = getBusinessDate(timezone);

    const from = String(
      req.query.from || today.slice(0, 7) + "-01"
    );

    const to = String(req.query.to || today);

    function validDate(value: string) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return false;
      }

      const date = new Date(value + "T00:00:00Z");

      return Number.isFinite(date.getTime()) &&
        date.toISOString().slice(0, 10) === value;
    }

    if (!validDate(from) ||
        !validDate(to) ||
        from > to) {
      return res.status(400).json({
        success: false,
        message: "Invalid report date range"
      });
    }

    const start = getBusinessDayStart(from, timezone);
    const end = getBusinessDayStart(
      addBusinessDays(to, 1), timezone
    );

    if (Date.parse(to) - Date.parse(from) >= 366 * 86400000) {
      return res.status(400).json({
        success: false,
        message: "Maximum report period is 366 days"
      });
    }

    const result = await prisma.$transaction(async tx => {

      const summaries = await tx.$queryRaw<{
        salesBeforeTax: string;
        salesTax: string;
        salesDiscount: string;
        totalSales: string;
        purchasesBeforeTax: string;
        purchaseTax: string;
        purchaseDiscount: string;
        totalPurchases: string;
        estimatedTaxDifference: string;
        salesInvoices: number;
        purchaseInvoices: number;
      }[]>`

        WITH sales AS (

          SELECT

            COALESCE(
              SUM("totalAmount" - "taxAmount"), 0
            ) AS taxable,

            COALESCE(SUM("taxAmount"), 0) AS tax,

            COALESCE(
              SUM("discountAmount"), 0
            ) AS discount,

            COALESCE(SUM("totalAmount"), 0) AS total,

            COUNT(*) FILTER (WHERE NOT reversal)::int AS invoices

          FROM ${salesEvents}

          WHERE "storeId" = ${storeId}
            AND "status" = 'COMPLETED'
            AND "createdAt" >= ${start}
            AND "createdAt" < ${end}
        ),

        purchases AS (

          SELECT

            COALESCE(
              SUM("totalAmount" - "taxAmount"), 0
            ) AS taxable,

            COALESCE(SUM("taxAmount"), 0) AS tax,

            COALESCE(
              SUM("discountAmount"), 0
            ) AS discount,

            COALESCE(SUM("totalAmount"), 0) AS total,

            COUNT(*)::int AS invoices

          FROM "Purchase"

          WHERE "storeId" = ${storeId}
            AND "status" = 'RECEIVED'
            AND "purchaseDate" >= ${start}
            AND "purchaseDate" < ${end}
        )

        SELECT

          sales.taxable::text AS "salesBeforeTax",

          sales.tax::text AS "salesTax",

          sales.discount::text AS "salesDiscount",

          sales.total::text AS "totalSales",

          purchases.taxable::text
            AS "purchasesBeforeTax",

          purchases.tax::text AS "purchaseTax",

          purchases.discount::text
            AS "purchaseDiscount",

          purchases.total::text AS "totalPurchases",

          (
            sales.tax - purchases.tax
          )::text AS "estimatedTaxDifference",

          sales.invoices AS "salesInvoices",

          purchases.invoices AS "purchaseInvoices"

        FROM sales
        CROSS JOIN purchases
      `;

      const summary = summaries[0];

      if (!summary) {
        throw new Error("Tax summary unavailable");
      }

      const salesTaxBreakdown = await tx.$queryRaw<{
        taxRate: string;
        invoiceCount: number;
        amountBeforeTax: string;
        taxAmount: string;
        totalAmount: string;
      }[]>`

        SELECT

          "taxRate"::text AS "taxRate",

          COUNT(*) FILTER (WHERE NOT reversal)::int AS "invoiceCount",

          COALESCE(
            SUM("totalAmount" - "taxAmount"), 0
          )::text AS "amountBeforeTax",

          COALESCE(
            SUM("taxAmount"), 0
          )::text AS "taxAmount",

          COALESCE(
            SUM("totalAmount"), 0
          )::text AS "totalAmount"

        FROM ${salesEvents}

        WHERE "storeId" = ${storeId}
          AND "status" = 'COMPLETED'
          AND "createdAt" >= ${start}
          AND "createdAt" < ${end}

        GROUP BY "taxRate"
        ORDER BY "taxRate"
      `;

      const purchaseTaxBreakdown = await tx.$queryRaw<{
        taxRate: string;
        itemCount: number;
        taxAmount: string;
      }[]>`

        SELECT

          pi."taxRate"::text AS "taxRate",

          COUNT(*)::int AS "itemCount",

          COALESCE(
            SUM(pi."taxAmount"), 0
          )::text AS "taxAmount"

        FROM "PurchaseItem" pi

        INNER JOIN "Purchase" p
          ON p."id" = pi."purchaseId"

        WHERE p."storeId" = ${storeId}
          AND p."status" = 'RECEIVED'
          AND p."purchaseDate" >= ${start}
          AND p."purchaseDate" < ${end}

        GROUP BY pi."taxRate"
        ORDER BY pi."taxRate"
      `;

      return {
        period: {
          from,
          to,
          timezone
        },
        summary,
        salesTaxBreakdown,
        purchaseTaxBreakdown,
        filingReady: false,
        note: "Recorded tax summary only. Input tax credit eligibility and statutory GST liability require separate verification."
      };

    }, {
      isolationLevel: "RepeatableRead"
    });

    return res.json({
      success: true,
      data: result
    });

  } catch (error) {

    console.error("GST report error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to load GST report"
    });
  }
});


// PROFIT AND LOSS REPORT
router.get("/profit-loss", authenticate, async (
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
        message: "Invalid report dates",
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
        message: "Invalid report date range",
      });
    }

    const result = await prisma.$transaction(async tx => {

      const rows = await tx.$queryRaw<Array<{
        netSales: string;
        totalTax: string;
        totalDiscount: string;
        totalOrders: number;
        knownCostOfGoods: string;
        missingCostItems: number;
        operatingExpenses: string;
        expenseCount: number;
        grossProfit: string | null;
        netProfit: string | null;
        grossMargin: string | null;
        netMargin: string | null;
      }>>`
        WITH selected_sales AS (
          SELECT *
          FROM ${salesEvents}
          WHERE "storeId" = ${storeId}
            AND "status" = 'COMPLETED'
            AND "createdAt" >= ${start}
            AND "createdAt" < ${end}
        ),
        revenue AS (
          SELECT
            COALESCE(SUM("totalAmount" - "taxAmount"), 0)
              AS net_sales,
            COALESCE(SUM("taxAmount"), 0) AS total_tax,
            COALESCE(SUM("discountAmount"), 0) AS total_discount,
            COUNT(*) FILTER (WHERE NOT reversal)::int AS orders
          FROM selected_sales
        ),
        costs AS (
          SELECT
            COALESCE(SUM(
              CASE WHEN i."unitCost" > 0
              THEN i."unitCost" * i."quantity"
              ELSE 0 END
            ), 0) AS known_cost,
            COUNT(*) FILTER (
              WHERE i."unitCost" IS NULL OR i."unitCost" <= 0
            )::int AS missing_cost
          FROM ${costEvents}
          INNER JOIN selected_sales s
            ON s."id" = i."saleId" AND s.reversal = i.reversal
        ),
        expenses AS (
          SELECT
            COALESCE(SUM("amount"), 0) AS total_expenses,
            COUNT(*)::int AS expense_count
          FROM "Expense"
          WHERE "storeId" = ${storeId}
            AND "isVoided" = false
            AND "expenseDate" >= ${start}
            AND "expenseDate" < ${end}
        )
        SELECT
          ROUND(r.net_sales, 2)::text AS "netSales",
          ROUND(r.total_tax, 2)::text AS "totalTax",
          ROUND(r.total_discount, 2)::text AS "totalDiscount",
          r.orders AS "totalOrders",
          ROUND(c.known_cost, 2)::text AS "knownCostOfGoods",
          c.missing_cost AS "missingCostItems",
          ROUND(e.total_expenses, 2)::text AS "operatingExpenses",
          e.expense_count AS "expenseCount",

          CASE WHEN c.missing_cost = 0 THEN
            ROUND(r.net_sales - c.known_cost, 2)::text
          ELSE NULL END AS "grossProfit",

          CASE WHEN c.missing_cost = 0 THEN
            ROUND(
              r.net_sales - c.known_cost - e.total_expenses, 2
            )::text
          ELSE NULL END AS "netProfit",

          CASE WHEN c.missing_cost = 0 AND r.net_sales > 0 THEN
            ROUND(
              (r.net_sales - c.known_cost) * 100 / r.net_sales, 2
            )::text
          ELSE NULL END AS "grossMargin",

          CASE WHEN c.missing_cost = 0 AND r.net_sales > 0 THEN
            ROUND(
              (r.net_sales - c.known_cost - e.total_expenses)
              * 100 / r.net_sales, 2
            )::text
          ELSE NULL END AS "netMargin"

        FROM revenue r
        CROSS JOIN costs c
        CROSS JOIN expenses e
      `;

      const summary = rows[0];

      if (!summary) {
        throw new Error("Profit report unavailable");
      }

      const categories = await tx.expense.groupBy({
        by: ["category"],
        where: {
          storeId,
          isVoided: false,
          expenseDate: {
            gte: start,
            lt: end,
          },
        },
        _sum: { amount: true },
        _count: { id: true },
      });

      return {
        period: { from, to, timezone },
        summary,
        expenseBreakdown: categories.map(item => ({
          category: item.category,
          amount: item._sum.amount?.toFixed(2) ?? "0.00",
          count: item._count.id,
        })),
        costDataComplete: summary.missingCostItems === 0,
        accountingBasis: "RECORDED_OPERATING_PROFIT",
        warnings: [
          ...(summary.missingCostItems > 0
            ? ["Some sale items have missing or zero historical costs. Profit is unavailable."]
            : []),
          "Profit includes recorded operating expenses only.",
          "Product costs use historical checkout cost snapshots.",
          "This is not a statutory financial statement.",
        ],
      };

    }, {
      isolationLevel: "RepeatableRead",
    });

    return res.json({
      success: true,
      data: result,
    });

  } catch (error) {
    console.error("Profit and loss report error", error);

    return res.status(500).json({
      success: false,
      message: "Unable to calculate profit and loss",
    });
  }
});


// MONTHLY PROFIT AND EXPENSE TRENDS
router.get("/monthly-trends", authenticate, async (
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

    const rawMonths = req.query.months ?? "6";

    if (
      typeof rawMonths !== "string" ||
      !/^\d{1,2}$/.test(rawMonths)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid month count",
      });
    }

    const months = Number(rawMonths);

    if (!Number.isInteger(months) || months < 1 || months > 24) {
      return res.status(400).json({
        success: false,
        message: "Months must be between 1 and 24",
      });
    }

    const settings = await prisma.storeSetting.findUniqueOrThrow({
      where: { storeId },
      select: { timezone: true }
    });

    const timezone = validateTimezone(settings.timezone);
    const now = new Date();

    const currentMonth =
      getBusinessDate(timezone, now).slice(0, 7) + "-01";

    const startLocal = new Date(
      currentMonth + "T00:00:00Z"
    );

    startLocal.setUTCMonth(
      startLocal.getUTCMonth() - months + 1
    );

    const startMonth =
      startLocal.toISOString().slice(0, 10);

    const start = getBusinessDayStart(
      startMonth, timezone
    );

    const trends = await prisma.$queryRaw<Array<{
      month: string;
      netSales: string;
      totalOrders: number;
      knownCostOfGoods: string;
      missingCostItems: number;
      operatingExpenses: string;
      grossProfit: string | null;
      netProfit: string | null;
      netMargin: string | null;
    }>>`
      WITH calendar AS (
        SELECT generate_series(
          CAST(${startMonth} AS date)::timestamp,
          CAST(${currentMonth} AS date)::timestamp,
          interval '1 month'
        ) AS month
      ),
      selected_sales AS (
        SELECT *,
          date_trunc(
            'month',
            (CASE WHEN pg_typeof("createdAt") = 'timestamp with time zone'::regtype THEN timezone(${timezone}::text, "createdAt"::timestamptz) ELSE timezone(${timezone}::text, timezone('UTC', "createdAt"::timestamp)) END)
          ) AS month
        FROM ${salesEvents}
        WHERE "storeId" = ${storeId}
          AND "status" = 'COMPLETED'
          AND "createdAt" >= ${start}
          AND "createdAt" <= ${now}
      ),
      revenue AS (
        SELECT
          month,
          SUM("totalAmount" - "taxAmount") AS net_sales,
          COUNT(*) FILTER (WHERE NOT reversal)::int AS orders
        FROM selected_sales
        GROUP BY month
      ),
      costs AS (
        SELECT
          s.month,
          COALESCE(SUM(
            CASE WHEN i."unitCost" > 0
            THEN i."unitCost" * i."quantity"
            ELSE 0 END
          ), 0) AS known_cost,
          COUNT(*) FILTER (
            WHERE i."unitCost" IS NULL OR i."unitCost" <= 0
          )::int AS missing_cost
        FROM ${costEvents}
        INNER JOIN selected_sales s
          ON s."id" = i."saleId" AND s.reversal = i.reversal
        GROUP BY s.month
      ),
      expenses AS (
        SELECT
          date_trunc(
            'month',
            (CASE WHEN pg_typeof("expenseDate") = 'timestamp with time zone'::regtype THEN timezone(${timezone}::text, "expenseDate"::timestamptz) ELSE timezone(${timezone}::text, timezone('UTC', "expenseDate"::timestamp)) END)
          ) AS month,
          SUM("amount") AS total_expenses
        FROM "Expense"
        WHERE "storeId" = ${storeId}
          AND "isVoided" = false
          AND "expenseDate" >= ${start}
          AND "expenseDate" <= ${now}
        GROUP BY 1
      ),
      combined AS (
        SELECT
          cal.month,
          COALESCE(r.net_sales, 0) AS sales,
          COALESCE(r.orders, 0) AS orders,
          COALESCE(c.known_cost, 0) AS cost,
          COALESCE(c.missing_cost, 0) AS missing,
          COALESCE(e.total_expenses, 0) AS expenses
        FROM calendar cal
        LEFT JOIN revenue r ON r.month = cal.month
        LEFT JOIN costs c ON c.month = cal.month
        LEFT JOIN expenses e ON e.month = cal.month
      )
      SELECT
        to_char(month, 'YYYY-MM') AS month,
        ROUND(sales, 2)::text AS "netSales",
        orders AS "totalOrders",
        ROUND(cost, 2)::text AS "knownCostOfGoods",
        missing AS "missingCostItems",
        ROUND(expenses, 2)::text AS "operatingExpenses",

        CASE WHEN missing = 0 THEN
          ROUND(sales - cost, 2)::text
        ELSE NULL END AS "grossProfit",

        CASE WHEN missing = 0 THEN
          ROUND(sales - cost - expenses, 2)::text
        ELSE NULL END AS "netProfit",

        CASE WHEN missing = 0 AND sales > 0 THEN
          ROUND(
            (sales - cost - expenses) * 100 / sales, 2
          )::text
        ELSE NULL END AS "netMargin"

      FROM combined
      ORDER BY month
    `;

    return res.json({
      success: true,
      data: {
        months,
        currency: storeCurrency.currency,
        timezone,
        currentMonthPartial: true,
        costDataComplete: trends.every(
          item => item.missingCostItems === 0
        ),
        trends,
        warnings: [
          "Current month includes transactions recorded so far.",
          "Missing or zero product costs make monthly profit unavailable.",
          "Only recorded operating expenses are included.",
          "Historical checkout costs are used for product valuation.",
        ],
      },
    });

  } catch (error) {
    console.error("Monthly trends error", error);

    return res.status(500).json({
      success: false,
      message: "Unable to load monthly trends",
    });
  }
});


// CUSTOMER RECEIVABLES AND SUPPLIER PAYABLES
router.get("/outstanding", authenticate, async (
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


    const result = await prisma.$transaction(async tx => {

      const customers = await tx.$queryRaw<Array<{
        id: string;
        name: string;
        phone: string | null;
        totalCredit: string;
        totalRepayments: string;
        outstanding: string;
      }>>`
        WITH balances AS (
          SELECT
            "customerId",

            COALESCE(SUM(
              CASE WHEN "type" = 'CREDIT'
              THEN "amount" ELSE 0 END
            ), 0) AS credit,

            COALESCE(SUM(
              CASE WHEN "type" = 'REPAYMENT'
              THEN "amount" ELSE 0 END
            ), 0) AS repayments

          FROM "CustomerCreditEntry"
          WHERE "storeId" = ${storeId}
          GROUP BY "customerId"
        )
        SELECT
          c."id",
          c."name",
          c."phone",
          ROUND(b.credit, 2)::text AS "totalCredit",
          ROUND(b.repayments, 2)::text AS "totalRepayments",
          ROUND(b.credit - b.repayments, 2)::text
            AS "outstanding"

        FROM balances b
        INNER JOIN "Customer" c
          ON c."id" = b."customerId"

        WHERE c."storeId" = ${storeId}
          AND b.credit > b.repayments

        ORDER BY b.credit - b.repayments DESC, c."id"
      `;

      const suppliers = await tx.$queryRaw<Array<{
        id: string;
        name: string;
        phone: string | null;
        invoiceCount: number;
        totalPurchases: string;
        totalPaid: string;
        outstanding: string;
      }>>`
        WITH invoice_balances AS (
          SELECT
            p."id",
            p."supplierId",
            p."totalAmount" AS total,
            COALESCE(SUM(pp."amount"), 0) AS paid

          FROM "Purchase" p
          LEFT JOIN "PurchasePayment" pp
            ON pp."purchaseId" = p."id"

          WHERE p."storeId" = ${storeId}
            AND p."status" = 'RECEIVED'

          GROUP BY
            p."id",
            p."supplierId",
            p."totalAmount"
        ),
        supplier_balances AS (
          SELECT
            "supplierId",
            COUNT(*)::int AS invoices,
            SUM(total) AS purchases,
            SUM(paid) AS payments,
            SUM(GREATEST(total - paid, 0)) AS balance

          FROM invoice_balances
          GROUP BY "supplierId"
        )
        SELECT
          s."id",
          s."name",
          s."phone",
          b.invoices AS "invoiceCount",
          ROUND(b.purchases, 2)::text AS "totalPurchases",
          ROUND(b.payments, 2)::text AS "totalPaid",
          ROUND(b.balance, 2)::text AS "outstanding"

        FROM supplier_balances b
        INNER JOIN "Supplier" s
          ON s."id" = b."supplierId"

        WHERE s."storeId" = ${storeId}
          AND b.balance > 0

        ORDER BY b.balance DESC, s."id"
      `;

      function toPaise(value: string): bigint {
        const [whole = "0", fraction = ""] = value.split(".");

        return BigInt(whole) * 100n +
          BigInt(fraction.padEnd(2, "0").slice(0, 2));
      }

      function formatPaise(value: bigint): string {
        const negative = value < 0n;
        const absolute = negative ? -value : value;

        return (negative ? "-" : "") +
          (absolute / 100n).toString() + "." +
          (absolute % 100n).toString().padStart(2, "0");
      }

      const receivables = customers.reduce(
        (total, customer) =>
          total + toPaise(customer.outstanding),
        0n
      );

      const payables = suppliers.reduce(
        (total, supplier) =>
          total + toPaise(supplier.outstanding),
        0n
      );

      return {
        summary: {
          totalReceivables: formatPaise(receivables),
          totalPayables: formatPaise(payables),
          netOutstanding: formatPaise(
            receivables - payables
          ),
          pendingCustomers: customers.length,
          pendingSuppliers: suppliers.length,
        },

        customers,
        suppliers,

        currency: storeCurrency.currency,
        asOf: new Date().toISOString(),

        warnings: [
          "Receivables include recorded customer credit balances.",
          "Payables include received purchase invoices.",
          "Outstanding balances are not cash balances or profit.",
          "Only positive outstanding balances are included.",
        ],
      };

    }, {
      isolationLevel: "RepeatableRead",
    });

    return res.json({
      success: true,
      data: result,
    });

  } catch (error) {
    console.error("Outstanding report error", error);

    return res.status(500).json({
      success: false,
      message: "Unable to load outstanding balances",
    });
  }
});

export default router;
