import { z } from "zod";

export const updateProductSchema = z.object({
  categoryId: z.string().trim().min(1).max(100).nullable().optional(),
  name: z.string().trim().min(2).max(150).optional(),

  sku: z.string().trim().min(1).max(100)
    .nullable().optional(),

  barcode: z.string().trim().min(1).max(100)
    .nullable().optional(),

  description: z.string().trim().max(500)
    .nullable().optional(),

  purchasePrice: z.number().finite()
    .min(0).max(9999999999.99)
    .refine(
      (value) => /^\d+(\.\d{1,2})?$/.test(String(value)),
      "Maximum two decimal places allowed"
    ).optional(),

  sellingPrice: z.number().finite()
    .min(0).max(9999999999.99)
    .refine(
      (value) => /^\d+(\.\d{1,2})?$/.test(String(value)),
      "Maximum two decimal places allowed"
    ).optional(),

  minStock: z.number().finite()
    .min(0).max(999999999.999)
    .refine(
      (value) => /^\d+(\.\d{1,3})?$/.test(String(value)),
      "Maximum three decimal places allowed"
    ).optional(),

}).strict().refine(
  (data) => Object.keys(data).length > 0,
  "At least one field must be updated"
);

export type UpdateProductInput =
  z.infer<typeof updateProductSchema>;