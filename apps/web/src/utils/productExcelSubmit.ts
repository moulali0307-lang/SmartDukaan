import { apiRequest } from "../services/api";

import type {
  ProductImportValidation
} from "./productExcelImportValidation";

export interface ProductImportSubmission {
  requestId: string;
  body: string;
}

export interface ProductImportResult {
  replayed: boolean;
  batchId: string;
  result: {
    totalRows: number;
    importedCount: number;
    failedCount: number;
    products: {
      rowNumber: number;
      productId: string;
      name: string;
      barcode: string;
    }[];
  };
}

export function prepareProductImport(
  validation: ProductImportValidation,
  acknowledgeWarnings: boolean
): ProductImportSubmission {
  if (
    !validation.canImport ||
    validation.invalidRows !== 0 ||
    validation.rows.length < 1 ||
    validation.rows.length > 1000 ||
    validation.rows.some(
      result =>
        !result.valid ||
        result.errors.length > 0 ||
        !result.row.barcode
    )
  ) {
    throw new Error(
      "All products must pass validation before importing."
    );
  }

  if (
    validation.rows.some(
      result => result.warnings.length > 0
    ) &&
    !acknowledgeWarnings
  ) {
    throw new Error(
      "Please acknowledge product import warnings."
    );
  }

  const requestId = crypto.randomUUID();

  const body = JSON.stringify({
    requestId,
    acknowledgeWarnings,
    rows: validation.rows.map(result => ({
      rowNumber: result.row.rowNumber,
      name: result.row.name,
      categoryId: result.categoryId,
      sku: result.row.sku || null,
      barcode: result.row.barcode,
      description: result.row.description || null,
      purchasePrice: result.row.purchasePrice,
      sellingPrice: result.row.sellingPrice,
      stock: result.row.stock,
      minStock: result.row.minStock,
      unit: result.row.unit,
    })),
  });

  if (
    new TextEncoder().encode(body).length >
    5 * 1024 * 1024
  ) {
    throw new Error(
      "Import request exceeds the allowed size."
    );
  }

  return {
    requestId,
    body,
  };
}

export async function submitProductImport(
  submission: ProductImportSubmission,
  signal?: AbortSignal
): Promise<ProductImportResult> {
  signal?.throwIfAborted();

  const payload = JSON.parse(submission.body);

  if (
    payload.requestId !== submission.requestId ||
    !Array.isArray(payload.rows)
  ) {
    throw new Error("Invalid import submission.");
  }

  const response = await apiRequest<{
    success: boolean;
    data: ProductImportResult;
  }>(
    "/api/product-import/create",
    {
      method: "POST",
      signal,
      body: submission.body,
    }
  );

  const data = response.data;
  const result = data?.result;

  if (
    !response.success ||
    !data ||
    typeof data.replayed !== "boolean" ||
    typeof data.batchId !== "string" ||
    !data.batchId ||
    !result ||
    result.totalRows !== payload.rows.length ||
    result.importedCount !== payload.rows.length ||
    result.failedCount !== 0 ||
    !Array.isArray(result.products) ||
    result.products.length !== payload.rows.length
  ) {
    throw new Error(
      "Import result could not be confirmed. Retry the same submission."
    );
  }

  const expected = new Map<number, string>(
    payload.rows.map(
      (row: { rowNumber: number; barcode: string }) =>
        [row.rowNumber, row.barcode]
    )
  );

  const seenRows = new Set<number>();
  const seenProducts = new Set<string>();

  for (const product of result.products) {
    if (
      !expected.has(product.rowNumber) ||
      expected.get(product.rowNumber) !== product.barcode ||
      seenRows.has(product.rowNumber) ||
      typeof product.productId !== "string" ||
      !product.productId ||
      seenProducts.has(product.productId) ||
      typeof product.name !== "string"
    ) {
      throw new Error(
        "Import result mismatch. Retry the same submission."
      );
    }

    seenRows.add(product.rowNumber);
    seenProducts.add(product.productId);
  }

  return data;
}