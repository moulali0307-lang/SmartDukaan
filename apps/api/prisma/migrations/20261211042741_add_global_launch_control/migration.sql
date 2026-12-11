-- CreateEnum
CREATE TYPE "LaunchApprovalStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED');

-- AlterTable
ALTER TABLE "PlatformCountry" ADD COLUMN     "launchApproved" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Store" ADD COLUMN     "launchApprovalNote" TEXT,
ADD COLUMN     "launchApprovalStatus" "LaunchApprovalStatus" NOT NULL DEFAULT 'PENDING',
ADD COLUMN     "launchApprovedAt" TIMESTAMP(3),
ADD COLUMN     "launchApprovedById" TEXT,
ADD COLUMN     "launchCityId" TEXT;

-- CreateTable
CREATE TABLE "PlatformLaunchControl" (
    "id" TEXT NOT NULL DEFAULT 'GLOBAL',
    "launchEnabled" BOOLEAN NOT NULL DEFAULT false,
    "registrationOpen" BOOLEAN NOT NULL DEFAULT false,
    "maintenanceMode" BOOLEAN NOT NULL DEFAULT false,
    "updatedByAdminId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlatformLaunchControl_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlatformState" (
    "id" TEXT NOT NULL,
    "countryId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "launchApproved" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlatformState_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlatformCity" (
    "id" TEXT NOT NULL,
    "stateId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "launchApproved" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlatformCity_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PlatformState_countryId_launchApproved_idx" ON "PlatformState"("countryId", "launchApproved");

-- CreateIndex
CREATE UNIQUE INDEX "PlatformState_countryId_code_key" ON "PlatformState"("countryId", "code");

-- CreateIndex
CREATE INDEX "PlatformCity_stateId_launchApproved_idx" ON "PlatformCity"("stateId", "launchApproved");

-- CreateIndex
CREATE UNIQUE INDEX "PlatformCity_stateId_code_key" ON "PlatformCity"("stateId", "code");

-- AddForeignKey
ALTER TABLE "Store" ADD CONSTRAINT "Store_launchCityId_fkey" FOREIGN KEY ("launchCityId") REFERENCES "PlatformCity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlatformState" ADD CONSTRAINT "PlatformState_countryId_fkey" FOREIGN KEY ("countryId") REFERENCES "PlatformCountry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlatformCity" ADD CONSTRAINT "PlatformCity_stateId_fkey" FOREIGN KEY ("stateId") REFERENCES "PlatformState"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
