import {
  createHmac,
  timingSafeEqual
} from "node:crypto";

import { prisma } from "../lib/prisma.js";
import { Prisma } from "../generated/prisma/index.js";

import {
  validateSyntheticCapturedPayment,
  type SyntheticCapturedPayment
} from "./capturedPaymentValidation.service.js";

type VerificationInput = {
  storeId: string;
  userId: string;
  paymentId: string;
  signature: string;
  capturedPayment: SyntheticCapturedPayment;
};

function requireSyntheticVerification() {

  if (
    process.env.NODE_ENV !== "test" ||
    process.env.ENABLE_RAZORPAY_TEST_ORDERS !== "true" ||
    process.env.ENABLE_SYNTHETIC_CAPTURE_VALIDATION !== "true" ||
    process.env.ENABLE_SYNTHETIC_CAPTURE_VERIFICATION !== "true"
  ) {
    throw new Error(
      "SYNTHETIC_CAPTURE_VERIFICATION_DISABLED"
    );
  }
}

export function verifySyntheticCaptureSignature(
  orderId: string,
  gatewayPaymentId: string,
  signature: string
) {

  requireSyntheticVerification();

  const secret =
    process.env.SYNTHETIC_CAPTURE_SIGNING_SECRET;

  if (
    !secret ||
    !/^[a-fA-F0-9]{64}$/.test(secret)
  ) {
    throw new Error(
      "SYNTHETIC_SIGNING_SECRET_REQUIRED"
    );
  }

  if (
    typeof orderId !== "string" ||
    !/^order_mock_[a-zA-Z0-9_]{8,80}$/.test(orderId) ||
    typeof gatewayPaymentId !== "string" ||
    !/^pay_mock_[a-zA-Z0-9_]{8,80}$/.test(
      gatewayPaymentId
    )
  ) {
    throw new Error("SYNTHETIC_IDENTIFIERS_REQUIRED");
  }

  if (
    typeof signature !== "string" ||
    !/^[a-fA-F0-9]{64}$/.test(signature)
  ) {
    return false;
  }

  const expected = createHmac(
    "sha256",
    secret
  )
    .update(`${orderId}|${gatewayPaymentId}`)
    .digest();

  const supplied = Buffer.from(signature, "hex");

  return timingSafeEqual(expected, supplied);
}

export async function verifySyntheticCapturedPaymentInTransaction(
  tx: Prisma.TransactionClient,
  input: VerificationInput
) {

  requireSyntheticVerification();

  if (
    !input ||
    typeof input !== "object" ||
    typeof input.paymentId !== "string" ||
    typeof input.storeId !== "string" ||
    typeof input.userId !== "string" ||
    !/^[a-zA-Z0-9_-]{8,100}$/.test(input.storeId) ||
    !/^[a-zA-Z0-9_-]{8,100}$/.test(input.userId) ||
    !/^[a-zA-Z0-9_-]{8,100}$/.test(
      input.paymentId
    ) ||
    !input.capturedPayment ||
    typeof input.capturedPayment !== "object"
  ) {
    throw new Error("INVALID_CAPTURE_VERIFICATION_INPUT");
  }



    const identity = await tx.$queryRaw<
      Array<{
        database: string;
        role: string;
        address: string;
        port: number;
        main_access: boolean;
      }>
    >`
      SELECT
        current_database() AS database,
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
      db?.database !== "manabusiness_payment_test" ||
      db?.role !== "mb_payment_runtime" ||
      db?.address !== "127.0.0.1" ||
      db?.port !== 5432 ||
      db?.main_access !== false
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

    const lockKey =
      `payment-order:${input.paymentId}`;

    await tx.$queryRaw`
      SELECT pg_advisory_xact_lock(
        hashtextextended(${lockKey}, 0)
      )::text AS locked
    `;

    const payment =
      await tx.subscriptionPayment.findFirst({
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
      payment.status !== "PENDING" ||
      payment.currency !== "INR" ||
      payment.paidAt ||
      payment.gatewayPaymentId ||
      payment.periodStartedAt ||
      payment.periodEndsAt ||
      payment.subscription.autoRenew ||
      payment.subscription.currency !== "INR" ||
      payment.subscription.billingCycle !==
        payment.billingCycle ||
      payment.subscription.store.status !== "ACTIVE" ||
      payment.subscription.store.currency !== "INR" ||
      ![
        "PENDING_AUTHORIZATION",
        "TRIAL",
        "ACTIVE",
        "GRACE_PERIOD",
        "EXPIRED"
      ].includes(payment.subscription.status)
    ) {
      throw new Error("PAYMENT_CAPTURE_NOT_ELIGIBLE");
    }

    const orderId = payment.gatewayOrderId;

    if (
      !orderId ||
      !/^order_mock_[a-zA-Z0-9_]{8,80}$/.test(orderId)
    ) {
      throw new Error("SYNTHETIC_LINKED_ORDER_REQUIRED");
    }

    const paymentId = payment.id;
    const requestId = payment.requestId;

    const amountMinor =
      payment.totalAmount.mul(100).toNumber();

    const receipt =
      "MBT-" + requestId.replace(/-/g, "");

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

    function validMetadata(
      value: Prisma.JsonValue | null
    ) {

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
        value.amountMinor === amountMinor &&
        value.mode === "TEST" &&
        value.realMoneyCollected === false
      );
    }

    if (
      events.length !== 3 ||
      reservations.length !== 1 ||
      claims.length !== 1 ||
      links.length !== 1 ||
      unknown.length !== 0 ||
      !events.every(e => validMetadata(e.metadata))
    ) {
      throw new Error("CAPTURE_AUDIT_INCONSISTENT");
    }

    const claim = claims[0];
    const link = links[0];

    if (!claim || !link) {
      throw new Error("CAPTURE_AUDIT_INCONSISTENT");
    }

    const claimMetadata = claim.metadata;
    const linkMetadata = link.metadata;

    if (
      !claimMetadata ||
      typeof claimMetadata !== "object" ||
      Array.isArray(claimMetadata) ||
      claimMetadata.receipt !== receipt ||
      claimMetadata.currency !== "INR"
    ) {
      throw new Error("INVALID_CAPTURE_CLAIM");
    }

    if (
      !linkMetadata ||
      typeof linkMetadata !== "object" ||
      Array.isArray(linkMetadata) ||
      linkMetadata.claimId !== claim.id ||
      linkMetadata.gatewayOrderId !== orderId ||
      linkMetadata.receipt !== receipt ||
      linkMetadata.currency !== "INR" ||
      linkMetadata.synthetic !== true
    ) {
      throw new Error("INVALID_CAPTURE_ORDER_LINK");
    }

    const validated =
      validateSyntheticCapturedPayment(
        {
          orderId,
          amountMinor,
          currency: "INR"
        },
        input.capturedPayment
      );

    const signatureVerified =
      verifySyntheticCaptureSignature(
        orderId,
        validated.paymentId,
        input.signature
      );

    if (!signatureVerified) {
      throw new Error("PAYMENT_SIGNATURE_INVALID");
    }

    const duplicate =
      await tx.subscriptionPayment.findUnique({
        where: {
          gatewayPaymentId: validated.paymentId
        },
        select: {
          id: true
        }
      });

    if (duplicate) {
      throw new Error("GATEWAY_PAYMENT_ALREADY_ASSIGNED");
    }

    return Object.freeze({
      ...validated,
      state: "SYNTHETIC_CAPTURE_VERIFIED" as const,
      internalPaymentId: paymentId,
      subscriptionId: payment.subscriptionId,
      storeId: input.storeId,
      claimId: claim.id,
      signatureVerified: true,
      databaseVerified: true,
      duplicatePaymentIdCheckPassed: true,
      providerVerified: false,
      paymentPersistenceAllowed: false,
      subscriptionActivationAllowed: false,
      realMoneyCollected: false
    });

}

export async function verifySyntheticCapturedPayment(
  input: VerificationInput
) {
  requireSyntheticVerification();

  if (
    !input ||
    typeof input !== "object" ||
    typeof input.paymentId !== "string" ||
    !/^[a-zA-Z0-9_-]{8,100}$/.test(input.paymentId) ||
    !input.capturedPayment ||
    typeof input.capturedPayment !== "object"
  ) {
    throw new Error("INVALID_CAPTURE_VERIFICATION_INPUT");
  }

  return prisma.$transaction(
    tx => verifySyntheticCapturedPaymentInTransaction(
      tx,
      input
    ),
    {
      isolationLevel:
        Prisma.TransactionIsolationLevel.ReadCommitted,
      maxWait: 5000,
      timeout: 15000
    }
  );
}