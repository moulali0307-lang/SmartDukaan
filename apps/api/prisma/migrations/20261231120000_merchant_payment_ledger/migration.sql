CREATE TYPE "PaymentConfirmationStatus" AS ENUM ('PENDING', 'VERIFIED', 'MANUAL_CONFIRMED', 'FAILED');
CREATE TYPE "PaymentSettlementStatus" AS ENUM ('UNRECONCILED', 'SETTLED', 'RECONCILIATION_REQUIRED');

ALTER TABLE "StoreSetting" ADD COLUMN "merchantUpiVpa" VARCHAR(100);
ALTER TABLE "SaleRefund"
  ADD COLUMN "confirmationMode" VARCHAR(30) NOT NULL DEFAULT 'MANUAL',
  ADD COLUMN "confirmedByUserId" TEXT,
  ADD COLUMN "confirmedAt" TIMESTAMP(3);
ALTER TABLE "Payment"
  ADD COLUMN "transactionReference" VARCHAR(80),
  ADD COLUMN "confirmationStatus" "PaymentConfirmationStatus" NOT NULL DEFAULT 'MANUAL_CONFIRMED',
  ADD COLUMN "settlementStatus" "PaymentSettlementStatus" NOT NULL DEFAULT 'UNRECONCILED',
  ADD COLUMN "confirmationMode" VARCHAR(30) NOT NULL DEFAULT 'MANUAL',
  ADD COLUMN "merchantDestination" VARCHAR(100),
  ADD COLUMN "confirmedByUserId" TEXT,
  ADD COLUMN "confirmedAt" TIMESTAMP(3),
  ADD COLUMN "providerReference" VARCHAR(150);
ALTER TABLE "Payment"
  ADD COLUMN "settlementReference" VARCHAR(150),
  ADD COLUMN "settlementMode" VARCHAR(30) NOT NULL DEFAULT 'MANUAL',
  ADD COLUMN "settledByUserId" TEXT,
  ADD COLUMN "settledAt" TIMESTAMP(3);

UPDATE "Payment" SET "transactionReference" = 'MB-' || "id" WHERE "transactionReference" IS NULL;
ALTER TABLE "Payment" ALTER COLUMN "transactionReference" SET NOT NULL;
CREATE UNIQUE INDEX "Payment_transactionReference_key" ON "Payment"("transactionReference");
CREATE INDEX "Payment_confirmationStatus_createdAt_idx" ON "Payment"("confirmationStatus", "createdAt");
CREATE INDEX "Payment_settlementStatus_createdAt_idx" ON "Payment"("settlementStatus", "createdAt");

CREATE TABLE "MerchantPaymentAudit" (
  "id" TEXT NOT NULL,
  "storeId" TEXT NOT NULL,
  "paymentId" TEXT,
  "userId" TEXT,
  "action" VARCHAR(50) NOT NULL,
  "details" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MerchantPaymentAudit_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "MerchantPaymentAudit_storeId_createdAt_idx" ON "MerchantPaymentAudit"("storeId", "createdAt");
CREATE INDEX "MerchantPaymentAudit_paymentId_createdAt_idx" ON "MerchantPaymentAudit"("paymentId", "createdAt");
ALTER TABLE "MerchantPaymentAudit" ADD CONSTRAINT "MerchantPaymentAudit_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MerchantPaymentAudit" ADD CONSTRAINT "MerchantPaymentAudit_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MerchantPaymentAudit" ADD CONSTRAINT "MerchantPaymentAudit_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_confirmedByUserId_fkey" FOREIGN KEY ("confirmedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_settledByUserId_fkey" FOREIGN KEY ("settledByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "SaleRefund" ADD CONSTRAINT "SaleRefund_confirmedByUserId_fkey" FOREIGN KEY ("confirmedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
