import {
  getBusinessDate,
  getBusinessDayStart,
  addBusinessDays,
  validateTimezone
} from "../lib/timezone.js";


import { Prisma } from "../generated/prisma/index.js";
import { prisma } from "../lib/prisma.js";

export async function getDashboardOverview(storeId: string) {

  const settings = await prisma.storeSetting.findUniqueOrThrow({
    where: { storeId },
    select: { timezone: true }
  });

  const timezone = validateTimezone(settings.timezone);
  const now = new Date();

  const businessDate = getBusinessDate(timezone, now);
  const firstDate = addBusinessDays(businessDate, -6);

  const todayStart = getBusinessDayStart(
    businessDate, timezone
  );

  const tomorrowStart = getBusinessDayStart(
    addBusinessDays(businessDate, 1), timezone
  );

  const sevenDaysAgo = getBusinessDayStart(
    firstDate, timezone
  );


  const [
    todaySales,
    totalRevenue,
    totalOrders,
    totalCustomers,
    totalProducts,
    activeProducts,
    recentSales,
    lastSevenDaysSales,
    totalReturns,
    recentReturns,
  ] = await prisma.$transaction([
    prisma.sale.aggregate({
      where: {
        storeId,
        status: "COMPLETED",
        createdAt: { gte: todayStart, lt: tomorrowStart },
      },
      _count: { id: true },
    }),

    prisma.sale.aggregate({
      where: {
        storeId,
        status: "COMPLETED",
      },
      _sum: { totalAmount: true },
    }),

    prisma.sale.count({
      where: {
        storeId,
        status: "COMPLETED",
      },
    }),

    prisma.customer.count({
      where: { storeId, isActive: true },
    }),

    prisma.product.count({
      where: { storeId, isActive: true },
    }),

    prisma.product.findMany({
      where: {
        storeId,
        isActive: true,
      },
      select: {
        id: true,
        name: true,
        sku: true,
        stock: true,
        minStock: true,
        unit: true,
      },
      orderBy: { stock: "asc" },
    }),

    prisma.sale.findMany({
      where: { storeId },
      select: {
        id: true,
        invoiceNumber: true,
        customerName: true,
        totalAmount: true,
        status: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: 5,
    }),

    prisma.sale.findMany({
      where: {
        storeId,
        status: "COMPLETED",
        createdAt: { gte: sevenDaysAgo, lt: tomorrowStart },
      },
      select: {
        totalAmount: true,
        createdAt: true,
      },
    }),
    prisma.saleReturn.aggregate({
      where: { storeId, sale: { storeId, status: "COMPLETED" } },
      _sum: { totalAmount: true },
    }),
    prisma.saleReturn.findMany({
      where: {
        storeId, sale: { storeId, status: "COMPLETED" },
        createdAt: { gte: sevenDaysAgo, lt: tomorrowStart },
      },
      select: { totalAmount: true, createdAt: true },
    }),
  ], { isolationLevel: "RepeatableRead" });

  const lowStockItems = activeProducts.filter(
    (product) => Number(product.stock) <= Number(product.minStock)
  );

  const lowStockProducts = lowStockItems.slice(0, 5);

  const daily = new Map<string, Prisma.Decimal>();
  for (const [rows, sign] of [[lastSevenDaysSales, 1], [recentReturns, -1]] as const) {
    for (const row of rows) {
      const key = getBusinessDate(timezone, row.createdAt);
      const amount = daily.get(key) ?? new Prisma.Decimal(0);
      daily.set(key, amount.plus(row.totalAmount.times(sign)));
    }
  }

  const salesChart = Array.from({ length: 7 }, (_, index) => {
    const date = addBusinessDays(firstDate, index);
    return { date, sales: daily.get(date)?.toNumber() ?? 0 };
  });

  return {
    timezone,
    businessDate,
    summary: {
      todayRevenue: daily.get(businessDate)?.toNumber() ?? 0,
      todayOrders: todaySales._count.id,
      totalRevenue: new Prisma.Decimal(totalRevenue._sum.totalAmount ?? 0)
        .minus(totalReturns._sum.totalAmount ?? 0).toNumber(),
      totalOrders,
      totalCustomers,
      totalProducts,
      lowStockCount: lowStockItems.length,
    },
    salesChart,
    recentSales: recentSales.map((sale) => ({
      ...sale,
      totalAmount: Number(sale.totalAmount),
    })),
    lowStockProducts: lowStockProducts.map((product) => ({
      ...product,
      stock: Number(product.stock),
      minStock: Number(product.minStock),
    })),
  };
}
