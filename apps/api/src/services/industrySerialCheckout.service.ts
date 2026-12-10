import { Prisma } from "../generated/prisma/index.js";
import { prepareWarrantyDates } from "./industryWarranty.service.js";

export interface SerialCheckoutInput {
  storeId: string;
  productId: string;
  saleItemId: string;
  serialIds: string[];
}

export async function allocateSaleSerials(
  tx: Prisma.TransactionClient,
  input: SerialCheckoutInput
) {
  const {
    storeId,
    productId,
    saleItemId,
    serialIds,
  } = input;

  if (
    serialIds.length === 0 ||
    serialIds.length > 100 ||
    new Set(serialIds).size !== serialIds.length
  ) {
    throw new Error("INVALID_SERIAL_SELECTION");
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
      id: true,
      quantity: true,
      unitPrice: true,
      sale: {
        select: {
          createdAt: true,
        },
      },
      industryAllocations: {
        select: {
          id: true,
        },
        take: 1,
      },
    },
  });

  if (!saleItem) {
    throw new Error("SALE_ITEM_NOT_FOUND");
  }

  if (saleItem.industryAllocations.length > 0) {
    throw new Error("SALE_ITEM_ALREADY_ALLOCATED");
  }

  if (!saleItem.quantity.eq(serialIds.length)) {
    throw new Error("SERIAL_QUANTITY_MISMATCH");
  }

  const product = await tx.product.findFirst({
    where: {
      id: productId,
      storeId,
      isActive: true,
    },
    select: {
      id: true,
      name: true,
      industryDetails: {
        select: {
          warrantyMonths: true,
        },
      },
    },
  });

  if (!product) {
    throw new Error("PRODUCT_NOT_FOUND");
  }

  const serials =
    await tx.industryProductSerial.findMany({
      where: {
        id: {
          in: serialIds,
        },
        productId,
        status: "AVAILABLE",
        product: {
          storeId,
        },
      },
      orderBy: {
        id: "asc",
      },
    });

  if (serials.length !== serialIds.length) {
    throw new Error("SERIAL_UNAVAILABLE");
  }

  const warranty = prepareWarrantyDates(
    saleItem.sale.createdAt,
    product.industryDetails?.warrantyMonths ?? null
  );

  for (const serial of serials) {
    const updated =
      await tx.industryProductSerial.updateMany({
        where: {
          id: serial.id,
          productId,
          status: "AVAILABLE",
          product: {
            storeId,
          },
        },
        data: {
          status: "SOLD",
          warrantyStart: warranty.warrantyStart,
          warrantyEnd: warranty.warrantyEnd,
        },
      });

    if (updated.count !== 1) {
      throw new Error("SERIAL_CHECKOUT_CONFLICT");
    }

    await tx.industrySaleAllocation.create({
      data: {
        saleItemId,
        serialId: serial.id,
        type: "SERIAL",
        quantity: new Prisma.Decimal(1),
        unitPrice: saleItem.unitPrice,
        serialNumber: serial.serialNumber,
        imei: serial.imei,
        warrantyStart: warranty.warrantyStart,
        warrantyEnd: warranty.warrantyEnd,
      },
    });
  }

  return {
    success: true,
    productId,
    saleItemId,
    allocatedQuantity: serials.length,
    warrantyStart: warranty.warrantyStart,
    warrantyEnd: warranty.warrantyEnd,
  };
}