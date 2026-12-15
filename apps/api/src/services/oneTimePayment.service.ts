import { Prisma } from "../generated/prisma/index.js";

export type PaymentCycle = "MONTHLY" | "YEARLY";

export function calculateOneTimePayment(input: {
  price: string;
  taxRate: string;
  taxInclusive: boolean;
  taxConfigured: boolean;
  currency: string;
}) {
  if (input.currency !== "INR") {
    throw new Error("PAYMENT_CURRENCY_UNSUPPORTED");
  }

  if (!input.taxConfigured) {
    throw new Error("TAX_CONFIGURATION_REQUIRED");
  }

  const price = new Prisma.Decimal(input.price);
  const rate = new Prisma.Decimal(input.taxRate);

  if (
    !price.isFinite() ||
    price.lte(0) ||
    price.decimalPlaces() > 2 ||
    !rate.isFinite() ||
    rate.lt(0) ||
    rate.gt(100)
  ) {
    throw new Error("INVALID_PAYMENT_PRICE");
  }

  const round = (value: Prisma.Decimal) =>
    value.toDecimalPlaces(
      2,
      Prisma.Decimal.ROUND_HALF_UP
    );

  const amount = input.taxInclusive
    ? round(price.mul(100).div(rate.plus(100)))
    : price;

  const taxAmount = input.taxInclusive
    ? price.minus(amount)
    : round(amount.mul(rate).div(100));

  const totalAmount = amount.plus(taxAmount);

  const amountMinor = totalAmount.mul(100).toNumber();

  if (
    !Number.isSafeInteger(amountMinor) ||
    amountMinor <= 0 ||
    totalAmount.gt("9999999999.99")
  ) {
    throw new Error("INVALID_PAYMENT_TOTAL");
  }

  return {
    amount: amount.toFixed(2),
    taxAmount: taxAmount.toFixed(2),
    totalAmount: totalAmount.toFixed(2),
    amountMinor,
    currency: input.currency,
    taxInclusive: input.taxInclusive
  };
}

export function calculatePaidPeriod(
  now: Date,
  cycle: PaymentCycle,
  existingPaidUntil?: Date | null,
  existingTrialUntil?: Date | null
) {
  if (!["MONTHLY", "YEARLY"].includes(cycle)) {
    throw new Error("INVALID_BILLING_CYCLE");
  }

  const dates = [
    now,
    existingPaidUntil,
    existingTrialUntil
  ].filter((date): date is Date => date != null);

  if (dates.some(date => !Number.isFinite(date.getTime()))) {
    throw new Error("INVALID_SUBSCRIPTION_DATE");
  }

  const start = new Date(
    Math.max(...dates.map(date => date.getTime()))
  );

  const end = new Date(start);
  const day = end.getUTCDate();

  end.setUTCDate(1);
  end.setUTCMonth(
    end.getUTCMonth() + (cycle === "YEARLY" ? 12 : 1)
  );

  const lastDay = new Date(
    Date.UTC(
      end.getUTCFullYear(),
      end.getUTCMonth() + 1,
      0
    )
  ).getUTCDate();

  end.setUTCDate(Math.min(day, lastDay));

  return {
    periodStartedAt: start,
    periodEndsAt: end,
    autoRenew: false
  };
}