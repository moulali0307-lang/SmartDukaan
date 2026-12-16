import { randomUUID } from "node:crypto";
import { prisma } from "../lib/prisma.js";
import { Prisma } from "../generated/prisma/index.js";
import { calculateOneTimePayment } from "./oneTimePayment.service.js";

export async function reserveTestSubscriptionPayment(input: {
  storeId: string;
  userId: string;
  requestId: string;
  expectedAmountMinor?: number;
  expectedCycle?: "MONTHLY" | "YEARLY";
}) {
  if (
    !["development", "test"].includes(
      process.env.NODE_ENV ?? ""
    ) ||
    process.env.ENABLE_RAZORPAY_TEST_ORDERS !== "true"
  ) {
    throw new Error("TEST_PAYMENT_RESERVATION_DISABLED");
  }

  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
      .test(input.requestId)
  ) {
    throw new Error("INVALID_PAYMENT_REQUEST_ID");
  }

  if (
    (input.expectedAmountMinor === undefined) !==
    (input.expectedCycle === undefined)
  ) {
    throw new Error("INCOMPLETE_EXPECTED_QUOTE");
  }

  if (
    input.expectedAmountMinor !== undefined &&
    (
      !Number.isSafeInteger(input.expectedAmountMinor) ||
      input.expectedAmountMinor < 100 ||
      input.expectedAmountMinor > 10000000 ||
      !["MONTHLY", "YEARLY"].includes(
        input.expectedCycle ?? ""
      )
    )
  ) {
    throw new Error("INVALID_EXPECTED_QUOTE");
  }

  const requestId = input.requestId.toLowerCase();

  return prisma.$transaction(async tx => {
    const db = await tx.$queryRaw<
      Array<{ database: string; role: string; address: string; port: number }>
    >`SELECT current_database() AS database, current_user AS role, host(inet_server_addr()) AS address, inet_server_port() AS port`;

    if (db[0]?.database !== "manabusiness_payment_test" || db[0]?.role !== "mb_payment_runtime" || db[0]?.address !== "127.0.0.1" || db[0]?.port !== 5432) {
      throw new Error("TEST_DATABASE_REQUIRED");
    }

    const owner = await tx.user.findFirst({
      where: {
        id: input.userId,
        storeId: input.storeId,
        role: "OWNER",
        isActive: true
      }
    });

    if (!owner) {
      throw new Error("PAYMENT_OWNER_REQUIRED");
    }

    const store = await tx.store.findFirst({
      where: {
        id: input.storeId,
        status: "ACTIVE"
      }
    });

    if (!store || store.currency !== "INR") {
      throw new Error("PAYMENT_STORE_UNAVAILABLE");
    }

    const subscription = await tx.subscription.findUnique({
      where: {
        storeId: input.storeId
      },
      include: {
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

    const existing = await tx.subscriptionPayment.findUnique({
      where: { requestId }
    });

    if (existing) {

      if (
        input.expectedAmountMinor !== undefined &&
        (
          !existing.totalAmount.mul(100).equals(
            input.expectedAmountMinor
          ) ||
          existing.billingCycle !== input.expectedCycle
        )
      ) {
        throw new Error("PAYMENT_QUOTE_CHANGED");
      }
      if (
        existing.subscriptionId !== subscription.id ||
        existing.gateway !== "RAZORPAY_TEST"
      ) {
        throw new Error("PAYMENT_REQUEST_CONFLICT");
      }

      return {
        payment: existing,
        reused: true,
        gatewayOrderCreationAllowed: false,
        mode: "TEST" as const
      };
    }

    if (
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

    if (
      subscription.autoRenew ||
      subscription.currency !== "INR"
    ) {
      throw new Error("SUBSCRIPTION_PAYMENT_CONFLICT");
    }

    const country = subscription.billingCountry;

    if (
      !country ||
      country.code !== "IN" ||
      country.currency !== "INR" ||
      country.name !== store.country ||
      !country.isEnabled ||
      !country.launchApproved
    ) {
      throw new Error("BILLING_COUNTRY_UNAVAILABLE");
    }

    if (
      !subscription.plan.isActive ||
      !subscription.plan.isPublic
    ) {
      throw new Error("SUBSCRIPTION_PLAN_UNAVAILABLE");
    }

    const pending = await tx.subscriptionPayment.findFirst({
      where: {
        subscriptionId: subscription.id,
        status: "PENDING"
      }
    });

    if (pending) {
      throw new Error("PENDING_PAYMENT_REQUIRES_REVIEW");
    }

    const mandate = await tx.subscriptionMandate.findFirst({
      where: {
        subscriptionId: subscription.id,
        status: {
          in: [
            "CREATED",
            "AUTHORIZATION_PENDING",
            "AUTHORIZED",
            "ACTIVE",
            "PAUSED"
          ]
        }
      }
    });

    if (mandate) {
      throw new Error("EXISTING_MANDATE_REQUIRES_REVIEW");
    }

    const addon = await tx.subscriptionAddon.findFirst({
      where: {
        subscriptionId: subscription.id,
        isActive: true
      }
    });

    if (addon) {
      throw new Error("ADDON_PAYMENT_REQUIRES_REVIEW");
    }

    const price = await tx.subscriptionPlanPrice.findUnique({
      where: {
        planId_countryId: {
          planId: subscription.planId,
          countryId: country.id
        }
      }
    });

    if (
      !price ||
      !price.isActive ||
      price.currency !== "INR"
    ) {
      throw new Error("REGIONAL_PRICE_UNAVAILABLE");
    }

    const tax = country.taxSetting;

    if (
      !tax ||
      !tax.isConfigured ||
      tax.taxInclusive !== price.taxInclusive
    ) {
      throw new Error("TAX_CONFIGURATION_REQUIRED");
    }

    const agreedPrice = subscription.agreedPrice;

    const currentPrice =
      subscription.billingCycle === "MONTHLY"
        ? price.monthlyPrice
        : price.yearlyPrice;

    if (!agreedPrice.equals(currentPrice)) {
      throw new Error("PRICE_REVIEW_REQUIRED");
    }

    const quote = calculateOneTimePayment({
      price: agreedPrice.toString(),
      taxRate: tax.subscriptionTaxRate.toString(),
      taxInclusive: price.taxInclusive,
      taxConfigured: tax.isConfigured,
      currency: "INR"
    });

    if (
      quote.amountMinor < 100 ||
      quote.amountMinor > 10000000
    ) {
      throw new Error("TEST_PAYMENT_LIMIT_EXCEEDED");
    }

    if (
      input.expectedAmountMinor !== undefined &&
      (
        quote.amountMinor !== input.expectedAmountMinor ||
        subscription.billingCycle !== input.expectedCycle
      )
    ) {
      throw new Error("PAYMENT_QUOTE_CHANGED");
    }

    if (subscription.cancelledAt) {
      throw new Error("SUBSCRIPTION_CANCELLED");
    }

const payment = await tx.subscriptionPayment.create({
      data: {
        subscriptionId: subscription.id,
        requestId,
        invoiceNumber: `TEST-${randomUUID()}`,
        amount: quote.amount,
        taxAmount: quote.taxAmount,
        totalAmount: quote.totalAmount,
        currency: "INR",
        status: "PENDING",
        billingCycle: subscription.billingCycle,
        gateway: "RAZORPAY_TEST"
      }
    });

    await tx.subscriptionEvent.create({
      data: {
        subscriptionId: subscription.id,
        action: "TEST_PAYMENT_RESERVED",
        actorType: "USER",
        actorId: input.userId,
        metadata: {
          paymentId: payment.id,
          requestId,
          planId: subscription.planId,
          subscriptionUpdatedAt:
            subscription.updatedAt.toISOString(),
          priceUpdatedAt:
            price.updatedAt.toISOString(),
          taxUpdatedAt:
            tax.updatedAt.toISOString(),
          amount: quote.amount,
          taxAmount: quote.taxAmount,
          totalAmount: quote.totalAmount,
          amountMinor: quote.amountMinor,
          billingCycle: subscription.billingCycle,
          mode: "TEST",
          realMoneyCollected: false
        }
      }
    });

    return {
      payment,
      reused: false,
      gatewayOrderCreationAllowed: false,
      mode: "TEST" as const
    };

  }, {
    isolationLevel:
      Prisma.TransactionIsolationLevel.Serializable,
    maxWait: 5000,
    timeout: 15000
  });
}