import { prisma } from "../lib/prisma.js";
import { randomBytes } from "node:crypto";

interface ImportBarcodeRow {
  rowNumber: number;
  barcode: string;
}

export async function generateImportBarcodes(
  storeId: string,
  rows: ImportBarcodeRow[]
): Promise<ImportBarcodeRow[]> {
  if (rows.length < 1 || rows.length > 1000) {
    throw new Error("Invalid import row count.");
  }

  const used = new Set<string>();
  const seenRows = new Set<number>();

  const results = rows.map(row => ({
    rowNumber: row.rowNumber,
    barcode: row.barcode.trim(),
  }));

  for (const row of results) {
    if (
      !Number.isInteger(row.rowNumber) ||
      row.rowNumber < 2 ||
      row.rowNumber > 1001 ||
      seenRows.has(row.rowNumber)
    ) {
      throw new Error("Invalid Excel row number.");
    }

    seenRows.add(row.rowNumber);

    if (
      row.barcode.length > 100 ||
      row.barcode.includes("\u0000")
    ) {
      throw new Error("Invalid barcode.");
    }

    if (!row.barcode) continue;

    if (used.has(row.barcode)) {
      throw new Error("Duplicate Excel barcode.");
    }

    used.add(row.barcode);
  }

  const missing = results.filter(row => !row.barcode);

  for (
    let attempt = 0;
    attempt < 10 && missing.some(row => !row.barcode);
    attempt++
  ) {
    const candidates = new Map<number, string>();

    for (const row of missing) {
      if (row.barcode) continue;

      const barcode =
        "SD-" + randomBytes(8).toString("hex").toUpperCase();

      if (used.has(barcode)) continue;

      used.add(barcode);
      candidates.set(row.rowNumber, barcode);
    }

    const values = [...candidates.values()];

    if (values.length === 0) continue;

    const [products, requests] = await prisma.$transaction([
      prisma.product.findMany({
        where: {
          storeId,
          barcode: { in: values },
        },
        select: { barcode: true },
      }),

      prisma.productRegistrationRequest.findMany({
        where: {
          storeId,
          status: "PENDING",
          barcode: { in: values },
        },
        select: { barcode: true },
      }),
    ], {
      isolationLevel: "RepeatableRead",
    });

    const unavailable = new Set([
      ...products.map(product => product.barcode),
      ...requests.map(request => request.barcode),
    ]);

    for (const row of missing) {
      const barcode = candidates.get(row.rowNumber);

      if (barcode && !unavailable.has(barcode)) {
        row.barcode = barcode;
      }
    }
  }

  if (results.some(row => !row.barcode)) {
    throw new Error(
      "Unable to generate all barcodes. Please retry."
    );
  }

  return results;
}