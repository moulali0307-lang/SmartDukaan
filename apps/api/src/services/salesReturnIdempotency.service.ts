import { createHash } from "node:crypto";
import { Prisma } from "../generated/prisma/index.js";
import type {
  CreateSaleReturnInput,
} from "../validators/salesReturns.validator.js";

export function createReturnHash(
  input: CreateSaleReturnInput
): string {
  const normalized = {
    saleId: input.saleId,
    items: input.items
      .map(item => ({
        saleItemId: item.saleItemId,
        quantity: new Prisma.Decimal(
          item.quantity
        ).toFixed(3),
        condition: item.condition,
      }))
      .sort((a, b) =>
        a.saleItemId.localeCompare(b.saleItemId)
      ),
    refundMethod: input.refundMethod,
    reason: input.reason.trim(),
    notes: input.notes?.trim() ?? "",
    reference: input.reference?.trim() ?? "",
  };

  return createHash("sha256")
    .update(JSON.stringify(normalized))
    .digest("hex");
}