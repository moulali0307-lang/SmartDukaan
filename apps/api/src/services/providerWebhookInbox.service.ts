import { prisma } from "../lib/prisma.js";
import {
  validateProviderTestWebhook
} from "./providerPaymentVerification.service.js";

type WebhookInput = Parameters<
  typeof validateProviderTestWebhook
>[0];

// Called under the event-ID lock. A changed payload must never reuse an inbox row.
export function assertMatchingWebhook(
  previous: { payloadHash: string | null; eventType: string; gatewayPaymentId: string | null },
  verified: Pick<ReturnType<typeof validateProviderTestWebhook>, "payloadHash" | "eventType" | "paymentId">
): void {
  if (previous.payloadHash !== verified.payloadHash ||
      previous.eventType !== verified.eventType ||
      previous.gatewayPaymentId !== verified.paymentId) {
    throw new Error("WEBHOOK_EVENT_PAYLOAD_CONFLICT");
  }
}

function assertEnabled(): void {
  if (
    process.env.NODE_ENV !== "test" ||
    process.env.ENABLE_RAZORPAY_TEST_ORDERS !== "true" ||
    process.env.ENABLE_PROVIDER_PAYMENT_VERIFICATION !== "true" ||
    process.env.ENABLE_PROVIDER_WEBHOOK_INBOX !== "true"
  ) {
    throw new Error("PROVIDER_WEBHOOK_INBOX_DISABLED");
  }
}

export async function receiveProviderTestWebhook(
  input: WebhookInput
) {
  assertEnabled();

  const verified = await validateProviderTestWebhook(input);

  if (
    verified.signatureVerified !== true ||
    verified.mode !== "TEST"
  ) {
    throw new Error("WEBHOOK_SIGNATURE_NOT_VERIFIED");
  }

  return prisma.$transaction(async (tx) => {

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

    if (
      !identity ||
      identity.db !== "manabusiness_payment_test" ||
      identity.role !== "mb_payment_runtime" ||
      identity.host !== "127.0.0.1" ||
      Number(identity.port) !== 5432 ||
      identity.main_access !== false
    ) {
      throw new Error("WEBHOOK_DATABASE_ISOLATION_FAILED");
    }

    await tx.$queryRaw`
      SELECT pg_advisory_xact_lock(
        hashtextextended(
          ${"razorpay-test-webhook:" + verified.eventId},
          0
        )
      )::text AS locked
    `;

    const previous = await tx.paymentWebhookEvent.findFirst({
      where: {
        gateway: "RAZORPAY",
        gatewayMode: "TEST",
        gatewayEventId: verified.eventId
      }
    });

    if (previous) {

      assertMatchingWebhook(previous, verified);

      return Object.freeze({
        state: "WEBHOOK_ALREADY_RECEIVED",
        inboxId: previous.id,
        eventId: verified.eventId,
        reused: true,
        mode: "TEST",
        signatureVerified: true,
        duplicateEventCheckPassed: true,
        reconciliationRequired: true,
        subscriptionActivationAllowed: false,
        realMoneyCollected: false
      });
    }

    await tx.$queryRaw`
      SELECT pg_advisory_xact_lock(
        hashtextextended(
          ${"razorpay-test-payload:" + verified.payloadHash},
          0
        )
      )::text AS locked
    `;

    const replay = await tx.paymentWebhookEvent.findFirst({
      where: {
        gateway: "RAZORPAY",
        gatewayMode: "TEST",
        payloadHash: verified.payloadHash
      }
    });

    if (replay) {
      throw new Error("WEBHOOK_PAYLOAD_REPLAY");
    }

    const event = await tx.paymentWebhookEvent.create({
      data: {
        gateway: "RAZORPAY",
        gatewayMode: "TEST",
        gatewayEventId: verified.eventId,
        eventType: verified.eventType,
        payloadHash: verified.payloadHash,
        gatewayPaymentId: verified.paymentId,
        status: "RECEIVED",
        attempts: 0
      }
    });

    return Object.freeze({
      state: "WEBHOOK_RECEIVED",
      inboxId: event.id,
      eventId: verified.eventId,
      reused: false,
      mode: "TEST",
      signatureVerified: true,
      duplicateEventCheckPassed: true,
      reconciliationRequired: true,
      subscriptionActivationAllowed: false,
      realMoneyCollected: false
    });

  }, {
    isolationLevel: "ReadCommitted",
    maxWait: 5000,
    timeout: 15000
  });
}
