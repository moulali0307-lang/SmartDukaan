import { z } from "zod";
import { isCheckoutEnabled } from "../lib/currency.js";
import { prisma as invoiceDb } from "../lib/prisma.js";
import { authenticate as invoiceAuth, authorize as invoiceRole, type AuthenticatedRequest as InvoiceRequest } from "../middleware/auth.middleware.js";
import { prisma } from "../lib/prisma.js";
import { merchantSettlementSchema } from "../validators/merchantPayments.validator.js";

import { Router } from "express";
import type { Response } from "express";

import {
  authenticate,
  authorize,
  type AuthenticatedRequest,
} from "../middleware/auth.middleware.js";

import {
  createSaleSchema,
  productSearchSchema,
} from "../validators/pos.validator.js";

import {
  createSale,
  searchProducts,
  CheckoutConflictError,
  splitEnabledForStore,
} from "../services/pos.service.js";

const router = Router();

router.use(authenticate);

router.put("/payments/:paymentId/settlement", authorize("OWNER", "MANAGER"), async (req: AuthenticatedRequest, res) => {
  const parsed = merchantSettlementSchema.safeParse(req.body);
  const paymentId = String(req.params.paymentId ?? "");
  if (!parsed.success || !paymentId || paymentId.length > 100) {
    return res.status(400).json({ success: false, message: "Enter a valid settlement reference" });
  }
  try {
    const result = await prisma.$transaction(async tx => {
      const payment = await tx.payment.findFirst({
        where: { id: paymentId, sale: { storeId: req.auth!.storeId } },
        select: { id: true, method: true, settlementStatus: true, settlementReference: true }
      });
      if (!payment) return { status: 404 as const };
      if (payment.method === "CASH") return { status: 409 as const };
      if (payment.settlementStatus === "SETTLED") {
        return payment.settlementReference === parsed.data.settlementReference
          ? { status: 200 as const, payment }
          : { status: 409 as const };
      }
      const duplicate = await tx.payment.findFirst({
        where: { settlementReference: parsed.data.settlementReference, sale: { storeId: req.auth!.storeId }, id: { not: paymentId } },
        select: { id: true }
      });
      if (duplicate) return { status: 409 as const };
      const updated = await tx.payment.updateMany({
        where: { id: paymentId, settlementStatus: { in: ["UNRECONCILED", "RECONCILIATION_REQUIRED"] }, sale: { storeId: req.auth!.storeId } },
        data: { settlementStatus: "SETTLED", settlementReference: parsed.data.settlementReference, settlementMode: "MANUAL", settledByUserId: req.auth!.userId, settledAt: new Date() }
      });
      if (updated.count !== 1) return { status: 409 as const };
      const saved = await tx.payment.findUniqueOrThrow({ where: { id: paymentId } });
      await tx.merchantPaymentAudit.create({
        data: { storeId: req.auth!.storeId, paymentId, userId: req.auth!.userId, action: "MANUAL_SETTLEMENT_RECORDED", details: { settlementReference: parsed.data.settlementReference } }
      });
      return { status: 200 as const, payment: saved };
    }, { isolationLevel: "Serializable" });
    if (result.status !== 200) return res.status(result.status).json({ success: false, message: result.status === 404 ? "Payment not found" : "Payment cannot be reconciled with this reference" });
    return res.json({ success: true, message: "Manual bank settlement recorded; provider verification was not performed", data: result.payment });
  } catch {
    return res.status(409).json({ success: false, message: "Settlement changed concurrently; reload and retry" });
  }
});

// Search products for POS billing.
router.get(
  "/products",
  authorize("OWNER", "MANAGER", "CASHIER"),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const parsed = productSearchSchema.safeParse(req.query);

      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          message: "Invalid product search",
          errors: parsed.error.flatten(),
        });
      }

      const products = await searchProducts(
        req.auth!.storeId,
        parsed.data.search
      );

      return res.json({
        success: true,
        data: products,
      });
    } catch (error) {
      console.error("POS product search error:", error);

      return res.status(500).json({
        success: false,
        message: "Unable to search products",
      });
    }
  }
);

// Create a sale and generate an invoice.
router.post(
  "/sales",
  authorize("OWNER", "MANAGER", "CASHIER"),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      res.setHeader("Cache-Control", "no-store");

      if (!req.auth) {
        return res.status(401).json({
          success: false,
          message: "Authentication required",
        });
      }

      const parsed = createSaleSchema.safeParse(req.body);

      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          message: "Invalid sale details",
          errors: parsed.error.flatten(),
        });
      }

      const sale = await createSale(
        req.auth!.storeId,
        req.auth!.userId,
        parsed.data
      );

      return res.status(201).json({
        success: true,
        message: "Sale completed successfully",
        data: sale,
      });
    } catch (error) {
      if (error instanceof CheckoutConflictError) {
        return res.status(409).json({
          success: false,
          code: "CHECKOUT_REQUEST_CONFLICT",
          message: error.message,
        });
      }

      console.error("POS sale creation error:", error);

      const message =
        error instanceof Error ? error.message : "";

      const clientErrors = [
        "Selected payment method is disabled.",
        "One or more products are unavailable.",
        "Selected customer is unavailable.",
        "Discount cannot exceed the subtotal.",
        "Stock changed during checkout. Please try again.",
      ];

      if (
        clientErrors.includes(message) ||
        message.startsWith("Insufficient stock for ") ||
        message.startsWith("Invalid sale quantity for ")
      ) {
        return res.status(400).json({
          success: false,
          message,
        });
      }

      return res.status(500).json({
        success: false,
        code: "CHECKOUT_RESULT_UNCERTAIN",
        message: "Unable to confirm sale result. Verify the invoice or retry using the same request ID.",
      });
    }
  }
);


router.get(
  "/config",
  authorize("OWNER", "MANAGER", "CASHIER"),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const store = await prisma.store.findUnique({
        where: { id: req.auth!.storeId },
        select: {
          name: true,
          currency: true,
          country: true,
          settings: {
            select: {
              taxEnabled: true,
              taxPercentage: true,
              paymentCash: true,
              paymentUPI: true,
              paymentCard: true,
              merchantUpiVpa: true
            }
          }
        }
      });

      if (!store || !store.settings) {
        return res.status(404).json({
          success: false,
          message: "Store billing settings not found"
        });
      }

      return res.json({
        success: true,
        data: {
          storeName: store.name,
          currency: store.currency.trim().toUpperCase(),
          country: store.country,
          checkoutEnabled: isCheckoutEnabled(store.currency),
          splitPaymentEnabled: store.currency === "INR" && await splitEnabledForStore(req.auth!.storeId),
          taxEnabled: store.settings.taxEnabled,
          taxRate: store.settings.taxEnabled
            ? Number(store.settings.taxPercentage)
            : 0,
          paymentCash: store.settings.paymentCash,
          paymentUPI: store.settings.paymentUPI && store.currency === "INR" && store.country === "India" && Boolean(store.settings.merchantUpiVpa),
          paymentCard: store.settings.paymentCard,
          merchantUpiVpa: store.country === "India" && store.currency === "INR" ? store.settings.merchantUpiVpa : null,
          merchantQrVerification: "MANUAL_CONFIRMATION_REQUIRED",
          razorpayRouteEnabled: false
        }
      });
    } catch (error) {
      console.error("POS configuration error:", error);

      return res.status(500).json({
        success: false,
        message: "Unable to load billing configuration"
      });
    }
  }
);

// Exact barcode lookup for POS.
router.get(
  "/barcode",
  authorize("OWNER", "MANAGER", "CASHIER"),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!req.auth) {
        return res.status(401).json({
          success: false,
          message: "Authentication required"
        });
      }

      const barcode =
        typeof req.query.barcode === "string"
          ? req.query.barcode.trim()
          : "";

      if (!barcode || barcode.length > 100) {
        return res.status(400).json({
          success: false,
          message: "Invalid barcode"
        });
      }

      const product = await prisma.product.findFirst({
        where: {
          storeId: req.auth.storeId,
          barcode
        },
        select: {
          id: true,
          name: true,
          sku: true,
          barcode: true,
          sellingPrice: true,
          stock: true,
          unit: true, isActive: true
        }
      });

      res.setHeader("Cache-Control", "no-store");

      if (!product) {
        return res.status(404).json({
          success: false,
          code: "BARCODE_NOT_REGISTERED", message: "Barcode not registered in this store."
        });
      }

      if (!product.isActive) {
        return res.status(409).json({
          success: false,
          code: "BARCODE_INACTIVE",
          message: "This product is inactive. Contact the store owner."
        });
      }

      return res.json({
        success: true,
        data: product
      });
    } catch (error) {
      console.error("POS barcode lookup error:", error);

      return res.status(500).json({
        success: false,
        message: "Unable to identify barcode."
      });
    }
  }
);

router.get("/invoice-history", invoiceAuth, invoiceRole("OWNER", "MANAGER"), async (req: InvoiceRequest, res) => {
  res.set("Cache-Control", "no-store");
  const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0,100) : "";
  const page = Number(req.query.page ?? 1);
  if (!Number.isSafeInteger(page) || page < 1 || page > 10000) return res.status(400).json({success:false,message:"Invalid page"});
  const where = {storeId:req.auth!.storeId, ...(q ? {invoiceNumber:{contains:q}} : {})};
  const rows = await invoiceDb.sale.findMany({where,orderBy:[{createdAt:"desc"},{id:"desc"}],skip:(page-1)*20,take:21,select:{id:true,invoiceNumber:true,createdAt:true,totalAmount:true,status:true,currency:true}});
  return res.json({success:true,data:{rows:rows.slice(0,20),hasMore:rows.length>20}});
});
router.get("/invoice-history/:id", invoiceAuth, invoiceRole("OWNER", "MANAGER"), async (req: InvoiceRequest, res) => {
  res.set("Cache-Control", "no-store");
  const id = req.params.id;
  if (typeof id !== "string") return res.status(400).json({success:false,message:"Invalid invoice"});
  const sale = await invoiceDb.sale.findFirst({where:{id,storeId:req.auth!.storeId,status:"COMPLETED"},select:{currency:true,invoiceNumber:true,createdAt:true,customerName:true,customerPhone:true,subtotal:true,discountAmount:true,taxAmount:true,totalAmount:true,items:{
    select:{
        productName:true,
        quantity:true,
        unit:true,
        unitPrice:true,
        lineTotal:true,
        industryAllocations:{
            select:{
                type:true,
                quantity:true,
                unitPrice:true,
                serialNumber:true,
                imei:true,
                batchNumber:true,
                variantName:true,
                size:true,
                color:true,
                expiryDate:true,
                warrantyStart:true,
                warrantyEnd:true
            }
        }
    }
},payments:{select:{method:true,amount:true}}}});
  if (!sale) return res.status(404).json({success:false,message:"Completed invoice unavailable"});
  return res.json({success:true,data:sale});
});
// Read-only transaction recovery.
router.get(
  "/sales/recovery/:requestId",
  authorize("OWNER", "MANAGER"),
  async (req: AuthenticatedRequest, res: Response) => {
    res.setHeader("Cache-Control", "no-store");

    try {
      if (!req.auth) {
        return res.status(401).json({
          success: false,
          message: "Authentication required."
        });
      }

      const requestId = req.params.requestId;

      if (
        typeof requestId !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requestId)
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid transaction reference."
        });
      }

      const sale = await prisma.sale.findUnique({
        where: {
          storeId_requestId: {
            storeId: req.auth.storeId,
            requestId
          }
        },
        select: {
          id: true,
          invoiceNumber: true,
          currency: true,
          createdAt: true,
          customerName: true,
          customerPhone: true,
          subtotal: true,
          discountAmount: true,
          taxRate: true,
          taxAmount: true,
          totalAmount: true,
          status: true,
          items: {
            include: {
              industryAllocations: true
            }
          },
          payments: {
            select: {
              method: true,
              amount: true
            }
          }
        }
      });

      if (!sale) {
        return res.json({
          success: true,
          data: {
            state: "NOT_FOUND",
            sale: null
          }
        });
      }

      if (sale.status !== "COMPLETED") {
        return res.json({
          success: true,
          data: {
            state: "REVIEW_REQUIRED",
            sale: null
          }
        });
      }

      return res.json({
        success: true,
        data: {
          state: "CONFIRMED",
          sale
        }
      });

    } catch (error) {
      console.error("Transaction recovery failed:", error);

      return res.status(500).json({
        success: false,
        message: "Unable to verify transaction."
      });
    }
  }
);

router.post(
  "/products/by-ids",
  authorize("OWNER", "MANAGER", "CASHIER"),
  async (req: AuthenticatedRequest, res: Response) => {
    res.setHeader("Cache-Control", "no-store");

    if (!req.auth) {
      return res.status(401).json({
        success: false,
        message: "Authentication required."
      });
    }

    const ids: unknown = req.body?.ids;

    if (
      !Array.isArray(ids) ||
      ids.length < 1 ||
      ids.length > 100 ||
      ids.some(id =>
        typeof id !== "string" ||
        !id.trim() ||
        id.length > 100
      ) ||
      new Set(ids).size !== ids.length
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid product references."
      });
    }

    try {
      const products = await prisma.product.findMany({
        where: {
          storeId: req.auth.storeId,
          isActive: true,
          id: { in: ids }
        },
        select: {
          id: true,
          name: true,
          sku: true,
          barcode: true,
          sellingPrice: true,
          stock: true,
          unit: true,
          imageUrl: true,
          categoryId: true,
          category: {
            select: { id: true, name: true }
          }
        }
      });

      return res.json({
        success: true,
        data: products
      });
    } catch {
      return res.status(500).json({
        success: false,
        message: "Unable to verify saved products."
      });
    }
  }
);


const offlineSyncSchema = z.object({
  requestId: z.string().uuid(),
  currency: z.literal("INR"),

  items: z.array(
    z.object({
      productId: z.string().min(1).max(100),
      quantity: z.number().finite().positive().max(1000000),
      unitPrice: z.number().finite().nonnegative().max(100000000)
    }).strict()
  ).min(1).max(100),

  subtotal: z.number().finite().nonnegative(),
  discountAmount: z.number().finite().nonnegative(),
  taxRate: z.number().finite().min(0).max(100),
  taxAmount: z.number().finite().nonnegative(),
  totalAmount: z.number().finite().nonnegative()

}).strict();

router.post(
  "/sales/offline-sync",
  authorize("OWNER", "MANAGER", "CASHIER"),

  async (req: AuthenticatedRequest, res: Response) => {

    res.setHeader("Cache-Control", "no-store");

    if (!req.auth) {
      return res.status(401).json({
        success: false,
        message: "Authentication required."
      });
    }

    if (process.env.OFFLINE_CASH_SYNC_ENABLED !== "true") {
      return res.status(403).json({
        success: false,
        code: "OFFLINE_SYNC_DISABLED",
        message: "Offline cash synchronization is disabled."
      });
    }

    const parsed = offlineSyncSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        code: "INVALID_OFFLINE_SALE",
        message: "Invalid offline sale details."
      });
    }

    const snapshot = parsed.data;

    const uniqueProducts = new Set(
      snapshot.items.map(item => item.productId)
    );

    if (
      uniqueProducts.size !== snapshot.items.length ||
      snapshot.discountAmount > snapshot.subtotal
    ) {
      return res.status(400).json({
        success: false,
        code: "INVALID_OFFLINE_SALE",
        message: "Invalid offline cart."
      });
    }

    const saleInput = createSaleSchema.safeParse({
      requestId: snapshot.requestId,

      items: snapshot.items.map(item => ({
        productId: item.productId,
        quantity: item.quantity
      })),

      discountAmount: snapshot.discountAmount,
      paymentMethod: "CASH",
      notes: "Offline cash synchronization"
    });

    if (!saleInput.success) {
      return res.status(400).json({
        success: false,
        code: "INVALID_SALE_INPUT",
        message: "Offline sale validation failed."
      });
    }

    try {

      const sale = await createSale(
        req.auth.storeId,
        req.auth.userId,
        saleInput.data,
        snapshot
      );

      // Verify the returned invoice, including replay results.
      const sameAmount = (
        actual: unknown,
        expected: number
      ) => Number(actual) === expected;

      const expectedItems = new Map(
        snapshot.items.map(item => [
          item.productId,
          item
        ])
      );

      const matches =
        sale.status === "COMPLETED" &&
        sale.currency === snapshot.currency &&
        sameAmount(sale.subtotal, snapshot.subtotal) &&
        sameAmount(sale.discountAmount, snapshot.discountAmount) &&
        sameAmount(sale.taxRate, snapshot.taxRate) &&
        sameAmount(sale.taxAmount, snapshot.taxAmount) &&
        sameAmount(sale.totalAmount, snapshot.totalAmount) &&
        sale.items.length === snapshot.items.length &&
        sale.items.every(item => {
          const expected = expectedItems.get(
            item.productId ?? ""
          );

          return !!expected &&
            sameAmount(item.quantity, expected.quantity) &&
            sameAmount(item.unitPrice, expected.unitPrice);
        }) &&
        sale.payments.length === 1 &&
        sale.payments.every(payment =>
          payment.method === "CASH" &&
          sameAmount(payment.amount, snapshot.totalAmount)
        );

      if (!matches) {
        return res.status(409).json({
          success: false,
          code: "OFFLINE_REVIEW_REQUIRED",
          message: "Existing transaction requires manager review."
        });
      }

      return res.json({
        success: true,
        data: {
          requestId: snapshot.requestId,
          serverSaleId: sale.id,
          invoiceNumber: sale.invoiceNumber,
          totalAmount: sale.totalAmount,
          status: "SYNCED"
        }
      });

    } catch (error) {

      if (error instanceof CheckoutConflictError) {
        return res.status(409).json({
          success: false,
          code: "OFFLINE_REVIEW_REQUIRED",
          message: error.message
        });
      }

      const message =
        error instanceof Error ? error.message : "";

      if (
        message.startsWith("Insufficient stock for ") ||
        message.startsWith("Invalid sale quantity for ") ||
        [
          "One or more products are unavailable.",
          "Selected payment method is disabled.",
          "Discount cannot exceed the subtotal.",
          "Stock changed during checkout. Please try again."
        ].includes(message)
      ) {
        return res.status(409).json({
          success: false,
          code: "OFFLINE_REVIEW_REQUIRED",
          message
        });
      }

      return res.status(503).json({
        success: false,
        code: "OFFLINE_SYNC_UNCERTAIN",
        message:
          "Unable to confirm synchronization. Retry using the same request ID."
      });
    }
  }
);

export default router;
