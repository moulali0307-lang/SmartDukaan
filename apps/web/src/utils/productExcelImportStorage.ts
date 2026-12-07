import type {
  ProductImportSubmission
} from "./productExcelSubmit";

export interface ImportAccount {
  storeId: string;
  userId: string;
}

export interface PendingProductImport {
  version: 1;
  storeId: string;
  userId: string;
  createdAt: string;
  submission: ProductImportSubmission;
}

const STORAGE_PREFIX =
  "smart-dukaan-pending-product-import-v1";

function storageKey(account: ImportAccount): string {
  if (!account.storeId || !account.userId) {
    throw new Error("Import account is unavailable.");
  }

  return [
    STORAGE_PREFIX,
    encodeURIComponent(account.storeId),
    encodeURIComponent(account.userId),
  ].join(":");
}

export function loadPendingProductImport(
  account: ImportAccount
): PendingProductImport | null {
  const raw = localStorage.getItem(
    storageKey(account)
  );

  if (raw === null) {
    return null;
  }

  try {
    const record = JSON.parse(raw);

    if (
      record.version !== 1 ||
      record.storeId !== account.storeId ||
      record.userId !== account.userId ||
      typeof record.createdAt !== "string" ||
      !Number.isFinite(Date.parse(record.createdAt)) ||
      typeof record.submission?.requestId !== "string" ||
      typeof record.submission?.body !== "string"
    ) {
      throw new Error("Invalid saved import.");
    }

    const payload = JSON.parse(
      record.submission.body
    );

    if (
      payload.requestId !== record.submission.requestId ||
      !Array.isArray(payload.rows) ||
      payload.rows.length < 1 ||
      payload.rows.length > 1000 ||
      typeof payload.acknowledgeWarnings !== "boolean"
    ) {
      throw new Error("Invalid saved import payload.");
    }

    return record as PendingProductImport;
  } catch {
    throw new Error(
      "Saved import data is invalid. Review the previous import before continuing."
    );
  }
}

export function savePendingProductImport(
  account: ImportAccount,
  submission: ProductImportSubmission
): PendingProductImport {
  const existing = loadPendingProductImport(account);

  if (existing) {
    if (
      existing.submission.requestId === submission.requestId &&
      existing.submission.body === submission.body
    ) {
      return existing;
    }

    throw new Error(
      "A previous import is pending. Recover it before starting another import."
    );
  }

  const record: PendingProductImport = {
    version: 1,
    storeId: account.storeId,
    userId: account.userId,
    createdAt: new Date().toISOString(),
    submission: {
      requestId: submission.requestId,
      body: submission.body,
    },
  };

  try {
    localStorage.setItem(
      storageKey(account),
      JSON.stringify(record)
    );
  } catch {
    throw new Error(
      "Unable to preserve import recovery data. Import was not submitted."
    );
  }

  return record;
}

export function clearCompletedProductImport(
  account: ImportAccount,
  requestId: string
): void {
  const existing = loadPendingProductImport(account);

  if (!existing) {
    return;
  }

  if (
    existing.submission.requestId !== requestId
  ) {
    throw new Error(
      "Import request mismatch. Recovery data was preserved."
    );
  }

  localStorage.removeItem(storageKey(account));
}