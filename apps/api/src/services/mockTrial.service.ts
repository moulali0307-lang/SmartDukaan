import { randomUUID } from "node:crypto";
import { prisma } from "../lib/prisma.js";
import { Prisma } from "../generated/prisma/index.js";

import {
  assertMockPaymentAllowed,
  simulateMockPayment,
  simulateMockMandate
} from "./mockPaymentGateway.service.js";

import {
  activateVerifiedTrial
} from "./trialActivation.service.js";

export async function activateMockTrial(input: {
  storeId: string;
  userId: string;
  consentAccepted: boolean;
}) {

  assertMockPaymentAllowed();

  if (input.consentAccepted !== true) {
    throw new Error("CUSTOMER_CONSENT_REQUIRED");
  }

  const result = await prisma.$transaction(async tx => {

    const databases = await tx.$queryRaw<
      Array<{ database: string }>
    >`SELECT current_database() AS database`;

    if (databases[0]?.database !== "manabusiness_test") {
      throw new Error("MOCK_TEST_DATABASE_REQUIRED");
    }


    const owner = await tx.user.findFirst({
      where: {
        id: input.userId,
        storeId: input.storeId,
        role: "OWNER",
        isActive: true
      },
      select: { id: true }
    });

    if (!owner) {
      throw new Error("OWNER_AUTHORIZATION_REQUIRED");
    }

    const subscription =
      await tx.subscription.findUnique({
        where: {
          storeId: input.storeId
        },
        include: {
          store: true
        }
      });

    if (!subscription) {
      throw new Error("SUBSCRIPTION_REQUIRED");
    }

    if (
      subscription.store.status !== "ACTIVE" ||
      ["SUSPENDED", "REJECTED"].includes(
        subscription.store.launchApprovalStatus
      )
    ) {
      throw new Error("STORE_ACCESS_RESTRICTED");
    }

    if (
      subscription.currency !== "INR" ||
      subscription.store.currency !== "INR" ||
      subscription.store.country !== "India"
    ) {
      throw new Error("MOCK_TRIAL_REGION_UNSUPPORTED");
    }

    if (
      subscription.status !== "PENDING_AUTHORIZATION" ||
      subscription.trialStartedAt ||
      subscription.trialEndsAt ||
      subscription.periodStartedAt ||
      subscription.periodEndsAt
    ) {
      throw new Error("TRIAL_NOT_ELIGIBLE");
    }

    const existing =
      await tx.subscriptionMandate.findFirst({
        where: {
          subscriptionId: subscription.id
        }
      });

    if (existing) {

      if (
        existing.gateway !== "MOCK" ||
        existing.gatewayMode !== "TEST" ||
        existing.status !== "AUTHORIZED" ||
        existing.cancelledAt
      ) {
        throw new Error("EXISTING_MANDATE_REQUIRES_REVIEW");
      }

      return {
        subscriptionId: subscription.id,
        mandateId: existing.id
      };
    }

    const amountMinor =
      subscription.agreedPrice.mul(100).toNumber();

    const acceptedAt = new Date();

    const simulatedMandate = simulateMockMandate({
      recurringAmountMinor: amountMinor,
      currency: "INR",
      billingCycle: subscription.billingCycle,
      consentAccepted: true
    });

    const simulatedPayment = simulateMockPayment({
      amountMinor: 100,
      currency: "INR",
      scenario: "SUCCESS"
    });

    // Extra scheduling buffer for local activation.
    // No actual recurring payment is scheduled.

    const firstChargeAt = new Date(
      Date.now() +
      14 * 24 * 60 * 60 * 1000 +
      5 * 60 * 1000
    );

    const mandate =
      await tx.subscriptionMandate.create({
        data: {
          subscriptionId: subscription.id,
          gateway: "MOCK",
          gatewayMode: "TEST",
          gatewaySubscriptionId:
            simulatedMandate.mandateId,
          requestId: randomUUID(),
          status: "AUTHORIZED",
          currency: "INR",
          authorizedAmount:
            subscription.agreedPrice,
          billingCycle:
            subscription.billingCycle,
          authorizedAt: new Date(
            simulatedMandate.authorizedAt
          ),
          firstChargeAt,
          nextChargeAt: firstChargeAt
        }
      });

    await tx.subscriptionConsent.create({
      data: {
        mandateId: mandate.id,
        userId: input.userId,
        termsVersion: "MOCK-TEST-V1",
        consentText:
          "Simulated AutoPay authorization. No real money or bank mandate.",
        currency: "INR",
        verificationAmount: 1,
        recurringAmount:
          subscription.agreedPrice,
        billingCycle:
          subscription.billingCycle,
        trialDays: 14,
        acceptedAt
      }
    });

    await tx.subscriptionVerification.create({
      data: {
        mandateId: mandate.id,
        requestId: randomUUID(),
        gatewayPaymentId:
          simulatedPayment.paymentId,
        amount: 1,
        currency: "INR",
        status: "CAPTURED",
        verifiedAt: new Date()
      }
    });

    await tx.subscriptionEvent.create({
      data: {
        subscriptionId: subscription.id,
        action: "MOCK_TRIAL_VERIFICATION_CREATED",
        actorType: "USER",
        actorId: input.userId,
        metadata: {
          gateway: "MOCK",
          mode: "TEST",
          realMoneyCollected: false,
          mandateId: mandate.id
        }
      }
    });

    return {
      subscriptionId: subscription.id,
      mandateId: mandate.id
    };

  }, {
    isolationLevel:
      Prisma.TransactionIsolationLevel.Serializable
  });

  const trial = await activateVerifiedTrial(
    result.subscriptionId,
    result.mandateId
  );

  return {
    ...trial,
    simulated: true,
    gateway: "MOCK",
    mode: "TEST",
    realMoneyCollected: false
  };
}
