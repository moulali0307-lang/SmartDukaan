import { prisma } from "../lib/prisma.js";
import type {
  ProductImportConflictInput
} from "../validators/product-import.validator.js";

interface ImportConflict {
  rowNumber: number;
  field: "sku" | "barcode";
  code:
    | "SKU_EXISTS"
    | "BARCODE_EXISTS"
    | "BARCODE_PENDING_REQUEST";
  message: string;
}

export async function validateProductImportConflicts(
  storeId: string,
  input: ProductImportConflictInput
) {
  const skus = [...new Set(
    input.rows.map(row => row.sku).filter(Boolean)
  )];

  const barcodes = [...new Set(
    input.rows.map(row => row.barcode).filter(Boolean)
  )];

  const [products, pendingRequests] =
    await prisma.$transaction([
      prisma.product.findMany({
        where: {
          storeId,
          OR: [
            { sku: { in: skus } },
            { barcode: { in: barcodes } },
          ],
        },
        select: {
          sku: true,
          barcode: true,
        },
      }),

      prisma.productRegistrationRequest.findMany({
        where: {
          storeId,
          status: "PENDING",
          barcode: { in: barcodes },
        },
        select: {
          barcode: true,
        },
      }),
    ], {
      isolationLevel: "RepeatableRead",
    });

  const existingSkus = new Set(
    products.map(product => product.sku)
  );

  const existingBarcodes = new Set(
    products.map(product => product.barcode)
  );

  const pendingBarcodes = new Set(
    pendingRequests.map(request => request.barcode)
  );

  const conflicts: ImportConflict[] = [];

  for (const row of input.rows) {
    if (row.sku && existingSkus.has(row.sku)) {
      conflicts.push({
        rowNumber: row.rowNumber,
        field: "sku",
        code: "SKU_EXISTS",
        message: "SKU already exists in this store.",
      });
    }

    if (row.barcode && existingBarcodes.has(row.barcode)) {
      conflicts.push({
        rowNumber: row.rowNumber,
        field: "barcode",
        code: "BARCODE_EXISTS",
        message: "Barcode already exists in this store.",
      });
    }

    if (row.barcode && pendingBarcodes.has(row.barcode)) {
      conflicts.push({
        rowNumber: row.rowNumber,
        field: "barcode",
        code: "BARCODE_PENDING_REQUEST",
        message: "Barcode has a pending registration request.",
      });
    }
  }

  const conflictingRows = new Set(
    conflicts.map(conflict => conflict.rowNumber)
  );

  return {
    totalRows: input.rows.length,
    validRows: input.rows.length - conflictingRows.size,
    invalidRows: conflictingRows.size,
    conflicts,
  };
}