-- CreateEnum
CREATE TYPE "IndustryAllocationType" AS ENUM ('SERIAL', 'BATCH', 'VARIANT');

-- CreateTable
CREATE TABLE "IndustrySaleAllocation" (
    "id" TEXT NOT NULL,
    "saleItemId" TEXT NOT NULL,
    "serialId" TEXT,
    "batchId" TEXT,
    "variantId" TEXT,
    "type" "IndustryAllocationType" NOT NULL,
    "quantity" DECIMAL(12,3) NOT NULL,
    "unitPrice" DECIMAL(12,2) NOT NULL,
    "serialNumber" TEXT,
    "imei" TEXT,
    "batchNumber" TEXT,
    "variantName" TEXT,
    "size" TEXT,
    "color" TEXT,
    "expiryDate" TIMESTAMP(3),
    "warrantyStart" TIMESTAMP(3),
    "warrantyEnd" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IndustrySaleAllocation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "IndustrySaleAllocation_saleItemId_idx" ON "IndustrySaleAllocation"("saleItemId");

-- CreateIndex
CREATE INDEX "IndustrySaleAllocation_serialId_idx" ON "IndustrySaleAllocation"("serialId");

-- CreateIndex
CREATE INDEX "IndustrySaleAllocation_batchId_idx" ON "IndustrySaleAllocation"("batchId");

-- CreateIndex
CREATE INDEX "IndustrySaleAllocation_variantId_idx" ON "IndustrySaleAllocation"("variantId");

-- AddForeignKey
ALTER TABLE "IndustrySaleAllocation" ADD CONSTRAINT "IndustrySaleAllocation_saleItemId_fkey" FOREIGN KEY ("saleItemId") REFERENCES "SaleItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IndustrySaleAllocation" ADD CONSTRAINT "IndustrySaleAllocation_serialId_fkey" FOREIGN KEY ("serialId") REFERENCES "IndustryProductSerial"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IndustrySaleAllocation" ADD CONSTRAINT "IndustrySaleAllocation_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "IndustryProductBatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IndustrySaleAllocation" ADD CONSTRAINT "IndustrySaleAllocation_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "IndustryProductVariant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
