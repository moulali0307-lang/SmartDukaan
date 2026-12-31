import {
  prepareMerchantTestOrder,
  verifyMerchantTestCheckout,
  recoverMerchantTestActivation,
  inspectMerchantTestRecovery
} from "../services/merchantTestExecution.service.js";
import {
  getMerchantCheckoutQuote,
  getMerchantPaymentStatus,
  merchantCheckoutExecutionEnabled
} from "../services/merchantCheckout.service.js";

import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { Prisma } from "../generated/prisma/index.js";

import {
  authenticate,
  authorize,
  type AuthenticatedRequest
} from "../middleware/auth.middleware.js";

import { activateMockTrial } from "../services/mockTrial.service.js";
import { cancelMockAutopay } from "../services/mockAutopayCancellation.service.js";
import { assertMockPaymentAllowed } from "../services/mockPaymentGateway.service.js";

async function mockAvailable(): Promise<boolean> {
  try {
    assertMockPaymentAllowed();

    const db = await prisma.$queryRaw<
      Array<{ database: string }>
    >`SELECT current_database() AS database`;

    return db[0]?.database === "manabusiness_test";
  } catch {
    return false;
  }
}

const router = Router();

router.use(authenticate, authorize("OWNER"));

router.use((_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});

const selectionSchema = z.object({
  planCode: z.string().trim().toUpperCase()
    .regex(/^[A-Z0-9_]{2,40}$/),

  billingCycle: z.enum(["MONTHLY", "YEARLY"])
}).strict();

// CURRENT SHOP SUBSCRIPTION

router.get("/current", async (req: AuthenticatedRequest, res) => {
  try {

    const storeId = req.auth!.storeId;

    const store = await prisma.store.findUnique({
      where: { id: storeId },
      select: {
        id: true,
        name: true,
        country: true,
        currency: true
      }
    });

    if (!store) {
      return res.status(404).json({
        success: false,
        message: "Store not found"
      });
    }

    const subscription = await prisma.subscription.findUnique({
      where: { storeId },
      select: {
        id: true,
        status: true,
        billingCycle: true,
        currency: true,
        agreedPrice: true,
        shopLimit: true,
        userLimit: true,
        trialStartedAt: true,
        trialEndsAt: true,
        periodEndsAt: true,
        graceEndsAt: true,
        autoRenew: true,
        plan: {
          select: {
            code: true,
            name: true
          }
        }
      }
    });

    return res.json({
      success: true,
      data: {
        store,
        subscription,
        mockPaymentAvailable: await mockAvailable(),
        checkoutAvailable: false
      }
    });

  } catch {
    return res.status(500).json({
      success: false,
      message: "Unable to load subscription"
    });
  }
});

// AVAILABLE PLANS FOR EXISTING SHOP

router.get("/plans", async (req: AuthenticatedRequest, res) => {
  try {

    const store = await prisma.store.findUnique({
      where: { id: req.auth!.storeId },
      select: {
        country: true,
        currency: true
      }
    });

    if (!store) {
      return res.status(404).json({
        success: false,
        message: "Store not found"
      });
    }

    const country = await prisma.platformCountry.findFirst({
      where: {
        name: store.country,
        currency: store.currency,
        isEnabled: true
      }
    });

    if (!country) {
      return res.status(409).json({
        success: false,
        message: "Country pricing is unavailable"
      });
    }

    const plans = await prisma.subscriptionPlanPrice.findMany({
      where: {
        countryId: country.id,
        currency: store.currency,
        isActive: true,
        plan: {
          isActive: true,
          isPublic: true
        }
      },
      select: {
        monthlyPrice: true,
        yearlyPrice: true,
        currency: true,
        taxInclusive: true,
        plan: {
          select: {
            code: true,
            name: true,
            includedShops: true,
            includedUsers: true,
            trialDays: true
          }
        }
      },
      orderBy: {
        plan: {
          sortOrder: "asc"
        }
      }
    });

    return res.json({
      success: true,
      data: plans
    });

  } catch {
    return res.status(500).json({
      success: false,
      message: "Unable to load plans"
    });
  }
});

// FIRST PLAN SELECTION FOR EXISTING CUSTOMERS

router.post("/select", async (req: AuthenticatedRequest, res) => {

  const parsed = selectionSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid plan or billing cycle"
    });
  }

  const { planCode, billingCycle } = parsed.data;
  const storeId = req.auth!.storeId;
  const userId = req.auth!.userId;

  try {

    const subscription = await prisma.$transaction(async tx => {

      const existing = await tx.subscription.findUnique({
        where: { storeId }
      });

      if (existing) {
        const [payments, mandates, addons] = await Promise.all([
          tx.subscriptionPayment.count({where:{subscriptionId:existing.id}}),
          tx.subscriptionMandate.count({where:{subscriptionId:existing.id}}),
          tx.subscriptionAddon.count({where:{subscriptionId:existing.id}})
        ]);
        if (existing.status !== "PENDING_AUTHORIZATION" || existing.autoRenew || existing.trialStartedAt || existing.trialEndsAt || existing.periodStartedAt || existing.periodEndsAt || existing.graceEndsAt || existing.cancelledAt || payments || mandates || addons) {
          throw new Error("SUBSCRIPTION_ALREADY_EXISTS");
        }
      }

      const store = await tx.store.findUnique({
        where: { id: storeId },
        select: {
          country: true,
          currency: true,
          status: true
        }
      });

      if (!store || store.status !== "ACTIVE") {
        throw new Error("STORE_UNAVAILABLE");
      }

      const country = await tx.platformCountry.findFirst({
        where: {
          name: store.country,
          currency: store.currency,
          isEnabled: true
        }
      });

      if (!country) {
        throw new Error("PLAN_UNAVAILABLE");
      }

      const price = await tx.subscriptionPlanPrice.findFirst({
        where: {
          countryId: country.id,
          currency: store.currency,
          isActive: true,
          plan: {
            code: planCode,
            isActive: true,
            isPublic: true
          }
        },
        include: {
          plan: true
        }
      });

      if (!price) {
        throw new Error("PLAN_UNAVAILABLE");
      }

      const agreedPrice = billingCycle === "MONTHLY"
        ? price.monthlyPrice
        : price.yearlyPrice;

      // Existing stores may already exceed the allowance on first selection.
      const org = await tx.businessOrganization.findUnique({
        where: { primaryStoreId: storeId },
        select: { shops: { select: { id: true } } }
      });
      const ids = [...new Set([storeId, ...(org?.shops.map(s => s.id) ?? [])])];
      const users = await tx.user.count({
        where: { storeId: { in: ids }, isActive: true }
      });
      if (ids.length > price.plan.includedShops || users > price.plan.includedUsers) {
        throw new Error("PLAN_CAPACITY_EXCEEDED");
      }

      if (existing) {
        const updated = await tx.subscription.update({where:{id:existing.id},data:{
          planId:price.plan.id,billingCountryId:country.id,billingCycle,agreedPrice,
          shopLimit:price.plan.includedShops,userLimit:price.plan.includedUsers,
          featureSnapshot:price.plan.features as Prisma.InputJsonValue
        }});
        await tx.subscriptionEvent.create({data:{subscriptionId:existing.id,action:"PENDING_PLAN_CHANGED",actorType:"USER",actorId:userId,metadata:{previousPlanId:existing.planId,previousCycle:existing.billingCycle,planCode,billingCycle,agreedPrice:agreedPrice.toString()}}});
        return updated;
      }
      const created = await tx.subscription.create({
        data: {
          storeId,
          planId: price.plan.id,
          billingCountryId: country.id,
          status: "PENDING_AUTHORIZATION",
          billingCycle,
          currency: store.currency,
          agreedPrice,
          shopLimit: price.plan.includedShops,
          userLimit: price.plan.includedUsers,
          featureSnapshot:
            price.plan.features as Prisma.InputJsonValue,
          autoRenew: false
        }
      });

      await tx.subscriptionEvent.create({
        data: {
          subscriptionId: created.id,
          action: "EXISTING_CUSTOMER_PLAN_SELECTED",
          actorType: "USER",
          actorId: userId,
          metadata: {
            planCode,
            billingCycle,
            agreedPrice: agreedPrice.toString()
          }
        }
      });

      return created;

    }, {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable
    });

    return res.status(201).json({
      success: true,
      message: "Plan selected. Payment authorization pending.",
      data: {
        id: subscription.id,
        status: subscription.status,
        checkoutAvailable: false
      }
    });

  } catch (error) {

    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      ["P2002", "P2034"].includes(error.code)
    ) {
      return res.status(409).json({
        success: false,
        message: "Subscription changed. Refresh and try again."
      });
    }

    if (
      error instanceof Error &&
      error.message === "SUBSCRIPTION_ALREADY_EXISTS"
    ) {
      return res.status(409).json({
        success: false,
        message: "Only an unpaid, unused subscription can be changed here."
      });
    }

    if (
      error instanceof Error &&
      ["PLAN_UNAVAILABLE", "STORE_UNAVAILABLE", "PLAN_CAPACITY_EXCEEDED"].includes(error.message)
    ) {
      return res.status(409).json({
        success: false,
        message: error.message === "PLAN_CAPACITY_EXCEEDED" ? "Your existing shops or active users exceed this plan allowance." : "Selected plan is unavailable"
      });
    }

    return res.status(500).json({
      success: false,
      message: "Unable to select subscription"
    });
  }
});

// SUBSCRIPTION PAYMENT HISTORY

router.get("/payments", async (req: AuthenticatedRequest, res) => {
  try {

    const payments = await prisma.subscriptionPayment.findMany({
      where: {
        subscription: {
          storeId: req.auth!.storeId
        }
      },
      select: {
        id: true,
        invoiceNumber: true,
        amount: true,
        taxAmount: true,
        totalAmount: true,
        currency: true,
        status: true,
        billingCycle: true,
        paidAt: true,
        createdAt: true
      },
      orderBy: {
        createdAt: "desc"
      },
      take: 100
    });

    return res.json({
      success: true,
      data: payments
    });

  } catch {
    return res.status(500).json({
      success: false,
      message: "Unable to load payment history"
    });
  }
});

router.post("/mock/activate", async (req: AuthenticatedRequest, res) => {
  if (!(await mockAvailable())) {
    return res.status(403).json({
      success: false,
      message: "Mock payments are unavailable."
    });
  }

  const input = z.object({
    consentAccepted: z.literal(true)
  }).strict().safeParse(req.body);

  if (!input.success) {
    return res.status(400).json({
      success: false,
      message: "Explicit test consent is required."
    });
  }

  try {
    const data = await activateMockTrial({
      storeId: req.auth!.storeId,
      userId: req.auth!.userId,
      consentAccepted: true
    });

    return res.json({ success: true, data });
  } catch {
    return res.status(409).json({
      success: false,
      message: "Test trial activation failed. Check subscription eligibility."
    });
  }
});

router.post("/mock/cancel", async (req: AuthenticatedRequest, res) => {
  if (!(await mockAvailable())) {
    return res.status(403).json({
      success: false,
      message: "Mock payments are unavailable."
    });
  }

  try {
    const data = await cancelMockAutopay({
      storeId: req.auth!.storeId,
      userId: req.auth!.userId
    });

    return res.json({ success: true, data });
  } catch {
    return res.status(409).json({
      success: false,
      message: "Test AutoPay cancellation failed."
    });
  }
});

router.get(
  "/checkout/quote",
  async (req: AuthenticatedRequest, res) => {

    try {

      const quote = await getMerchantCheckoutQuote({
        storeId: req.auth!.storeId,
        userId: req.auth!.userId
      });

      return res.json({
        success: true,
        data: quote
      });

    } catch (error) {

      const message = error instanceof Error
        ? error.message
        : "";

      const allowed = [
        "ACTIVE_OWNER_REQUIRED",
        "SUBSCRIPTION_REQUIRED",
        "SUBSCRIPTION_NOT_ELIGIBLE",
        "TAX_CONFIGURATION_REQUIRED",
        "REGIONAL_PRICE_REQUIRED",
        "PRICE_REVIEW_REQUIRED"
      ];

      if (allowed.includes(message)) {

        return res.status(409).json({
          success: false,
          code: message,
          message:
            "Subscription checkout requires review."
        });
      }

      return res.status(503).json({
        success: false,
        message: "Unable to prepare checkout."
      });
    }
  }
);

router.get(
  "/checkout/status/:paymentId",
  async (req: AuthenticatedRequest, res) => {

    try {

      const paymentId = req.params.paymentId;

      if (typeof paymentId !== "string") {
        return res.status(400).json({
          success: false,
          message: "Invalid payment reference."
        });
      }

      const payment = await getMerchantPaymentStatus({
        storeId: req.auth!.storeId,
        userId: req.auth!.userId
      }, paymentId);

      return res.json({
        success: true,
        data: payment
      });

    } catch {

      return res.status(404).json({
        success: false,
        message: "Payment status unavailable."
      });
    }
  }
);

function localMerchantTestRequest(
  req: AuthenticatedRequest
) {

  const address = req.socket.remoteAddress ?? "";

  return (
    merchantCheckoutExecutionEnabled() &&
    [
      "127.0.0.1",
      "::1",
      "::ffff:127.0.0.1"
    ].includes(address) &&
    !req.headers["x-forwarded-for"] &&
    !req.headers["forwarded"]
  );
}

router.get(
  "/checkout/request/:requestId",
  async (req: AuthenticatedRequest, res) => {
    if (!localMerchantTestRequest(req)) {
      return res.status(503).json({
        success: false,
        code: "CHECKOUT_NOT_ENABLED"
      });
    }
    const parsed = z.string().uuid().safeParse(req.params.requestId);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        code: "INVALID_CHECKOUT_REQUEST_ID"
      });
    }
    try {
      const data = await getMerchantPaymentStatus({
        storeId: req.auth!.storeId,
        userId: req.auth!.userId
      }, parsed.data, "request");
      return res.json({ success: true, data });
    } catch {
      return res.status(404).json({
        success: false,
        code: "PAYMENT_REFERENCE_UNAVAILABLE"
      });
    }
  }
);

router.post(
  "/checkout/order",
  async (req: AuthenticatedRequest, res) => {

    if (!localMerchantTestRequest(req)) {
      return res.status(503).json({
        success: false,
        code: "CHECKOUT_NOT_ENABLED"
      });
    }

    const input = z.object({
      requestId: z.string().uuid(),
      consentAccepted: z.literal(true),
      expectedAmountMinor: z.number().int().min(100).max(10000000),
      expectedCycle: z.enum(["MONTHLY", "YEARLY"])
    }).strict().safeParse(req.body);

    if (!input.success) {
      return res.status(400).json({
        success: false,
        code: "INVALID_CHECKOUT_REQUEST"
      });
    }

    try {

      const identity = {
        storeId: req.auth!.storeId,
        userId: req.auth!.userId
      };

      const quote = await getMerchantCheckoutQuote(identity);

      if (
        !quote.checkoutAvailable ||
        quote.pendingPayment ||
        quote.mandateReviewRequired ||
        quote.addonReviewRequired ||
        quote.amountMinor !== input.data.expectedAmountMinor ||
        quote.billingCycle !== input.data.expectedCycle
      ) {
        return res.status(409).json({
          success: false,
          code: "CHECKOUT_REVIEW_REQUIRED"
        });
      }

      const data = await prepareMerchantTestOrder({
        ...identity,
        requestId: input.data.requestId,
        expectedAmountMinor: input.data.expectedAmountMinor,
        expectedCycle: input.data.expectedCycle
      });

      return res.json({
        success: true,
        data
      });

    } catch {

      return res.status(409).json({
        success: false,
        code: "ORDER_REVIEW_REQUIRED",
        message:
          "Check payment status before attempting another payment."
      });
    }
  }
);

router.post(
  "/checkout/verify",
  async (req: AuthenticatedRequest, res) => {

    if (!localMerchantTestRequest(req)) {
      return res.status(503).json({
        success: false,
        code: "CHECKOUT_NOT_ENABLED"
      });
    }

    const input = z.object({
      paymentId: z.string().regex(/^[A-Za-z0-9_-]{8,100}$/),
      gatewayOrderId: z.string().regex(/^order_[A-Za-z0-9]{8,80}$/),
      gatewayPaymentId: z.string().regex(/^pay_[A-Za-z0-9]{8,80}$/),
      signature: z.string().regex(/^[A-Fa-f0-9]{64}$/)
    }).strict().safeParse(req.body);

    if (!input.success) {
      return res.status(400).json({
        success: false,
        code: "INVALID_PAYMENT_VERIFICATION"
      });
    }

    try {

      const data = await verifyMerchantTestCheckout({
        storeId: req.auth!.storeId,
        userId: req.auth!.userId,
        ...input.data
      });

      return res.json({
        success: true,
        data
      });

    } catch {

      return res.status(409).json({
        success: false,
        code: "PAYMENT_RECONCILIATION_REQUIRED",
        message:
          "Payment verification requires review. Do not pay again."
      });
    }
  }
);

router.post(
  "/checkout/recovery",
  async (req: AuthenticatedRequest, res) => {

    if (!localMerchantTestRequest(req)) {
      return res.status(503).json({
        success: false,
        code: "CHECKOUT_NOT_ENABLED"
      });
    }

    const input = z.object({
      paymentId: z.string().regex(/^[A-Za-z0-9_-]{8,100}$/),
      action: z.enum(["INSPECT", "ACTIVATE"])
    }).strict().safeParse(req.body);

    if (!input.success) {
      return res.status(400).json({
        success: false,
        code: "INVALID_RECOVERY_REQUEST"
      });
    }

    try {

      const identity = {
        storeId: req.auth!.storeId,
        userId: req.auth!.userId,
        paymentId: input.data.paymentId
      };

      const data = input.data.action === "ACTIVATE"
        ? await recoverMerchantTestActivation(identity)
        : await inspectMerchantTestRecovery(identity);

      return res.json({
        success: true,
        data
      });

    } catch {

      return res.status(409).json({
        success: false,
        code: "PAYMENT_RECOVERY_REVIEW_REQUIRED"
      });
    }
  }
);

export default router;
