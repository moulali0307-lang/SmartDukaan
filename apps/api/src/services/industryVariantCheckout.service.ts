import { Prisma } from "../generated/prisma/index.js";

export interface VariantSelection {
  variantId: string;
  quantity: string;
}

export interface VariantCheckoutInput {
  storeId: string;
  productId: string;
  saleItemId: string;
  selections: VariantSelection[];
}

export async function allocateSaleVariants(
  tx: Prisma.TransactionClient,
  input: VariantCheckoutInput
) {
  const {
    storeId,
    productId,
    saleItemId,
    selections,
  } = input;

  if (
    selections.length === 0 ||
    selections.length > 100
  ) {
    throw new Error("INVALID_VARIANT_SELECTION");
  }

  const ids = selections.map(item => item.variantId);

  if (new Set(ids).size !== ids.length) {
    throw new Error("DUPLICATE_VARIANT_SELECTION");
  }

  const saleItem = await tx.saleItem.findFirst({
    where: {
      id: saleItemId,
      productId,
      sale: {
        storeId,
        status: "COMPLETED",
      },
    },
    select: {
      quantity: true,
      unitPrice: true,
      industryAllocations: {
        select: { id: true },
        take: 1,
      },
    },
  });

  if (!saleItem) {
    throw new Error("SALE_ITEM_NOT_FOUND");
  }

  if (saleItem.industryAllocations.length > 0) {
    throw new Error("SALE_ITEM_ALREADY_ALLOCATED");
  }

  const quantities = new Map<string, Prisma.Decimal>();

  let total = new Prisma.Decimal(0);

  for (const selection of selections) {
    if (
      !/^\d{1,9}(\.\d{1,3})?$/.test(
        selection.quantity
      )
    ) {
      throw new Error("INVALID_VARIANT_QUANTITY");
    }

    const quantity =
      new Prisma.Decimal(selection.quantity);

    if (!quantity.isFinite() || quantity.lte(0)) {
      throw new Error("INVALID_VARIANT_QUANTITY");
    }

    quantities.set(selection.variantId, quantity);

    total = total.add(quantity);
  }

  if (!total.eq(saleItem.quantity)) {
    throw new Error("VARIANT_QUANTITY_MISMATCH");
  }

  const variants =
    await tx.industryProductVariant.findMany({
      where: {
        id: { in: ids },
        productId,
        isActive: true,
        product: {
          storeId,
          isActive: true,
        },
      },
      include: {
        product: {
          select: {
            sellingPrice: true,
            unit: true,
          },
        },
      },
      orderBy: { id: "asc" },
    });

  if (variants.length !== ids.length) {
    throw new Error("VARIANT_NOT_FOUND");
  }

  for (const variant of variants) {
    const quantity = quantities.get(variant.id)!;

    if (
      ["pcs", "dozen"].includes(variant.product.unit) &&
      !quantity.isInteger()
    ) {
      throw new Error("INVALID_VARIANT_QUANTITY");
    }

    if (variant.stock.lt(quantity)) {
      throw new Error("INSUFFICIENT_VARIANT_STOCK");
    }

    const effectivePrice =
      variant.sellingPrice ??
      variant.product.sellingPrice;

    if (!effectivePrice.eq(saleItem.unitPrice)) {
      throw new Error("VARIANT_PRICE_MISMATCH");
    }

    const updated =
      await tx.industryProductVariant.updateMany({
        where: {
          id: variant.id,
          productId,
          isActive: true,
          sellingPrice: variant.sellingPrice,
          product: {
            storeId,
            isActive: true,
            sellingPrice: variant.product.sellingPrice,
          },
          stock: {
            gte: quantity,
          },
        },
        data: {
          stock: {
            decrement: quantity,
          },
        },
      });

    if (updated.count !== 1) {
      throw new Error("VARIANT_STOCK_CONFLICT");
    }

    await tx.industrySaleAllocation.create({
      data: {
        saleItemId,
        variantId: variant.id,
        type: "VARIANT",
        quantity,
        unitPrice: effectivePrice,
        variantName: variant.variantName,
        size: variant.size,
        color: variant.color,
      },
    });
  }

  return {
    success: true,
    productId,
    saleItemId,
    allocatedQuantity: total.toString(),
    allocatedVariants: variants.length,
  };
}