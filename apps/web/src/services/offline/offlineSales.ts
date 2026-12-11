const DB_NAME = "smart-dukaan-offline";
const DB_VERSION = 1;
const STORE_NAME = "sale-drafts";

export type DraftStatus =
  | "DRAFT"
  | "PENDING"
  | "SYNCING"
  | "REVIEW_REQUIRED"
  | "SYNCED";

export interface OfflineSaleItem {
  productId: string;
  quantity: number;
}

export interface OfflineSaleDraft {
  id: string;
  storeId: string;
  userId: string;
  items: OfflineSaleItem[];
  status: DraftStatus;
  createdAt: string;
  updatedAt: string;
  attempts: number;
  serverSaleId?: string;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(
      DB_NAME,
      DB_VERSION
    );

    request.onupgradeneeded = () => {
      const db = request.result;

      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(
          STORE_NAME,
          { keyPath: "id" }
        );

        store.createIndex(
          "owner",
          ["storeId", "userId"],
          { unique: false }
        );
      }
    };

    request.onsuccess = () => {
      const db = request.result;

      db.onversionchange = () => db.close();

      resolve(db);
    };

    request.onerror = () => reject(request.error);

    request.onblocked = () => {
      reject(new Error("Offline database is blocked"));
    };
  });
}

export async function createOfflineDraft(
  storeId: string,
  userId: string,
  items: OfflineSaleItem[],
  draftId: string = crypto.randomUUID()
): Promise<OfflineSaleDraft> {

  if (!storeId.trim() || !userId.trim()) {
    throw new Error("Store and user are required");
  }

  if (!draftId.trim()) {
    throw new Error("Draft reference is required");
  }

  if (!items.length) {
    throw new Error("Sale items are required");
  }

  const products = new Set<string>();

  for (const item of items) {
    if (
      !item.productId.trim() ||
      !Number.isFinite(item.quantity) ||
      item.quantity <= 0
    ) {
      throw new Error("Invalid sale item");
    }

    if (products.has(item.productId)) {
      throw new Error("Duplicate product in draft");
    }

    products.add(item.productId);
  }

  const now = new Date().toISOString();

  const draft: OfflineSaleDraft = {
    id: draftId,
    storeId,
    userId,
    items: items.map(item => ({
      productId: item.productId,
      quantity: item.quantity
    })),
    status: "DRAFT",
    createdAt: now,
    updatedAt: now,
    attempts: 0
  };

  const db = await openDatabase();

  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(
        STORE_NAME,
        "readwrite"
      );

      transaction.objectStore(STORE_NAME).add(draft);

      transaction.oncomplete = () => resolve();

      transaction.onerror = () =>
        reject(transaction.error);

      transaction.onabort = () =>
        reject(transaction.error);
    });

    return draft;

  } finally {
    db.close();
  }
}

export async function getOfflineDrafts(
  storeId: string,
  userId: string
): Promise<OfflineSaleDraft[]> {

  const db = await openDatabase();

  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(
        STORE_NAME,
        "readonly"
      );

      const request = transaction
        .objectStore(STORE_NAME)
        .index("owner")
        .getAll(
          IDBKeyRange.only([storeId, userId])
        );

      request.onsuccess = () => {
        const drafts =
          request.result as OfflineSaleDraft[];

        resolve(
          drafts.sort((a, b) =>
            b.createdAt.localeCompare(a.createdAt)
          )
        );
      };

      request.onerror = () => reject(request.error);
    });

  } finally {
    db.close();
  }
}

export async function countPendingDrafts(
  storeId: string,
  userId: string
): Promise<number> {

  const drafts = await getOfflineDrafts(
    storeId,
    userId
  );

  return drafts.filter(
    draft => draft.status !== "SYNCED"
  ).length;
}

export async function deleteOfflineDraft(
  storeId: string,
  userId: string,
  draftId: string
): Promise<void> {

  const db = await openDatabase();

  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(
        STORE_NAME,
        "readwrite"
      );

      const store = transaction.objectStore(STORE_NAME);
      const request = store.get(draftId);

      request.onsuccess = () => {
        const draft =
          request.result as OfflineSaleDraft | undefined;

        if (
          !draft ||
          draft.storeId !== storeId ||
          draft.userId !== userId ||
          draft.status !== "DRAFT"
        ) {
          transaction.abort();
          return;
        }

        store.delete(draftId);
      };

      transaction.oncomplete = () => resolve();

      transaction.onerror = () =>
        reject(transaction.error);

      transaction.onabort = () =>
        reject(new Error("Draft deletion rejected"));
    });

  } finally {
    db.close();
  }
}