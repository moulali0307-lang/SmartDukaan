import { z } from "zod";

const idSchema = z.string().trim().min(1).max(100);

const quantitySchema = z.string()
  .regex(/^\d{1,9}(\.\d{1,3})?$/)
  .refine(value => Number(value) > 0, {
    message: "Return quantity must be greater than zero",
  });

export const returnConditionSchema = z.enum([
  "RESELLABLE",
  "DAMAGED",
]);

export const refundMethodSchema = z.enum([
  "CASH",
  "UPI",
  "CARD",
]);

export const returnItemSchema = z.object({
  saleItemId: idSchema,
  quantity: quantitySchema,
  condition: returnConditionSchema,
}).strict();

const returnItemsSchema = z.array(returnItemSchema)
  .min(1)
  .max(200)
  .refine(items => {
    const ids = items.map(item => item.saleItemId);
    return new Set(ids).size === ids.length;
  }, {
    message: "Duplicate return items are not allowed",
  });

export const invoiceSearchSchema = z.object({
  q: z.string().trim().min(1).max(100),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const returnPreviewSchema = z.object({
  saleId: idSchema,
  items: returnItemsSchema,
}).strict();

export const createSaleReturnSchema = z.object({
  saleId: idSchema,
  requestId: z.string().uuid(),
  items: returnItemsSchema,
  refundMethod: refundMethodSchema,
  reason: z.string().trim().min(3).max(500),
  notes: z.string().trim().max(1000).optional(),
  reference: z.string().trim().min(1).max(150).optional(),
}).strict();

export const returnHistorySchema = z.object({
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type ReturnItemInput = z.infer<
  typeof returnItemSchema
>;

export type ReturnPreviewInput = z.infer<
  typeof returnPreviewSchema
>;

export type CreateSaleReturnInput = z.infer<
  typeof createSaleReturnSchema
>;