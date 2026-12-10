import { prisma } from "../lib/prisma.js";
import { z } from "zod";

export const industryProductDetailsSchema = z.object({
  brand: z.string().trim().max(100).nullable().optional(),
  modelNumber: z.string().trim().max(100).nullable().optional(),
  manufacturer: z.string().trim().max(150).nullable().optional(),
  partNumber: z.string().trim().max(100).nullable().optional(),
  warrantyMonths: z.number().int().min(0).max(600).nullable().optional(),
  vehicleCompatibility: z.string().trim().max(500).nullable().optional(),
  wholesalePrice: z.number().finite().min(0).max(9999999999.99).nullable().optional(),
  minimumOrderQuantity: z.number().finite().positive().max(999999999.999).nullable().optional(),
  weightGrams: z.number().finite().positive().max(999999999.999).nullable().optional(),
  purity: z.string().trim().max(50).nullable().optional(),
}).strict();

export type IndustryProductInput = z.infer<
  typeof industryProductDetailsSchema
>;

export async function getIndustryProductDetails(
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
      industryDetails: true,
    },
  });

  if (!product) {
    throw new Error("PRODUCT_NOT_FOUND");
  }

  return product;
}

export async function saveIndustryProductDetails(
  storeId: string,
  productId: string,
  input: IndustryProductInput
) {
  const parsed = industryProductDetailsSchema.parse(input);

  return prisma.$transaction(async (tx) => {
    const product = await tx.product.findFirst({
      where: {
        id: productId,
        storeId,
      },
      select: {
        id: true,
      },
    });

    if (!product) {
      throw new Error("PRODUCT_NOT_FOUND");
    }

    const data = {
      ...(parsed.brand !== undefined ? { brand: parsed.brand } : {}),
      ...(parsed.modelNumber !== undefined ? { modelNumber: parsed.modelNumber } : {}),
      ...(parsed.manufacturer !== undefined ? { manufacturer: parsed.manufacturer } : {}),
      ...(parsed.partNumber !== undefined ? { partNumber: parsed.partNumber } : {}),
      ...(parsed.warrantyMonths !== undefined ? { warrantyMonths: parsed.warrantyMonths } : {}),
      ...(parsed.vehicleCompatibility !== undefined ? { vehicleCompatibility: parsed.vehicleCompatibility } : {}),
      ...(parsed.wholesalePrice !== undefined ? { wholesalePrice: parsed.wholesalePrice } : {}),
      ...(parsed.minimumOrderQuantity !== undefined ? { minimumOrderQuantity: parsed.minimumOrderQuantity } : {}),
      ...(parsed.weightGrams !== undefined ? { weightGrams: parsed.weightGrams } : {}),
      ...(parsed.purity !== undefined ? { purity: parsed.purity } : {}),
    };

    return tx.industryProductDetails.upsert({
      where: {
        productId: product.id,
      },
      create: {
        productId: product.id,
        ...data,
      },
      update: data,
    });
  });
}