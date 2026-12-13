export type OfflineCashStatus =
  | "PENDING"
  | "SYNCING"
  | "REVIEW_REQUIRED"
  | "SYNCED";

export interface OfflineCashItem {
  productId: string;
  name: string;
  quantity: number;
  unitPrice: number;
}

export interface OfflineCashSale {
  requestId: string;
  storeId: string;
  userId: string;
  currency: string;
  items: OfflineCashItem[];
  subtotal: number;
  discountAmount: number;
  taxRate: number;
  taxAmount: number;
  totalAmount: number;
  paymentMethod: "CASH";
  status: OfflineCashStatus;
  createdAt: string;
  updatedAt: string;
  attempts: number;
  serverSaleId?: string;
  invoiceNumber?: string;
  reviewReason?: string;
}

const DB = "mana-business-offline-cash";
const STORE = "pending-sales";

const round = (value: number) =>
  Math.round((value + Number.EPSILON) * 100) / 100;

function openQueue(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);

    request.onupgradeneeded = () => {
      const db = request.result;

      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, {
          keyPath: "requestId"
        });

        store.createIndex(
          "owner",
          ["storeId", "userId"]
        );
      }
    };

    request.onsuccess = () => {
      request.result.onversionchange = () =>
        request.result.close();

      resolve(request.result);
    };

    request.onerror = () => reject(request.error);

    request.onblocked = () =>
      reject(new Error("Offline cash queue blocked."));
  });
}

export async function queueOfflineCashSale(input: {
  requestId: string;
  storeId: string;
  userId: string;
  currency: string;
  items: OfflineCashItem[];
  discountAmount: number;
  taxRate: number;
}): Promise<OfflineCashSale> {

  if (
    !input.storeId.trim() ||
    !input.userId.trim()
  ) {
    throw new Error("Account identity required.");
  }

  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
      .test(input.requestId)
  ) {
    throw new Error("Invalid transaction reference.");
  }

  if (input.currency !== "INR") {
    throw new Error("Offline cash is restricted to INR.");
  }

  if (
    !input.items.length ||
    input.items.length > 100
  ) {
    throw new Error("Invalid cart size.");
  }

  const ids = new Set<string>();

  for (const item of input.items) {
    if (
      !item.productId.trim() ||
      !item.name.trim() ||
      ids.has(item.productId) ||
      !Number.isFinite(item.quantity) ||
      item.quantity <= 0 ||
      !Number.isFinite(item.unitPrice) ||
      item.unitPrice < 0
    ) {
      throw new Error("Invalid offline sale item.");
    }

    ids.add(item.productId);
  }

  const subtotal = round(
    input.items.reduce(
      (sum, item) =>
        sum + round(item.quantity * item.unitPrice),
      0
    )
  );

  if (
    !Number.isFinite(subtotal) ||
    !Number.isFinite(input.discountAmount) ||
    input.discountAmount < 0 ||
    input.discountAmount > subtotal ||
    !Number.isFinite(input.taxRate) ||
    input.taxRate < 0 ||
    input.taxRate > 100
  ) {
    throw new Error("Invalid financial values.");
  }

  const discountAmount = round(input.discountAmount);

  const taxableAmount = round(
    subtotal - discountAmount
  );

  const taxAmount = round(
    taxableAmount * input.taxRate / 100
  );

  const totalAmount = round(
    taxableAmount + taxAmount
  );

  const now = new Date().toISOString();

  const sale: OfflineCashSale = {
    requestId: input.requestId,
    storeId: input.storeId,
    userId: input.userId,
    currency: input.currency,
    items: input.items.map(item => ({ ...item })),
    subtotal,
    discountAmount,
    taxRate: input.taxRate,
    taxAmount,
    totalAmount,
    paymentMethod: "CASH",
    status: "PENDING",
    createdAt: now,
    updatedAt: now,
    attempts: 0
  };

  const db = await openQueue();

  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(
        STORE,
        "readwrite"
      );

      tx.objectStore(STORE).add(sale);

      tx.oncomplete = () => resolve();

      tx.onerror = () => reject(tx.error);

      tx.onabort = () =>
        reject(new Error(
          "Unable to save pending sale. Reference may already exist."
        ));
    });

    return sale;

  } finally {
    db.close();
  }
}

export async function getOfflineCashSales(
  storeId: string,
  userId: string
): Promise<OfflineCashSale[]> {

  if (!storeId.trim() || !userId.trim()) {
    throw new Error("Account identity required.");
  }

  const db = await openQueue();

  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");

      const request = tx.objectStore(STORE)
        .index("owner")
        .getAll(IDBKeyRange.only([storeId, userId]));

      request.onsuccess = () => {
        const sales =
          request.result as OfflineCashSale[];

        resolve(
          sales.sort((a, b) =>
            a.createdAt.localeCompare(b.createdAt)
          )
        );
      };

      request.onerror = () => reject(request.error);
    });

  } finally {
    db.close();
  }
}

export async function countPendingCashSales(
  storeId: string,
  userId: string
): Promise<number> {

  const sales = await getOfflineCashSales(
    storeId,
    userId
  );

  return sales.filter(
    sale => sale.status !== "SYNCED"
  ).length;
}

export async function updateOfflineCashStatus(
  storeId: string,
  userId: string,
  requestId: string,
  status: OfflineCashStatus,
  details: {
    serverSaleId?: string;
    invoiceNumber?: string;
    reviewReason?: string;
  } = {}
): Promise<void> {

  const db = await openQueue();

  try {
    await new Promise<void>((resolve, reject) => {

      const tx = db.transaction(STORE, "readwrite");
      const store = tx.objectStore(STORE);
      const request = store.get(requestId);

      request.onsuccess = () => {

        const sale =
          request.result as OfflineCashSale | undefined;

        if (
          !sale ||
          sale.storeId !== storeId ||
          sale.userId !== userId ||
          sale.status === "SYNCED" ||
          sale.status === "REVIEW_REQUIRED"
        ) {
          tx.abort();
          return;
        }

        const allowed =
          (sale.status === "PENDING" && status === "SYNCING") ||
          (sale.status === "SYNCING" &&
            ["SYNCING", "PENDING", "SYNCED", "REVIEW_REQUIRED"]
              .includes(status));

        if (!allowed) {
          tx.abort();
          return;
        }

        if (
          status === "SYNCED" &&
          (!details.serverSaleId || !details.invoiceNumber)
        ) {
          tx.abort();
          return;
        }

        store.put({
          ...sale,
          ...details,
          status,
          updatedAt: new Date().toISOString(),
          attempts:
            sale.attempts + (status === "SYNCING" ? 1 : 0)
        });
      };

      tx.oncomplete = () => resolve();

      tx.onerror = () => reject(tx.error);

      tx.onabort = () =>
        reject(new Error("Queue update rejected."));
    });

  } finally {
    db.close();
  }
}
