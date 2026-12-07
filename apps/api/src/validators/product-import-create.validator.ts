import { z } from "zod";

const safeText = (maximum: number) =>
  z.string()
    .trim()
    .max(maximum)
    .refine(value => !value.includes("\u0000"), {
      message: "Invalid text value.",
    });

const decimalString = (
  places: number,
  maximum: number
) =>
  z.string()
    .trim()
    .max(30)
    .refine(value => {
      const pattern = new RegExp(
        "^\\d+(?:\\.\\d{1," + places + "})?$"
      );

      return (
        pattern.test(value) &&
        Number.isFinite(Number(value)) &&
        Number(value) >= 0 &&
        Number(value) <= maximum
      );
    }, {
      message: "Invalid decimal value.",
    });

const importProductSchema = z.object({
  rowNumber: z.number().int().min(2).max(1001),

  name: safeText(150).refine(
    value => value.length >= 2,
    { message: "Product name is required." }
  ),

  categoryId: safeText(100).refine(
    value => value.length > 0
  ).nullable(),

  sku: safeText(100).refine(
    value => value.length > 0
  ).nullable(),

  barcode: safeText(100).refine(
    value => value.length > 0,
    { message: "Barcode is required." }
  ),

  description: safeText(500).nullable(),

  purchasePrice: decimalString(
    2, 9999999999.99
  ),

  sellingPrice: decimalString(
    2, 9999999999.99
  ),

  stock: decimalString(
    3, 999999999.999
  ),

  minStock: decimalString(
    3, 999999999.999
  ),

  unit: z.enum([
    "pcs",
    "kg",
    "g",
    "ltr",
    "ml",
    "dozen",
  ]),
}).strict().superRefine((row, ctx) => {
  if (["pcs", "dozen"].includes(row.unit)) {
    for (const field of ["stock", "minStock"] as const) {
      if (!Number.isInteger(Number(row[field]))) {
        ctx.addIssue({
          code: "custom",
          path: [field],
          message: "Whole stock quantity required.",
        });
      }
    }
  }
});

export const productImportCreateSchema = z.object({
  requestId: z.string().uuid(),

  acknowledgeWarnings: z.boolean(),

  rows: z.array(importProductSchema)
    .min(1)
    .max(1000),
}).strict().superRefine((input, ctx) => {
  const rowNumbers = new Set<number>();
  const skus = new Set<string>();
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

    if (row.sku) {
      if (skus.has(row.sku)) {
        ctx.addIssue({
          code: "custom",
          path: ["rows", index, "sku"],
          message: "Duplicate SKU.",
        });
      }

      skus.add(row.sku);
    }

    if (barcodes.has(row.barcode)) {
      ctx.addIssue({
        code: "custom",
        path: ["rows", index, "barcode"],
        message: "Duplicate barcode.",
      });
    }

    barcodes.add(row.barcode);

    if (!input.acknowledgeWarnings) {
      if (
        Number(row.sellingPrice) <
        Number(row.purchasePrice)
      ) {
        ctx.addIssue({
          code: "custom",
          path: ["rows", index, "sellingPrice"],
          message: "Selling price below purchase price.",
        });
      }

      if (
        Number(row.stock) <
        Number(row.minStock)
      ) {
        ctx.addIssue({
          code: "custom",
          path: ["rows", index, "stock"],
          message: "Opening stock below minimum stock.",
        });
      }
    }
  });
});

export type ProductImportCreateInput = z.infer<
  typeof productImportCreateSchema
>;