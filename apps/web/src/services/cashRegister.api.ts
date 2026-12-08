import { apiRequest } from "./api";

export type CashMovementType = "CASH_IN" | "CASH_OUT";

export interface CashMovement {
  id: string;
  type: CashMovementType;
  amount: string;
  reason: string;
  createdAt: string;
  user?: {
    id: string;
    name: string;
  };
}

export interface CashRegister {
  id: string;
  businessDate: string;
  status: "OPEN" | "CLOSED";
  openingCash: string;
  openingNotes?: string | null;
  cashCollections?: string | null;
  cashPayments?: string | null;
  manualCashIn?: string | null;
  manualCashOut?: string | null;
  expectedCash?: string | null;
  actualCash?: string | null;
  difference?: string | null;
  closingNotes?: string | null;
  openedAt?: string;
  closedAt?: string | null;
  openedBy?: { name: string };
  closedBy?: { name: string } | null;
  movements?: CashMovement[];
}

export interface CashBalance {
  cashCollections: string;
  cashPayments: string;
  manualCashIn: string;
  manualCashOut: string;
  expectedCash: string;
}

export interface ApiResponse<T> {
  success: boolean;
  message?: string;
  data: T;
}

export interface TodayResponse
  extends ApiResponse<CashRegister | null> {
  businessDate: string;
  timezone: string;
}

export interface BalanceResponse {
  register: CashRegister;
  balance: CashBalance;
  currency: string;
  timezone: string;
  warnings: string[];
}

const BASE = "/api/cash-register";

export function getTodayRegister() {
  return apiRequest<TodayResponse>(
    `${BASE}/today`
  );
}

export function openCashRegister(
  openingCash: string,
  notes?: string
) {
  return apiRequest<ApiResponse<CashRegister>>(
    `${BASE}/open`,
    {
      method: "POST",
      body: JSON.stringify({
        openingCash,
        notes
      })
    }
  );
}

export function getCashBalance() {
  return apiRequest<ApiResponse<BalanceResponse>>(
    `${BASE}/balance`
  );
}

export function recordCashMovement(
  type: CashMovementType,
  amount: string,
  reason: string,
  requestId: string
) {
  return apiRequest<ApiResponse<CashMovement>>(
    `${BASE}/movement`,
    {
      method: "POST",
      body: JSON.stringify({
        type,
        amount,
        reason,
        requestId
      })
    }
  );
}

export function closeCashRegister(
  registerId: string,
  actualCash: string,
  notes?: string
) {
  return apiRequest<ApiResponse<CashRegister>>(
    `${BASE}/close`,
    {
      method: "POST",
      body: JSON.stringify({
        registerId,
        actualCash,
        notes
      })
    }
  );
}

export function getCashRegisterHistory() {
  return apiRequest<ApiResponse<unknown>>(
    `${BASE}/history`
  );
}

export function formatCash(
  value: string | number | null | undefined
): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2
  }).format(Number(value ?? 0));
}
