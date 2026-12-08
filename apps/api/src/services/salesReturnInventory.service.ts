import { Prisma } from "../generated/prisma/index.js";
import {
  SalesReturnError,
} from "./salesReturnCalculation.service.js";

interface ReturnStockInput {
  productId: string | null;
  productName: string;
  unit: string;
  quantity: Prisma.Decimal;
  condition: "RESELLABLE" | "DAMAGED";
}

export async function restoreReturnInventory(
  tx: Prisma.TransactionClient,
  storeId: string,
  userId: string,
  returnNumber: string,
  item: ReturnStockInput
): Promise<boolean> {

  if (
    item.quantity.lte(0) ||
    item.quantity.decimalPlaces() > 3 ||
    (
      ["pcs", "dozen"].includes(item.unit) &&
      !item.quantity.isInteger()
    )
  ) {
    throw new SalesReturnError(
      "Invalid return quantity."
    );
  }

  if (item.condition === "DAMAGED") {
    return false;
  }

  if (!item.productId) {
    throw new SalesReturnError(
      "Original product is unavailable."
    );
  }

  const product = await tx.product.findFirst({
    where: {
      id: item.productId,
      storeId,
      isActive: true,
    },
    select: {
      id: true,
      stock: true,
      unit: true,
    },
  });

  if (!product) {
    throw new SalesReturnError(
      `Product unavailable: ${item.productName}`
    );
  }

  if (product.unit !== item.unit) {
    throw new SalesReturnError(
      "Product unit has changed. Manual review required."
    );
  }

  const result = await tx.product.updateMany({
    where: {
      id: product.id,
      storeId,
      isActive: true,
      unit: product.unit,
      stock: product.stock,
    },
    data: {
      stock: {
        increment: item.quantity,
      },
    },
  });

  if (result.count !== 1) {
    throw new SalesReturnError(
      "Inventory changed. Please retry.",
      409
    );
  }

  const updatedProduct =
    await tx.product.findFirstOrThrow({
      where: {
        id: product.id,
        storeId,
      },
      select: {
        stock: true,
      },
    });

  await tx.stockMovement.create({
    data: {
      storeId,
      productId: product.id,
      userId,
      type: "RETURN",
      quantity: item.quantity,
      previousStock: product.stock,
      newStock: updatedProduct.stock,
      reason: "Sales return - resellable product",
      reference: returnNumber,
    },
  });

  return true;
}