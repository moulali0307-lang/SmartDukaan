import { isCheckoutEnabled } from "../lib/currency.js";
import { prisma as invoiceDb } from "../lib/prisma.js";
import { authenticate as invoiceAuth, authorize as invoiceRole, type AuthenticatedRequest as InvoiceRequest } from "../middleware/auth.middleware.js";
import { prisma } from "../lib/prisma.js";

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
} from "../services/pos.service.js";

const router = Router();

router.use(authenticate);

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
          currency: true,
          country: true,
          settings: {
            select: {
              taxEnabled: true,
              taxPercentage: true,
              paymentCash: true,
              paymentUPI: true,
              paymentCard: true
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
          currency: store.currency.trim().toUpperCase(),
          country: store.country,
          checkoutEnabled: isCheckoutEnabled(store.currency),
          taxEnabled: store.settings.taxEnabled,
          taxRate: store.settings.taxEnabled
            ? Number(store.settings.taxPercentage)
            : 0,
          paymentCash: store.settings.paymentCash,
          paymentUPI: store.settings.paymentUPI && store.currency === "INR" && store.country === "India",
          paymentCard: store.settings.paymentCard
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

export default router;
