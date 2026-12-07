import { z } from "zod";
import { createProductSchema } from "./product.validator.js";

export const productRequestIdSchema =
  z.string().trim().min(1).max(100);

export const approveProductRequestSchema =
  createProductSchema.omit({
    barcode: true
  }).superRefine((data, ctx) => {

    if (
      ["pcs", "dozen"].includes(data.unit) &&
      !Number.isInteger(data.stock)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["stock"],
        message: "Stock must be a whole number."
      });
    }

    if (
      ["pcs", "dozen"].includes(data.unit) &&
      !Number.isInteger(data.minStock)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["minStock"],
        message: "Minimum stock must be a whole number."
      });
    }

    const fields = [
      ["purchasePrice", data.purchasePrice, 100],
      ["sellingPrice", data.sellingPrice, 100],
      ["stock", data.stock, 1000],
      ["minStock", data.minStock, 1000]
    ] as const;

    for (const [field, value, scale] of fields) {
      const scaled = value * scale;

      if (
        Math.abs(scaled - Math.round(scaled)) > 0.0001
      ) {
        ctx.addIssue({
          code: "custom",
          path: [field],
          message: "Too many decimal places."
        });
      }
    }
  });

export const rejectProductRequestSchema = z.object({
  reason: z.string().trim().min(3).max(500)
}).strict();

export type ApproveProductRequestInput =
  z.infer<typeof approveProductRequestSchema>;

export type RejectProductRequestInput =
  z.infer<typeof rejectProductRequestSchema>;
