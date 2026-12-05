import { prisma } from "../lib/prisma.js";
import { Prisma } from "../generated/prisma/index.js";

interface AdjustmentInput {
  productId: string;
  expectedStock: number;
  actualStock: number;
  reason: string;
}

export async function adjustStock(
  storeId: string,
  userId: string,
  input: AdjustmentInput
) {
  const actualStock = new Prisma.Decimal(input.actualStock);
  const expectedStock = new Prisma.Decimal(input.expectedStock);

  if (
    !actualStock.isFinite() ||
    actualStock.lt(0) ||
    actualStock.gt("999999999.999") ||
    actualStock.decimalPlaces() > 3
  ) {
    throw new Error("Invalid physical stock");
  }

  return prisma.$transaction(async (tx) => {
    const product = await tx.product.findFirst({
      where: {
        id: input.productId,
        storeId,
        isActive: true,
      },
      select: {
        id: true,
        name: true,
        stock: true,
        unit: true,
      },
    });

    if (!product) {
      throw new Error("Product not found");
    }

    if (!product.stock.equals(expectedStock)) {
      throw new Error("Stock changed. Refresh and count again.");
    }

    if (
      ["pcs", "dozen"].includes(product.unit) &&
      !actualStock.isInteger()
    ) {
      throw new Error("Whole quantity required");
    }

    const previousStock = product.stock;
    const difference = actualStock.minus(previousStock);

    if (difference.isZero()) {
      throw new Error("No stock adjustment required");
    }

    const updated = await tx.product.updateMany({
      where: {
        id: product.id,
        storeId,
        isActive: true,
        stock: previousStock,
      },
      data: {
        stock: actualStock,
      },
    });

    if (updated.count !== 1) {
      throw new Error("Stock changed. Refresh and count again.");
    }

    const movement = await tx.stockMovement.create({
      data: {
        storeId,
        productId: product.id,
        userId,
        type: "ADJUSTMENT",
        quantity: difference.abs(),
        previousStock,
        newStock: actualStock,
        reason: input.reason,
      },
    });

    return {
      movementId: movement.id,
      productId: product.id,
      productName: product.name,
      previousStock: previousStock.toString(),
      newStock: actualStock.toString(),
      difference: difference.toString(),
      unit: product.unit,
    };
  });
}