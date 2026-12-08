import { Router } from "express";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import {
  authenticate,
  type AuthenticatedRequest
} from "../middleware/auth.middleware.js";

const router = Router();

router.use(authenticate);

const purchaseSchema = z.object({
  supplierId: z.string().min(1),
  supplierInvoice: z.string().trim().max(100).optional(),
  notes: z.string().trim().max(1000).optional(),
  items: z.array(z.object({
    productId: z.string().min(1),
    quantity: z.number().positive().max(100000),
    unitCost: z.number().positive().max(1000000),
    taxRate: z.number().min(0).max(100).default(0)
  })).min(1).max(100)
});

const round = (value: number) =>
  Math.round((value + Number.EPSILON) * 100) / 100;

// LIST PURCHASE INVOICES

router.get("/", async (req: AuthenticatedRequest, res) => {
  try {
    if (!req.auth ||
        !["OWNER", "MANAGER"].includes(req.auth.role)) {
      return res.status(403).json({
        success: false,
        message: "Access denied"
      });
    }

    const purchases = await prisma.purchase.findMany({
      where: { storeId: req.auth.storeId },
      include: {
        supplier: {
          select: { id: true, name: true }
        },
        payments: true,
        _count: { select: { items: true } }
      },
      orderBy: { createdAt: "desc" },
      take: 100
    });

    return res.json({
      success: true,
      data: purchases
    });

  } catch (error) {
    console.error("Purchase list error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to load purchases"
    });
  }
});

// CREATE DRAFT PURCHASE

router.post("/", async (req: AuthenticatedRequest, res) => {
  try {
    if (!req.auth ||
        !["OWNER", "MANAGER"].includes(req.auth.role)) {
      return res.status(403).json({
        success: false,
        message: "Access denied"
      });
    }

    const parsed = purchaseSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid purchase information",
        errors: parsed.error.flatten()
      });
    }

    const storeId = req.auth.storeId;
    const userId = req.auth.userId;
    const input = parsed.data;

    const purchase = await prisma.$transaction(async tx => {

      const supplier = await tx.supplier.findFirst({
        where: {
          id: input.supplierId,
          storeId,
          isActive: true
        }
      });

      if (!supplier) {
        throw new Error("INVALID_SUPPLIER");
      }

      const products = await tx.product.findMany({
        where: {
          storeId,
          id: { in: input.items.map(i => i.productId) }
        },
        select: { id: true, name: true }
      });

      const items = input.items.map(item => {
        const product = products.find(
          p => p.id === item.productId
        );

        if (!product) {
          throw new Error("INVALID_PRODUCT");
        }

        if (
          Math.abs(item.quantity * 1000 -
            Math.round(item.quantity * 1000)) > 0.000001 ||
          Math.abs(item.unitCost * 100 -
            Math.round(item.unitCost * 100)) > 0.000001 ||
          Math.abs(item.taxRate * 100 -
            Math.round(item.taxRate * 100)) > 0.000001
        ) {
          throw new Error("INVALID_PRECISION");
        }

        const subtotal = round(
          item.quantity * item.unitCost
        );

        const taxAmount = round(
          subtotal * item.taxRate / 100
        );

        return {
          productId: product.id,
          productName: product.name,
          quantity: item.quantity,
          unitCost: item.unitCost,
          taxRate: item.taxRate,
          taxAmount,
          totalAmount: round(subtotal + taxAmount)
        };
      });

      const taxAmount = round(items.reduce(
        (sum, item) => sum + item.taxAmount, 0
      ));

      const totalAmount = round(items.reduce(
        (sum, item) => sum + item.totalAmount, 0
      ));

      const subtotal = round(totalAmount - taxAmount);

      if (totalAmount <= 0 || totalAmount > 9999999999.99) {
        throw new Error("INVALID_TOTAL");
      }

      const invoiceNumber =
        "PUR-" + randomUUID().toUpperCase();

      return tx.purchase.create({
        data: {
          storeId,
          userId,
          supplierId: supplier.id,
          invoiceNumber,
          supplierInvoice: input.supplierInvoice || null,
          notes: input.notes || null,
          subtotal,
          taxAmount,
          totalAmount,
          status: "DRAFT",
          items: { create: items }
        },
        include: {
          items: true,
          supplier: true
        }
      });
    });

    return res.status(201).json({
      success: true,
      message: "Purchase draft created successfully",
      data: purchase
    });

  } catch (error) {
    const messages: Record<string, string> = {
      INVALID_SUPPLIER: "Supplier not found or inactive",
      INVALID_PRODUCT: "Invalid purchase product",
      INVALID_PRECISION: "Invalid quantity or price precision",
      INVALID_TOTAL: "Purchase total exceeds allowed limits"
    };

    if (error instanceof Error && messages[error.message]) {
      return res.status(400).json({
        success: false,
        message: messages[error.message]
      });
    }

    console.error("Purchase creation error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to create purchase"
    });
  }
});

// PURCHASE INVOICE DETAILS

router.get("/:id", async (req: AuthenticatedRequest, res) => {
  try {
    if (!req.auth ||
        !["OWNER", "MANAGER"].includes(req.auth.role)) {
      return res.status(403).json({
        success: false,
        message: "Access denied"
      });
    }

    const purchase = await prisma.purchase.findFirst({
      where: {
        id: String(req.params.id),
        storeId: req.auth.storeId
      },
      include: {
        supplier: true,
        items: true,
        payments: true
      }
    });

    if (!purchase) {
      return res.status(404).json({
        success: false,
        message: "Purchase not found"
      });
    }

    return res.json({
      success: true,
      data: purchase
    });

  } catch (error) {
    console.error("Purchase details error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to load purchase"
    });
  }
});


// RECEIVE PURCHASE AND UPDATE INVENTORY

router.post("/:id/receive", async (req: AuthenticatedRequest, res) => {
  try {
    if (!req.auth ||
        !["OWNER", "MANAGER"].includes(req.auth.role)) {
      return res.status(403).json({
        success: false,
        message: "Access denied"
      });
    }

    const storeId = req.auth.storeId;
    const userId = req.auth.userId;
    const purchaseId = String(req.params.id);

    const result = await prisma.$transaction(async tx => {

      const purchase = await tx.purchase.findFirst({
        where: {
          id: purchaseId,
          storeId
        },
        include: {
          items: true
        }
      });

      if (!purchase) {
        throw new Error("PURCHASE_NOT_FOUND");
      }

      if (purchase.status === "RECEIVED") {
        return {
          alreadyReceived: true,
          purchaseId: purchase.id
        };
      }

      if (purchase.status !== "DRAFT") {
        throw new Error("INVALID_PURCHASE_STATUS");
      }

      if (!purchase.items.length) {
        throw new Error("EMPTY_PURCHASE");
      }

      // Prevent duplicate receiving

      const claimed = await tx.purchase.updateMany({
        where: {
          id: purchaseId,
          storeId,
          status: "DRAFT"
        },
        data: {
          status: "RECEIVED"
        }
      });

      if (claimed.count !== 1) {
        throw new Error("PURCHASE_CONFLICT");
      }

      const items = [...purchase.items].sort(
        (a, b) => a.productId.localeCompare(b.productId)
      );

      for (const item of items) {

        if (item.quantity.lte(0)) {
          throw new Error("INVALID_QUANTITY");
        }

        const product = await tx.product.findFirst({
          where: {
            id: item.productId,
            storeId,
            isActive: true
          }
        });

        if (!product) {
          throw new Error("INVALID_PRODUCT");
        }

        const previousStock = product.stock;
        const newStock = previousStock.plus(item.quantity);

        if (newStock.gt("999999999.999")) {
          throw new Error("STOCK_LIMIT");
        }

        const updated = await tx.product.updateMany({
          where: {
            id: product.id,
            storeId,
            isActive: true,
            stock: previousStock
          },
          data: {
            stock: {
              increment: item.quantity
            },
            purchasePrice: item.unitCost
          }
        });

        if (updated.count !== 1) {
          throw new Error("STOCK_CONFLICT");
        }

        await tx.stockMovement.create({
          data: {
            storeId,
            productId: product.id,
            userId,
            type: "STOCK_IN",
            quantity: item.quantity,
            previousStock,
            newStock,
            reason: "Purchase received",
            reference: purchase.invoiceNumber
          }
        });
      }

      return {
        alreadyReceived: false,
        purchaseId: purchase.id,
        invoiceNumber: purchase.invoiceNumber,
        itemsUpdated: purchase.items.length
      };

    }, {
      isolationLevel: "Serializable",
      timeout: 30000
    });

    return res.json({
      success: true,
      message: result.alreadyReceived
        ? "Purchase already received"
        : "Purchase received and inventory updated",
      data: result
    });

  } catch (error) {

    const messages: Record<string, string> = {
      PURCHASE_NOT_FOUND: "Purchase not found",
      INVALID_PURCHASE_STATUS: "Purchase cannot be received",
      EMPTY_PURCHASE: "Purchase has no products",
      PURCHASE_CONFLICT: "Purchase changed. Please retry",
      INVALID_PRODUCT: "Product not found or inactive",
      INVALID_QUANTITY: "Invalid purchase quantity",
      STOCK_LIMIT: "Product stock exceeds allowed limit",
      STOCK_CONFLICT: "Stock changed. Please retry"
    };

    if (error instanceof Error && messages[error.message]) {
      const status = error.message === "PURCHASE_NOT_FOUND"
        ? 404
        : ["PURCHASE_CONFLICT", "STOCK_CONFLICT"].includes(error.message)
          ? 409
          : 400;

      return res.status(status).json({
        success: false,
        message: messages[error.message]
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
        message: "Concurrent transaction detected. Please retry"
      });
    }

    console.error("Purchase receiving error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to receive purchase"
    });
  }
});


// SUPPLIER PAYMENT RECORDING

const purchasePaymentSchema = z.object({
  amount: z.string().regex(
    /^\d{1,10}(\.\d{1,2})?$/
  ),
  method: z.enum(["CASH", "UPI", "CARD"]),
  reference: z.string().uuid(),
  notes: z.string().trim().max(1000).optional()
});

function paymentPaise(value: string): bigint {
  const [whole = "0", fraction = ""] = value.split(".");
  return BigInt(whole) * 100n +
    BigInt(fraction.padEnd(2, "0"));
}

router.post("/:id/payments", async (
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

    const parsed = purchasePaymentSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid payment details"
      });
    }

    const input = parsed.data;
    const amount = paymentPaise(input.amount);

    if (amount <= 0n || amount > 999999999999n) {
      return res.status(400).json({
        success: false,
        message: "Invalid payment amount"
      });
    }

    const storeId = req.auth.storeId;
    const purchaseId = String(req.params.id);

    const result = await prisma.$transaction(async tx => {

      const purchase = await tx.purchase.findFirst({
        where: {
          id: purchaseId,
          storeId
        }
      });

      if (!purchase) {
        throw new Error("PURCHASE_NOT_FOUND");
      }

      if (purchase.status !== "RECEIVED") {
        throw new Error("PURCHASE_NOT_RECEIVED");
      }

      const existing = await tx.purchasePayment.findFirst({
        where: {
          purchaseId,
          reference: input.reference
        }
      });

      if (existing) {
        if (
          paymentPaise(existing.amount.toFixed(2)) !== amount ||
          existing.method !== input.method ||
          (existing.notes || "") !== (input.notes || "")
        ) {
          throw new Error("REFERENCE_CONFLICT");
        }

        return {
          payment: existing,
          alreadyRecorded: true
        };
      }

      const summary = await tx.purchasePayment.aggregate({
        where: { purchaseId },
        _sum: { amount: true }
      });

      const paid = paymentPaise(
        summary._sum.amount?.toFixed(2) || "0"
      );

      const total = paymentPaise(
        purchase.totalAmount.toFixed(2)
      );

      const outstanding = total - paid;

      if (amount > outstanding) {
        throw new Error("EXCESS_PAYMENT");
      }

      const payment = await tx.purchasePayment.create({
        data: {
          purchaseId,
          amount: input.amount,
          method: input.method,
          reference: input.reference,
          notes: input.notes || null
        }
      });

      return {
        payment,
        alreadyRecorded: false
      };

    }, {
      isolationLevel: "Serializable",
      timeout: 30000
    });

    return res.status(result.alreadyRecorded ? 200 : 201).json({
      success: true,
      message: result.alreadyRecorded
        ? "Payment already recorded"
        : "Supplier payment recorded successfully",
      data: result.payment
    });

  } catch (error) {

    const messages: Record<string, string> = {
      PURCHASE_NOT_FOUND: "Purchase not found",
      PURCHASE_NOT_RECEIVED: "Receive purchase before recording payment",
      EXCESS_PAYMENT: "Payment exceeds outstanding balance",
      REFERENCE_CONFLICT: "Payment reference already used"
    };

    if (error instanceof Error && messages[error.message]) {
      const status = error.message === "PURCHASE_NOT_FOUND"
        ? 404
        : error.message === "REFERENCE_CONFLICT"
          ? 409 : 400;

      return res.status(status).json({
        success: false,
        message: messages[error.message]
      });
    }

    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      ["P2034", "P2002"].includes(String(error.code))
    ) {
      return res.status(409).json({
        success: false,
        message: "Payment conflict. Retry using the same reference"
      });
    }

    console.error("Supplier payment error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to record supplier payment"
    });
  }
});


// PURCHASE CANCELLATION

router.post("/:id/cancel", authenticate, async (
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
    const purchaseId = String(req.params.id);

    const result = await prisma.$transaction(async tx => {

      const purchase = await tx.purchase.findFirst({
        where: {
          id: purchaseId,
          storeId
        },
        include: {
          _count: {
            select: { payments: true }
          }
        }
      });

      if (!purchase) {
        throw new Error("PURCHASE_NOT_FOUND");
      }

      if (purchase.status === "CANCELLED") {
        return {
          alreadyCancelled: true
        };
      }

      if (purchase.status !== "DRAFT") {
        throw new Error("INVALID_STATUS");
      }

      if (purchase._count.payments > 0) {
        throw new Error("PAYMENTS_EXIST");
      }

      const updated = await tx.purchase.updateMany({
        where: {
          id: purchaseId,
          storeId,
          status: "DRAFT"
        },
        data: {
          status: "CANCELLED"
        }
      });

      if (updated.count !== 1) {
        throw new Error("STATUS_CONFLICT");
      }

      return {
        alreadyCancelled: false
      };

    }, {
      isolationLevel: "Serializable",
      timeout: 30000
    });

    return res.json({
      success: true,
      message: result.alreadyCancelled
        ? "Purchase already cancelled"
        : "Purchase cancelled successfully"
    });

  } catch (error) {

    const messages: Record<string, string> = {
      PURCHASE_NOT_FOUND: "Purchase not found",
      INVALID_STATUS: "Only draft purchases can be cancelled",
      PAYMENTS_EXIST: "Purchase has payment records",
      STATUS_CONFLICT: "Purchase status changed. Refresh and retry"
    };

    if (error instanceof Error && messages[error.message]) {
      return res.status(
        error.message === "PURCHASE_NOT_FOUND" ? 404 :
        error.message === "STATUS_CONFLICT" ? 409 : 400
      ).json({
        success: false,
        message: messages[error.message]
      });
    }

    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      String(error.code) === "P2034"
    ) {
      return res.status(409).json({
        success: false,
        message: "Purchase changed. Refresh and retry"
      });
    }

    console.error("Purchase cancellation error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to cancel purchase"
    });
  }
});


// SUPPLIER LEDGER SUMMARY

router.get("/ledger/summary", authenticate, async (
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

    const suppliers = await prisma.$queryRaw<{
      id: string;
      name: string;
      phone: string | null;
      isActive: boolean;
      invoiceCount: number;
      totalPurchases: string;
      totalPaid: string;
      outstanding: string;
    }[]>`

      WITH purchase_balances AS (
        SELECT
          p."id",
          p."supplierId",
          p."totalAmount",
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
      )

      SELECT
        s."id",
        s."name",
        s."phone",
        s."isActive",

        COUNT(pb."id")::int AS "invoiceCount",

        COALESCE(
          SUM(pb."totalAmount"), 0
        )::text AS "totalPurchases",

        COALESCE(
          SUM(pb.paid), 0
        )::text AS "totalPaid",

        COALESCE(
          SUM(pb."totalAmount" - pb.paid), 0
        )::text AS "outstanding"

      FROM "Supplier" s

      LEFT JOIN purchase_balances pb
        ON pb."supplierId" = s."id"

      WHERE s."storeId" = ${storeId}

      GROUP BY
        s."id",
        s."name",
        s."phone",
        s."isActive"

      ORDER BY
        COALESCE(
          SUM(pb."totalAmount" - pb.paid), 0
        ) DESC,
        s."name" ASC
    `;

    function toPaise(value: string): bigint {
      const negative = value.startsWith("-");
      const clean = negative ? value.slice(1) : value;
      const [whole = "0", fraction = ""] = clean.split(".");

      const result = BigInt(whole) * 100n +
        BigInt(fraction.padEnd(2, "0").slice(0, 2));

      return negative ? -result : result;
    }

    function fromPaise(value: bigint): string {
      const negative = value < 0n;
      const absolute = negative ? -value : value;

      return (negative ? "-" : "") +
        String(absolute / 100n) + "." +
        String(absolute % 100n).padStart(2, "0");
    }

    const totals = suppliers.reduce((sum, supplier) => ({
      purchases: sum.purchases +
        toPaise(supplier.totalPurchases),

      paid: sum.paid +
        toPaise(supplier.totalPaid),

      outstanding: sum.outstanding +
        toPaise(supplier.outstanding),

      invoices: sum.invoices + supplier.invoiceCount

    }), {
      purchases: 0n,
      paid: 0n,
      outstanding: 0n,
      invoices: 0
    });

    return res.json({
      success: true,
      data: {
        summary: {
          totalSuppliers: suppliers.length,

          activeSuppliers: suppliers.filter(
            s => s.isActive
          ).length,

          totalInvoices: totals.invoices,

          totalPurchases: fromPaise(totals.purchases),
          totalPaid: fromPaise(totals.paid),
          outstanding: fromPaise(totals.outstanding),

          pendingSuppliers: suppliers.filter(
            s => toPaise(s.outstanding) > 0n
          ).length
        },
        suppliers
      }
    });

  } catch (error) {

    console.error("Supplier ledger error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to load supplier ledger"
    });
  }
});


// INDIVIDUAL SUPPLIER STATEMENT

router.get("/ledger/:supplierId", authenticate, async (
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
    const supplierId = String(req.params.supplierId);

    const result = await prisma.$transaction(async tx => {

      const supplier = await tx.supplier.findFirst({
        where: {
          id: supplierId,
          storeId
        },
        select: {
          id: true,
          name: true,
          contactPerson: true,
          phone: true,
          email: true,
          gstin: true,
          address: true,
          isActive: true
        }
      });

      if (!supplier) return null;

      const transactions = await tx.$queryRaw<{
        id: string;
        purchaseId: string;
        invoiceNumber: string;
        transactionDate: Date;
        type: string;
        method: string | null;
        amount: string;
        runningBalance: string;
      }[]>`

        WITH entries AS (

          SELECT
            p."id",
            p."id" AS "purchaseId",
            p."invoiceNumber",
            p."purchaseDate" AS "transactionDate",
            'PURCHASE'::text AS "type",
            NULL::text AS "method",
            p."totalAmount" AS amount,
            p."totalAmount" AS change,
            0 AS priority

          FROM "Purchase" p

          WHERE p."storeId" = ${storeId}
            AND p."supplierId" = ${supplierId}
            AND p."status" = 'RECEIVED'

          UNION ALL

          SELECT
            pp."id",
            p."id" AS "purchaseId",
            p."invoiceNumber",
            pp."createdAt" AS "transactionDate",
            'PAYMENT'::text AS "type",
            pp."method"::text AS "method",
            pp."amount" AS amount,
            -pp."amount" AS change,
            1 AS priority

          FROM "PurchasePayment" pp

          INNER JOIN "Purchase" p
            ON p."id" = pp."purchaseId"

          WHERE p."storeId" = ${storeId}
            AND p."supplierId" = ${supplierId}
            AND p."status" = 'RECEIVED'
        )

        SELECT
          "id",
          "purchaseId",
          "invoiceNumber",
          "transactionDate",
          "type",
          "method",
          amount::text AS amount,

          SUM(change) OVER (
            ORDER BY "transactionDate", priority, "id"
            ROWS BETWEEN UNBOUNDED PRECEDING
              AND CURRENT ROW
          )::text AS "runningBalance"

        FROM entries

        ORDER BY "transactionDate", priority, "id"
      `;

      const totals = await tx.$queryRaw<{
        totalPurchases: string;
        totalPaid: string;
        outstanding: string;
        invoiceCount: number;
      }[]>`

        WITH balances AS (

          SELECT
            p."id",
            p."totalAmount",

            COALESCE(
              SUM(pp."amount"), 0
            ) AS paid

          FROM "Purchase" p

          LEFT JOIN "PurchasePayment" pp
            ON pp."purchaseId" = p."id"

          WHERE p."storeId" = ${storeId}
            AND p."supplierId" = ${supplierId}
            AND p."status" = 'RECEIVED'

          GROUP BY p."id", p."totalAmount"
        )

        SELECT
          COUNT(*)::int AS "invoiceCount",

          COALESCE(
            SUM("totalAmount"), 0
          )::text AS "totalPurchases",

          COALESCE(
            SUM(paid), 0
          )::text AS "totalPaid",

          COALESCE(
            SUM("totalAmount" - paid), 0
          )::text AS "outstanding"

        FROM balances
      `;

      return {
        supplier,
        summary: totals[0],
        transactions
      };

    }, {
      isolationLevel: "RepeatableRead",
      timeout: 30000
    });

    if (!result) {
      return res.status(404).json({
        success: false,
        message: "Supplier not found"
      });
    }

    return res.json({
      success: true,
      data: result
    });

  } catch (error) {

    console.error("Supplier statement error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to load supplier statement"
    });
  }
});

export default router;