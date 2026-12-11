import { randomUUID } from "node:crypto";

export function assertMockPaymentAllowed() {
  if (
    process.env.NODE_ENV !== "development" &&
    process.env.NODE_ENV !== "test"
  ) {
    throw new Error("MOCK_PAYMENT_ENVIRONMENT_BLOCKED");
  }

  if (
    process.env.ENABLE_MOCK_PAYMENTS !== "true"
  ) {
    throw new Error("MOCK_PAYMENTS_DISABLED");
  }
}

export type MockPaymentScenario =
  | "SUCCESS"
  | "FAILED"
  | "CANCELLED";

export function simulateMockPayment(input: {
  amountMinor: number;
  currency: string;
  scenario: MockPaymentScenario;
}) {
  assertMockPaymentAllowed();

  if (
    !Number.isSafeInteger(input.amountMinor) ||
    input.amountMinor <= 0
  ) {
    throw new Error("INVALID_PAYMENT_AMOUNT");
  }

  if (!/^[A-Z]{3}$/.test(input.currency)) {
    throw new Error("INVALID_PAYMENT_CURRENCY");
  }

  if (
    !["SUCCESS", "FAILED", "CANCELLED"]
      .includes(input.scenario)
  ) {
    throw new Error("INVALID_PAYMENT_SCENARIO");
  }

  return {
    gateway: "MOCK",
    gatewayMode: "TEST",
    simulated: true,
    paymentId: `mock_pay_${randomUUID()}`,
    amountMinor: input.amountMinor,
    currency: input.currency,
    status:
      input.scenario === "SUCCESS"
        ? "CAPTURED"
        : input.scenario,
    createdAt: new Date().toISOString(),
    realMoneyCollected: false
  };
}

export function simulateMockMandate(input: {
  recurringAmountMinor: number;
  currency: string;
  billingCycle: "MONTHLY" | "YEARLY";
  consentAccepted: boolean;
}) {
  assertMockPaymentAllowed();

  if (input.consentAccepted !== true) {
    throw new Error("CUSTOMER_CONSENT_REQUIRED");
  }

  if (
    !Number.isSafeInteger(input.recurringAmountMinor) ||
    input.recurringAmountMinor <= 0
  ) {
    throw new Error("INVALID_RECURRING_AMOUNT");
  }

  if (!/^[A-Z]{3}$/.test(input.currency)) {
    throw new Error("INVALID_PAYMENT_CURRENCY");
  }

  if (
    !["MONTHLY", "YEARLY"]
      .includes(input.billingCycle)
  ) {
    throw new Error("INVALID_BILLING_CYCLE");
  }

  const authorizedAt = new Date();

  const firstChargeAt = new Date(
    authorizedAt.getTime() +
    14 * 24 * 60 * 60 * 1000
  );

  return {
    gateway: "MOCK",
    gatewayMode: "TEST",
    simulated: true,
    mandateId: `mock_sub_${randomUUID()}`,
    status: "AUTHORIZED",
    currency: input.currency,
    recurringAmountMinor:
      input.recurringAmountMinor,
    billingCycle: input.billingCycle,
    authorizedAt: authorizedAt.toISOString(),
    firstChargeAt: firstChargeAt.toISOString(),
    realMandateCreated: false
  };
}
