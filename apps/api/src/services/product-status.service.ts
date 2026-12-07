import { prisma } from "../lib/prisma.js";

export async function updateProductStatus(
  storeId: string,
  productId: string,
  isActive: boolean
) {
  return prisma.$transaction(async (tx) => {
    const product = await tx.product.findFirst({
      where: {
        id: productId,
        storeId,
      },
      select: {
        id: true,
        name: true,
        stock: true,
        categoryId: true,
        isActive: true,
      },
    });

    if (!product) {
      throw new Error("Product not found");
    }

    if (product.isActive === isActive) {
      return product;
    }

    if (!isActive && !product.stock.equals(0)) {
      throw new Error(
        "Only products with zero stock can be deactivated"
      );
    }

    if (isActive && product.categoryId) {
      const category = await tx.category.findFirst({
        where: {
          id: product.categoryId,
          storeId,
          isActive: true,
        },
        select: { id: true },
      });

      if (!category) {
        throw new Error("Invalid or inactive category");
      }
    }

const result = await tx.product.updateMany({
      where: {
        id: productId,
        storeId,
        isActive: product.isActive,
        ...(!isActive ? { stock: 0 } : {}),
      },
      data: {
        isActive,
      },
    });

    if (result.count !== 1) {
      throw new Error(
        "Product changed. Refresh and try again."
      );
    }

    return tx.product.findFirstOrThrow({
      where: {
        id: productId,
        storeId,
      },
      select: {
        id: true,
        name: true,
        stock: true,
        categoryId: true,
        isActive: true,
      },
    });
  }, { isolationLevel: "Serializable" });
}