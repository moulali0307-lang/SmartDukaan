import assert from "node:assert/strict";
import { createMerchantTransactionReference, isValidMerchantUpiVpa, merchantSettlementSchema } from "../dist/validators/merchantPayments.validator.js";
import { merchantUpiSettingsSchema, updateSettingsSchema } from "../dist/validators/settings.validator.js";

assert.equal(isValidMerchantUpiVpa("shop.pay@bank"), true);
assert.equal(isValidMerchantUpiVpa("merchant@upi.bank"), true);
assert.equal(isValidMerchantUpiVpa("not-an-upi-id"), false);
assert.equal(merchantUpiSettingsSchema.safeParse({ upiVpa: "shop.pay@bank" }).success, true);
assert.equal(merchantUpiSettingsSchema.safeParse({ upiVpa: "bad address" }).success, false);
assert.equal(updateSettingsSchema.safeParse({ merchantUpiVpa: "shop@bank" }).success, false);
assert.equal(merchantSettlementSchema.safeParse({ settlementReference: "bank-batch-42" }).success, true);
assert.equal(merchantSettlementSchema.safeParse({ settlementReference: "x" }).success, false);
const first = createMerchantTransactionReference();
const second = createMerchantTransactionReference();
assert.match(first, /^MB-[0-9a-f-]{36}$/i);
assert.notEqual(first, second);
console.log("PASS merchant UPI validation and owner-only settings contract");
console.log("PASS manual settlement reference validation");
console.log("PASS unique payment transaction reference format");
