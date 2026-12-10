import { Prisma } from "../generated/prisma/index.js";

export type IndustryBillingMode =
  | "STANDARD"
  | "SERIAL"
  | "BATCH"
  | "VARIANT"
  | "WHOLESALE";

export function getIndustryBillingModes(
  code: string
): IndustryBillingMode[] {
  switch (code) {
    case "MOBILE":
    case "ELECTRONICS":
    case "MACHINERY":
    case "AUTOMOBILE":
      return ["STANDARD", "SERIAL"];

    case "GROCERY":
    case "SUPERMARKET":
    case "PHARMACY":
    case "AGRICULTURE":
      return ["STANDARD", "BATCH"];

    case "FASHION":
    case "FOOTWEAR":
      return ["STANDARD", "VARIANT"];

    case "WHOLESALE":
    case "CONSTRUCTION":
      return ["STANDARD", "WHOLESALE"];

    default:
      return ["STANDARD"];
  }
}

export async function inspectIndustryCheckout(
  tx: Prisma.TransactionClient,
  storeId: string,
  quantities: ReadonlyMap<string, Prisma.Decimal>
) {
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
    throw new Error("Store is unavailable.");
  }

  if (store.businessType?.isActive === false) {
    throw new Error("Business type is unavailable.");
  }

  const code = store.businessType?.code ?? "RETAIL";

  const modes = getIndustryBillingModes(code);

  const products = await tx.product.findMany({
    where: {
      storeId,
      isActive: true,
      id: {
        in: [...quantities.keys()],
      },
    },
    select: {
      id: true,
      name: true,
      stock: true,
      industryDetails: {
        select: {
          warrantyMonths: true,
          wholesalePrice: true,
          minimumOrderQuantity: true,
        },
      },
      industrySerials: {
        where: {
          status: "AVAILABLE",
        },
        select: {
          id: true,
        },
        take: 1,
      },
      industryBatches: {
        where: {
          quantity: {
            gt: 0,
          },
        },
        select: {
          id: true,
          expiryDate: true,
        },
      },
      industryVariants: {
        where: {
          stock: {
            gt: 0,
          },
        },
        select: {
          id: true,
        },
        take: 1,
      },
    },
  });

  if (products.length !== quantities.size) {
    throw new Error(
      "One or more products are unavailable."
    );
  }

  const now = new Date();

  const today = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate()
  );

  for (const product of products) {
    const quantity = quantities.get(product.id);

    if (!quantity || quantity.lte(0)) {
      throw new Error("Invalid checkout quantity.");
    }

    if (quantity.decimalPlaces() > 3) {
      throw new Error(
        "Maximum three quantity decimal places."
      );
    }

    if (product.stock.lt(quantity)) {
      throw new Error(
        `Insufficient stock for ${product.name}.`
      );
    }

    const hasExpiredBatch =
      product.industryBatches.some(batch =>
        batch.expiryDate !== null &&
        batch.expiryDate.getTime() < today
      );

    if (hasExpiredBatch) {
      throw new Error(
        `${product.name}: expired batch stock detected. ` +
        "Batch allocation is required before billing."
      );
    }

    if (product.industrySerials.length > 0) {
      throw new Error(
        `${product.name}: serial or IMEI selection required.`
      );
    }

    if (product.industryBatches.length > 0) {
      throw new Error(
        `${product.name}: batch selection required.`
      );
    }

    if (product.industryVariants.length > 0) {
      throw new Error(
        `${product.name}: variant selection required.`
      );
    }

    if (
      modes.includes("SERIAL") ||
      modes.includes("VARIANT") ||
      code === "PHARMACY"
    ) {
      throw new Error(
        "Specialized checkout is not enabled yet."
      );
    }

    if (
      modes.includes("WHOLESALE") &&
      product.industryDetails?.wholesalePrice != null &&
      product.industryDetails.minimumOrderQuantity != null &&
      quantity.gte(
        product.industryDetails.minimumOrderQuantity
      )
    ) {
      throw new Error(
        `${product.name}: wholesale checkout required.`
      );
    }
  }

  return {
    businessTypeCode: code,
    modes,
    validatedProducts: products.length,
  };
}