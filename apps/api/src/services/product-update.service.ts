import { prisma } from "../lib/prisma.js";
import type {
  UpdateProductInput
} from "../validators/product-update.validator.js";

export async function updateProduct(
  storeId: string,
  productId: string,
  input: UpdateProductInput
) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.product.findFirst({
      where: {
        id: productId,
        storeId,
        isActive: true,
      },
      select: {
        id: true,
        unit: true,
      },
    });

    if (!existing) {
      throw new Error("Product not found");
    }

    if (
      input.minStock !== undefined &&
      ["pcs", "dozen"].includes(existing.unit) &&
      !Number.isInteger(input.minStock)
    ) {
      throw new Error("Whole minimum stock required");
    }

    const updated = await tx.product.updateMany({
      where: {
        id: productId,
        storeId,
        isActive: true,
      },
      data: {
        ...(input.name !== undefined
          ? { name: input.name } : {}),

        ...(input.sku !== undefined
          ? { sku: input.sku } : {}),

        ...(input.barcode !== undefined
          ? { barcode: input.barcode } : {}),

        ...(input.description !== undefined
          ? { description: input.description } : {}),

        ...(input.purchasePrice !== undefined
          ? { purchasePrice: input.purchasePrice } : {}),

        ...(input.sellingPrice !== undefined
          ? { sellingPrice: input.sellingPrice } : {}),

        ...(input.minStock !== undefined
          ? { minStock: input.minStock } : {}),
      },
    });

    if (updated.count !== 1) {
      throw new Error("Product not found");
    }

    return tx.product.findFirstOrThrow({
      where: {
        id: productId,
        storeId,
      },
    });
  });
}