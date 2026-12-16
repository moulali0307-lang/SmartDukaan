import {
  calculatePaidPeriod,
  type PaymentCycle
} from "./oneTimePayment.service.js";

type ActivationStatus =
  | "PENDING_AUTHORIZATION"
  | "TRIAL"
  | "ACTIVE"
  | "GRACE_PERIOD"
  | "EXPIRED"
  | "CANCELLED"
  | "SUSPENDED";

type ActivationPeriodInput = {
  now: Date;
  cycle: PaymentCycle;
  status: ActivationStatus;
  trialStartedAt?: Date | null;
  trialEndsAt?: Date | null;
  periodStartedAt?: Date | null;
  periodEndsAt?: Date | null;
  graceEndsAt?: Date | null;
  autoRenew: boolean;
};

export function calculateActivationPeriod(
  input: ActivationPeriodInput
) {

  if (!input || typeof input !== "object") {
    throw new Error("INVALID_ACTIVATION_INPUT");
  }

  if (
    !["MONTHLY", "YEARLY"].includes(input.cycle)
  ) {
    throw new Error("INVALID_BILLING_CYCLE");
  }

  if (input.autoRenew !== false) {
    throw new Error("AUTOPAY_REQUIRES_SEPARATE_FLOW");
  }

  if (
    ![
      "PENDING_AUTHORIZATION",
      "TRIAL",
      "ACTIVE",
      "GRACE_PERIOD",
      "EXPIRED"
    ].includes(input.status)
  ) {
    throw new Error("SUBSCRIPTION_NOT_ELIGIBLE");
  }

  const dates = [
    input.now,
    input.trialStartedAt,
    input.trialEndsAt,
    input.periodStartedAt,
    input.periodEndsAt,
    input.graceEndsAt
  ];

  if (
    !(input.now instanceof Date) ||
    dates.some(
      date =>
        date != null &&
        (
          !(date instanceof Date) ||
          !Number.isFinite(date.getTime())
        )
    )
  ) {
    throw new Error("INVALID_SUBSCRIPTION_DATE");
  }

  const now = new Date(input.now);

  const trialStart = input.trialStartedAt;
  const trialEnd = input.trialEndsAt;

  const paidStart = input.periodStartedAt;
  const paidEnd = input.periodEndsAt;

  if (
    Boolean(trialStart) !== Boolean(trialEnd) ||
    Boolean(paidStart) !== Boolean(paidEnd)
  ) {
    throw new Error("INCOMPLETE_SUBSCRIPTION_PERIOD");
  }

  if (
    trialStart &&
    trialEnd &&
    trialStart >= trialEnd
  ) {
    throw new Error("INVALID_TRIAL_PERIOD");
  }

  if (
    paidStart &&
    paidEnd &&
    paidStart >= paidEnd
  ) {
    throw new Error("INVALID_PAID_PERIOD");
  }

  if (
    (trialStart && trialStart > now) ||
    (paidStart && paidStart > now)
  ) {
    throw new Error("FUTURE_ACCESS_PERIOD");
  }

  if (
    input.status === "PENDING_AUTHORIZATION" &&
    (
      trialStart ||
      trialEnd ||
      paidStart ||
      paidEnd ||
      input.graceEndsAt
    )
  ) {
    throw new Error("UNEXPECTED_EXISTING_PERIOD");
  }

  if (
    input.status === "TRIAL" &&
    (!trialStart || !trialEnd || paidStart || paidEnd)
  ) {
    throw new Error("INVALID_TRIAL_STATE");
  }

  if (
    input.status === "ACTIVE" &&
    (!paidStart || !paidEnd)
  ) {
    throw new Error("INVALID_ACTIVE_STATE");
  }

  if (
    input.status === "GRACE_PERIOD" &&
    (
      !input.graceEndsAt ||
      (paidEnd && paidEnd > now) ||
      (trialEnd && trialEnd > now)
    )
  ) {
    throw new Error("INVALID_GRACE_STATE");
  }

  if (
    input.status === "EXPIRED" &&
    (
      (paidEnd && paidEnd > now) ||
      (trialEnd && trialEnd > now) ||
      (
        input.graceEndsAt &&
        input.graceEndsAt > now
      )
    )
  ) {
    throw new Error("INVALID_EXPIRED_STATE");
  }

  const preserveTrial =
    input.status === "TRIAL" &&
    trialEnd != null &&
    trialEnd > now;

  const preservePaid =
    input.status === "ACTIVE" &&
    paidEnd != null &&
    paidEnd > now;

  const purchased = calculatePaidPeriod(
    now,
    input.cycle,
    preservePaid ? paidEnd : null,
    preserveTrial ? trialEnd : null
  );

  const accessStartedAt =
    preservePaid && paidStart
      ? new Date(paidStart)
      : new Date(now);

  if (
    !Number.isFinite(
      purchased.periodEndsAt.getTime()
    ) ||
    purchased.periodEndsAt <=
      purchased.periodStartedAt ||
    accessStartedAt > now
  ) {
    throw new Error("INVALID_ACTIVATION_PERIOD");
  }

  return {
    state: "ACTIVATION_PERIOD_CALCULATED" as const,

    paymentPeriodStartedAt:
      purchased.periodStartedAt,

    paymentPeriodEndsAt:
      purchased.periodEndsAt,

    subscriptionPeriodStartedAt:
      accessStartedAt,

    subscriptionPeriodEndsAt:
      new Date(purchased.periodEndsAt),

    subscriptionStatus: "ACTIVE" as const,

    graceEndsAt: null,

    autoRenew: false,

    preservedTrial: preserveTrial,

    preservedPaidPeriod: preservePaid,

    continuousAccess: true,

    databaseModified: false,

    paymentMarkedPaid: false,

    subscriptionActivated: false,

    productionActivationAllowed: false
  };
}