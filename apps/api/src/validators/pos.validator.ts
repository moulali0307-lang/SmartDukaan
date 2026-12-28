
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

  paymentMethod: z.enum(["CASH", "UPI", "CARD", "SPLIT"]),
  payments: z.array(z.object({
    method: z.enum(["CASH", "UPI", "CARD"]),
    amount: z.string().regex(/^\d{1,10}(\.\d{1,2})?$/).refine(v => Number(v) > 0)
  }).strict()).min(2).max(3).optional(),

  notes: z.string().trim().max(500).nullable().optional(),
}).strict().superRefine((value, ctx) => {
  const payments = value.payments;
  if (value.paymentMethod === "SPLIT") {
    if (!value.requestId || !payments || new Set(payments.map(p => p.method)).size !== payments.length) {
      ctx.addIssue({ code: "custom", path: ["payments"], message: "Split payment requires a request ID and distinct payment methods." });
    }
  } else if (payments !== undefined) {
    ctx.addIssue({ code: "custom", path: ["payments"], message: "Payment breakdown is only allowed for split payments." });
  }
});

export const productSearchSchema = z.object({
  search: z.string().trim().max(100).optional(),
}).strict();

export type CreateSaleInput = z.infer<typeof createSaleSchema>;

