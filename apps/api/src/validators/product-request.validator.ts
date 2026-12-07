import { z } from "zod";

export const createProductRequestSchema = z.object({
  barcode: z.string().trim().min(1).max(100),
  suggestedName: z.string().trim().min(2).max(150).optional(),
  notes: z.string().trim().max(500).optional()
}).strict();

export const productRequestListSchema = z.object({
  status: z.enum([
    "ALL",
    "PENDING",
    "APPROVED",
    "REJECTED"
  ]).default("ALL"),

  page: z.coerce.number().int().min(1).max(10000).default(1),

  limit: z.coerce.number().int().min(1).max(100).default(30)
}).strict();

export type CreateProductRequestInput =
  z.infer<typeof createProductRequestSchema>;

export type ProductRequestListInput =
  z.infer<typeof productRequestListSchema>;
