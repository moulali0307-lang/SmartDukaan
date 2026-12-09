-- AlterTable
ALTER TABLE "Subscription" ADD COLUMN     "billingCountryId" TEXT;

-- CreateTable
CREATE TABLE "SubscriptionPlanPrice" (
    "id" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "countryId" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "monthlyPrice" DECIMAL(12,2) NOT NULL,
    "yearlyPrice" DECIMAL(12,2) NOT NULL,
    "taxInclusive" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SubscriptionPlanPrice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SubscriptionAddonPrice" (
    "id" TEXT NOT NULL,
    "countryId" TEXT NOT NULL,
    "type" "SubscriptionAddonType" NOT NULL,
    "currency" TEXT NOT NULL,
    "monthlyPrice" DECIMAL(12,2) NOT NULL,
    "yearlyPrice" DECIMAL(12,2) NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SubscriptionAddonPrice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CountryTaxSetting" (
    "id" TEXT NOT NULL,
    "countryId" TEXT NOT NULL,
    "taxName" TEXT NOT NULL,
    "subscriptionTaxRate" DECIMAL(6,3) NOT NULL DEFAULT 0,
    "taxRegistrationNumber" TEXT,
    "taxInclusive" BOOLEAN NOT NULL DEFAULT false,
    "isConfigured" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CountryTaxSetting_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SubscriptionPlanPrice_countryId_isActive_idx" ON "SubscriptionPlanPrice"("countryId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "SubscriptionPlanPrice_planId_countryId_key" ON "SubscriptionPlanPrice"("planId", "countryId");

-- CreateIndex
CREATE INDEX "SubscriptionAddonPrice_countryId_isActive_idx" ON "SubscriptionAddonPrice"("countryId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "SubscriptionAddonPrice_countryId_type_key" ON "SubscriptionAddonPrice"("countryId", "type");

-- CreateIndex
CREATE UNIQUE INDEX "CountryTaxSetting_countryId_key" ON "CountryTaxSetting"("countryId");

-- AddForeignKey
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_billingCountryId_fkey" FOREIGN KEY ("billingCountryId") REFERENCES "PlatformCountry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionPlanPrice" ADD CONSTRAINT "SubscriptionPlanPrice_planId_fkey" FOREIGN KEY ("planId") REFERENCES "SubscriptionPlan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionPlanPrice" ADD CONSTRAINT "SubscriptionPlanPrice_countryId_fkey" FOREIGN KEY ("countryId") REFERENCES "PlatformCountry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionAddonPrice" ADD CONSTRAINT "SubscriptionAddonPrice_countryId_fkey" FOREIGN KEY ("countryId") REFERENCES "PlatformCountry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CountryTaxSetting" ADD CONSTRAINT "CountryTaxSetting_countryId_fkey" FOREIGN KEY ("countryId") REFERENCES "PlatformCountry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
