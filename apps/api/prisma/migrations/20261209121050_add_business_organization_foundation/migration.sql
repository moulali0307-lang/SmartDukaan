-- AlterTable
ALTER TABLE "Store" ADD COLUMN     "organizationId" TEXT;

-- CreateTable
CREATE TABLE "BusinessOrganization" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "primaryStoreId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BusinessOrganization_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BusinessOrganization_primaryStoreId_key" ON "BusinessOrganization"("primaryStoreId");

-- AddForeignKey
ALTER TABLE "Store" ADD CONSTRAINT "Store_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "BusinessOrganization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessOrganization" ADD CONSTRAINT "BusinessOrganization_primaryStoreId_fkey" FOREIGN KEY ("primaryStoreId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
