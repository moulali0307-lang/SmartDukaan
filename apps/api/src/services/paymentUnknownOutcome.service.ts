import { prisma } from "../lib/prisma.js";
import { Prisma } from "../generated/prisma/index.js";

type UnknownOutcomeInput = {
  storeId: string;
  userId: string;
  paymentId: string;
  claimId: string;
  reason:
    | "GATEWAY_TIMEOUT"
    | "NETWORK_FAILURE"
    | "INVALID_GATEWAY_RESPONSE"
    | "ORDER_LINK_FAILURE"
    | "UNKNOWN_PROVIDER_OUTCOME";
};

const allowedReasons = new Set([
  "GATEWAY_TIMEOUT",
  "NETWORK_FAILURE",
  "INVALID_GATEWAY_RESPONSE",
  "ORDER_LINK_FAILURE",
  "UNKNOWN_PROVIDER_OUTCOME"
]);

export async function recordTestPaymentUnknownOutcome(
  input: UnknownOutcomeInput
) {
  if (
    process.env.NODE_ENV !== "test" ||
    process.env.ENABLE_RAZORPAY_TEST_ORDERS !== "true" ||
    process.env.ENABLE_SYNTHETIC_RECONCILIATION !== "true"
  ) {
    throw new Error("TEST_UNKNOWN_OUTCOME_DISABLED");
  }

  if (
    !/^[a-zA-Z0-9_-]{8,100}$/.test(input.paymentId) ||
    !/^[a-zA-Z0-9_-]{8,100}$/.test(input.claimId)
  ) {
    throw new Error("INVALID_RECONCILIATION_ID");
  }

  if (!allowedReasons.has(input.reason)) {
    throw new Error("INVALID_UNKNOWN_OUTCOME_REASON");
  }

  return prisma.$transaction(async tx => {

    const identity = await tx.$queryRaw<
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

    const db = identity[0];

    if (
      db?.database !== "manabusiness_payment_test" ||
      db?.role !== "mb_payment_runtime" ||
      db?.address !== "127.0.0.1" ||
      db?.port !== 5432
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
            store: true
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
      payment.periodEndsAt ||
      payment.subscription.autoRenew ||
      payment.subscription.store.status !== "ACTIVE" ||
      payment.subscription.store.currency !== "INR" ||
      payment.subscription.currency !== "INR" ||
      payment.subscription.billingCycle !== payment.billingCycle
    ) {
      throw new Error("PAYMENT_RECONCILIATION_NOT_ELIGIBLE");
    }

    const paymentId = payment.id;
    const requestId = payment.requestId;

    const receipt =
      "MBT-" + requestId.replace(/-/g, "");

    const amountMinor =
      payment.totalAmount.mul(100).toNumber();

    if (
      !Number.isSafeInteger(amountMinor) ||
      amountMinor < 100 ||
      amountMinor > 10000000 ||
      !/^MBT-[a-f0-9]{32}$/.test(receipt) ||
      !payment.amount.plus(payment.taxAmount)
        .equals(payment.totalAmount)
    ) {
      throw new Error("INVALID_PAYMENT_TOTAL");
    }

    const events = await tx.subscriptionEvent.findMany({
      where: {
        subscriptionId: payment.subscriptionId,
        action: {
          in: [
            "TEST_PAYMENT_RESERVED",
            "TEST_PAYMENT_ORDER_CLAIMED",
            "SYNTHETIC_TEST_ORDER_LINKED",
            "TEST_PAYMENT_ORDER_OUTCOME_UNKNOWN"
          ]
        },
        metadata: {
          path: ["paymentId"],
          equals: paymentId
        }
      },
      take: 100
    });

    const reservations = events.filter(
      e => e.action === "TEST_PAYMENT_RESERVED"
    );

    const claims = events.filter(
      e => e.action === "TEST_PAYMENT_ORDER_CLAIMED"
    );

    const links = events.filter(
      e => e.action === "SYNTHETIC_TEST_ORDER_LINKED"
    );

    const unknown = events.filter(
      e => e.action === "TEST_PAYMENT_ORDER_OUTCOME_UNKNOWN"
    );

    function validMetadata(value: Prisma.JsonValue | null) {
      if (
        !value ||
        typeof value !== "object" ||
        Array.isArray(value)
      ) {
        return false;
      }

      return (
        value.paymentId === paymentId &&
        value.requestId === requestId &&
        value.mode === "TEST" &&
        value.realMoneyCollected === false &&
        value.amountMinor === amountMinor
      );
    }

    if (
      events.length >= 100 ||
      reservations.length !== 1 ||
      claims.length !== 1 ||
      links.length > 1 ||
      unknown.length > 1 ||
      !events.every(e => validMetadata(e.metadata))
    ) {
      throw new Error("INCONSISTENT_PAYMENT_AUDIT");
    }

    const claim = claims[0];

    if (!claim || claim.id !== input.claimId) {
      throw new Error("VALID_ORDER_CLAIM_REQUIRED");
    }

    const claimMetadata = claim.metadata;

    if (
      !claimMetadata ||
      typeof claimMetadata !== "object" ||
      Array.isArray(claimMetadata) ||
      claimMetadata.receipt !== receipt ||
      claimMetadata.currency !== "INR"
    ) {
      throw new Error("INVALID_ORDER_CLAIM_METADATA");
    }

    if (payment.gatewayOrderId || links.length) {
      throw new Error("ORDER_ALREADY_LINKED_OR_INCONSISTENT");
    }

    const base = {
      paymentId,
      claimId: claim.id,
      receipt,
      amountMinor,
      currency: "INR" as const,
      mode: "TEST" as const,
      checkoutAvailable: false,
      automaticRetryAllowed: false,
      gatewayOrderCreationAllowed: false,
      subscriptionActivationAllowed: false,
      manualVerificationRequired: true
    };

    if (unknown.length === 1) {

      const existing = unknown[0];

      const metadata = existing?.metadata;

      if (
        !existing ||
        !metadata ||
        typeof metadata !== "object" ||
        Array.isArray(metadata) ||
        metadata.claimId !== claim.id ||
        metadata.receipt !== receipt ||
        metadata.currency !== "INR" ||
        typeof metadata.reason !== "string" ||
        !allowedReasons.has(metadata.reason)
      ) {
        throw new Error("INVALID_UNKNOWN_OUTCOME_AUDIT");
      }

      return {
        ...base,
        state: "RECONCILIATION_REQUIRED" as const,
        eventId: existing.id,
        reason: metadata.reason,
        reused: true
      };
    }

    const event = await tx.subscriptionEvent.create({
      data: {
        subscriptionId: payment.subscriptionId,
        action: "TEST_PAYMENT_ORDER_OUTCOME_UNKNOWN",
        actorType: "USER",
        actorId: input.userId,
        metadata: {
          paymentId,
          requestId,
          claimId: claim.id,
          receipt,
          amountMinor,
          currency: "INR",
          reason: input.reason,
          mode: "TEST",
          synthetic: true,
          realMoneyCollected: false,
          automaticRetryAllowed: false,
          manualVerificationRequired: true
        }
      }
    });

    return {
      ...base,
      state: "RECONCILIATION_REQUIRED" as const,
      eventId: event.id,
      reason: input.reason,
      reused: false
    };

  }, {
    isolationLevel:
      Prisma.TransactionIsolationLevel.ReadCommitted,
    maxWait: 5000,
    timeout: 15000
  });
}