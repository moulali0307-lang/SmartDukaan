-- CreateEnum
CREATE TYPE "ProductRegistrationStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateTable
CREATE TABLE "ProductRegistrationRequest" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "requestedById" TEXT NOT NULL,
    "reviewedById" TEXT,
    "productId" TEXT,
    "barcode" VARCHAR(100) NOT NULL,
    "suggestedName" VARCHAR(150),
    "notes" VARCHAR(500),
    "status" "ProductRegistrationStatus" NOT NULL DEFAULT 'PENDING',
    "rejectionReason" VARCHAR(500),
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProductRegistrationRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProductRegistrationRequest_storeId_status_createdAt_idx" ON "ProductRegistrationRequest"("storeId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "ProductRegistrationRequest_storeId_barcode_idx" ON "ProductRegistrationRequest"("storeId", "barcode");

-- CreateIndex
CREATE INDEX "ProductRegistrationRequest_requestedById_createdAt_idx" ON "ProductRegistrationRequest"("requestedById", "createdAt");

-- AddForeignKey
ALTER TABLE "ProductRegistrationRequest" ADD CONSTRAINT "ProductRegistrationRequest_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductRegistrationRequest" ADD CONSTRAINT "ProductRegistrationRequest_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductRegistrationRequest" ADD CONSTRAINT "ProductRegistrationRequest_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductRegistrationRequest" ADD CONSTRAINT "ProductRegistrationRequest_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


CREATE UNIQUE INDEX "registration_pending_barcode_unique"
ON "ProductRegistrationRequest" ("storeId", "barcode")
WHERE "status" = 'PENDING';
