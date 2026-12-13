interface CachedProduct {
  id: string;
  name: string;
  sku: string | null;
  barcode: string | null;
  sellingPrice: string | number;
  stock: string | number;
  unit: string;
}

interface CacheRecord {
  key: string;
  owner: string;
  product: CachedProduct;
  cachedAt: number;
}

const DB = "mana-business-product-cache";
const STORE = "products";
const MAX_AGE = 24 * 60 * 60 * 1000;

function openCache(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);

    request.onupgradeneeded = () => {
      const db = request.result;

      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(
          STORE,
          { keyPath: "key" }
        );

        store.createIndex("owner", "owner");
      }
    };

    request.onsuccess = () => {
      request.result.onversionchange = () =>
        request.result.close();

      resolve(request.result);
    };

    request.onerror = () => reject(request.error);

    request.onblocked = () =>
      reject(new Error("Product cache blocked."));
  });
}

function ownerKey(storeId: string, userId: string) {
  if (!storeId || !userId) {
    throw new Error("Account identity required.");
  }

  return JSON.stringify([storeId, userId]);
}

export async function cacheProducts(
  storeId: string,
  userId: string,
  products: CachedProduct[]
): Promise<void> {
  const owner = ownerKey(storeId, userId);
  const db = await openCache();

  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      const store = tx.objectStore(STORE);

      for (const product of products) {
        store.put({
          key: JSON.stringify([owner, product.id]),
          owner,
          product,
          cachedAt: Date.now()
        } satisfies CacheRecord);
      }

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function searchCachedProducts(
  storeId: string,
  userId: string,
  search: string
): Promise<CachedProduct[]> {
  const owner = ownerKey(storeId, userId);
  const db = await openCache();

  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");

      const request = tx.objectStore(STORE)
        .index("owner")
        .getAll(IDBKeyRange.only(owner));

      request.onsuccess = () => {
        const q = search.trim().toLowerCase();

        const records = request.result as CacheRecord[];

        resolve(
          records
            .filter(row =>
              Date.now() - row.cachedAt <= MAX_AGE
            )
            .map(row => row.product)
            .filter(product =>
              !q ||
              [
                product.name,
                product.sku,
                product.barcode
              ].some(value =>
                value?.toLowerCase().includes(q)
              )
            )
            .sort((a, b) =>
              a.name.localeCompare(b.name)
            )
            .slice(0, 100)
        );
      };

      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}