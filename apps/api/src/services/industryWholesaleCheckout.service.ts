import { Prisma } from "../generated/prisma/index.js";
import {
  calculateWholesalePrice,
} from "./industryWholesale.service.js";

export interface WholesaleCheckoutInput {
  storeId: string;
  productId: string;
  quantity: Prisma.Decimal;
}

export async function resolveCheckoutPrice(
  tx: Prisma.TransactionClient,
  input: WholesaleCheckoutInput
) {
  const { storeId, productId, quantity } = input;

  if (
    !quantity.isFinite() ||
    quantity.lte(0) ||
    quantity.decimalPlaces() > 3
  ) {
    throw new Error("INVALID_CHECKOUT_QUANTITY");
  }

  const store = await tx.store.findFirst({
    where: {
      id: storeId,
      status: "ACTIVE",
    },
    select: {
      businessType: {
        select: {
          code: true,
          isActive: true,
        },
      },
    },
  });

  if (!store) {
    throw new Error("STORE_NOT_FOUND");
  }

  if (store.businessType?.isActive === false) {
    throw new Error("BUSINESS_TYPE_UNAVAILABLE");
  }

  const product = await tx.product.findFirst({
    where: {
      id: productId,
      storeId,
      isActive: true,
    },
    select: {
      id: true,
      name: true,
      stock: true,
      sellingPrice: true,
      purchasePrice: true,
      unit: true,
      industryDetails: {
        select: {
          wholesalePrice: true,
          minimumOrderQuantity: true,
        },
      },
    },
  });

  if (!product) {
    throw new Error("PRODUCT_NOT_FOUND");
  }

  if (product.stock.lt(quantity)) {
    throw new Error("INSUFFICIENT_PRODUCT_STOCK");
  }

  if (
    ["pcs", "dozen"].includes(product.unit) &&
    !quantity.isInteger()
  ) {
    throw new Error("INVALID_UNIT_QUANTITY");
  }

  const businessType =
    store.businessType?.code ?? "RETAIL";

  const wholesaleEnabled = [
    "WHOLESALE",
    "CONSTRUCTION",
  ].includes(businessType);

  const wholesalePrice = wholesaleEnabled
    ? product.industryDetails?.wholesalePrice ?? null
    : null;

  const minimumQuantity = wholesaleEnabled
    ? product.industryDetails?.minimumOrderQuantity ?? null
    : null;

  const pricing = calculateWholesalePrice(
    product.sellingPrice,
    wholesalePrice,
    minimumQuantity,
    quantity
  );

  const unitPrice =
    new Prisma.Decimal(pricing.unitPrice);

  const lineTotal =
    unitPrice.mul(quantity).toDecimalPlaces(
      2,
      Prisma.Decimal.ROUND_HALF_UP
    );

  const retailTotal =
    product.sellingPrice.mul(quantity).toDecimalPlaces(
      2,
      Prisma.Decimal.ROUND_HALF_UP
    );

  const savings = retailTotal.minus(lineTotal);

  return {
    productId: product.id,
    productName: product.name,
    businessType,
    wholesaleEnabled,
    wholesaleApplied: pricing.wholesaleApplied,
    quantity,
    unitPrice,
    lineTotal,
    retailTotal,
    savings,
    purchasePrice: product.purchasePrice,
    availableStock: product.stock,
    configuredWholesalePrice: wholesalePrice,
    configuredMinimumQuantity: minimumQuantity,
    pricingMode: pricing.wholesaleApplied
      ? "WHOLESALE"
      : "RETAIL",
  };
}