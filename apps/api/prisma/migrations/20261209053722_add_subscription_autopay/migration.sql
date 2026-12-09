-- CreateEnum
CREATE TYPE "SubscriptionMandateStatus" AS ENUM ('CREATED', 'AUTHORIZATION_PENDING', 'AUTHORIZED', 'ACTIVE', 'PAUSED', 'FAILED', 'CANCELLED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "SubscriptionVerificationStatus" AS ENUM ('PENDING', 'AUTHORIZED', 'CAPTURED', 'FAILED', 'REFUND_PENDING', 'REFUNDED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PaymentWebhookStatus" AS ENUM ('RECEIVED', 'PROCESSING', 'PROCESSED', 'FAILED');

-- AlterEnum
ALTER TYPE "SubscriptionStatus" ADD VALUE 'PENDING_AUTHORIZATION';

-- CreateTable
CREATE TABLE "SubscriptionMandate" (
    "id" TEXT NOT NULL,
    "subscriptionId" TEXT NOT NULL,
    "gateway" TEXT NOT NULL,
    "gatewayMode" TEXT NOT NULL DEFAULT 'TEST',
    "gatewayCustomerId" TEXT,
    "gatewayPlanId" TEXT,
    "gatewaySubscriptionId" TEXT,
    "requestId" TEXT NOT NULL,
    "status" "SubscriptionMandateStatus" NOT NULL DEFAULT 'CREATED',
    "paymentMethod" TEXT,
    "currency" TEXT NOT NULL,
    "authorizedAmount" DECIMAL(12,2) NOT NULL,
    "billingCycle" "SubscriptionBillingCycle" NOT NULL,
    "authorizedAt" TIMESTAMP(3),
    "firstChargeAt" TIMESTAMP(3),
    "nextChargeAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "failureReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SubscriptionMandate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SubscriptionVerification" (
    "id" TEXT NOT NULL,
    "mandateId" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "gatewayPaymentId" TEXT,
    "gatewayRefundId" TEXT,
    "amount" DECIMAL(12,2) NOT NULL,
    "currency" TEXT NOT NULL,
    "status" "SubscriptionVerificationStatus" NOT NULL DEFAULT 'PENDING',
    "verifiedAt" TIMESTAMP(3),
    "refundedAt" TIMESTAMP(3),
    "failureReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SubscriptionVerification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SubscriptionConsent" (
    "id" TEXT NOT NULL,
    "mandateId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "termsVersion" TEXT NOT NULL,
    "consentText" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "verificationAmount" DECIMAL(12,2) NOT NULL,
    "recurringAmount" DECIMAL(12,2) NOT NULL,
    "billingCycle" "SubscriptionBillingCycle" NOT NULL,
    "trialDays" INTEGER NOT NULL,
    "acceptedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "withdrawnAt" TIMESTAMP(3),

    CONSTRAINT "SubscriptionConsent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentWebhookEvent" (
    "id" TEXT NOT NULL,
    "gateway" TEXT NOT NULL,
    "gatewayMode" TEXT NOT NULL DEFAULT 'TEST',
    "gatewayEventId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "payloadHash" TEXT NOT NULL,
    "gatewaySubscriptionId" TEXT,
    "gatewayPaymentId" TEXT,
    "status" "PaymentWebhookStatus" NOT NULL DEFAULT 'RECEIVED',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),
    "failureReason" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaymentWebhookEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SubscriptionMandate_requestId_key" ON "SubscriptionMandate"("requestId");

-- CreateIndex
CREATE INDEX "SubscriptionMandate_subscriptionId_status_idx" ON "SubscriptionMandate"("subscriptionId", "status");

-- CreateIndex
CREATE INDEX "SubscriptionMandate_status_nextChargeAt_idx" ON "SubscriptionMandate"("status", "nextChargeAt");

-- CreateIndex
CREATE UNIQUE INDEX "SubscriptionMandate_gateway_gatewayMode_gatewaySubscription_key" ON "SubscriptionMandate"("gateway", "gatewayMode", "gatewaySubscriptionId");

-- CreateIndex
CREATE UNIQUE INDEX "SubscriptionVerification_requestId_key" ON "SubscriptionVerification"("requestId");

-- CreateIndex
CREATE INDEX "SubscriptionVerification_mandateId_status_idx" ON "SubscriptionVerification"("mandateId", "status");

-- CreateIndex
CREATE INDEX "SubscriptionVerification_gatewayPaymentId_idx" ON "SubscriptionVerification"("gatewayPaymentId");

-- CreateIndex
CREATE INDEX "SubscriptionConsent_mandateId_acceptedAt_idx" ON "SubscriptionConsent"("mandateId", "acceptedAt");

-- CreateIndex
CREATE INDEX "SubscriptionConsent_userId_idx" ON "SubscriptionConsent"("userId");

-- CreateIndex
CREATE INDEX "PaymentWebhookEvent_status_receivedAt_idx" ON "PaymentWebhookEvent"("status", "receivedAt");

-- CreateIndex
CREATE INDEX "PaymentWebhookEvent_gatewaySubscriptionId_idx" ON "PaymentWebhookEvent"("gatewaySubscriptionId");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentWebhookEvent_gateway_gatewayMode_gatewayEventId_key" ON "PaymentWebhookEvent"("gateway", "gatewayMode", "gatewayEventId");

-- AddForeignKey
ALTER TABLE "SubscriptionMandate" ADD CONSTRAINT "SubscriptionMandate_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "Subscription"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionVerification" ADD CONSTRAINT "SubscriptionVerification_mandateId_fkey" FOREIGN KEY ("mandateId") REFERENCES "SubscriptionMandate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionConsent" ADD CONSTRAINT "SubscriptionConsent_mandateId_fkey" FOREIGN KEY ("mandateId") REFERENCES "SubscriptionMandate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
