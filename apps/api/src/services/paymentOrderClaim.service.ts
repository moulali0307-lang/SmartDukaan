import { prisma } from "../lib/prisma.js";
import { Prisma } from "../generated/prisma/index.js";

export async function claimTestPaymentOrder(input: {
  storeId: string;
  userId: string;
  paymentId: string;
}) {
  if (
    !["development", "test"].includes(
      process.env.NODE_ENV ?? ""
    ) ||
    process.env.ENABLE_RAZORPAY_TEST_ORDERS !== "true"
  ) {
    throw new Error("TEST_ORDER_CLAIM_DISABLED");
  }

  if (
    !/^[a-zA-Z0-9_-]{8,100}$/.test(input.paymentId)
  ) {
    throw new Error("INVALID_PAYMENT_ID");
  }

  return prisma.$transaction(async tx => {

    const db = await tx.$queryRaw<
      Array<{
        database: string;
        role: string;
        address: string;
        port: number;
      }>
    >`
      SELECT
        current_database() AS database,
        current_user AS role,
        host(inet_server_addr()) AS address,
        inet_server_port() AS port
    `;

    if (
      db[0]?.database !== "manabusiness_payment_test" ||
      db[0]?.role !== "mb_payment_runtime" ||
      db[0]?.address !== "127.0.0.1" ||
      db[0]?.port !== 5432
    ) {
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

    const lockKey = `payment-order:${input.paymentId}`;

    await tx.$queryRaw`
      SELECT pg_advisory_xact_lock(
        hashtextextended(${lockKey}, 0)
      )::text AS locked
    `;

    const payment = await tx.subscriptionPayment.findFirst({
      where: {
        id: input.paymentId,
        subscription: {
          storeId: input.storeId
        }
      },
      include: {
        subscription: {
          include: {
            store: true,
            plan: true,
            billingCountry: {
              include: {
                taxSetting: true
              }
            }
          }
        }
      }
    });

    if (!payment) {
      throw new Error("PAYMENT_NOT_FOUND");
    }

    if (
      payment.gateway !== "RAZORPAY_TEST" ||
      payment.currency !== "INR" ||
      payment.status !== "PENDING" ||
      payment.gatewayPaymentId ||
      payment.paidAt ||
      payment.periodStartedAt ||
      payment.periodEndsAt
    ) {
      throw new Error("PAYMENT_ORDER_NOT_ELIGIBLE");
    }

    const subscription = payment.subscription;

    if (
      subscription.store.status !== "ACTIVE" ||
      subscription.store.currency !== "INR" ||
      subscription.autoRenew ||
      subscription.currency !== "INR" ||
      subscription.billingCycle !== payment.billingCycle ||
      ![
        "PENDING_AUTHORIZATION",
        "TRIAL",
        "ACTIVE",
        "GRACE_PERIOD",
        "EXPIRED"
      ].includes(subscription.status)
    ) {
      throw new Error("SUBSCRIPTION_ORDER_CONFLICT");
    }

    const country = subscription.billingCountry;

    if (
      !country ||
      country.code !== "IN" ||
      country.currency !== "INR" ||
      country.name !== subscription.store.country ||
      !country.isEnabled ||
      !country.launchApproved ||
      !country.taxSetting?.isConfigured ||
      !subscription.plan.isActive ||
      !subscription.plan.isPublic
    ) {
      throw new Error("PAYMENT_CONFIGURATION_CHANGED");
    }

    const reservation = await tx.subscriptionEvent.findMany({
      where: {
        subscriptionId: subscription.id,
        action: "TEST_PAYMENT_RESERVED",
        metadata: {
          path: ["paymentId"],
          equals: payment.id
        }
      },
      take: 2
    });

    if (reservation.length !== 1) {
      throw new Error("PAYMENT_RESERVATION_AUDIT_REQUIRED");
    }

    const snapshot = reservation[0]?.metadata;

    if (
      !snapshot ||
      typeof snapshot !== "object" ||
      Array.isArray(snapshot)
    ) {
      throw new Error("INVALID_PAYMENT_SNAPSHOT");
    }

    const regionalPrice = await tx.subscriptionPlanPrice.findUnique({
      where: {
        planId_countryId: {
          planId: subscription.planId,
          countryId: country.id
        }
      }
    });

    if (
      !regionalPrice ||
      !regionalPrice.isActive ||
      regionalPrice.currency !== "INR" ||
      regionalPrice.taxInclusive !== country.taxSetting.taxInclusive
    ) {
      throw new Error("REGIONAL_PRICE_UNAVAILABLE");
    }

    const amountMinor = payment.totalAmount.mul(100).toNumber();

    if (
      !Number.isSafeInteger(amountMinor) ||
      amountMinor < 100 ||
      amountMinor > 10000000 ||
      !payment.amount.plus(payment.taxAmount).equals(
        payment.totalAmount
      )
    ) {
      throw new Error("INVALID_RESERVED_PAYMENT_TOTAL");
    }

    if (
      snapshot.mode !== "TEST" ||
      snapshot.realMoneyCollected !== false ||
      snapshot.requestId !== payment.requestId ||
      snapshot.planId !== subscription.planId ||
      snapshot.billingCycle !== payment.billingCycle ||
      snapshot.amountMinor !== amountMinor ||
      snapshot.amount !== payment.amount.toFixed(2) ||
      snapshot.taxAmount !== payment.taxAmount.toFixed(2) ||
      snapshot.totalAmount !== payment.totalAmount.toFixed(2) ||
      snapshot.subscriptionUpdatedAt !==
        subscription.updatedAt.toISOString() ||
      snapshot.priceUpdatedAt !==
        regionalPrice.updatedAt.toISOString() ||
      snapshot.taxUpdatedAt !==
        country.taxSetting.updatedAt.toISOString()
    ) {
      throw new Error("PAYMENT_SNAPSHOT_CHANGED");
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

    const receipt = "MBT-" + payment.requestId.replace(/-/g, "");

    if (!/^[a-zA-Z0-9_-]{8,40}$/.test(receipt)) {
      throw new Error("INVALID_ORDER_RECEIPT");
    }

    if (payment.gatewayOrderId) {
      return {
        paymentId: payment.id,
        state: "ORDER_ALREADY_LINKED" as const,
        gatewayOrderId: payment.gatewayOrderId,
        gatewayOrderCreationAllowed: false,
        mode: "TEST" as const
      };
    }

    const existingClaim = await tx.subscriptionEvent.findFirst({
      where: {
        subscriptionId: subscription.id,
        action: "TEST_PAYMENT_ORDER_CLAIMED",
        metadata: {
          path: ["paymentId"],
          equals: payment.id
        }
      }
    });

    if (existingClaim) {
      return {
        paymentId: payment.id,
        state: "RECONCILIATION_REQUIRED" as const,
        gatewayOrderCreationAllowed: false,
        mode: "TEST" as const
      };
    }

    const claim = await tx.subscriptionEvent.create({
      data: {
        subscriptionId: subscription.id,
        action: "TEST_PAYMENT_ORDER_CLAIMED",
        actorType: "USER",
        actorId: input.userId,
        metadata: {
          paymentId: payment.id,
          requestId: payment.requestId,
          receipt,
          amountMinor,
          currency: payment.currency,
          mode: "TEST",
          realMoneyCollected: false
        }
      }
    });

    return {
      paymentId: payment.id,
      claimId: claim.id,
      receipt,
      amountMinor,
      currency: payment.currency,
      state: "ORDER_CLAIMED" as const,
      gatewayOrderCreationAllowed: false,
      mode: "TEST" as const
    };

  }, {
    isolationLevel:
      Prisma.TransactionIsolationLevel.ReadCommitted,
    maxWait: 5000,
    timeout: 15000
  });
}