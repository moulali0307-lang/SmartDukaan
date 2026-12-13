export type BusinessTypeCode =
  | "RETAIL"
  | "GROCERY"
  | "SUPERMARKET"
  | "PHARMACY"
  | "MACHINERY"
  | "HARDWARE"
  | "ELECTRONICS"
  | "MOBILE"
  | "FASHION"
  | "FOOTWEAR"
  | "WHOLESALE"
  | "AUTOMOBILE"
  | "RESTAURANT"
  | "JEWELLERY"
  | "AGRICULTURE"
  | "CONSTRUCTION"
  | "SERVICE"
  | "MANUFACTURING"
  | "OTHER";

export interface BusinessFeatures {
  billing: boolean;
  inventory: boolean;
  barcode: boolean;
  customers: boolean;
  suppliers: boolean;
  purchases: boolean;
  credit: boolean;
  reports: boolean;
  expiry: boolean;
  batchTracking: boolean;
  weightedProducts: boolean;
  serialNumbers: boolean;
  warranty: boolean;
  variants: boolean;
  wholesalePricing: boolean;
  restaurantTables: boolean;
  manufacturing: boolean;
}

const commonFeatures: BusinessFeatures = {
  billing: true,
  inventory: true,
  barcode: true,
  customers: true,
  suppliers: true,
  purchases: true,
  credit: true,
  reports: true,
  expiry: false,
  batchTracking: false,
  weightedProducts: false,
  serialNumbers: false,
  warranty: false,
  variants: false,
  wholesalePricing: false,
  restaurantTables: false,
  manufacturing: false,
};

const unavailableFeatures = Object.fromEntries(
  Object.keys(commonFeatures).map(key => [key, false])
) as unknown as BusinessFeatures;

export interface BusinessConfig {
  name: string;
  color: string;
  features: BusinessFeatures;
}

export const businessConfigs: Record<string, BusinessConfig> = {
  PHARMACY: {
    name: "Medical & Pharmacy",
    color: "#16a34a",
    features: { ...commonFeatures },
  },
  MACHINERY: {
    name: "Machinery & Equipment",
    color: "#475569",
    features: { ...commonFeatures },
  },
  HARDWARE: {
    name: "Hardware & Tools",
    color: "#d97706",
    features: { ...commonFeatures },
  },
  ELECTRONICS: {
    name: "Electronics",
    color: "#2563eb",
    features: { ...commonFeatures },
  },
  MOBILE: {
    name: "Mobile & Accessories",
    color: "#7c3aed",
    features: { ...commonFeatures },
  },
  FASHION: {
    name: "Clothing & Fashion",
    color: "#db2777",
    features: { ...commonFeatures },
  },
  FOOTWEAR: {
    name: "Footwear",
    color: "#92400e",
    features: { ...commonFeatures },
  },
  WHOLESALE: {
    name: "Wholesale & Distribution",
    color: "#0891b2",
    features: { ...commonFeatures },
  },
  AUTOMOBILE: {
    name: "Automobile Spare Parts",
    color: "#dc2626",
    features: { ...commonFeatures },
  },
  RESTAURANT: {
    name: "Restaurant & Hotel",
    color: "#ea580c",
    features: { ...commonFeatures },
  },
  JEWELLERY: {
    name: "Jewellery",
    color: "#ca8a04",
    features: { ...commonFeatures },
  },
  AGRICULTURE: {
    name: "Agriculture Supplies",
    color: "#15803d",
    features: { ...commonFeatures },
  },
  CONSTRUCTION: {
    name: "Building Materials",
    color: "#78716c",
    features: { ...commonFeatures },
  },
  SERVICE: {
    name: "Service & Repair",
    color: "#4f46e5",
    features: { ...commonFeatures },
  },
  MANUFACTURING: {
    name: "Manufacturing",
    color: "#334155",
    features: { ...commonFeatures },
  },
  OTHER: {
    name: "Other Business",
    color: "#64748b",
    features: { ...commonFeatures },
  },
  RETAIL: {
    name: "General Retail",
    color: "#3b82f6",
    features: { ...commonFeatures },
  },

  GROCERY: {
    name: "Kirana & Grocery",
    color: "#22c55e",
    features: { ...commonFeatures },
  },

  SUPERMARKET: {
    name: "Supermarket",
    color: "#8b5cf6",
    features: { ...commonFeatures },
  },
};

export function getBusinessConfig(
  code?: string | null
): BusinessConfig {
  if (!code) {
    return businessConfigs.RETAIL!;
  }

  return businessConfigs[code.toUpperCase()] ?? {
    name: code,
    color: "#64748b",
    features: { ...unavailableFeatures },
  };
}

export function hasBusinessFeature(
  code: string | null | undefined,
  feature: keyof BusinessFeatures
): boolean {
  return getBusinessConfig(code).features[feature];
}

const moduleFeatures: Record<string, keyof BusinessFeatures> = {
  "/billing": "billing",
  "/sales-returns": "billing",
  "/cash-register": "billing",
  "/products": "inventory",
  "/inventory": "inventory",
  "/customers": "customers",
  "/udhaar": "credit",
  "/suppliers": "suppliers",
  "/supplier-ledger": "suppliers",
  "/purchases": "purchases",
  "/transactions": "billing",
  "/expenses": "reports",
  "/reports": "reports",
  "/product-requests": "inventory",
  "/my-product-requests": "inventory",
};

export function canAccessBusinessModule(
  code: string | null | undefined,
  path: string
): boolean {
  const feature = moduleFeatures[path];

  return feature
    ? hasBusinessFeature(code, feature)
    : true;
}
