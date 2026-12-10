import { prisma } from "../lib/prisma.js";
import { Prisma } from "../generated/prisma/index.js";
import { z } from "zod";

export const createIndustryVariantSchema = z.object({
  variantName: z.string()
    .trim()
    .min(1)
    .max(150),

  size: z.string()
    .trim()
    .min(1)
    .max(50)
    .nullable()
    .optional(),

  color: z.string()
    .trim()
    .min(1)
    .max(50)
    .nullable()
    .optional(),

  sku: z.string()
    .trim()
    .min(1)
    .max(100)
    .transform(value => value.toUpperCase())
    .nullable()
    .optional(),

  barcode: z.string()
    .trim()
    .min(1)
    .max(100)
    .nullable()
    .optional(),

  stock: z.number()
    .finite()
    .min(0)
    .max(999999999.999)
    .refine(value =>
      new Prisma.Decimal(value).decimalPlaces() <= 3,
      "Maximum three decimal places."
    ),

  sellingPrice: z.number()
    .finite()
    .min(0)
    .max(9999999999.99)
    .refine(value =>
      new Prisma.Decimal(value).decimalPlaces() <= 2,
      "Maximum two decimal places."
    )
    .nullable()
    .optional(),

}).strict();

export type CreateIndustryVariantInput = z.infer<
  typeof createIndustryVariantSchema
>;

export async function listIndustryVariants(
  storeId: string,
  productId: string
) {
  const product = await prisma.product.findFirst({
    where: {
      id: productId,
      storeId,
    },
    select: {
      id: true,
      name: true,
      stock: true,
      sellingPrice: true,
    },
  });

  if (!product) {
    throw new Error("PRODUCT_NOT_FOUND");
  }

  const variants =
    await prisma.industryProductVariant.findMany({
      where: {
        productId,
        product: {
          storeId,
        },
      },
      orderBy: {
        createdAt: "asc",
      },
      take: 500,
    });

  return {
    product,
    variants: variants.map(variant => ({
      ...variant,
      effectiveSellingPrice:
        variant.sellingPrice ?? product.sellingPrice,
    })),
  };
}

export async function createIndustryVariant(
  storeId: string,
  productId: string,
  input: CreateIndustryVariantInput
) {
  const parsed = createIndustryVariantSchema.parse(input);

  return prisma.$transaction(async (tx) => {
    const product = await tx.product.findFirst({
      where: {
        id: productId,
        storeId,
        isActive: true,
      },
      select: {
        id: true,
        stock: true,
      },
    });

    if (!product) {
      throw new Error("PRODUCT_NOT_FOUND");
    }

    const duplicateName =
      await tx.industryProductVariant.findFirst({
        where: {
          productId,
          variantName: {
            equals: parsed.variantName,
            mode: "insensitive",
          },
        },
        select: {
          id: true,
        },
      });

    if (duplicateName) {
      throw new Error("VARIANT_ALREADY_EXISTS");
    }

    if (parsed.sku) {
      const productSku = await tx.product.findFirst({
        where: {
          storeId,
          sku: {
            equals: parsed.sku,
            mode: "insensitive",
          },
        },
        select: {
          id: true,
        },
      });

      const variantSku =
        await tx.industryProductVariant.findFirst({
          where: {
            sku: {
              equals: parsed.sku,
              mode: "insensitive",
            },
            product: {
              storeId,
            },
          },
          select: {
            id: true,
          },
        });

      if (productSku || variantSku) {
        throw new Error("SKU_ALREADY_EXISTS");
      }
    }

    if (parsed.barcode) {
      const productBarcode = await tx.product.findFirst({
        where: {
          storeId,
          barcode: parsed.barcode,
        },
        select: {
          id: true,
        },
      });

      const variantBarcode =
        await tx.industryProductVariant.findFirst({
          where: {
            barcode: parsed.barcode,
            product: {
              storeId,
            },
          },
          select: {
            id: true,
          },
        });

      if (productBarcode || variantBarcode) {
        throw new Error("BARCODE_ALREADY_EXISTS");
      }
    }

    const totals =
      await tx.industryProductVariant.aggregate({
        where: {
          productId,
        },
        _sum: {
          stock: true,
        },
      });

    const assigned = totals._sum.stock ??
      new Prisma.Decimal(0);

    const requested = new Prisma.Decimal(parsed.stock);

    if (
      assigned.plus(requested).greaterThan(product.stock)
    ) {
      throw new Error("INSUFFICIENT_UNASSIGNED_STOCK");
    }

    return tx.industryProductVariant.create({
      data: {
        productId: product.id,
        variantName: parsed.variantName,
        size: parsed.size ?? null,
        color: parsed.color ?? null,
        sku: parsed.sku ?? null,
        barcode: parsed.barcode ?? null,
        stock: requested,
        sellingPrice: parsed.sellingPrice ?? null,
        isActive: true,
      },
    });

  }, {
    isolationLevel:
      Prisma.TransactionIsolationLevel.Serializable,
  });
}