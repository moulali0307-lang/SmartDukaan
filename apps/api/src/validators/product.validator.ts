import { z } from "zod";

export const createProductSchema = z.object({
  categoryId: z.string().trim().min(1).max(100).nullable().optional(),
  name: z.string().trim().min(2).max(150),
  sku: z.string().trim().min(1).max(100).nullable().optional(),
  barcode: z.string().trim().min(1).max(100).nullable().optional(),
  description: z.string().trim().max(500).nullable().optional(),
  purchasePrice: z.number().finite().min(0).max(9999999999.99),
  sellingPrice: z.number().finite().min(0).max(9999999999.99),
  stock: z.number().finite().min(0).max(999999999.999).default(0),
  minStock: z.number().finite().min(0).max(999999999.999).default(0),
  unit: z.enum(["pcs", "kg", "g", "ltr", "ml", "dozen"]).default("pcs")
}).strict();

export const productListSchema = z.object({
  search: z.string().trim().max(100).optional()
}).strict();

export type CreateProductInput = z.infer<typeof createProductSchema>;
