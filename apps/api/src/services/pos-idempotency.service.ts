import { createHash } from "node:crypto";
import type { CreateSaleInput } from "../validators/pos.validator.js";

export function createCheckoutHash(
  input: CreateSaleInput
): string {
  const payload = {
    version: 1,
    customerId: input.customerId ?? null,
    items: input.items.map(item => ({
      productId: item.productId,
      quantity: item.quantity,
      ...(item.serialIds?.length
        ? {
            serialIds: [...item.serialIds].sort(),
          }
        : {}),
    })),
    discountAmount: input.discountAmount,
    paymentMethod: input.paymentMethod,
    ...(input.paymentMethod === "SPLIT" ? {
      payments: [...(input.payments ?? [])].sort((a,b) => a.method.localeCompare(b.method))
        .map(p => ({ method:p.method, amount:Number(p.amount).toFixed(2) }))
    } : {}),
    notes: input.notes ?? null,
  };

  return createHash("sha256")
    .update(JSON.stringify(payload), "utf8")
    .digest("hex");
}