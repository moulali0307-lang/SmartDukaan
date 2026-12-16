export type ExpectedSyntheticPayment = {
  orderId: string;
  amountMinor: number;
  currency: "INR";
};

export type SyntheticCapturedPayment = {
  id: string;
  order_id: string;
  amount: number;
  currency: string;
  status: string;
  captured: boolean;
  amount_refunded: number;
};

export function validateSyntheticCapturedPayment(
  expected: ExpectedSyntheticPayment,
  payment: SyntheticCapturedPayment
) {
  if (
    process.env.NODE_ENV !== "test" ||
    process.env.ENABLE_RAZORPAY_TEST_ORDERS !== "true" ||
    process.env.ENABLE_SYNTHETIC_CAPTURE_VALIDATION !== "true"
  ) {
    throw new Error("SYNTHETIC_CAPTURE_VALIDATION_DISABLED");
  }

  if (
    !expected ||
    typeof expected !== "object" ||
    !payment ||
    typeof payment !== "object"
  ) {
    throw new Error("INVALID_PAYMENT_PAYLOAD");
  }

  if (
    typeof expected.orderId !== "string" ||
    !/^order_mock_[a-zA-Z0-9_]{8,80}$/.test(
      expected.orderId
    )
  ) {
    throw new Error("SYNTHETIC_ORDER_REQUIRED");
  }

  if (
    typeof payment.id !== "string" ||
    !/^pay_mock_[a-zA-Z0-9_]{8,80}$/.test(
      payment.id
    )
  ) {
    throw new Error("SYNTHETIC_PAYMENT_REQUIRED");
  }

  if (
    !Number.isSafeInteger(expected.amountMinor) ||
    expected.amountMinor < 100 ||
    expected.amountMinor > 10000000
  ) {
    throw new Error("INVALID_EXPECTED_AMOUNT");
  }

  if (payment.order_id !== expected.orderId) {
    throw new Error("PAYMENT_ORDER_MISMATCH");
  }

  if (
    expected.currency !== "INR" ||
    payment.currency !== expected.currency
  ) {
    throw new Error("PAYMENT_CURRENCY_MISMATCH");
  }

  if (
    !Number.isSafeInteger(payment.amount) ||
    payment.amount !== expected.amountMinor
  ) {
    throw new Error("PAYMENT_AMOUNT_MISMATCH");
  }

  if (
    payment.status !== "captured" ||
    payment.captured !== true
  ) {
    throw new Error("PAYMENT_NOT_CAPTURED");
  }

  if (
    !Number.isSafeInteger(payment.amount_refunded) ||
    payment.amount_refunded !== 0
  ) {
    throw new Error("PAYMENT_REFUND_NOT_ALLOWED");
  }

  return Object.freeze({
    state: "SYNTHETIC_CAPTURE_VALIDATED" as const,
    orderId: expected.orderId,
    paymentId: payment.id,
    amountMinor: expected.amountMinor,
    currency: "INR" as const,
    mode: "TEST" as const,
    synthetic: true,
    payloadValidationPassed: true,
    signatureVerified: false,
    providerVerified: false,
    databaseVerified: false,
    paymentPersistenceAllowed: false,
    subscriptionActivationAllowed: false,
    checkoutAvailable: false,
    automaticRetryAllowed: false,
    realMoneyCollected: false
  });
}