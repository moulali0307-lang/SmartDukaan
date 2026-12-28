import { createHash } from "node:crypto";
import { prisma } from "../lib/prisma.js";
import { Prisma } from "../generated/prisma/index.js";

interface StockMovementInput {
  requestId: string;
  productId: string;
  type: "STOCK_IN" | "STOCK_OUT";
  quantity: number;
  reason: string;
}

export async function createStockMovement(
  storeId: string,
  userId: string,
  input: StockMovementInput
) {
  const quantity = new Prisma.Decimal(input.quantity);

  if (
    !quantity.isFinite() ||
    quantity.lte(0) ||
    quantity.decimalPlaces() > 3
  ) {
    throw new Error("Invalid stock quantity");
  }

  // The existing StockMovement primary key is the durable uniqueness barrier.
  // Hash the authenticated store and client UUID so IDs cannot collide across shops.
  const movementId = "manual_" + createHash("sha256")
    .update(JSON.stringify([storeId, input.requestId]))
    .digest("hex");

  try {
    return await prisma.$transaction(async (tx) => {
    const prior = await tx.stockMovement.findUnique({
      where: { id: movementId },
      include: { product: { select: { name: true, unit: true } } },
    });
    if (prior) {
      if (prior.storeId !== storeId || prior.userId !== userId ||
          prior.productId !== input.productId || prior.type !== input.type ||
          !prior.quantity.equals(quantity) || prior.reason !== input.reason) {
        throw new Error("Stock movement request ID already used");
      }
      return {
        movementId: prior.id,
        productId: prior.productId,
        productName: prior.product.name,
        type: prior.type,
        quantity: prior.quantity.toString(),
        previousStock: prior.previousStock.toString(),
        newStock: prior.newStock.toString(),
        unit: prior.product.unit,
        createdAt: prior.createdAt,
      };
    }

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

    if (
      ["pcs", "dozen"].includes(product.unit) &&
      !quantity.isInteger()
    ) {
      throw new Error("Whole quantity required");
    }

    const previousStock = product.stock;

    const newStock =
      input.type === "STOCK_IN"
        ? previousStock.plus(quantity)
        : previousStock.minus(quantity);

    if (newStock.lt(0)) {
      throw new Error("Insufficient available stock");
    }

    if (newStock.gt("999999999.999")) {
      throw new Error("Maximum stock limit exceeded");
    }

    const updated = await tx.product.updateMany({
      where: {
        id: product.id,
        storeId,
        isActive: true,
        stock: previousStock,
      },
      data: {
        stock: newStock,
      },
    });

    if (updated.count !== 1) {
      throw new Error(
        "Stock changed. Refresh and try again."
      );
    }

    const movement = await tx.stockMovement.create({
      data: {
        id: movementId,
        storeId,
        productId: product.id,
        userId,
        type: input.type,
        quantity,
        previousStock,
        newStock,
        reason: input.reason,
      },
    });

    return {
      movementId: movement.id,
      productId: product.id,
      productName: product.name,
      type: input.type,
      quantity: quantity.toString(),
      previousStock: previousStock.toString(),
      newStock: newStock.toString(),
      unit: product.unit,
      createdAt: movement.createdAt,
    };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError &&
        ["P2002", "P2034"].includes(error.code)) {
      throw new Error("Stock changed. Refresh and try again.");
    }
    throw error;
  }
}
