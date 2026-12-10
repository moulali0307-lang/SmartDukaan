
import { z } from "zod";

export const createSaleSchema = z.object({
  requestId: z.string().uuid().optional(),
  customerId: z.string().trim().min(1).nullable().optional(),

  items: z.array(
    z.object({
      productId: z.string().trim().min(1),
      quantity: z.coerce.number().positive().max(1000000),

      serialIds: z.array(
        z.string().trim().min(1).max(100)
      )
      .min(1)
      .max(100)
      .refine(
        ids => new Set(ids).size === ids.length,
        "Duplicate serial numbers are not allowed."
      )
      .optional(),
    }).strict()
  ).min(1).max(100),

  discountAmount: z.coerce.number().min(0).default(0),

  paymentMethod: z.enum(["CASH", "UPI", "CARD"]),

  notes: z.string().trim().max(500).nullable().optional(),
}).strict();

export const productSearchSchema = z.object({
  search: z.string().trim().max(100).optional(),
}).strict();

export type CreateSaleInput = z.infer<typeof createSaleSchema>;

