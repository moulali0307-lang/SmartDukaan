import { z } from "zod";

export const stockMovementSchema = z.object({
  requestId: z.string().uuid().transform(value => value.toLowerCase()),
  productId: z.string().trim().min(1).max(100),

  type: z.enum(["STOCK_IN", "STOCK_OUT"]),

  quantity: z.number()
    .finite()
    .positive()
    .max(999999999.999),

  reason: z.string().trim().min(3).max(500),
}).strict();
