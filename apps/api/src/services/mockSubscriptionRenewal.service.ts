import { prisma } from "../lib/prisma.js";
import { randomUUID } from "node:crypto";
import {
  assertMockPaymentAllowed,
  simulateMockPayment
} from "./mockPaymentGateway.service.js";

interface MockRenewalInput {
  storeId: string;
  scenario: "SUCCESS" | "FAILED";
}

function addBillingPeriod(
  start: Date,
  cycle: "MONTHLY" | "YEARLY"
): Date {

  const end = new Date(start);
  const day = end.getUTCDate();

  end.setUTCDate(1);

  end.setUTCMonth(
    end.getUTCMonth() +
    (cycle === "YEARLY" ? 12 : 1)
  );

  const lastDay = new Date(
    Date.UTC(
      end.getUTCFullYear(),
      end.getUTCMonth() + 1,
      0
    )
  ).getUTCDate();

  end.setUTCDate(Math.min(day, lastDay));

  return end;
}

export async function renewMockSubscription(
  input: MockRenewalInput
) {

  assertMockPaymentAllowed();

  if (
    input.scenario !== "SUCCESS" &&
    input.scenario !== "FAILED"
  ) {
    throw new Error("INVALID_PAYMENT_SCENARIO");
  }

  return prisma.$transaction(async tx => {

    const database = await tx.$queryRaw<
      { database: string }[]
    >`SELECT current_database() AS database`;

    if (database[0]?.database !== "manabusiness_test") {
      throw new Error("ISOLATED_TEST_DATABASE_REQUIRED");
    }

    const now = new Date();

    const subscription =
      await tx.subscription.findUnique({
        where: {
          storeId: input.storeId
        },
        include: {
          store: true,
          mandates: {
            include: {
              consents: true,
              verifications: true
            }
          }
        }
      });

    if (!subscription) {
      throw new Error("SUBSCRIPTION_REQUIRED");
    }

    if (
      subscription.store.status !== "ACTIVE" ||
      subscription.store.launchApprovalStatus === "SUSPENDED" ||
      subscription.store.launchApprovalStatus === "REJECTED" ||
      subscription.status === "SUSPENDED" ||
      subscription.status === "CANCELLED"
    ) {
      throw new Error("SHOP_ACCESS_SUSPENDED");
    }

    if (!subscription.autoRenew) {
      throw new Error("AUTOPAY_DISABLED");
    }

    if (
      subscription.currency !== "INR" ||
      subscription.store.currency !== "INR" ||
      subscription.store.country !== "India"
    ) {
      throw new Error("MOCK_RENEWAL_INR_ONLY");
    }

    if (
      subscription.status === "ACTIVE" &&
      subscription.periodEndsAt &&
      subscription.periodEndsAt > now
    ) {
      return {
        renewed: false,
        reason: "CURRENT_PERIOD_ACTIVE",
        simulated: true
      };
    }

    if (
      subscription.status !== "TRIAL" &&
      subscription.status !== "ACTIVE" &&
      subscription.status !== "EXPIRED"
    ) {
      throw new Error("RENEWAL_NOT_ELIGIBLE");
    }

    const dueAt =
      subscription.periodEndsAt ??
      subscription.trialEndsAt;

    if (!dueAt || dueAt > now) {
      throw new Error("RENEWAL_NOT_DUE");
    }

    const eligibleMandates =
      subscription.mandates.filter(m =>
        m.gateway === "MOCK" &&
        m.gatewayMode === "TEST" &&
        (
          m.status === "AUTHORIZED" ||
          m.status === "ACTIVE"
        ) &&
        !m.cancelledAt &&
        !!m.authorizedAt &&
        m.authorizedAt <= now &&
        !!m.gatewaySubscriptionId &&
        m.currency === subscription.currency &&
        m.billingCycle === subscription.billingCycle &&
        m.authorizedAmount.equals(
          subscription.agreedPrice
        ) &&
        (!m.expiresAt || m.expiresAt > now)
      );

    if (eligibleMandates.length !== 1) {
      throw new Error("VALID_MOCK_MANDATE_REQUIRED");
    }

    const mandate = eligibleMandates[0]!;

    if (
      !mandate.firstChargeAt ||
      mandate.firstChargeAt > now ||
      !mandate.nextChargeAt ||
      mandate.nextChargeAt > now ||
      (
        subscription.trialEndsAt &&
        mandate.firstChargeAt < subscription.trialEndsAt
      )
    ) {
      throw new Error("SCHEDULED_CHARGE_NOT_DUE");
    }

    const consent = mandate.consents.find(c =>
      !c.withdrawnAt &&
      c.currency === subscription.currency &&
      c.billingCycle === subscription.billingCycle &&
      c.trialDays === 14 &&
      c.verificationAmount.equals(1) &&
      c.recurringAmount.equals(
        subscription.agreedPrice
      ) &&
      c.acceptedAt <= mandate.authorizedAt!
    );

    if (!consent) {
      throw new Error("VALID_CUSTOMER_CONSENT_REQUIRED");
    }

    const verification =
      mandate.verifications.find(v =>
        v.currency === "INR" &&
        v.amount.equals(1) &&
        !!v.gatewayPaymentId &&
        !!v.verifiedAt &&
        v.verifiedAt <= now &&
        (
          v.status === "CAPTURED" ||
          v.status === "REFUNDED" ||
          v.status === "REFUND_PENDING"
        )
      );

    if (!verification) {
      throw new Error("VERIFICATION_REQUIRED");
    }

    const requestId =
      `MOCK-RENEWAL-${subscription.id}-${dueAt.getTime()}`;

    const existing =
      await tx.subscriptionPayment.findUnique({
        where: { requestId }
      });

    if (existing) {
      return {
        renewed: false,
        reason: "RENEWAL_ALREADY_PROCESSED",
        paymentStatus: existing.status,
        simulated: true
      };
    }

    const amountMinor =
      subscription.agreedPrice.mul(100).toNumber();

    if (
      !Number.isSafeInteger(amountMinor) ||
      amountMinor <= 0
    ) {
      throw new Error("INVALID_SUBSCRIPTION_AMOUNT");
    }

    const payment = simulateMockPayment({
      amountMinor,
      currency: subscription.currency,
      scenario: input.scenario
    });

    const successful =
      payment.status === "CAPTURED";

    const periodStart = now;

    const periodEnd = addBillingPeriod(
      periodStart,
      subscription.billingCycle
    );

    const record =
      await tx.subscriptionPayment.create({
        data: {
          subscriptionId: subscription.id,
          invoiceNumber: `MOCK-${randomUUID()}`,
          requestId,
          amount: subscription.agreedPrice,
          taxAmount: 0,
          totalAmount: subscription.agreedPrice,
          currency: subscription.currency,
          billingCycle: subscription.billingCycle,
          gateway: "MOCK",
          gatewayPaymentId: payment.paymentId,
          status: successful ? "PAID" : "FAILED",
          paidAt: successful ? now : null,
          periodStartedAt: successful
            ? periodStart : null,
          periodEndsAt: successful
            ? periodEnd : null
        }
      });

    if (successful) {

      await tx.subscription.update({
        where: {
          id: subscription.id
        },
        data: {
          status: "ACTIVE",
          periodStartedAt: periodStart,
          periodEndsAt: periodEnd,
          graceEndsAt: null
        }
      });

      await tx.subscriptionMandate.update({
        where: { id: mandate.id },
        data: {
          status: "ACTIVE",
          nextChargeAt: periodEnd
        }
      });

    } else {

      await tx.subscription.update({
        where: {
          id: subscription.id
        },
        data: {
          status: "EXPIRED",
          autoRenew: false,
          graceEndsAt: null
        }
      });

      await tx.subscriptionMandate.update({
        where: { id: mandate.id },
        data: {
          status: "FAILED",
          nextChargeAt: null,
          failureReason: "SIMULATED_PAYMENT_FAILURE"
        }
      });
    }

    await tx.subscriptionEvent.create({
      data: {
        subscriptionId: subscription.id,
        action: successful
          ? "MOCK_RENEWAL_SUCCESS"
          : "MOCK_RENEWAL_FAILED",
        actorType: "SYSTEM",
        metadata: {
          simulated: true,
          paymentId: record.id,
          amountMinor,
          currency: subscription.currency,
          realMoneyCollected: false
        }
      }
    });

    return {
      renewed: successful,
      paymentStatus: record.status,
      simulated: true,
      realMoneyCollected: false,
      periodEndsAt: successful ? periodEnd : null
    };

  }, {
    isolationLevel: "Serializable"
  });
}
