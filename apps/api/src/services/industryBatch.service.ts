import { prisma } from "../lib/prisma.js";
import { Prisma } from "../generated/prisma/index.js";
import { z } from "zod";

const dateSchema = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(value => {
    const date = new Date(value + "T00:00:00Z");

    return Number.isFinite(date.getTime()) &&
      date.toISOString().slice(0, 10) === value;
  }, "Invalid calendar date.");

export const createIndustryBatchSchema = z.object({
  batchNumber: z.string()
    .trim()
    .min(1)
    .max(100)
    .transform(value => value.toUpperCase()),

  manufacturingDate: dateSchema.nullable().optional(),

  expiryDate: dateSchema.nullable().optional(),

  quantity: z.number()
    .finite()
    .positive()
    .max(999999999.999)
    .refine(value =>
      new Prisma.Decimal(value).decimalPlaces() <= 3,
      "Maximum three decimal places."
    ),

  purchasePrice: z.number()
    .finite()
    .min(0)
    .max(9999999999.99)
    .refine(value =>
      new Prisma.Decimal(value).decimalPlaces() <= 2,
      "Maximum two decimal places."
    )
    .nullable()
    .optional(),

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

}).strict().refine(data => {
  if (!data.manufacturingDate || !data.expiryDate) {
    return true;
  }

  return data.expiryDate >= data.manufacturingDate;
}, {
  message: "Expiry date cannot precede manufacturing date.",
  path: ["expiryDate"],
});

export type CreateIndustryBatchInput = z.infer<
  typeof createIndustryBatchSchema
>;

function calendarDate(value: string | null | undefined) {
  return value
    ? new Date(value + "T00:00:00Z")
    : null;
}

export function getBatchExpiryStatus(
  expiryDate: Date | null,
  now: Date = new Date()
) {
  if (!expiryDate) {
    return {
      status: "NO_EXPIRY",
      remainingDays: null,
    };
  }

  const today = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate()
  );

  const remainingDays = Math.floor(
    (expiryDate.getTime() - today) / 86400000
  );

  return {
    status:
      remainingDays < 0
        ? "EXPIRED"
        : remainingDays <= 30
          ? "EXPIRING_SOON"
          : "ACTIVE",

    remainingDays,
  };
}

export async function listIndustryBatches(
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
    },
  });

  if (!product) {
    throw new Error("PRODUCT_NOT_FOUND");
  }

  const batches = await prisma.industryProductBatch.findMany({
    where: {
      productId,
      product: {
        storeId,
      },
    },
    orderBy: [
      { expiryDate: "asc" },
      { createdAt: "asc" },
    ],
    take: 500,
  });

  return {
    product,
    batches: batches.map(batch => ({
      ...batch,
      expiry: getBatchExpiryStatus(batch.expiryDate),
    })),
  };
}

export async function createIndustryBatch(
  storeId: string,
  productId: string,
  input: CreateIndustryBatchInput
) {
  const parsed = createIndustryBatchSchema.parse(input);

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

    const duplicate =
      await tx.industryProductBatch.findFirst({
        where: {
          productId,
          batchNumber: {
            equals: parsed.batchNumber,
            mode: "insensitive",
          },
        },
        select: {
          id: true,
        },
      });

    if (duplicate) {
      throw new Error("BATCH_ALREADY_EXISTS");
    }

    const totals =
      await tx.industryProductBatch.aggregate({
        where: {
          productId,
        },
        _sum: {
          quantity: true,
        },
      });

    const assigned = totals._sum.quantity ??
      new Prisma.Decimal(0);

    const requested =
      new Prisma.Decimal(parsed.quantity);

    if (assigned.plus(requested).greaterThan(product.stock)) {
      throw new Error("INSUFFICIENT_UNASSIGNED_STOCK");
    }

    const batch = await tx.industryProductBatch.create({
      data: {
        productId: product.id,
        batchNumber: parsed.batchNumber,
        manufacturingDate: calendarDate(
          parsed.manufacturingDate
        ),
        expiryDate: calendarDate(parsed.expiryDate),
        quantity: requested,
        purchasePrice: parsed.purchasePrice ?? null,
        sellingPrice: parsed.sellingPrice ?? null,
      },
    });

    return {
      ...batch,
      expiry: getBatchExpiryStatus(batch.expiryDate),
    };

  }, {
    isolationLevel:
      Prisma.TransactionIsolationLevel.Serializable,
  });
}