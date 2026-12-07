import { prisma } from "../lib/prisma.js";
import type { CreateProductInput } from "../validators/product.validator.js";

export async function listProducts(
  storeId: string,
  search?: string
) {
  return prisma.product.findMany({
    where: {
      storeId,
      isActive: true,
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: "insensitive" } },
              { sku: { contains: search, mode: "insensitive" } },
              { barcode: { contains: search, mode: "insensitive" } }
            ]
          }
        : {})
    },
    orderBy: { createdAt: "desc" },
    take: 100
  });
}

export async function createProduct(
  storeId: string,
  input: CreateProductInput
) {
  return prisma.$transaction(async (tx) => {
    if (input.categoryId) {
      const category = await tx.category.findFirst({
        where: {
          id: input.categoryId,
          storeId,
          isActive: true,
        },
        select: { id: true },
      });

      if (!category) {
        throw new Error("Invalid or inactive category");
      }
    }

    return tx.product.create({
    data: {
      storeId,
      name: input.name,
      categoryId: input.categoryId ?? null,
      sku: input.sku ?? null,
      barcode: input.barcode ?? null,
      description: input.description ?? null,
      purchasePrice: input.purchasePrice,
      sellingPrice: input.sellingPrice,
      stock: input.stock,
      minStock: input.minStock,
      unit: input.unit
    }
  });
  }, { isolationLevel: "Serializable" });
}
