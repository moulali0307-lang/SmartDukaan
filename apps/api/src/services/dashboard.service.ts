import {
  getBusinessDate,
  getBusinessDayStart,
  addBusinessDays,
  validateTimezone
} from "../lib/timezone.js";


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
  ] = await Promise.all([
    prisma.sale.aggregate({
      where: {
        storeId,
        status: "COMPLETED",
        createdAt: { gte: todayStart, lt: tomorrowStart },
      },
      _sum: { totalAmount: true },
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
  ]);

  const lowStockItems = activeProducts.filter(
    (product) => Number(product.stock) <= Number(product.minStock)
  );

  const lowStockProducts = lowStockItems.slice(0, 5);

  const salesChart = Array.from({ length: 7 }, (_, index) => {
    const key = addBusinessDays(firstDate, index);

    const amount = lastSevenDaysSales
      .filter(
        (sale) => getBusinessDate(timezone, sale.createdAt) === key
      )
      .reduce((sum, sale) => sum + Number(sale.totalAmount), 0);

    return {
      date: key,
      sales: Number(amount.toFixed(2)),
    };
  });

  return {
    timezone,
    businessDate,
    summary: {
      todayRevenue: Number(todaySales._sum.totalAmount ?? 0),
      todayOrders: todaySales._count.id,
      totalRevenue: Number(totalRevenue._sum.totalAmount ?? 0),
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
