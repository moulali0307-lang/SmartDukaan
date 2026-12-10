import { Prisma } from "../generated/prisma/index.js";

export interface BatchSelection {
  batchId: string;
  quantity: string;
}

export interface BatchCheckoutInput {
  storeId: string;
  productId: string;
  saleItemId: string;
  selections: BatchSelection[];
}

export async function allocateSaleBatches(
  tx: Prisma.TransactionClient,
  input: BatchCheckoutInput
) {
  const {
    storeId,
    productId,
    saleItemId,
    selections,
  } = input;

  if (
    selections.length === 0 ||
    selections.length > 100
  ) {
    throw new Error("INVALID_BATCH_SELECTION");
  }

  const ids = selections.map(item => item.batchId);

  if (new Set(ids).size !== ids.length) {
    throw new Error("DUPLICATE_BATCH_SELECTION");
  }

  const saleItem = await tx.saleItem.findFirst({
    where: {
      id: saleItemId,
      productId,
      sale: {
        storeId,
        status: "COMPLETED",
      },
    },
    select: {
      quantity: true,
      unitPrice: true,
      industryAllocations: {
        select: { id: true },
        take: 1,
      },
      sale: {
        select: {
          createdAt: true,
          store: {
            select: {
              settings: {
                select: { timezone: true },
              },
            },
          },
        },
      },
    },
  });

  if (!saleItem) {
    throw new Error("SALE_ITEM_NOT_FOUND");
  }

  if (saleItem.industryAllocations.length > 0) {
    throw new Error("SALE_ITEM_ALREADY_ALLOCATED");
  }

  let total = new Prisma.Decimal(0);

  const quantities = new Map<string, Prisma.Decimal>();

  for (const selection of selections) {
    if (
      !/^\d{1,9}(\.\d{1,3})?$/.test(
        selection.quantity
      )
    ) {
      throw new Error("INVALID_BATCH_QUANTITY");
    }

    const quantity =
      new Prisma.Decimal(selection.quantity);

    if (!quantity.isFinite() || quantity.lte(0)) {
      throw new Error("INVALID_BATCH_QUANTITY");
    }

    quantities.set(selection.batchId, quantity);

    total = total.add(quantity);
  }

  if (!total.eq(saleItem.quantity)) {
    throw new Error("BATCH_QUANTITY_MISMATCH");
  }

  const timezone =
    saleItem.sale.store.settings?.timezone ??
    "Asia/Kolkata";

  const dateParts = new Intl.DateTimeFormat(
    "en-GB",
    {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }
  ).formatToParts(saleItem.sale.createdAt);

  const year = Number(
    dateParts.find(p => p.type === "year")?.value
  );

  const month = Number(
    dateParts.find(p => p.type === "month")?.value
  );

  const day = Number(
    dateParts.find(p => p.type === "day")?.value
  );

  const today = new Date(
    Date.UTC(year, month - 1, day)
  );

  const batches =
    await tx.industryProductBatch.findMany({
      where: {
        id: { in: ids },
        productId,
        product: {
          storeId,
          isActive: true,
        },
      },
      orderBy: { id: "asc" },
    });

  if (batches.length !== ids.length) {
    throw new Error("BATCH_NOT_FOUND");
  }

  for (const batch of batches) {
    const quantity = quantities.get(batch.id)!;

    if (
      batch.expiryDate &&
      batch.expiryDate.getTime() <= today.getTime()
    ) {
      throw new Error("EXPIRED_BATCH_SALE_BLOCKED");
    }

    if (batch.quantity.lt(quantity)) {
      throw new Error("INSUFFICIENT_BATCH_STOCK");
    }

    const updated =
      await tx.industryProductBatch.updateMany({
        where: {
          id: batch.id,
          productId,
          product: {
            storeId,
            isActive: true,
          },
          expiryDate: batch.expiryDate,
          quantity: {
            gte: quantity,
          },
        },
        data: {
          quantity: {
            decrement: quantity,
          },
        },
      });

    if (updated.count !== 1) {
      throw new Error("BATCH_STOCK_CONFLICT");
    }

    await tx.industrySaleAllocation.create({
      data: {
        saleItemId,
        batchId: batch.id,
        type: "BATCH",
        quantity,
        unitPrice: saleItem.unitPrice,
        batchNumber: batch.batchNumber,
        expiryDate: batch.expiryDate,
      },
    });
  }

  return {
    success: true,
    productId,
    saleItemId,
    allocatedQuantity: total.toString(),
    allocatedBatches: batches.length,
  };
}