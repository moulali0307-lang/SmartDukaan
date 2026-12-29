import { createHash } from "node:crypto";

import {
  fetchRazorpayTestOrder,
  fetchOneTimeRazorpayPayment,
  verifyOneTimePaymentSignature,
  verifyRazorpayWebhookSignature
} from "./razorpayGateway.service.js";

function assertTestMode() {
  if (
    process.env.NODE_ENV !== "test" ||
    process.env.ENABLE_RAZORPAY_TEST_ORDERS !== "true" ||
    process.env.ENABLE_PROVIDER_PAYMENT_VERIFICATION !== "true"
  ) {
    throw new Error("PROVIDER_VERIFICATION_DISABLED");
  }
}

function validOrderId(id: string) {
  return (
    typeof id === "string" &&
    /^order_[a-zA-Z0-9]{8,80}$/.test(id)
  );
}

function validPaymentId(id: string) {
  return (
    typeof id === "string" &&
    /^pay_[a-zA-Z0-9]{8,80}$/.test(id)
  );
}

export async function verifyProviderTestPayment(input: {
  orderId: string;
  paymentId: string;
  signature: string;
  amountMinor: number;
  receipt: string;
  currency: "INR";
}) {
  assertTestMode();

  if (
    !input ||
    !validOrderId(input.orderId) ||
    !validPaymentId(input.paymentId) ||
    !Number.isSafeInteger(input.amountMinor) ||
    input.amountMinor < 100 ||
    input.amountMinor > 10000000 ||
    input.currency !== "INR" ||
    !/^MBT-[a-f0-9]{32}$/.test(input.receipt) ||
    !/^[a-fA-F0-9]{64}$/.test(input.signature)
  ) {
    throw new Error("INVALID_PROVIDER_PAYMENT_INPUT");
  }

  const expected = { ...input };

  if (!verifyOneTimePaymentSignature(
    expected.orderId,
    expected.paymentId,
    expected.signature
  )) {
    throw new Error("INVALID_CHECKOUT_SIGNATURE");
  }

  const order = await fetchRazorpayTestOrder(
    expected.orderId
  );

  if (
    !order ||
    order.id !== expected.orderId ||
    order.amount !== expected.amountMinor ||
    order.currency !== expected.currency ||
    order.receipt !== expected.receipt ||
    order.status !== "paid"
  ) {
    throw new Error("PROVIDER_ORDER_MISMATCH");
  }

  const payment = await fetchOneTimeRazorpayPayment(
    expected.paymentId
  );

  if (
    !payment ||
    payment.id !== expected.paymentId ||
    payment.order_id !== expected.orderId ||
    payment.amount !== expected.amountMinor ||
    payment.currency !== expected.currency ||
    payment.status !== "captured" ||
    payment.captured !== true ||
    payment.amount_refunded !== 0
  ) {
    throw new Error("PROVIDER_CAPTURE_MISMATCH");
  }

  return Object.freeze({
    state: "TEST_PROVIDER_RESPONSE_VALIDATED",
    orderId: expected.orderId,
    paymentId: expected.paymentId,
    amountMinor: expected.amountMinor,
    currency: expected.currency,
    mode: "TEST" as const,
    signatureVerified: true,
    providerResponseValidated: true,
    databaseVerified: false,
    paymentPersistenceAllowed: false,
    subscriptionActivationAllowed: false,
    automaticRetryAllowed: false,
    productionActivationAllowed: false,
    realMoneyCollected: false
  });
}

export function validateProviderTestWebhook(input: {
  rawBody: Buffer;
  signature: string;
  eventId: string;
}) {
  assertTestMode();

  if (
    !input ||
    !Buffer.isBuffer(input.rawBody) ||
    input.rawBody.length === 0 ||
    input.rawBody.length > 262144 ||
    !/^[a-zA-Z0-9_-]{8,150}$/.test(input.eventId) ||
    !/^[a-fA-F0-9]{64}$/.test(input.signature)
  ) {
    throw new Error("INVALID_WEBHOOK_INPUT");
  }

  const rawBody = Buffer.from(input.rawBody);

  if (!verifyRazorpayWebhookSignature(
    rawBody,
    input.signature
  )) {
    throw new Error("INVALID_WEBHOOK_SIGNATURE");
  }

  const event = JSON.parse(
    rawBody.toString("utf8")
  );

  if (
    !event ||
    event.entity !== "event" ||
    typeof event.event !== "string"
  ) {
    throw new Error("INVALID_WEBHOOK_EVENT");
  }

  if (![
    "payment.captured",
    "payment.failed",
    "order.paid"
  ].includes(event.event)) {
    throw new Error("UNSUPPORTED_WEBHOOK_EVENT");
  }

  const payment = event.payload?.payment?.entity;

  if (
    !payment ||
    !validPaymentId(payment.id) ||
    !validOrderId(payment.order_id) ||
    payment.currency !== "INR" ||
    !Number.isSafeInteger(payment.amount) ||
    payment.amount < 100 ||
    payment.amount > 10000000
  ) {
    throw new Error("INVALID_WEBHOOK_PAYMENT");
  }

  if (
    event.event === "payment.failed" &&
    (payment.status !== "failed" ||
      payment.captured !== false ||
      payment.amount_refunded !== 0)
  ) {
    throw new Error("WEBHOOK_STATUS_MISMATCH");
  }

  if (
    event.event !== "payment.failed" &&
    (
      payment.status !== "captured" ||
      payment.captured !== true ||
      payment.amount_refunded !== 0
    )
  ) {
    throw new Error("WEBHOOK_CAPTURE_MISMATCH");
  }

  if (event.event === "order.paid") {
    const order = event.payload?.order?.entity;

    if (
      !order ||
      order.id !== payment.order_id ||
      order.currency !== payment.currency ||
      order.amount !== payment.amount ||
      order.status !== "paid"
    ) {
      throw new Error("WEBHOOK_ORDER_MISMATCH");
    }
  }

  return Object.freeze({
    state: "SIGNED_TEST_WEBHOOK_VALIDATED",
    eventId: input.eventId,
    eventType: event.event,
    orderId: payment.order_id,
    paymentId: payment.id,
    amountMinor: payment.amount,
    currency: payment.currency,
    payloadHash: createHash("sha256")
      .update(rawBody)
      .digest("hex"),
    mode: "TEST" as const,
    signatureVerified: true,
    providerVerified: false,
    databaseVerified: false,
    duplicateEventCheckPassed: false,
    reconciliationRequired: true,
    subscriptionActivationAllowed: false,
    realMoneyCollected: false
  });
}