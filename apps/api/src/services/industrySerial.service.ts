import { prisma } from "../lib/prisma.js";
import { Prisma } from "../generated/prisma/index.js";
import { z } from "zod";

function validImei(value: string): boolean {
  if (!/^[0-9]{15}$/.test(value)) return false;

  const sum = [...value].reduce((total, digit, index) => {
    let number = Number(digit);

    if (index % 2 === 1) {
      number *= 2;
      if (number > 9) number -= 9;
    }

    return total + number;
  }, 0);

  return sum % 10 === 0;
}

export const createIndustrySerialSchema = z.object({
  serialNumber: z.string()
    .trim()
    .min(1)
    .max(150)
    .transform(value => value.toUpperCase()),

  imei: z.string()
    .trim()
    .refine(validImei, "Invalid IMEI number.")
    .nullable()
    .optional(),
}).strict();

export type CreateIndustrySerialInput = z.infer<
  typeof createIndustrySerialSchema
>;

export async function listIndustrySerials(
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
    },
  });

  if (!product) {
    throw new Error("PRODUCT_NOT_FOUND");
  }

  const serials = await prisma.industryProductSerial.findMany({
    where: {
      productId,
      product: {
        storeId,
      },
    },
    orderBy: {
      createdAt: "desc",
    },
    take: 500,
  });

  return {
    product,
    serials,
  };
}

export async function createIndustrySerial(
  storeId: string,
  productId: string,
  input: CreateIndustrySerialInput
) {
  const parsed = createIndustrySerialSchema.parse(input);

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

    const duplicateSerial =
      await tx.industryProductSerial.findFirst({
        where: {
          serialNumber: {
            equals: parsed.serialNumber,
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

    if (duplicateSerial) {
      throw new Error("SERIAL_ALREADY_EXISTS");
    }

    if (parsed.imei) {
      const duplicateImei =
        await tx.industryProductSerial.findFirst({
          where: {
            imei: parsed.imei,
            product: {
              storeId,
            },
          },
          select: {
            id: true,
          },
        });

      if (duplicateImei) {
        throw new Error("IMEI_ALREADY_EXISTS");
      }
    }

    const availableSerials =
      await tx.industryProductSerial.count({
        where: {
          productId,
          status: "AVAILABLE",
        },
      });

    if (
      !product.stock.isInteger() ||
      product.stock.lessThanOrEqualTo(availableSerials)
    ) {
      throw new Error("INSUFFICIENT_UNASSIGNED_STOCK");
    }

    return tx.industryProductSerial.create({
      data: {
        productId: product.id,
        serialNumber: parsed.serialNumber,
        imei: parsed.imei ?? null,
        status: "AVAILABLE",
      },
    });
  }, {
    isolationLevel:
      Prisma.TransactionIsolationLevel.Serializable,
  });
}