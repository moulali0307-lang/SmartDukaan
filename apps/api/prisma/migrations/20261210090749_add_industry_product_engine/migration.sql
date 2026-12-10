-- CreateTable
CREATE TABLE "IndustryProductDetails" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "brand" TEXT,
    "modelNumber" TEXT,
    "manufacturer" TEXT,
    "partNumber" TEXT,
    "specifications" JSONB,
    "warrantyMonths" INTEGER,
    "vehicleCompatibility" TEXT,
    "wholesalePrice" DECIMAL(12,2),
    "minimumOrderQuantity" DECIMAL(12,3),
    "weightGrams" DECIMAL(12,3),
    "purity" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IndustryProductDetails_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IndustryProductSerial" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "serialNumber" TEXT NOT NULL,
    "imei" TEXT,
    "status" TEXT NOT NULL DEFAULT 'AVAILABLE',
    "warrantyStart" TIMESTAMP(3),
    "warrantyEnd" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IndustryProductSerial_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IndustryProductBatch" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "batchNumber" TEXT NOT NULL,
    "manufacturingDate" TIMESTAMP(3),
    "expiryDate" TIMESTAMP(3),
    "quantity" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "purchasePrice" DECIMAL(12,2),
    "sellingPrice" DECIMAL(12,2),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IndustryProductBatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IndustryProductVariant" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "variantName" TEXT NOT NULL,
    "size" TEXT,
    "color" TEXT,
    "sku" TEXT,
    "barcode" TEXT,
    "stock" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "sellingPrice" DECIMAL(12,2),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IndustryProductVariant_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "IndustryProductDetails_productId_key" ON "IndustryProductDetails"("productId");

-- CreateIndex
CREATE INDEX "IndustryProductSerial_productId_status_idx" ON "IndustryProductSerial"("productId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "IndustryProductSerial_productId_serialNumber_key" ON "IndustryProductSerial"("productId", "serialNumber");

-- CreateIndex
CREATE UNIQUE INDEX "IndustryProductSerial_productId_imei_key" ON "IndustryProductSerial"("productId", "imei");

-- CreateIndex
CREATE INDEX "IndustryProductBatch_productId_expiryDate_idx" ON "IndustryProductBatch"("productId", "expiryDate");

-- CreateIndex
CREATE UNIQUE INDEX "IndustryProductBatch_productId_batchNumber_key" ON "IndustryProductBatch"("productId", "batchNumber");

-- CreateIndex
CREATE INDEX "IndustryProductVariant_productId_isActive_idx" ON "IndustryProductVariant"("productId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "IndustryProductVariant_productId_variantName_key" ON "IndustryProductVariant"("productId", "variantName");

-- CreateIndex
CREATE UNIQUE INDEX "IndustryProductVariant_productId_sku_key" ON "IndustryProductVariant"("productId", "sku");

-- CreateIndex
CREATE UNIQUE INDEX "IndustryProductVariant_productId_barcode_key" ON "IndustryProductVariant"("productId", "barcode");

-- AddForeignKey
ALTER TABLE "IndustryProductDetails" ADD CONSTRAINT "IndustryProductDetails_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IndustryProductSerial" ADD CONSTRAINT "IndustryProductSerial_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IndustryProductBatch" ADD CONSTRAINT "IndustryProductBatch_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IndustryProductVariant" ADD CONSTRAINT "IndustryProductVariant_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
