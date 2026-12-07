import { apiRequest } from "../services/api";
import { validateExcelProducts } from "./productExcelValidator";

import type {
  ExcelValidationResult
} from "./productExcelValidator";

import type {
  ExcelProductRow
} from "./productExcelReader";

interface DatabaseConflict {
  rowNumber: number;
  field: "sku" | "barcode";
  code: string;
  message: string;
}

interface ConflictResponse {
  success: boolean;
  data: {
    totalRows: number;
    validRows: number;
    invalidRows: number;
    conflicts: DatabaseConflict[];
  };
}

interface CategoryResult {
  rowNumber: number;
  category: string;
  categoryId: string | null;
  valid: boolean;
  code: string;
  message: string;
}

interface CategoryResponse {
  success: boolean;
  data: {
    totalRows: number;
    validRows: number;
    invalidRows: number;
    results: CategoryResult[];
  };
}

export interface ValidatedImportRow
  extends ExcelValidationResult {
  categoryId: string | null;
}

export interface ProductImportValidation {
  rows: ValidatedImportRow[];
  totalRows: number;
  validRows: number;
  invalidRows: number;
  warningRows: number;
  missingBarcodes: number;
  canImport: boolean;
}

export async function validateProductExcelImport(
  rows: ExcelProductRow[],
  signal?: AbortSignal
): Promise<ProductImportValidation> {
  signal?.throwIfAborted();

  const results: ValidatedImportRow[] =
    validateExcelProducts(rows).map(result => ({
      ...result,
      categoryId: null,
    }));

  const rowMap = new Map(
    results.map(result => [
      result.row.rowNumber,
      result,
    ])
  );

  if (rowMap.size !== results.length) {
    throw new Error("Duplicate Excel row numbers.");
  }

  for (const result of results) {
    const row = result.row;

    if (
      row.category.length > 150 ||
      row.category.includes("\u0000")
    ) {
      result.errors.push({
        field: "category",
        message: "Invalid category name.",
      });
    }

    for (const field of ["sku", "barcode"] as const) {
      if (row[field].includes("\u0000")) {
        result.errors.push({
          field,
          message: "Invalid identifier.",
        });
      }
    }

    result.valid = result.errors.length === 0;
  }

  const candidates = results.filter(
    result => result.valid
  );

  // Small batches keep API request bodies bounded.
  const BATCH_SIZE = 50;

  for (
    let offset = 0;
    offset < candidates.length;
    offset += BATCH_SIZE
  ) {
    signal?.throwIfAborted();

    const batch = candidates.slice(
      offset,
      offset + BATCH_SIZE
    );

    const batchMap = new Map(
      batch.map(result => [
        result.row.rowNumber,
        result,
      ])
    );

    const conflicts = await apiRequest<ConflictResponse>(
      "/api/product-import/validate",
      {
        method: "POST",
        signal,
        body: JSON.stringify({
          rows: batch.map(({ row }) => ({
            rowNumber: row.rowNumber,
            sku: row.sku,
            barcode: row.barcode,
          })),
        }),
      }
    );

    if (
      !conflicts.success ||
      !conflicts.data ||
      conflicts.data.totalRows !== batch.length ||
      !Array.isArray(conflicts.data.conflicts)
    ) {
      throw new Error(
        "Invalid database validation response."
      );
    }

    for (const conflict of conflicts.data.conflicts) {
      const result = batchMap.get(conflict.rowNumber);

      if (
        !result ||
        !["sku", "barcode"].includes(conflict.field) ||
        typeof conflict.message !== "string"
      ) {
        throw new Error("Invalid database conflict result.");
      }

      result.errors.push({
        field: conflict.field,
        message: conflict.message,
      });
    }

    const categories = await apiRequest<CategoryResponse>(
      "/api/product-import/validate-categories",
      {
        method: "POST",
        signal,
        body: JSON.stringify({
          rows: batch.map(({ row }) => ({
            rowNumber: row.rowNumber,
            category: row.category,
          })),
        }),
      }
    );

    if (
      !categories.success ||
      !categories.data ||
      categories.data.totalRows !== batch.length ||
      !Array.isArray(categories.data.results) ||
      categories.data.results.length !== batch.length
    ) {
      throw new Error(
        "Invalid category validation response."
      );
    }

    const seenRows = new Set<number>();

    for (const category of categories.data.results) {
      const result = batchMap.get(category.rowNumber);

      if (
        !result ||
        seenRows.has(category.rowNumber) ||
        typeof category.valid !== "boolean" ||
        typeof category.message !== "string"
      ) {
        throw new Error("Invalid category result.");
      }

      seenRows.add(category.rowNumber);

      if (!category.valid) {
        result.errors.push({
          field: "category",
          message: category.message,
        });

        continue;
      }

      if (
        result.row.category &&
        (
          typeof category.categoryId !== "string" ||
          !category.categoryId
        )
      ) {
        throw new Error("Validated category ID missing.");
      }

      result.categoryId = result.row.category
        ? category.categoryId
        : null;
    }
  }

  signal?.throwIfAborted();

  for (const result of results) {
    result.valid = result.errors.length === 0;
  }

  const validRows = results.filter(
    result => result.valid
  ).length;

  const invalidRows = results.length - validRows;

  return {
    rows: results,
    totalRows: results.length,
    validRows,
    invalidRows,
    warningRows: results.filter(
      result => result.warnings.length > 0
    ).length,
    missingBarcodes: results.filter(
      result => result.valid && !result.row.barcode
    ).length,
    canImport: invalidRows === 0 && validRows > 0,
  };
}