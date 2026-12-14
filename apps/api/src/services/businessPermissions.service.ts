export type BusinessFeature =
  | "billing"
  | "inventory"
  | "barcode"
  | "customers"
  | "suppliers"
  | "purchases"
  | "credit"
  | "reports"
  | "expiry"
  | "batchTracking"
  | "weightedProducts"
  | "serialNumbers"
  | "warranty"
  | "variants"
  | "wholesalePricing"
  | "restaurantTables"
  | "manufacturing";

const commonFeatures: readonly BusinessFeature[] = [
  "billing",
  "inventory",
  "barcode",
  "customers",
  "suppliers",
  "purchases",
  "credit",
  "reports",
];

const supportedIndustries = new Set([
  "RETAIL",
  "GROCERY",
  "SUPERMARKET",
  "PHARMACY",
  "MACHINERY",
  "HARDWARE",
  "ELECTRONICS",
  "MOBILE",
  "FASHION",
  "FOOTWEAR",
  "WHOLESALE",
  "AUTOMOBILE",
  "RESTAURANT",
  "JEWELLERY",
  "AGRICULTURE",
  "CONSTRUCTION",
  "SERVICE",
  "MANUFACTURING",
  "OTHER",
]);

const routeFeatures: Record<string, BusinessFeature> = {
  "/api/pos/barcode": "barcode",
  "/api/pos": "billing",
  "/api/products": "inventory",
  "/api/inventory": "inventory",
  "/api/categories": "inventory",
  "/api/product-import": "inventory",
  "/api/product-requests": "inventory",
  "/api/barcodes": "barcode",
  "/api/customers": "customers",
  "/api/credit": "credit",
  "/api/suppliers": "suppliers",
  "/api/purchases": "purchases",
  "/api/reports": "reports",
  "/api/expenses": "reports",
  "/api/transactions": "billing",
  "/api/cash-register": "billing",
  "/api/sales-returns": "billing",
};

export function businessFeatureFor(
  path: string
): BusinessFeature | undefined {
  const normalized = path
    .split("?")[0]!
    .toLowerCase()
    .replace(/\/+$/, "");

  const match = Object.keys(routeFeatures)
    .sort((a, b) => b.length - a.length)
    .find(prefix =>
      normalized === prefix ||
      normalized.startsWith(prefix + "/")
    );

  return match ? routeFeatures[match] : undefined;
}

export function hasBusinessPermission(
  code: string | null | undefined,
  active: boolean,
  feature: BusinessFeature
): boolean {
  if (!active) return false;

  const businessCode = code ?? "RETAIL";

  if (!supportedIndustries.has(businessCode)) {
    return false;
  }

  return commonFeatures.includes(feature);
}