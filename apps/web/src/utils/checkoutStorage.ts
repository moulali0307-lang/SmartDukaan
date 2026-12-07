import type { CheckoutRequest } from "./checkoutRequest";

export interface CheckoutAccount {
  storeId: string;
  userId: string;
}

export interface PendingCheckout {
  version: 1;
  storeId: string;
  userId: string;
  createdAt: string;
  request: CheckoutRequest;
}

const PREFIX = "smart-dukaan-pending-checkout-v1";

function storageKey(account: CheckoutAccount): string {
  if (!account.storeId || !account.userId) {
    throw new Error("Checkout account is unavailable.");
  }

  return [
    PREFIX,
    encodeURIComponent(account.storeId),
    encodeURIComponent(account.userId),
  ].join(":");
}

function validateRequest(request: CheckoutRequest): void {
  if (
    !request ||
    typeof request.requestId !== "string" ||
    typeof request.body !== "string"
  ) {
    throw new Error("Invalid checkout request.");
  }

  const uuidPattern =
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

  if (!uuidPattern.test(request.requestId)) {
    throw new Error("Invalid checkout request ID.");
  }

  const payload = JSON.parse(request.body);

  if (
    !payload ||
    payload.requestId !== request.requestId ||
    !Array.isArray(payload.items) ||
    payload.items.length < 1 ||
    payload.items.length > 100
  ) {
    throw new Error("Invalid saved checkout details.");
  }
}

export function loadPendingCheckout(
  account: CheckoutAccount
): PendingCheckout | null {
  const raw = localStorage.getItem(storageKey(account));

  if (raw === null) {
    return null;
  }

  try {
    const record = JSON.parse(raw) as PendingCheckout;

    if (
      !record ||
      record.version !== 1 ||
      record.storeId !== account.storeId ||
      record.userId !== account.userId ||
      typeof record.createdAt !== "string" ||
      !Number.isFinite(Date.parse(record.createdAt))
    ) {
      throw new Error("Invalid checkout record.");
    }

    validateRequest(record.request);

    return record;
  } catch {
    throw new Error(
      "Saved checkout is invalid. Verify the previous invoice before continuing."
    );
  }
}

export function savePendingCheckout(
  account: CheckoutAccount,
  request: CheckoutRequest
): PendingCheckout {
  validateRequest(request);

  const existing = loadPendingCheckout(account);

  if (existing) {
    if (
      existing.request.requestId === request.requestId &&
      existing.request.body === request.body
    ) {
      return existing;
    }

    throw new Error(
      "A previous checkout is pending. Recover it before starting another sale."
    );
  }

  const record: PendingCheckout = {
    version: 1,
    storeId: account.storeId,
    userId: account.userId,
    createdAt: new Date().toISOString(),
    request,
  };

  try {
    localStorage.setItem(
      storageKey(account),
      JSON.stringify(record)
    );
  } catch {
    throw new Error(
      "Unable to save checkout safely. Sale was not submitted."
    );
  }

  return record;
}

export function clearCompletedCheckout(
  account: CheckoutAccount,
  requestId: string
): void {
  const existing = loadPendingCheckout(account);

  if (!existing) {
    return;
  }

  if (existing.request.requestId !== requestId) {
    throw new Error(
      "Checkout ID mismatch. Pending sale was not cleared."
    );
  }

  localStorage.removeItem(storageKey(account));
}