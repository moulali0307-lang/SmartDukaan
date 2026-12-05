
import { prisma } from "../lib/prisma.js";

export async function getDashboardOverview(storeId: string) {
  const now = new Date();

  const todayStart = new Date(now);
  todayStart.setHours(0, 0, 0, 0);

  const sevenDaysAgo = new Date(todayStart);
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);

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
        createdAt: { gte: todayStart },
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
        createdAt: { gte: sevenDaysAgo },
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
    const date = new Date(sevenDaysAgo);
    date.setDate(date.getDate() + index);

    const key = date.toLocaleDateString("en-CA");

    const amount = lastSevenDaysSales
      .filter(
        (sale) => sale.createdAt.toLocaleDateString("en-CA") === key
      )
      .reduce((sum, sale) => sum + Number(sale.totalAmount), 0);

    return {
      date: key,
      sales: Number(amount.toFixed(2)),
    };
  });

  return {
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
