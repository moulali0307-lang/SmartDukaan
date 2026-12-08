import { prisma } from "../lib/prisma.js";

export async function searchReturnInvoices(
  storeId: string,
  query: string,
  limit = 20
) {
  return prisma.sale.findMany({
    where: {
      storeId,
      status: "COMPLETED",
      OR: [
        {
          invoiceNumber: {
            contains: query,
            mode: "insensitive",
          },
        },
        {
          customerName: {
            contains: query,
            mode: "insensitive",
          },
        },
        {
          customerPhone: {
            contains: query,
          },
        },
      ],
    },
    select: {
      id: true,
      invoiceNumber: true,
      customerName: true,
      customerPhone: true,
      totalAmount: true,
      createdAt: true,
      payments: true,
      _count: {
        select: {
          items: true,
          returns: true,
        },
      },
    },
    orderBy: {
      createdAt: "desc",
    },
    take: Math.min(Math.max(limit, 1), 50),
  });
}

export async function getReturnInvoice(
  storeId: string,
  saleId: string
) {
  const sale = await prisma.sale.findFirst({
    where: {
      id: saleId,
      storeId,
      status: "COMPLETED",
    },
    include: {
      payments: true,
      creditEntries: true,
      items: {
        include: {
          returnItems: {
            select: {
              quantity: true,
              refundAmount: true,
            },
          },
        },
      },
      returns: {
        include: {
          refunds: true,
        },
      },
    },
  });

  if (!sale) {
    return null;
  }

  const items = sale.items.map(item => {
    const returnedQuantity = item.returnItems.reduce(
      (total, returned) =>
        total.plus(returned.quantity),
      item.quantity.minus(item.quantity)
    );

    const availableQuantity =
      item.quantity.minus(returnedQuantity);

    const {
      returnItems,
      ...originalItem
    } = item;

    return {
      ...originalItem,
      returnedQuantity: returnedQuantity.toString(),
      availableQuantity: availableQuantity.toString(),
      canReturn: availableQuantity.gt(0),
    };
  });

  return {
    ...sale,
    items,
    hasCreditEntries: sale.creditEntries.length > 0,
    canReturn: items.some(item => item.canReturn),
  };
}