import { prisma } from "../lib/prisma.js";

import {
  verifySyntheticCapturedPaymentInTransaction
} from "./syntheticCaptureVerification.service.js";

import {
  calculateActivationPeriod
} from "./subscriptionActivationPeriod.service.js";

type ActivationInput = Parameters<
  typeof verifySyntheticCapturedPaymentInTransaction
>[1];

const activationAction =
  "SYNTHETIC_SUBSCRIPTION_ACTIVATED";

export async function activateSyntheticSubscription(
  input: ActivationInput
) {

  if (
    process.env.NODE_ENV !== "test" ||
    process.env.ENABLE_RAZORPAY_TEST_ORDERS !== "true" ||
    process.env.ENABLE_SYNTHETIC_CAPTURE_VALIDATION !== "true" ||
    process.env.ENABLE_SYNTHETIC_CAPTURE_VERIFICATION !== "true" ||
    process.env.ENABLE_SYNTHETIC_SUBSCRIPTION_ACTIVATION !== "true"
  ) {
    throw new Error(
      "SYNTHETIC_SUBSCRIPTION_ACTIVATION_DISABLED"
    );
  }

  const validId = (value: unknown) =>
    typeof value === "string" &&
    /^[a-zA-Z0-9_-]{8,100}$/.test(value);

  if (
    !input ||
    !validId(input.storeId) ||
    !validId(input.userId) ||
    !validId(input.paymentId) ||
    !input.capturedPayment ||
    typeof input.capturedPayment.id !== "string" ||
    !/^pay_mock_[a-zA-Z0-9_]{8,80}$/.test(
      input.capturedPayment.id
    )
  ) {
    throw new Error("INVALID_ACTIVATION_INPUT");
  }

  const safeInput = {
    ...input,
    capturedPayment: {
      ...input.capturedPayment
    }
  };

  return prisma.$transaction(async tx => {

    const identity = await tx.$queryRaw<Array<{
      db: string;
      role: string;
      address: string;
      port: number;
      mainAccess: boolean;
    }>>`
      SELECT
        current_database() AS db,
        current_user AS role,
        host(inet_server_addr()) AS address,
        inet_server_port() AS port,
        has_database_privilege(
          current_user,
          'manabusiness',
          'CONNECT'
        ) AS "mainAccess"
    `;

    const d = identity[0];

    if (
      !d ||
      d.db !== "manabusiness_payment_test" ||
      d.role !== "mb_payment_runtime" ||
      d.address !== "127.0.0.1" ||
      d.port !== 5432 ||
      d.mainAccess !== false
    ) {
      throw new Error("TEST_DATABASE_REQUIRED");
    }

    const owner = await tx.user.findFirst({
      where: {
        id: safeInput.userId,
        storeId: safeInput.storeId,
        role: "OWNER",
        isActive: true
      }
    });

    if (!owner) {
      throw new Error("PAYMENT_OWNER_REQUIRED");
    }

    const initial = await tx.subscriptionPayment.findFirst({
      where: {
        id: safeInput.paymentId,
        subscription: {
          storeId: safeInput.storeId
        }
      },
      select: {
        id: true,
        subscriptionId: true
      }
    });

    if (!initial) {
      throw new Error("PAYMENT_NOT_FOUND");
    }

    // Serialize activation for the entire subscription.

    await tx.$queryRaw`
      SELECT pg_advisory_xact_lock(
        hashtextextended(
          ${`subscription-activation:${initial.subscriptionId}`},
          0
        )
      )::text AS locked
    `;

    // Use the same lock order as capture persistence.

    await tx.$queryRaw`
      SELECT pg_advisory_xact_lock(
        hashtextextended(
          ${`synthetic-capture:${safeInput.capturedPayment.id}`},
          0
        )
      )::text AS locked
    `;

    await tx.$queryRaw`
      SELECT pg_advisory_xact_lock(
        hashtextextended(
          ${`payment-order:${safeInput.paymentId}`},
          0
        )
      )::text AS locked
    `;

    const payment = await tx.subscriptionPayment.findFirst({
      where: {
        id: safeInput.paymentId,
        subscription: {
          storeId: safeInput.storeId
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

    const subscription = payment.subscription;

    if (
      payment.gateway !== "RAZORPAY_TEST" ||
      payment.currency !== "INR" ||
      subscription.currency !== "INR" ||
      subscription.store.status !== "ACTIVE" ||
      subscription.store.currency !== "INR" ||
      subscription.autoRenew !== false
    ) {
      throw new Error("ACTIVATION_NOT_ELIGIBLE");
    }

    const previousActivation =
      await tx.subscriptionEvent.findMany({
        where: {
          subscriptionId: subscription.id,
          action: activationAction,
          metadata: {
            path: ["paymentId"],
            equals: payment.id
          }
        },
        take: 2
      });

    // A paid payment must never extend validity again.

    if (
      payment.status === "PAID" ||
      previousActivation.length > 0
    ) {
      throw new Error(
        "PAYMENT_ALREADY_ACTIVATED_OR_INCONSISTENT"
      );
    }

    if (
      payment.status !== "PENDING" ||
      payment.paidAt !== null ||
      payment.gatewayPaymentId !== null ||
      payment.periodStartedAt !== null ||
      payment.periodEndsAt !== null
    ) {
      throw new Error("PAYMENT_NOT_PENDING");
    }

    const verified =
      await verifySyntheticCapturedPaymentInTransaction(
        tx,
        safeInput
      );

    if (
      verified.state !== "SYNTHETIC_CAPTURE_VERIFIED" ||
      verified.signatureVerified !== true ||
      verified.databaseVerified !== true ||
      verified.synthetic !== true ||
      verified.providerVerified !== false ||
      verified.realMoneyCollected !== false
    ) {
      throw new Error("CAPTURE_VERIFICATION_REQUIRED");
    }

    const evidence =
      await tx.subscriptionEvent.findMany({
        where: {
          subscriptionId: subscription.id,
          action: "SYNTHETIC_CAPTURE_EVIDENCE_RECORDED",
          metadata: {
            path: ["paymentId"],
            equals: payment.id
          }
        },
        take: 2
      });

    if (evidence.length !== 1) {
      throw new Error("CAPTURE_EVIDENCE_REQUIRED");
    }

    const evidenceEvent = evidence[0];

    if (!evidenceEvent) {
      throw new Error("CAPTURE_EVIDENCE_REQUIRED");
    }

    const metadata = evidenceEvent.metadata;

    if (
      !metadata ||
      typeof metadata !== "object" ||
      Array.isArray(metadata)
    ) {
      throw new Error("INVALID_CAPTURE_EVIDENCE");
    }

    if (
      metadata.paymentId !== payment.id ||
      metadata.requestId !== payment.requestId ||
      metadata.gatewayPaymentId !== verified.paymentId ||
      metadata.gatewayOrderId !== payment.gatewayOrderId ||
      metadata.claimId !== verified.claimId ||
      metadata.amountMinor !== verified.amountMinor ||
      metadata.currency !== "INR" ||
      metadata.mode !== "TEST" ||
      metadata.synthetic !== true ||
      metadata.signatureVerified !== true ||
      metadata.databaseVerified !== true ||
      metadata.providerVerified !== false ||
      metadata.paymentMarkedPaid !== false ||
      metadata.subscriptionActivationAllowed !== false ||
      metadata.realMoneyCollected !== false
    ) {
      throw new Error("CAPTURE_EVIDENCE_MISMATCH");
    }

    const duplicate = await tx.subscriptionPayment.findUnique({
      where: {
        gatewayPaymentId: verified.paymentId
      },
      select: {
        id: true
      }
    });

    if (duplicate) {
      throw new Error("GATEWAY_PAYMENT_ALREADY_ASSIGNED");
    }

    // Supported one-time subscription activation states.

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
      subscription.billingCycle !== payment.billingCycle
    ) {
      throw new Error("BILLING_CYCLE_MISMATCH");
    }

    const mandates = await tx.subscriptionMandate.count({
      where: {
        subscriptionId: subscription.id
      }
    });

    const addons = await tx.subscriptionAddon.count({
      where: {
        subscriptionId: subscription.id
      }
    });

    if (mandates !== 0 || addons !== 0) {
      throw new Error("MANDATE_OR_ADDON_CONFLICT");
    }

    const now = new Date();

    const period = calculateActivationPeriod({
      now,
      cycle: payment.billingCycle,
      status: subscription.status,
      trialStartedAt: subscription.trialStartedAt,
      trialEndsAt: subscription.trialEndsAt,
      periodStartedAt: subscription.periodStartedAt,
      periodEndsAt: subscription.periodEndsAt,
      graceEndsAt: subscription.graceEndsAt,
      autoRenew: subscription.autoRenew
    });

    const paymentUpdate =
      await tx.subscriptionPayment.updateMany({
        where: {
          id: payment.id,
          subscriptionId: subscription.id,
          status: "PENDING",
          gateway: "RAZORPAY_TEST",
          gatewayOrderId: payment.gatewayOrderId,
          gatewayPaymentId: null,
          paidAt: null,
          updatedAt: payment.updatedAt
        },
        data: {
          status: "PAID",
          gatewayPaymentId: verified.paymentId,
          paidAt: now,
          periodStartedAt:
            period.paymentPeriodStartedAt,
          periodEndsAt:
            period.paymentPeriodEndsAt
        }
      });

    if (paymentUpdate.count !== 1) {
      throw new Error("PAYMENT_ACTIVATION_CONFLICT");
    }

    const subscriptionUpdate =
      await tx.subscription.updateMany({
        where: {
          id: subscription.id,
          storeId: safeInput.storeId,
          status: subscription.status,
          autoRenew: false,
          updatedAt: subscription.updatedAt,
          periodStartedAt: subscription.periodStartedAt,
          periodEndsAt: subscription.periodEndsAt,
          trialStartedAt: subscription.trialStartedAt,
          trialEndsAt: subscription.trialEndsAt,
          graceEndsAt: subscription.graceEndsAt
        },
        data: {
          status: "ACTIVE",
          periodStartedAt:
            period.subscriptionPeriodStartedAt,
          periodEndsAt:
            period.subscriptionPeriodEndsAt,
          graceEndsAt: null
        }
      });

    if (subscriptionUpdate.count !== 1) {
      throw new Error("SUBSCRIPTION_ACTIVATION_CONFLICT");
    }

    const event = await tx.subscriptionEvent.create({
      data: {
        subscriptionId: subscription.id,
        action: activationAction,
        actorType: "USER",
        actorId: safeInput.userId,
        metadata: {
          paymentId: payment.id,
          requestId: payment.requestId,
          evidenceId: evidenceEvent.id,
          gatewayOrderId: payment.gatewayOrderId,
          gatewayPaymentId: verified.paymentId,
          amountMinor: verified.amountMinor,
          currency: "INR",
          billingCycle: payment.billingCycle,
          previousSubscriptionStatus: subscription.status,
          previousTrialEndsAt:
            subscription.trialEndsAt?.toISOString() ?? null,
          previousPeriodEndsAt:
            subscription.periodEndsAt?.toISOString() ?? null,
          previousGraceEndsAt:
            subscription.graceEndsAt?.toISOString() ?? null,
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
          synthetic: true,
          signatureVerified: true,
          databaseVerified: true,
          providerVerified: false,
          paymentMarkedPaid: true,
          subscriptionActivated: true,
          realMoneyCollected: false,
          productionActivationAllowed: false,
          autoRenew: false
        }
      }
    });

    return Object.freeze({
      state: "SYNTHETIC_SUBSCRIPTION_ACTIVATED",
      paymentId: payment.id,
      subscriptionId: subscription.id,
      eventId: event.id,
      evidenceId: evidenceEvent.id,
      paymentStatus: "PAID",
      subscriptionStatus: "ACTIVE",
      previousSubscriptionStatus: subscription.status,
      preservedTrial: period.preservedTrial,
      preservedPaidPeriod: period.preservedPaidPeriod,
      continuousAccess: period.continuousAccess,
      periodStartedAt:
        period.subscriptionPeriodStartedAt,
      periodEndsAt:
        period.subscriptionPeriodEndsAt,
      mode: "TEST",
      synthetic: true,
      autoRenew: false,
      providerVerified: false,
      realMoneyCollected: false,
      checkoutAvailable: false,
      productionActivationAllowed: false
    });

  }, {
    isolationLevel: "Serializable",
    maxWait: 5000,
    timeout: 20000
  });
}