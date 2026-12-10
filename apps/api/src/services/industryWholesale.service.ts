import { prisma } from "../lib/prisma.js";
import { Prisma } from "../generated/prisma/index.js";
import { z } from "zod";

export const wholesaleQuoteSchema = z.object({
  quantity: z.number()
    .finite()
    .positive()
    .max(999999999.999)
    .refine(value =>
      new Prisma.Decimal(value).decimalPlaces() <= 3,
      "Maximum three decimal places."
    ),
}).strict();

export function calculateWholesalePrice(
  retailPrice: Prisma.Decimal,
  wholesalePrice: Prisma.Decimal | null,
  minimumQuantity: Prisma.Decimal | null,
  quantity: Prisma.Decimal
) {
  if (
    !quantity.isFinite() ||
    quantity.lessThanOrEqualTo(0)
  ) {
    throw new Error("INVALID_QUANTITY");
  }

  const eligible =
    wholesalePrice !== null &&
    minimumQuantity !== null &&
    wholesalePrice.greaterThanOrEqualTo(0) &&
    wholesalePrice.lessThan(retailPrice) &&
    minimumQuantity.greaterThan(0) &&
    quantity.greaterThanOrEqualTo(minimumQuantity);

  const unitPrice =
    eligible && wholesalePrice !== null
      ? wholesalePrice
      : retailPrice;

  const retailTotal = retailPrice
    .times(quantity)
    .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

  const total = unitPrice
    .times(quantity)
    .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

  return {
    pricingMode: eligible ? "WHOLESALE" : "RETAIL",
    wholesaleApplied: eligible,
    quantity: quantity.toString(),
    retailPrice: retailPrice.toFixed(2),
    wholesalePrice: wholesalePrice?.toFixed(2) ?? null,
    minimumQuantity: minimumQuantity?.toString() ?? null,
    unitPrice: unitPrice.toFixed(2),
    retailTotal: retailTotal.toFixed(2),
    total: total.toFixed(2),
    savings: retailTotal.minus(total).toFixed(2),
  };
}

export async function getWholesaleQuote(
  storeId: string,
  productId: string,
  quantity: number
) {
  const parsed = wholesaleQuoteSchema.parse({
    quantity,
  });

  const product = await prisma.product.findFirst({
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

  const requested = new Prisma.Decimal(
    parsed.quantity
  );

  if (requested.greaterThan(product.stock)) {
    throw new Error("INSUFFICIENT_STOCK");
  }

  const pricing = calculateWholesalePrice(
    product.sellingPrice,
    product.industryDetails?.wholesalePrice ?? null,
    product.industryDetails?.minimumOrderQuantity ?? null,
    requested
  );

  return {
    productId: product.id,
    productName: product.name,
    availableStock: product.stock.toString(),
    ...pricing,
  };
}