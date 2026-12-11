export interface PendingCheckout {
  requestId: string;
  storeId: string;
  userId: string;
  createdAt: string;
  status: "UNVERIFIED";
}

const PREFIX = "sd-pending-checkout-v1:";

function storageKey(storeId: string): string {
  if (!storeId.trim()) {
    throw new Error("Store identity required.");
  }

  return PREFIX + encodeURIComponent(storeId);
}

export function getPendingCheckout(
  storeId: string
): PendingCheckout | null {

  const raw = localStorage.getItem(storageKey(storeId));

  if (!raw) return null;

  const record = JSON.parse(raw) as PendingCheckout;

  if (
    record.storeId !== storeId ||
    !record.requestId ||
    !record.userId ||
    record.status !== "UNVERIFIED"
  ) {
    throw new Error("Invalid checkout recovery record.");
  }

  return record;
}

export async function beginCheckout(
  storeId: string,
  userId: string,
  requestId: string
): Promise<PendingCheckout> {

  if (!userId.trim() || !requestId.trim()) {
    throw new Error("Checkout identity required.");
  }

  if (!navigator.locks) {
    throw new Error(
      "Secure checkout coordination is unavailable."
    );
  }

  return navigator.locks.request(
    storageKey(storeId),
    { mode: "exclusive" },
    async () => {

      if (getPendingCheckout(storeId)) {
        throw new Error(
          "A previous checkout requires verification."
        );
      }

      const record: PendingCheckout = {
        requestId,
        storeId,
        userId,
        createdAt: new Date().toISOString(),
        status: "UNVERIFIED"
      };

      localStorage.setItem(
        storageKey(storeId),
        JSON.stringify(record)
      );

      return record;
    }
  );
}

export async function acknowledgeConfirmedSale(
  storeId: string,
  userId: string,
  requestId: string
): Promise<void> {

  if (!navigator.locks) {
    throw new Error(
      "Checkout coordination unavailable."
    );
  }

  await navigator.locks.request(
    storageKey(storeId),
    { mode: "exclusive" },
    async () => {

      const pending = getPendingCheckout(storeId);

      if (!pending) return;

      if (
        pending.requestId !== requestId ||
        pending.userId !== userId
      ) {
        throw new Error(
          "Checkout reference mismatch."
        );
      }

      localStorage.removeItem(storageKey(storeId));
    }
  );
}