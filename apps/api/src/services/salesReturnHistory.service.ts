import { Prisma } from "../generated/prisma/index.js";
import { prisma } from "../lib/prisma.js";

export async function getSalesReturnHistory(
  storeId: string,
  query = "",
  page = 1,
  limit = 20
) {
  const search = query.trim();

  const safePage = Math.max(1, page);
  const safeLimit = Math.min(100, Math.max(1, limit));

  const where: Prisma.SaleReturnWhereInput = {
    storeId,
    ...(search
      ? {
          OR: [
            {
              returnNumber: {
                contains: search,
                mode: "insensitive",
              },
            },
            {
              sale: {
                invoiceNumber: {
                  contains: search,
                  mode: "insensitive",
                },
              },
            },
            {
              sale: {
                customerName: {
                  contains: search,
                  mode: "insensitive",
                },
              },
            },
          ],
        }
      : {}),
  };

  const [records, total] = await prisma.$transaction(
    [
      prisma.saleReturn.findMany({
        where,
        include: {
          sale: {
            select: {
              invoiceNumber: true,
              customerName: true,
            },
          },
          user: {
            select: {
              id: true,
              name: true,
            },
          },
          items: true,
          refunds: true,
        },
        orderBy: [
          { createdAt: "desc" },
          { id: "desc" },
        ],
        skip: (safePage - 1) * safeLimit,
        take: safeLimit,
      }),

      prisma.saleReturn.count({ where }),
    ],
    {
      isolationLevel:
        Prisma.TransactionIsolationLevel.RepeatableRead,
    }
  );

  return {
    records,
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages: Math.ceil(total / safeLimit),
    },
  };
}

export async function getSalesReturnDetails(
  storeId: string,
  returnId: string
) {
  return prisma.saleReturn.findFirst({
    where: {
      id: returnId,
      storeId,
    },
    include: {
      sale: {
        select: {
          invoiceNumber: true,
          customerName: true,
          customerPhone: true,
          totalAmount: true,
        },
      },
      user: {
        select: {
          id: true,
          name: true,
        },
      },
      items: true,
      refunds: true,
    },
  });
}