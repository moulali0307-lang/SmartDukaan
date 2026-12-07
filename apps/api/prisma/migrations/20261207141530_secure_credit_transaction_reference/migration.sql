/*
  Warnings:

  - A unique constraint covering the columns `[storeId,reference]` on the table `CustomerCreditEntry` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateIndex
CREATE UNIQUE INDEX "CustomerCreditEntry_storeId_reference_key" ON "CustomerCreditEntry"("storeId", "reference");
