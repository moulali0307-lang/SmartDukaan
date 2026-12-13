import {
  queueOfflineCashSale,
  getOfflineCashSales
} from "./offlineCashQueue";

import type {
  OfflineCashItem
} from "./offlineCashQueue";

import {
  getAccessToken,
  getSharedSessionId
} from "../api";

// Protected development foundation.
// Real offline cash collection remains disabled.
export const offlineCashCaptureEnabled =
  import.meta.env.DEV &&
  import.meta.env.VITE_OFFLINE_CASH_CAPTURE_ENABLED === "true";

interface CaptureInput {
  storeId: string;
  userId: string;
  currency: string;
  items: OfflineCashItem[];
  discountAmount: number;
  taxRate: number;
  expectedTotal: number;
  cashEnabled: boolean;
  userRole: string;
}

export async function captureOfflineCash(
  input: CaptureInput
) {

  if (!offlineCashCaptureEnabled) {
    throw new Error("Offline capture is disabled.");
  }

  if (navigator.onLine) {
    throw new Error("Use normal online checkout.");
  }

  if (!navigator.locks || !getAccessToken()) {
    throw new Error("Secure account session unavailable.");
  }

  if (
    !["OWNER", "MANAGER", "CASHIER"].includes(input.userRole) ||
    !input.cashEnabled ||
    input.currency !== "INR"
  ) {
    throw new Error("Offline cash is unavailable for this account.");
  }

  const session = getSharedSessionId();

  return navigator.locks.request(
    "mb-offline-capture:" + input.storeId,

    async () => {

      if (
        session !== getSharedSessionId() ||
        !getAccessToken() ||
        navigator.onLine
      ) {
        throw new Error("Billing session changed.");
      }

      const existing = await getOfflineCashSales(
        input.storeId,
        input.userId
      );

      // Conservative initial policy:
      // one unresolved offline record per user.
      if (existing.some(sale => sale.status !== "SYNCED")) {
        throw new Error(
          "Previous offline transaction requires verification."
        );
      }

      const round = (value: number) =>
        Math.round((value + Number.EPSILON) * 100) / 100;

      const subtotal = round(
        input.items.reduce(
          (sum, item) =>
            sum + round(item.quantity * item.unitPrice),
          0
        )
      );

      const taxable = round(
        subtotal - round(input.discountAmount)
      );

      const calculatedTotal = round(
        taxable + round(taxable * input.taxRate / 100)
      );

      if (
        !Number.isFinite(input.expectedTotal) ||
        calculatedTotal !== input.expectedTotal
      ) {
        throw new Error("Financial snapshot mismatch.");
      }

      if (
        session !== getSharedSessionId() ||
        !getAccessToken() ||
        navigator.onLine
      ) {
        throw new Error("Account session changed.");
      }

      return queueOfflineCashSale({
        requestId: crypto.randomUUID(),
        storeId: input.storeId,
        userId: input.userId,
        currency: input.currency,
        items: input.items,
        discountAmount: input.discountAmount,
        taxRate: input.taxRate
      });
    }
  );
}