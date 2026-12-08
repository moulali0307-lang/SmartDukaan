import { apiRequest } from "./api";

const BASE = "/api/sales-returns";

export type RefundMethod = "CASH" | "UPI" | "CARD";

export type ReturnCondition =
  | "RESELLABLE"
  | "DAMAGED";

export type RefundStatus =
  | "PENDING"
  | "COMPLETED"
  | "FAILED";

interface ApiResponse<T> {
  success: boolean;
  message?: string;
  data: T;
}

export interface ReturnPayment {
  id: string;
  method: RefundMethod;
  amount: string;
}

export interface ReturnInvoice {
  id: string;
  invoiceNumber: string;
  customerName: string | null;
  customerPhone: string | null;
  totalAmount: string;
  createdAt: string;
  payments: ReturnPayment[];
  _count: {
    items: number;
    returns: number;
  };
}

export interface OriginalSaleItem {
  id: string;
  productId: string | null;
  productName: string;
  unit: string;
  quantity: string;
  unitPrice: string;
  lineTotal: string;
  returnedQuantity: string;
  availableQuantity: string;
  canReturn: boolean;
}

export interface ReturnInvoiceDetails {
  id: string;
  invoiceNumber: string;
  customerName: string | null;
  customerPhone: string | null;
  subtotal: string;
  discountAmount: string;
  taxAmount: string;
  totalAmount: string;
  createdAt: string;
  items: OriginalSaleItem[];
  payments: ReturnPayment[];
  hasCreditEntries: boolean;
  canReturn: boolean;
}

export interface ReturnItemInput {
  saleItemId: string;
  quantity: string;
  condition: ReturnCondition;
}

export interface ReturnPreviewInput {
  saleId: string;
  items: ReturnItemInput[];
}

export interface CreateReturnInput
  extends ReturnPreviewInput {
  requestId: string;
  refundMethod: RefundMethod;
  reason: string;
  notes?: string;
  reference?: string;
}

export interface CalculatedReturnItem {
  saleItemId: string;
  productId: string | null;
  productName: string;
  unit: string;
  quantity: string;
  unitPrice: string;
  discountAmount: string;
  taxAmount: string;
  refundAmount: string;
  condition: ReturnCondition;
  restocked: boolean;
}

export interface ReturnPreview {
  saleId: string;
  invoiceNumber: string;
  customerName: string | null;
  originalTotal: string;
  previouslyReturnedAmount: string;
  remainingRefundAmount: string;
  subtotal: string;
  discountAmount: string;
  taxAmount: string;
  totalAmount: string;
  items: CalculatedReturnItem[];
  payments: ReturnPayment[];
}

export interface RefundRecord {
  id: string;
  method: RefundMethod;
  amount: string;
  status: RefundStatus;
  reference: string | null;
  refundedAt: string | null;
  createdAt: string;
}

export interface SalesReturnRecord {
  id: string;
  saleId: string;
  returnNumber: string;
  subtotal: string;
  discountAmount: string;
  taxAmount: string;
  totalAmount: string;
  reason: string;
  notes: string | null;
  createdAt: string;
  items: CalculatedReturnItem[];
  refunds: RefundRecord[];

  sale?: {
    invoiceNumber: string;
    customerName: string | null;
    customerPhone?: string | null;
    totalAmount?: string;
  };

  user?: {
    id: string;
    name: string;
  };
}

export interface ReturnHistory {
  records: SalesReturnRecord[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export async function searchReturnInvoices(
  query: string,
  limit = 20
) {
  const params = new URLSearchParams({
    q: query.trim(),
    limit: String(limit),
  });

  const response =
    await apiRequest<ApiResponse<ReturnInvoice[]>>(
      `${BASE}/invoices?${params}`
    );

  return response.data;
}

export async function getReturnInvoice(
  saleId: string
) {
  const response =
    await apiRequest<ApiResponse<ReturnInvoiceDetails>>(
      `${BASE}/invoices/${encodeURIComponent(saleId)}`
    );

  return response.data;
}

export async function previewSalesReturn(
  input: ReturnPreviewInput
) {
  const response =
    await apiRequest<ApiResponse<ReturnPreview>>(
      `${BASE}/preview`,
      {
        method: "POST",
        body: JSON.stringify(input),
      }
    );

  return response.data;
}

export async function createSalesReturn(
  input: CreateReturnInput
) {
  const response =
    await apiRequest<ApiResponse<SalesReturnRecord>>(
      BASE,
      {
        method: "POST",
        body: JSON.stringify(input),
      }
    );

  return response.data;
}

export async function getSalesReturnHistory(
  query = "",
  page = 1,
  limit = 20
) {
  const params = new URLSearchParams({
    q: query.trim(),
    page: String(page),
    limit: String(limit),
  });

  const response =
    await apiRequest<ApiResponse<ReturnHistory>>(
      `${BASE}/history?${params}`
    );

  return response.data;
}

export async function getSalesReturnDetails(
  returnId: string
) {
  const response =
    await apiRequest<ApiResponse<SalesReturnRecord>>(
      `${BASE}/${encodeURIComponent(returnId)}`
    );

  return response.data;
}

export function formatReturnMoney(
  amount: string | number
) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
  }).format(Number(amount));
}

export async function confirmSalesRefund(
  refundId: string,
  reference: string
) {
  const paymentReference = reference.trim();

  if (
    paymentReference.length < 3 ||
    paymentReference.length > 150
  ) {
    throw new Error(
      "Enter a valid refund transaction reference."
    );
  }

  const response =
    await apiRequest<ApiResponse<RefundRecord>>(
      `${BASE}/refunds/${encodeURIComponent(refundId)}/confirm`,
      {
        method: "POST",
        body: JSON.stringify({
          reference: paymentReference,
        }),
      }
    );

  return response.data;
}