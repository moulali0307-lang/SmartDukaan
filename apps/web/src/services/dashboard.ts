import { apiRequest } from "./api";

export interface DashboardOverview {
  timezone: string;
  businessDate: string;
  summary: {
    todayRevenue: number;
    todayOrders: number;
    totalRevenue: number;
    totalOrders: number;
    totalCustomers: number;
    totalProducts: number;
    lowStockCount: number;
  };

  salesChart: {
    date: string;
    sales: number;
  }[];

  recentSales: {
    id: string;
    invoiceNumber: string;
    customerName: string | null;
    totalAmount: number;
    status: string;
    createdAt: string;
  }[];

  lowStockProducts: {
    id: string;
    name: string;
    sku: string | null;
    stock: number;
    minStock: number;
    unit: string;
  }[];
}

interface DashboardResponse {
  success: boolean;
  data: DashboardOverview;
}

export async function getDashboardOverview() {
  const response = await apiRequest<DashboardResponse>(
    "/api/dashboard/overview"
  );

  return response.data;
}
