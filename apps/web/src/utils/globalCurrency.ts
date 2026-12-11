export const COUNTRY_CURRENCIES: Record<string, string> = {
  India: "INR",
  IN: "INR",
  USA: "USD",
  US: "USD",
  "United States": "USD",
  "United States of America": "USD",
  UK: "GBP",
  GB: "GBP",
  "United Kingdom": "GBP",
  UAE: "AED",
  AE: "AED",
  "United Arab Emirates": "AED",
  "Saudi Arabia": "SAR",
  SA: "SAR",
  Canada: "CAD",
  CA: "CAD",
  Australia: "AUD",
  AU: "AUD",
  Singapore: "SGD",
  SG: "SGD",
  Germany: "EUR",
  France: "EUR",
  Japan: "JPY"
};

export function getCountryCurrency(country: string): string {
  const match = Object.entries(COUNTRY_CURRENCIES).find(
    ([name]) => name.toLowerCase() === country.trim().toLowerCase()
  );

  if (!match) {
    throw new Error(`Unsupported country: ${country}`);
  }

  return match[1];
}

export function formatCurrency(
  amount: number | string,
  currency: string
): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency.toUpperCase(),
    currencyDisplay: "symbol"
  }).format(Number(amount));
}
