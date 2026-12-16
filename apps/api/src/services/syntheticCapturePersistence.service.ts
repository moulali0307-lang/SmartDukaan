import { prisma } from "../lib/prisma.js";
import { Prisma } from "../generated/prisma/index.js";

import {
  verifySyntheticCapturedPaymentInTransaction
} from "./syntheticCaptureVerification.service.js";

type CaptureInput = Parameters<
  typeof verifySyntheticCapturedPaymentInTransaction
>[1];

function requirePersistence() {

  if (
    process.env.NODE_ENV !== "test" ||
    process.env.ENABLE_RAZORPAY_TEST_ORDERS !== "true" ||
    process.env.ENABLE_SYNTHETIC_CAPTURE_VALIDATION !== "true" ||
    process.env.ENABLE_SYNTHETIC_CAPTURE_VERIFICATION !== "true" ||
    process.env.ENABLE_SYNTHETIC_CAPTURE_PERSISTENCE !== "true"
  ) {
    throw new Error(
      "SYNTHETIC_CAPTURE_PERSISTENCE_DISABLED"
    );
  }
}

export async function persistSyntheticCapture(
  input: CaptureInput
) {

  requirePersistence();

  if (
    !input ||
    typeof input !== "object" ||
    typeof input.storeId !== "string" ||
    typeof input.userId !== "string" ||
    typeof input.paymentId !== "string" ||
    !/^[a-zA-Z0-9_-]{8,100}$/.test(input.storeId) ||
    !/^[a-zA-Z0-9_-]{8,100}$/.test(input.userId) ||
    !/^[a-zA-Z0-9_-]{8,100}$/.test(input.paymentId) ||
    !input.capturedPayment ||
    typeof input.capturedPayment !== "object" ||
    typeof input.capturedPayment.id !== "string" ||
    !/^pay_mock_[a-zA-Z0-9_]{8,80}$/.test(
      input.capturedPayment.id
    )
  ) {
    throw new Error(
      "INVALID_CAPTURE_PERSISTENCE_INPUT"
    );
  }

  // Copy the supplied values before asynchronous execution.

  const safeInput: CaptureInput = {
    storeId: input.storeId,
    userId: input.userId,
    paymentId: input.paymentId,
    signature: input.signature,
    capturedPayment: {
      ...input.capturedPayment
    }
  };

  return prisma.$transaction(async tx => {

    const identity = await tx.$queryRaw<
      Array<{
        db: string;
        role: string;
        address: string;
        port: number;
        main_access: boolean;
      }>
    >`
      SELECT
        current_database() AS db,
        current_user AS role,
        host(inet_server_addr()) AS address,
        inet_server_port() AS port,
        has_database_privilege(
          current_user,
          'manabusiness',
          'CONNECT'
        ) AS main_access
    `;

    const db = identity[0];

    if (
      db?.db !== "manabusiness_payment_test" ||
      db?.role !== "mb_payment_runtime" ||
      db?.address !== "127.0.0.1" ||
      db?.port !== 5432 ||
      db?.main_access !== false
    ) {
      throw new Error("TEST_DATABASE_REQUIRED");
    }

    // Serialize competing uses of the same gateway payment ID.

    const gatewayLock =
      `synthetic-capture:${safeInput.capturedPayment.id}`;

    await tx.$queryRaw`
      SELECT pg_advisory_xact_lock(
        hashtextextended(${gatewayLock}, 0)
      )::text AS locked
    `;

    // Verification also acquires the existing payment-order lock.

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
      verified.realMoneyCollected !== false
    ) {
      throw new Error("CAPTURE_VERIFICATION_REQUIRED");
    }

    const internalPaymentId =
      verified.internalPaymentId;

    const gatewayPaymentId =
      verified.paymentId;

    const payment =
      await tx.subscriptionPayment.findUnique({
        where: {
          id: internalPaymentId
        }
      });

    if (
      !payment ||
      payment.status !== "PENDING" ||
      payment.gateway !== "RAZORPAY_TEST" ||
      payment.gatewayOrderId !== verified.orderId ||
      payment.gatewayPaymentId !== null ||
      payment.paidAt !== null
    ) {
      throw new Error(
        "CAPTURE_PERSISTENCE_NOT_ELIGIBLE"
      );
    }

    const action =
      "SYNTHETIC_CAPTURE_EVIDENCE_RECORDED";

    const existingForPayment =
      await tx.subscriptionEvent.findMany({
        where: {
          action,
          metadata: {
            path: ["paymentId"],
            equals: internalPaymentId
          }
        },
        take: 2
      });

    const existingForGateway =
      await tx.subscriptionEvent.findMany({
        where: {
          action,
          metadata: {
            path: ["gatewayPaymentId"],
            equals: gatewayPaymentId
          }
        },
        take: 2
      });

    if (
      existingForPayment.length > 1 ||
      existingForGateway.length > 1
    ) {
      throw new Error(
        "CAPTURE_EVIDENCE_INCONSISTENT"
      );
    }

    const existingPayment =
      existingForPayment[0];

    const existingGateway =
      existingForGateway[0];

    const safeResult = {
      internalPaymentId,
      gatewayPaymentId,
      gatewayOrderId: verified.orderId,
      subscriptionId: verified.subscriptionId,
      amountMinor: verified.amountMinor,
      currency: "INR" as const,
      mode: "TEST" as const,
      synthetic: true,
      signatureVerified: true,
      databaseVerified: true,
      providerVerified: false,
      paymentMarkedPaid: false,
      subscriptionActivationAllowed: false,
      checkoutAvailable: false,
      automaticRetryAllowed: false,
      realMoneyCollected: false
    };

    if (existingPayment) {

      const metadata = existingPayment.metadata;

      if (
        !metadata ||
        typeof metadata !== "object" ||
        Array.isArray(metadata) ||
        existingPayment.subscriptionId !==
          verified.subscriptionId ||
        metadata.paymentId !== internalPaymentId ||
        metadata.requestId !== payment.requestId ||
        metadata.gatewayOrderId !== verified.orderId ||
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
        throw new Error(
          "CAPTURE_EVIDENCE_INCONSISTENT"
        );
      }

      if (
        metadata.gatewayPaymentId !== gatewayPaymentId
      ) {
        throw new Error(
          "PAYMENT_CAPTURE_ALREADY_RECORDED"
        );
      }

      if (
        !existingGateway ||
        existingGateway.id !== existingPayment.id
      ) {
        throw new Error(
          "CAPTURE_EVIDENCE_INCONSISTENT"
        );
      }

      return Object.freeze({
        ...safeResult,
        state: "CAPTURE_EVIDENCE_ALREADY_RECORDED" as const,
        eventId: existingPayment.id,
        reused: true
      });
    }

    if (existingGateway) {
      throw new Error(
        "GATEWAY_CAPTURE_ALREADY_ASSIGNED"
      );
    }

    const event =
      await tx.subscriptionEvent.create({
        data: {
          subscriptionId: verified.subscriptionId,
          action,
          actorType: "USER",
          actorId: safeInput.userId,
          metadata: {
            paymentId: internalPaymentId,
            requestId: payment.requestId,
            gatewayPaymentId,
            gatewayOrderId: verified.orderId,
            claimId: verified.claimId,
            amountMinor: verified.amountMinor,
            currency: "INR",
            mode: "TEST",
            synthetic: true,
            signatureVerified: true,
            databaseVerified: true,
            providerVerified: false,
            paymentMarkedPaid: false,
            subscriptionActivationAllowed: false,
            realMoneyCollected: false
          }
        }
      });

    return Object.freeze({
      ...safeResult,
      state: "CAPTURE_EVIDENCE_RECORDED" as const,
      eventId: event.id,
      reused: false
    });

  }, {
    isolationLevel:
      Prisma.TransactionIsolationLevel.ReadCommitted,
    maxWait: 5000,
    timeout: 20000
  });
}