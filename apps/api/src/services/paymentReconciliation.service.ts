import { prisma } from "../lib/prisma.js";
import { Prisma } from "../generated/prisma/index.js";

type ReconciliationInput = {
  storeId: string;
  userId: string;
  paymentId: string;
};

export async function inspectTestPaymentReconciliation(
  input: ReconciliationInput
) {
  if (
    process.env.NODE_ENV !== "test" ||
    process.env.ENABLE_RAZORPAY_TEST_ORDERS !== "true"
  ) {
    throw new Error("TEST_RECONCILIATION_DISABLED");
  }

  if (
    !/^[a-zA-Z0-9_-]{8,100}$/.test(input.paymentId)
  ) {
    throw new Error("INVALID_PAYMENT_ID");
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
      payment.currency !== "INR"
    ) {
      throw new Error("INVALID_TEST_PAYMENT");
    }

    const base = {
      paymentId: payment.id,
      subscriptionId: payment.subscriptionId,
      paymentStatus: payment.status,
      currency: payment.currency,
      totalAmount: payment.totalAmount.toFixed(2),
      mode: "TEST" as const,
      checkoutAvailable: false,
      automaticRetryAllowed: false,
      subscriptionActivationAllowed: false,
      gatewayOrderCreationAllowed: false
    };

    const result = (
      state: string,
      reason: string,
      extra: Record<string, unknown> = {}
    ) => ({
      ...base,
      state,
      reason,
      ...extra
    });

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
          equals: payment.id
        }
      },
      orderBy: {
        createdAt: "asc"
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

    const amountMinor =
      payment.totalAmount.mul(100).toNumber();

    const receipt =
      "MBT-" + payment.requestId.replace(/-/g, "");

    const verifiedPaymentId = payment.id;
    const verifiedRequestId = payment.requestId;

    function validMetadata(value: Prisma.JsonValue | null) {
      if (
        !value ||
        typeof value !== "object" ||
        Array.isArray(value)
      ) {
        return false;
      }

      return (
        value.paymentId === verifiedPaymentId &&
        value.requestId === verifiedRequestId &&
        value.mode === "TEST" &&
        value.realMoneyCollected === false &&
        value.amountMinor === amountMinor
      );
    }

    if (
      !Number.isSafeInteger(amountMinor) ||
      amountMinor < 100 ||
      amountMinor > 10000000 ||
      !payment.amount.plus(payment.taxAmount)
        .equals(payment.totalAmount) ||
      !/^MBT-[a-f0-9]{32}$/.test(receipt)
    ) {
      return result(
        "BLOCKED",
        "INVALID_PAYMENT_TOTAL_OR_RECEIPT"
      );
    }

    if (
      events.length >= 100 ||
      reservations.length !== 1 ||
      claims.length > 1 ||
      links.length > 1 ||
      unknown.length > 1 ||
      !events.every(e => validMetadata(e.metadata))
    ) {
      return result(
        "BLOCKED",
        "INCONSISTENT_PAYMENT_AUDIT"
      );
    }

    if (payment.status !== "PENDING") {
      return result(
        "TERMINAL_PAYMENT_STATE",
        "NEW_ORDER_NOT_ALLOWED"
      );
    }

    if (
      payment.gatewayPaymentId ||
      payment.paidAt ||
      payment.periodStartedAt ||
      payment.periodEndsAt
    ) {
      return result(
        "BLOCKED",
        "INCONSISTENT_PENDING_PAYMENT"
      );
    }

    if (
      payment.subscription.store.status !== "ACTIVE" ||
      payment.subscription.store.currency !== "INR" ||
      payment.subscription.currency !== "INR" ||
      payment.subscription.autoRenew ||
      payment.subscription.billingCycle !== payment.billingCycle ||
      ![
        "PENDING_AUTHORIZATION",
        "TRIAL",
        "ACTIVE",
        "GRACE_PERIOD",
        "EXPIRED"
      ].includes(payment.subscription.status)
    ) {
      return result(
        "BLOCKED",
        "SUBSCRIPTION_CONFIGURATION_CONFLICT"
      );
    }

    const claim = claims[0];

    if (!claim) {
      if (
        payment.gatewayOrderId ||
        links.length ||
        unknown.length
      ) {
        return result(
          "BLOCKED",
          "ORDER_EXISTS_WITHOUT_CLAIM"
        );
      }

      return result(
        "RESERVED_UNCLAIMED",
        "FRESH_CLAIM_VALIDATION_REQUIRED"
      );
    }

    const claimMetadata = claim.metadata;

    if (
      !claimMetadata ||
      typeof claimMetadata !== "object" ||
      Array.isArray(claimMetadata) ||
      claimMetadata.receipt !== receipt ||
      claimMetadata.currency !== "INR"
    ) {
      return result(
        "BLOCKED",
        "INVALID_ORDER_CLAIM_METADATA"
      );
    }

    if (payment.gatewayOrderId) {

      const linked = links[0]?.metadata;

      if (
        !/^order_mock_[a-zA-Z0-9_]{8,80}$/
          .test(payment.gatewayOrderId) ||
        links.length !== 1 ||
        !linked ||
        typeof linked !== "object" ||
        Array.isArray(linked) ||
        linked.synthetic !== true ||
        linked.claimId !== claim.id ||
        linked.gatewayOrderId !== payment.gatewayOrderId ||
        linked.receipt !== receipt ||
        linked.currency !== "INR"
      ) {
        return result(
          "BLOCKED",
          "UNVERIFIED_GATEWAY_ORDER_LINK"
        );
      }

      return result(
        "SYNTHETIC_ORDER_LINKED",
        "TEST_ORDER_ONLY",
        {
          claimId: claim.id,
          gatewayOrderId: payment.gatewayOrderId,
          receipt,
          amountMinor,
          synthetic: true
        }
      );
    }

    if (links.length) {
      return result(
        "BLOCKED",
        "LINK_EVENT_WITHOUT_GATEWAY_ORDER"
      );
    }

    if (unknown.length) {
      const metadata = unknown[0]?.metadata;

      if (
        !metadata ||
        typeof metadata !== "object" ||
        Array.isArray(metadata) ||
        metadata.claimId !== claim.id ||
        metadata.receipt !== receipt ||
        metadata.currency !== "INR"
      ) {
        return result(
          "BLOCKED",
          "INVALID_UNKNOWN_OUTCOME_AUDIT"
        );
      }
    }

    return result(
      "RECONCILIATION_REQUIRED",
      unknown.length
        ? "GATEWAY_OUTCOME_UNKNOWN"
        : "CLAIM_EXISTS_WITHOUT_LINKED_ORDER",
      {
        claimId: claim.id,
        receipt,
        amountMinor,
        manualVerificationRequired: true
      }
    );

  }, {
    isolationLevel:
      Prisma.TransactionIsolationLevel.ReadCommitted,
    maxWait: 5000,
    timeout: 15000
  });
}