import { prisma } from "../lib/prisma.js";
import { Prisma } from "../generated/prisma/index.js";

export async function getInventoryOverview(storeId: string) {
  const products = await prisma.product.findMany({
    where: {
      storeId,
      isActive: true,
    },
    select: {
      stock: true,
      minStock: true,
      purchasePrice: true,
    },
  });

  let totalStockValue = new Prisma.Decimal(0);
  let lowStock = 0;
  let outOfStock = 0;
  let inStock = 0;

  for (const product of products) {
    totalStockValue = totalStockValue.plus(
      product.stock.mul(product.purchasePrice)
    );

    if (product.stock.lte(0)) {
      outOfStock++;
    } else if (product.stock.lte(product.minStock)) {
      lowStock++;
    } else {
      inStock++;
    }
  }

  return {
    totalProducts: products.length,
    totalStockValue: totalStockValue.toFixed(2),
    lowStock,
    outOfStock,
    inStock,
  };
}
export async function listInventoryProducts(
  storeId: string,
  search?: string
) {
  const products = await prisma.product.findMany({
    where: {
      storeId,
      isActive: true,
      ...(search
        ? {
            OR: [
              {
                name: {
                  contains: search,
                  mode: "insensitive" as const,
                },
              },
              {
                sku: {
                  contains: search,
                  mode: "insensitive" as const,
                },
              },
              {
                barcode: {
                  contains: search,
                  mode: "insensitive" as const,
                },
              },
            ],
          }
        : {}),
    },
    select: {
      id: true,
      name: true,
      sku: true,
      barcode: true,
      stock: true,
      minStock: true,
      purchasePrice: true,
      sellingPrice: true,
      unit: true,
    },
    orderBy: {
      name: "asc",
    },
    take: 100,
  });

  return products.map((product) => ({
    ...product,
    stockValue: product.stock
      .mul(product.purchasePrice)
      .toFixed(2),
    status: product.stock.lte(0)
      ? "OUT_OF_STOCK"
      : product.stock.lte(product.minStock)
        ? "LOW_STOCK"
        : "IN_STOCK",
  }));
}