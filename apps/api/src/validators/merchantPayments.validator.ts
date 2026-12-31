import { z } from "zod";
import { randomUUID } from "node:crypto";

export const merchantSettlementSchema = z.object({
  settlementReference: z.string().trim().min(3).max(150)
}).strict();

export function isValidMerchantUpiVpa(value: string) {
  return /^[a-z0-9._-]{2,64}@[a-z0-9.-]{2,32}$/i.test(value.trim());
}

export function createMerchantTransactionReference() {
  return `MB-${randomUUID()}`;
}
