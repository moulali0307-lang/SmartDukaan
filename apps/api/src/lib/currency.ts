export function getCurrencyPrecision(currency: string): number {
  const code = currency.trim().toUpperCase();

  if (!/^[A-Z]{3}$/.test(code)) {
    throw new Error("Invalid currency code.");
  }

  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: code
  }).resolvedOptions().maximumFractionDigits ?? 2;
}

export const CANDIDATE_CURRENCIES = [
  "INR", "USD", "GBP", "SAR", "AED",
  "EUR", "CAD", "AUD", "SGD", "QAR",
  "NZD", "ZAR", "PKR", "BDT", "MYR",
  "THB", "PHP", "CHF", "HKD", "CNY"
];

export const TWO_DECIMAL_CURRENCIES = new Set(
  CANDIDATE_CURRENCIES.filter(
    code => getCurrencyPrecision(code) === 2
  )
);

export function supportsCurrentCheckout(
  currency: string
): boolean {
  const code = currency.trim().toUpperCase();

  return TWO_DECIMAL_CURRENCIES.has(code);
}

export function isCheckoutEnabled(
  currency: string
): boolean {
  const code = currency.trim().toUpperCase();

  if (code === "INR") return true;

  return (
    process.env.ENABLE_INTERNATIONAL_CHECKOUT === "true" &&
    supportsCurrentCheckout(code)
  );
}