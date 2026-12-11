-- CreateEnum
CREATE TYPE "CheckoutReconciliationStatus" AS ENUM ('UNDER_REVIEW', 'CONFIRMED', 'CANCELLED');

-- CreateTable
CREATE TABLE "CheckoutReconciliation" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "requestId" UUID NOT NULL,
    "initiatedById" TEXT NOT NULL,
    "reviewedById" TEXT,
    "status" "CheckoutReconciliationStatus" NOT NULL DEFAULT 'UNDER_REVIEW',
    "paymentReference" VARCHAR(150),
    "resolutionReason" VARCHAR(500),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "CheckoutReconciliation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CheckoutReconciliation_storeId_status_createdAt_idx" ON "CheckoutReconciliation"("storeId", "status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "CheckoutReconciliation_storeId_requestId_key" ON "CheckoutReconciliation"("storeId", "requestId");
