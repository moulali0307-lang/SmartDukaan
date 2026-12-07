import { z } from "zod";

const identifierSchema = z.string()
  .trim()
  .max(100)
  .refine(value => !value.includes("\u0000"), {
    message: "Invalid identifier."
  });

export const productImportConflictRowSchema = z.object({
  rowNumber: z.number().int().min(2).max(1001),
  sku: identifierSchema,
  barcode: identifierSchema,
}).strict();

export const productImportConflictSchema = z.object({
  rows: z.array(productImportConflictRowSchema)
    .min(1)
    .max(1000),
}).strict().superRefine((input, ctx) => {
  const seenRows = new Set<number>();

  input.rows.forEach((row, index) => {
    if (seenRows.has(row.rowNumber)) {
      ctx.addIssue({
        code: "custom",
        path: ["rows", index, "rowNumber"],
        message: "Duplicate Excel row number.",
      });
    }

    seenRows.add(row.rowNumber);
  });
});

export type ProductImportConflictInput = z.infer<
  typeof productImportConflictSchema
>;