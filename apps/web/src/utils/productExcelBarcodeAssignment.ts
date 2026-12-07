import { apiRequest } from "../services/api";

import type {
  ProductImportValidation
} from "./productExcelImportValidation";

interface BarcodeAssignmentRow {
  rowNumber: number;
  barcode: string;
}

interface BarcodeAssignmentResponse {
  success: boolean;
  data: {
    totalRows: number;
    generatedCount: number;
    preservedCount: number;
    rows: BarcodeAssignmentRow[];
  };
}

export interface ProductImportBarcodeAssignment
  extends ProductImportValidation {
  generatedBarcodes: number;
}

export async function assignProductImportBarcodes(
  validation: ProductImportValidation,
  signal?: AbortSignal
): Promise<ProductImportBarcodeAssignment> {
  signal?.throwIfAborted();

  if (
    !validation.canImport ||
    validation.invalidRows !== 0 ||
    validation.rows.length < 1 ||
    validation.rows.length > 1000 ||
    validation.rows.some(
      result => !result.valid || result.errors.length > 0
    )
  ) {
    throw new Error(
      "Resolve all validation errors before generating barcodes."
    );
  }

  const rows = validation.rows.map(result => ({
    ...result,
    row: { ...result.row },
  }));

  const usedBarcodes = new Set<string>();
  const rowNumbers = new Set<number>();

  for (const result of rows) {
    const { rowNumber, barcode } = result.row;

    if (rowNumbers.has(rowNumber)) {
      throw new Error("Duplicate Excel row number.");
    }

    rowNumbers.add(rowNumber);

    if (!barcode) continue;

    if (usedBarcodes.has(barcode)) {
      throw new Error("Duplicate barcode detected.");
    }

    usedBarcodes.add(barcode);
  }

  const missing = rows.filter(
    result => !result.row.barcode
  );

  const BATCH_SIZE = 50;
  let generatedBarcodes = 0;

  for (
    let offset = 0;
    offset < missing.length;
    offset += BATCH_SIZE
  ) {
    signal?.throwIfAborted();

    const batch = missing.slice(
      offset,
      offset + BATCH_SIZE
    );

    const batchMap = new Map(
      batch.map(result => [
        result.row.rowNumber,
        result,
      ])
    );

    const response =
      await apiRequest<BarcodeAssignmentResponse>(
        "/api/product-import/generate-barcodes",
        {
          method: "POST",
          signal,
          body: JSON.stringify({
            rows: batch.map(({ row }) => ({
              rowNumber: row.rowNumber,
              barcode: "",
            })),
          }),
        }
      );

    if (
      !response.success ||
      !response.data ||
      response.data.totalRows !== batch.length ||
      response.data.generatedCount !== batch.length ||
      response.data.preservedCount !== 0 ||
      !Array.isArray(response.data.rows) ||
      response.data.rows.length !== batch.length
    ) {
      throw new Error(
        "Invalid barcode generation response."
      );
    }

    const seenRows = new Set<number>();

    for (const item of response.data.rows) {
      const result = batchMap.get(item.rowNumber);

      if (
        !result ||
        seenRows.has(item.rowNumber) ||
        typeof item.barcode !== "string" ||
        !/^SD-[A-F0-9]{16}$/.test(item.barcode) ||
        usedBarcodes.has(item.barcode)
      ) {
        throw new Error(
          "Invalid or duplicate generated barcode."
        );
      }

      seenRows.add(item.rowNumber);
      usedBarcodes.add(item.barcode);

      result.row.barcode = item.barcode;
      generatedBarcodes++;
    }
  }

  signal?.throwIfAborted();

  if (rows.some(result => !result.row.barcode)) {
    throw new Error(
      "Some product barcodes are still missing."
    );
  }

  return {
    ...validation,
    rows,
    missingBarcodes: 0,
    generatedBarcodes,
  };
}