import { prisma } from "../lib/prisma.js";

import {
  fetchRazorpayTestOrder,
  fetchOneTimeRazorpayPayment
} from "./razorpayGateway.service.js";

import {
  calculateActivationPeriod
} from "./subscriptionActivationPeriod.service.js";

type Input = {
  storeId: string;
  userId: string;
  paymentId: string;
};

const captureAction = "PROVIDER_TEST_CAPTURE_VERIFIED";
const activationAction = "PROVIDER_TEST_SUBSCRIPTION_ACTIVATED";

function requireCondition(
  condition: unknown,
  message: string
): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

function metadata(value: unknown): Record<string, unknown> {
  requireCondition(
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value),
    "INVALID_PAYMENT_METADATA"
  );

  return value as Record<string, unknown>;
}

function assertEnabled() {
  requireCondition(
    process.env.NODE_ENV === "test" &&
    process.env.ENABLE_RAZORPAY_TEST_ORDERS === "true" &&
    process.env.ENABLE_PROVIDER_PAYMENT_VERIFICATION === "true" &&
    process.env.ENABLE_PROVIDER_SUBSCRIPTION_ACTIVATION === "true",
    "PROVIDER_ACTIVATION_DISABLED"
  );
}

export async function activateProviderTestSubscription(
  input: Input
) {

  assertEnabled();

  const safe = { ...input };

  for (const value of [
    safe.storeId,
    safe.userId,
    safe.paymentId
  ]) {
    requireCondition(
      typeof value === "string" &&
      /^[A-Za-z0-9_-]{8,100}$/.test(value),
      "INVALID_ACTIVATION_ID"
    );
  }

  return prisma.$transaction(async tx => {

    const rows = await tx.$queryRaw<Array<{
      db: string;
      role: string;
      host: string;
      port: number;
      main_access: boolean;
    }>>`
      SELECT
        current_database() AS db,
        current_user AS role,
        host(inet_server_addr()) AS host,
        inet_server_port() AS port,
        has_database_privilege(
          current_user,
          'manabusiness',
          'CONNECT'
        ) AS main_access
    `;

    const identity = rows[0];

    requireCondition(
      identity &&
      identity.db === "manabusiness_payment_test" &&
      identity.role === "mb_payment_runtime" &&
      identity.host === "127.0.0.1" &&
      Number(identity.port) === 5432 &&
      identity.main_access === false,
      "PROVIDER_DATABASE_ISOLATION_FAILED"
    );

    const owner = await tx.user.findFirst({
      where: {
        id: safe.userId,
        storeId: safe.storeId,
        role: "OWNER",
        isActive: true
      }
    });

    requireCondition(owner, "ACTIVE_OWNER_REQUIRED");

    const initial = await tx.subscriptionPayment.findFirst({
      where: {
        id: safe.paymentId,
        subscription: {
          storeId: safe.storeId
        }
      }
    });

    requireCondition(initial, "PAYMENT_NOT_FOUND");

    await tx.$queryRaw`
      SELECT pg_advisory_xact_lock(
        hashtextextended(
          ${"subscription-activation:" + initial.subscriptionId},
          0
        )
      )::text AS locked
    `;

    await tx.$queryRaw`
      SELECT pg_advisory_xact_lock(
        hashtextextended(
          ${"payment-order:" + initial.id},
          0
        )
      )::text AS locked
    `;

    const payment = await tx.subscriptionPayment.findUnique({
      where: { id: initial.id },
      include: {
        subscription: {
          include: { store: true }
        }
      }
    });

    requireCondition(payment, "PAYMENT_NOT_FOUND");

    const verifiedPaymentId: string = payment.id;
    const verifiedRequestId: string = payment.requestId;

    const sub = payment.subscription;

    requireCondition(
      sub.storeId === safe.storeId &&
      sub.store.status === "ACTIVE" &&
      sub.store.slug.startsWith("payment-test-") &&
      sub.store.currency === "INR" &&
      payment.currency === "INR" &&
      sub.currency === "INR" &&
      payment.gateway === "RAZORPAY_TEST" &&
      sub.autoRenew === false &&
      sub.cancelledAt === null &&
      sub.billingCycle === payment.billingCycle,
      "PAYMENT_NOT_ELIGIBLE"
    );

    const orderId = payment.gatewayOrderId;

    requireCondition(
      orderId &&
      /^order_[A-Za-z0-9]{8,80}$/.test(orderId),
      "PROVIDER_ORDER_REQUIRED"
    );

    const amountMinor = Number(
      payment.totalAmount.mul(100).toString()
    );

    requireCondition(
      Number.isSafeInteger(amountMinor) &&
      amountMinor >= 100 &&
      amountMinor <= 10000000 &&
      payment.amount.add(payment.taxAmount)
        .equals(payment.totalAmount),
      "INVALID_PAYMENT_AMOUNT"
    );

    const events = await tx.subscriptionEvent.findMany({
      where: {
        subscriptionId: sub.id,
        action: {
          in: [
            "TEST_PAYMENT_RESERVED",
            "TEST_PAYMENT_ORDER_CLAIMED",
            "PROVIDER_TEST_ORDER_LINKED",
            captureAction,
            activationAction,
            "TEST_PAYMENT_ORDER_OUTCOME_UNKNOWN"
          ]
        },
        metadata: {
          path: ["paymentId"],
          equals: payment.id
        }
      }
    });

    function one(action: string) {
      const matches = events.filter(e => e.action === action);

      requireCondition(
        matches.length === 1,
        "REQUIRED_PAYMENT_EVIDENCE_MISSING"
      );

      const event = matches[0];

      requireCondition(event, "PAYMENT_EVIDENCE_MISSING");

      const m = metadata(event.metadata);

      requireCondition(
        m.paymentId === verifiedPaymentId &&
        m.requestId === verifiedRequestId &&
        m.amountMinor === amountMinor &&
        m.mode === "TEST" &&
        m.realMoneyCollected === false,
        "PAYMENT_EVIDENCE_MISMATCH"
      );

      return { event, m };
    }

    requireCondition(
      !events.some(
        e => e.action === "TEST_PAYMENT_ORDER_OUTCOME_UNKNOWN"
      ),
      "MANUAL_RECONCILIATION_REQUIRED"
    );

    one("TEST_PAYMENT_RESERVED");

    const claim = one("TEST_PAYMENT_ORDER_CLAIMED");
    const link = one("PROVIDER_TEST_ORDER_LINKED");
    const evidence = one(captureAction);

    const receipt =
      "MBT-" + payment.requestId.replaceAll("-", "");

    const gatewayPaymentId = evidence.m.gatewayPaymentId;
    const checkoutSignatureVerified = evidence.m.signatureVerified === true;
    const providerApiReconciled =
      process.env.ENABLE_PROVIDER_API_RECONCILIATION === "true" &&
      evidence.m.signatureVerified === false &&
      evidence.m.verificationSource === "PROVIDER_API_RECONCILIATION" &&
      evidence.m.providerApiReconciled === true;

    requireCondition(
      typeof gatewayPaymentId === "string" &&
      /^pay_[A-Za-z0-9]{8,80}$/.test(gatewayPaymentId) &&
      claim.m.receipt === receipt &&
      link.m.receipt === receipt &&
      link.m.claimId === claim.event.id &&
      link.m.gatewayOrderId === orderId &&
      link.m.synthetic === false &&
      evidence.m.gatewayOrderId === orderId &&
      evidence.m.currency === "INR" &&
      evidence.m.synthetic === false &&
      (checkoutSignatureVerified || providerApiReconciled) &&
      evidence.m.providerVerified === true &&
      evidence.m.paymentMarkedPaid === false &&
      evidence.m.subscriptionActivated === false,
      "INVALID_PROVIDER_CAPTURE_EVIDENCE"
    );

    const order = await fetchRazorpayTestOrder(orderId);

    requireCondition(
      order.id === orderId &&
      order.receipt === receipt &&
      order.amount === amountMinor &&
      order.currency === "INR" &&
      order.status === "paid",
      "PROVIDER_ORDER_RECONCILIATION_FAILED"
    );

    const captured = await fetchOneTimeRazorpayPayment(
      gatewayPaymentId
    );

    requireCondition(
      captured.id === gatewayPaymentId &&
      captured.order_id === orderId &&
      captured.amount === amountMinor &&
      captured.currency === "INR" &&
      captured.status === "captured" &&
      captured.captured === true &&
      captured.amount_refunded === 0,
      "PROVIDER_CAPTURE_RECONCILIATION_FAILED"
    );

    const activations = events.filter(
      e => e.action === activationAction
    );

    if (payment.status === "PAID") {

      const existing = one(activationAction);

      requireCondition(
        payment.gatewayPaymentId === gatewayPaymentId &&
        existing.m.gatewayPaymentId === gatewayPaymentId &&
        existing.m.gatewayOrderId === orderId &&
        existing.m.evidenceId === evidence.event.id &&
        existing.m.periodStartedAt ===
          payment.periodStartedAt?.toISOString() &&
        existing.m.periodEndsAt ===
          payment.periodEndsAt?.toISOString(),
        "EXISTING_ACTIVATION_INCONSISTENT"
      );

      return {
        state: "PROVIDER_ACTIVATION_REUSED",
        reused: true,
        providerVerified: true,
        paymentStatus: payment.status,
        subscriptionStatus: sub.status,
        periodStartedAt: payment.periodStartedAt,
        periodEndsAt: payment.periodEndsAt,
        realMoneyCollected: false,
        productionActivationAllowed: false
      };
    }

    requireCondition(
      payment.status === "PENDING" &&
      payment.gatewayPaymentId === null &&
      payment.paidAt === null &&
      activations.length === 0 &&
      [
        "PENDING_AUTHORIZATION",
        "TRIAL",
        "ACTIVE",
        "GRACE_PERIOD",
        "EXPIRED"
      ].includes(sub.status),
      "NEW_ACTIVATION_NOT_ELIGIBLE"
    );

    const duplicate = await tx.subscriptionPayment.findUnique({
      where: { gatewayPaymentId }
    });

    requireCondition(
      !duplicate,
      "GATEWAY_PAYMENT_ALREADY_ASSIGNED"
    );

    requireCondition(
      await tx.subscriptionMandate.count({
        where: { subscriptionId: sub.id }
      }) === 0,
      "MANDATE_CONFLICT"
    );

    requireCondition(
      await tx.subscriptionAddon.count({
        where: { subscriptionId: sub.id }
      }) === 0,
      "ADDON_CONFLICT"
    );

    const now = new Date();

    const period = calculateActivationPeriod({
      now,
      cycle: payment.billingCycle,
      status: sub.status,
      trialStartedAt: sub.trialStartedAt,
      trialEndsAt: sub.trialEndsAt,
      periodStartedAt: sub.periodStartedAt,
      periodEndsAt: sub.periodEndsAt,
      graceEndsAt: sub.graceEndsAt,
      autoRenew: false
    });

    const paymentUpdate =
      await tx.subscriptionPayment.updateMany({
        where: {
          id: payment.id,
          status: "PENDING",
          gatewayPaymentId: null,
          gatewayOrderId: orderId,
          updatedAt: payment.updatedAt
        },
        data: {
          status: "PAID",
          gatewayPaymentId,
          paidAt: now,
          periodStartedAt: period.paymentPeriodStartedAt,
          periodEndsAt: period.paymentPeriodEndsAt
        }
      });

    requireCondition(
      paymentUpdate.count === 1,
      "PAYMENT_UPDATE_CONFLICT"
    );

    const subscriptionUpdate =
      await tx.subscription.updateMany({
        where: {
          id: sub.id,
          storeId: safe.storeId,
          status: sub.status,
          updatedAt: sub.updatedAt,
          autoRenew: false,
          cancelledAt: null
        },
        data: {
          status: "ACTIVE",
          periodStartedAt: period.subscriptionPeriodStartedAt,
          periodEndsAt: period.subscriptionPeriodEndsAt,
          graceEndsAt: null
        }
      });

    requireCondition(
      subscriptionUpdate.count === 1,
      "SUBSCRIPTION_UPDATE_CONFLICT"
    );

    await tx.subscriptionEvent.create({
      data: {
        subscriptionId: sub.id,
        action: activationAction,
        actorType: "USER",
        actorId: safe.userId,
        metadata: {
          paymentId: payment.id,
          requestId: payment.requestId,
          evidenceId: evidence.event.id,
          gatewayOrderId: orderId,
          gatewayPaymentId,
          amountMinor,
          currency: "INR",
          billingCycle: payment.billingCycle,
          previousStatus: sub.status,
          previousTrialEndsAt:
            sub.trialEndsAt?.toISOString() ?? null,
          previousPeriodStartedAt:
            sub.periodStartedAt?.toISOString() ?? null,
          previousPeriodEndsAt:
            sub.periodEndsAt?.toISOString() ?? null,
          previousGraceEndsAt:
            sub.graceEndsAt?.toISOString() ?? null,
          preservedTrial: period.preservedTrial,
          preservedPaidPeriod: period.preservedPaidPeriod,
          continuousAccess: period.continuousAccess,
          subscriptionPeriodStartedAt:
            period.subscriptionPeriodStartedAt.toISOString(),
          subscriptionPeriodEndsAt:
            period.subscriptionPeriodEndsAt.toISOString(),
          paidAt: now.toISOString(),
          periodStartedAt:
            period.paymentPeriodStartedAt.toISOString(),
          periodEndsAt:
            period.paymentPeriodEndsAt.toISOString(),
          mode: "TEST",
          synthetic: false,
          signatureVerified: checkoutSignatureVerified,
          verificationSource: providerApiReconciled
            ? "PROVIDER_API_RECONCILIATION"
            : "CHECKOUT_SIGNATURE",
          providerApiReconciled,
          providerVerified: true,
          databaseVerified: true,
          paymentMarkedPaid: true,
          subscriptionActivated: true,
          autoRenew: false,
          realMoneyCollected: false,
          productionActivationAllowed: false
        }
      }
    });

    return {
      state: "PROVIDER_SUBSCRIPTION_ACTIVATED",
      reused: false,
      providerVerified: true,
      paymentStatus: "PAID",
      subscriptionStatus: "ACTIVE",
      periodStartedAt: period.paymentPeriodStartedAt,
      periodEndsAt: period.paymentPeriodEndsAt,
      realMoneyCollected: false,
      productionActivationAllowed: false
    };

  }, {
    isolationLevel: "Serializable",
    maxWait: 5000,
    timeout: 45000
  });
}
