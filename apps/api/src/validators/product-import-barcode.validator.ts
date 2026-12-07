import { z } from "zod";

export const productImportBarcodeSchema = z.object({
  rows: z.array(
    z.object({
      rowNumber: z.number().int().min(2).max(1001),
      barcode: z.string().trim().max(100)
        .refine(value => !value.includes("\u0000")),
    }).strict()
  ).min(1).max(1000),
}).strict().superRefine((input, ctx) => {
  const rowNumbers = new Set<number>();
  const barcodes = new Set<string>();

  input.rows.forEach((row, index) => {
    if (rowNumbers.has(row.rowNumber)) {
      ctx.addIssue({
        code: "custom",
        path: ["rows", index, "rowNumber"],
        message: "Duplicate Excel row number.",
      });
    }

    rowNumbers.add(row.rowNumber);

    if (row.barcode) {
      if (barcodes.has(row.barcode)) {
        ctx.addIssue({
          code: "custom",
          path: ["rows", index, "barcode"],
          message: "Duplicate barcode.",
        });
      }

      barcodes.add(row.barcode);
    }
  });
});

export type ProductImportBarcodeInput = z.infer<
  typeof productImportBarcodeSchema
>;