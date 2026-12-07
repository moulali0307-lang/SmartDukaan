import { z } from "zod";

export const productImportCategorySchema = z.object({
  rows: z.array(
    z.object({
      rowNumber: z.number().int().min(2).max(1001),
      category: z.string().trim().max(150)
        .refine(value => !value.includes("\u0000")),
    }).strict()
  ).min(1).max(1000),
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

export type ProductImportCategoryInput = z.infer<
  typeof productImportCategorySchema
>;