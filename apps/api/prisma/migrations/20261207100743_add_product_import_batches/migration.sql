-- CreateTable
CREATE TABLE "ProductImportBatch" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "requestId" UUID NOT NULL,
    "payloadHash" VARCHAR(64) NOT NULL,
    "productCount" INTEGER NOT NULL,
    "result" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProductImportBatch_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProductImportBatch_storeId_createdAt_idx" ON "ProductImportBatch"("storeId", "createdAt");

-- CreateIndex
CREATE INDEX "ProductImportBatch_userId_createdAt_idx" ON "ProductImportBatch"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ProductImportBatch_storeId_requestId_key" ON "ProductImportBatch"("storeId", "requestId");

-- AddForeignKey
ALTER TABLE "ProductImportBatch" ADD CONSTRAINT "ProductImportBatch_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductImportBatch" ADD CONSTRAINT "ProductImportBatch_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
