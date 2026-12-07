/*
  Warnings:

  - A unique constraint covering the columns `[storeId,requestId]` on the table `Sale` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "Sale" ADD COLUMN     "requestHash" VARCHAR(64),
ADD COLUMN     "requestId" UUID;

-- CreateIndex
CREATE UNIQUE INDEX "Sale_storeId_requestId_key" ON "Sale"("storeId", "requestId");
