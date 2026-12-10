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
    notes: input.notes ?? null,
  };

  return createHash("sha256")
    .update(JSON.stringify(payload), "utf8")
    .digest("hex");
}