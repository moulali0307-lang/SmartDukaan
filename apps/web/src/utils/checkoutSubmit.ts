import {
  apiRequest,
  getSharedSessionId,
} from "../services/api";

import type {
  CheckoutAccount,
} from "./checkoutStorage";

import {
  loadPendingCheckout,
} from "./checkoutStorage";

export interface CheckoutReceipt {
  id: string;
  storeId: string;
  userId: string;
  requestId: string;
  invoiceNumber: string;
  subtotal: string | number;
  discountAmount: string | number;
  taxAmount: string | number;
  totalAmount: string | number;
  items: unknown[];
  payments: unknown[];
}

interface ProfileResponse {
  success: boolean;
  data: {
    id: string;
    store: {
      id: string;
    };
  };
}

interface CheckoutResponse {
  success: boolean;
  data: CheckoutReceipt;
}

export async function withCheckoutLock<T>(
  account: CheckoutAccount,
  action: () => Promise<T>
): Promise<T> {
  if (!account.storeId || !account.userId) {
    throw new Error("Checkout account is unavailable.");
  }

  if (!navigator.locks) {
    throw new Error(
      "Secure checkout requires a supported browser."
    );
  }

  const lockName = [
    "smart-dukaan-checkout",
    encodeURIComponent(account.storeId),
    encodeURIComponent(account.userId),
  ].join(":");

  return navigator.locks.request(
    lockName,
    { mode: "exclusive" },
    action
  );
}

export async function submitPendingCheckout(
  account: CheckoutAccount,
  sessionId: string,
  signal?: AbortSignal
): Promise<CheckoutReceipt> {
  function assertSession(): void {
    signal?.throwIfAborted();

    if (
      !sessionId ||
      getSharedSessionId() !== sessionId
    ) {
      throw new Error(
        "Login session changed. Checkout stopped."
      );
    }
  }

  return withCheckoutLock(account, async () => {
    assertSession();

    const pending = loadPendingCheckout(account);

    if (!pending) {
      throw new Error("No pending checkout found.");
    }

    const profile = await apiRequest<ProfileResponse>(
      "/api/auth/me",
      { signal }
    );

    assertSession();

    if (
      !profile.success ||
      profile.data.id !== account.userId ||
      profile.data.store.id !== account.storeId
    ) {
      throw new Error(
        "Checkout account does not match the current login."
      );
    }

    const response = await apiRequest<CheckoutResponse>(
      "/api/pos/sales",
      {
        method: "POST",
        body: pending.request.body,
        signal,
      }
    );

    assertSession();

    const receipt = response.data;

    if (
      !response.success ||
      !receipt ||
      typeof receipt.id !== "string" ||
      !receipt.id ||
      typeof receipt.invoiceNumber !== "string" ||
      !receipt.invoiceNumber ||
      receipt.requestId !== pending.request.requestId ||
      receipt.storeId !== account.storeId ||
      receipt.userId !== account.userId ||
      ![
        receipt.subtotal,
        receipt.discountAmount,
        receipt.taxAmount,
        receipt.totalAmount,
      ].every(value =>
        (typeof value === "number" ||
          (typeof value === "string" && value.trim() !== "")) &&
        Number.isFinite(Number(value)) &&
        Number(value) >= 0
      ) ||
      !Array.isArray(receipt.items) ||
      !Array.isArray(receipt.payments)
    ) {
      throw new Error(
        "Unable to verify receipt. Recover the same checkout."
      );
    }

    return receipt;
  });
}