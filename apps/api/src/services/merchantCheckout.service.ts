import { prisma } from "../lib/prisma.js";

import {
  calculateOneTimePayment
} from "./oneTimePayment.service.js";

type MerchantIdentity = {
  storeId: string;
  userId: string;
};

export function merchantCheckoutExecutionEnabled() {
  return (
    process.env.NODE_ENV === "test" &&
    process.env.ENABLE_MERCHANT_TEST_EXECUTION === "true" &&
    process.env.ENABLE_RAZORPAY_TEST_ORDERS === "true" &&
    process.env.ENABLE_PROVIDER_PAYMENT_VERIFICATION === "true" &&
    process.env.ENABLE_PROVIDER_SUBSCRIPTION_ACTIVATION === "true" &&
    /^rzp_test_[A-Za-z0-9]+$/.test(
      process.env.RAZORPAY_KEY_ID ?? ""
    ) &&
    /^postgresql:\/\/mb_payment_runtime:[A-Fa-f0-9]{64}@127\.0\.0\.1:5432\/manabusiness_payment_test$/.test(
      process.env.DATABASE_URL ?? ""
    )
  );
}

export async function getMerchantCheckoutQuote(
  identity: MerchantIdentity
) {

  return prisma.$transaction(async tx => {

    const owner = await tx.user.findFirst({
      where: {
        id: identity.userId,
        storeId: identity.storeId,
        role: "OWNER",
        isActive: true
      },
      select: { id: true }
    });

    if (!owner) {
      throw new Error("ACTIVE_OWNER_REQUIRED");
    }

    const subscription = await tx.subscription.findUnique({
      where: {
        storeId: identity.storeId
      },
      include: {
        store: true,
        plan: true,
        billingCountry: {
          include: {
            taxSetting: true
          }
        }
      }
    });

    if (!subscription) {
      throw new Error("SUBSCRIPTION_REQUIRED");
    }

    const country = subscription.billingCountry;
    const tax = country?.taxSetting;

    if (
      subscription.store.status !== "ACTIVE" ||
      subscription.currency !== "INR" ||
      subscription.store.currency !== "INR" ||
      subscription.autoRenew ||
      subscription.cancelledAt ||
      !country ||
      country.code !== "IN" ||
      !country.isEnabled ||
      !country.launchApproved ||
      !subscription.plan.isActive ||
      !subscription.plan.isPublic ||
      ![
        "PENDING_AUTHORIZATION",
        "TRIAL",
        "ACTIVE",
        "GRACE_PERIOD",
        "EXPIRED"
      ].includes(subscription.status)
    ) {
      throw new Error("SUBSCRIPTION_NOT_ELIGIBLE");
    }

    if (!tax || !tax.isConfigured) {
      throw new Error("TAX_CONFIGURATION_REQUIRED");
    }

    const regionalPrice =
      await tx.subscriptionPlanPrice.findFirst({
        where: {
          planId: subscription.planId,
          countryId: country.id,
          currency: "INR",
          isActive: true
        }
      });

    if (!regionalPrice) {
      throw new Error("REGIONAL_PRICE_REQUIRED");
    }

    const price = subscription.billingCycle === "YEARLY"
      ? regionalPrice.yearlyPrice
      : regionalPrice.monthlyPrice;

    if (
      !subscription.agreedPrice.equals(price) ||
      regionalPrice.taxInclusive !== tax.taxInclusive
    ) {
      throw new Error("PRICE_REVIEW_REQUIRED");
    }

    const pending =
      await tx.subscriptionPayment.count({
        where: {
          subscriptionId: subscription.id,
          status: "PENDING"
        }
      });

    const mandates =
      await tx.subscriptionMandate.count({
        where: {
          subscriptionId: subscription.id
        }
      });

    const addons =
      await tx.subscriptionAddon.count({
        where: {
          subscriptionId: subscription.id
        }
      });

    const quote = calculateOneTimePayment({
      price: price.toString(),
      taxRate: tax.subscriptionTaxRate.toString(),
      taxInclusive: tax.taxInclusive,
      taxConfigured: tax.isConfigured,
      currency: subscription.currency
    });

    return {
      storeId: identity.storeId,
      planName: subscription.plan.name,
      billingCycle: subscription.billingCycle,
      subscriptionStatus: subscription.status,
      taxName: tax.taxName,
      taxRate: tax.subscriptionTaxRate.toString(),
      ...quote,
      autoRenew: false,
      pendingPayment: pending > 0,
      mandateReviewRequired: mandates > 0,
      addonReviewRequired: addons > 0,
      checkoutAvailable:
        merchantCheckoutExecutionEnabled() &&
        subscription.store.slug.startsWith("payment-test-"),
      quoteOnly: true,
      paymentCreated: false,
      productionPaymentEnabled: false
    };

  }, {
    isolationLevel: "RepeatableRead",
    maxWait: 5000,
    timeout: 15000
  });
}

export async function getMerchantPaymentStatus(
  identity: MerchantIdentity,
  paymentId: string,
  lookup: "payment" | "request" = "payment"
) {

  if (
    !/^[A-Za-z0-9_-]{8,100}$/.test(paymentId) ||
    (lookup === "request" &&
      !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(paymentId))
  ) {
    throw new Error("INVALID_PAYMENT_ID");
  }

  const owner = await prisma.user.findFirst({
    where: {
      id: identity.userId,
      storeId: identity.storeId,
      role: "OWNER",
      isActive: true
    },
    select: { id: true }
  });

  if (!owner) {
    throw new Error("ACTIVE_OWNER_REQUIRED");
  }

  const payment =
    await prisma.subscriptionPayment.findFirst({
      where: {
        ...(lookup === "request"
          ? { requestId: paymentId, gateway: "RAZORPAY_TEST" }
          : { id: paymentId }),
        subscription: {
          storeId: identity.storeId,
          ...(lookup === "request"
            ? { store: { slug: { startsWith: "payment-test-" } } }
            : {})
        }
      },
      select: {
        id: true,
        invoiceNumber: true,
        status: true,
        amount: true,
        taxAmount: true,
        totalAmount: true,
        currency: true,
        billingCycle: true,
        paidAt: true,
        periodStartedAt: true,
        periodEndsAt: true,
        subscription: {
          select: {
            status: true,
            periodEndsAt: true,
            autoRenew: true
          }
        }
      }
    });

  if (!payment) {
    throw new Error("PAYMENT_NOT_FOUND");
  }

  return payment;
}
