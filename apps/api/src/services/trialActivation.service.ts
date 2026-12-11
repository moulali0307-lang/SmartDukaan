import { prisma } from "../lib/prisma.js";
import { Prisma } from "../generated/prisma/index.js";

export const TRIAL_DAYS = 14;
export const INDIA_VERIFICATION_AMOUNT = 1;

const TRIAL_DURATION_MS =
  TRIAL_DAYS * 24 * 60 * 60 * 1000;

export async function activateVerifiedTrial(
  subscriptionId: string,
  mandateId: string
) {
  return prisma.$transaction(async tx => {

    const subscription =
      await tx.subscription.findUnique({
        where: { id: subscriptionId },
        include: {
          store: {
            select: {
              status: true,
              country: true,
              currency: true,
              launchApprovalStatus: true
            }
          }
        }
      });

    if (!subscription) {
      throw new Error("SUBSCRIPTION_NOT_FOUND");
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
      subscription.trialStartedAt ||
      subscription.trialEndsAt
    ) {
      if (
        subscription.trialStartedAt &&
        subscription.trialEndsAt
      ) {
        return {
          activated: false,
          alreadyActivated: true,
          trialStartedAt: subscription.trialStartedAt,
          trialEndsAt: subscription.trialEndsAt
        };
      }

      throw new Error("INVALID_TRIAL_HISTORY");
    }

    if (
      subscription.status !== "PENDING_AUTHORIZATION" ||
      subscription.periodStartedAt ||
      subscription.periodEndsAt
    ) {
      throw new Error("TRIAL_NOT_ELIGIBLE");
    }

    // India first. International verification policies
    // require separate payment gateway configuration.

    if (
      subscription.store.country !== "India" ||
      subscription.store.currency !== "INR" ||
      subscription.currency !== "INR"
    ) {
      throw new Error("REGIONAL_TRIAL_NOT_CONFIGURED");
    }

    const mandate =
      await tx.subscriptionMandate.findFirst({
        where: {
          id: mandateId,
          subscriptionId,
          status: {
            in: ["AUTHORIZED", "ACTIVE"]
          }
        },
        include: {
          verifications: {
            where: {
              status: "CAPTURED",
              currency: "INR",
              amount: INDIA_VERIFICATION_AMOUNT,
              verifiedAt: { not: null },
              gatewayPaymentId: { not: null }
            },
            orderBy: {
              verifiedAt: "asc"
            }
          },
          consents: {
            where: {
              withdrawnAt: null,
              currency: "INR",
              verificationAmount: INDIA_VERIFICATION_AMOUNT,
              trialDays: TRIAL_DAYS,
              billingCycle: subscription.billingCycle
            },
            orderBy: {
              acceptedAt: "desc"
            }
          }
        }
      });

    const now = new Date();

    if (
      !mandate ||
      !mandate.authorizedAt ||
      mandate.authorizedAt > now ||
      mandate.cancelledAt ||
      !mandate.gatewaySubscriptionId ||
      mandate.currency !== subscription.currency ||
      mandate.billingCycle !== subscription.billingCycle ||
      !mandate.authorizedAmount.equals(
        subscription.agreedPrice
      ) ||
      (mandate.expiresAt && mandate.expiresAt <= now)
    ) {
      throw new Error("AUTOPAY_AUTHORIZATION_REQUIRED");
    }

    if (
      process.env.NODE_ENV === "production" &&
      mandate.gatewayMode !== "LIVE"
    ) {
      throw new Error("LIVE_PAYMENT_REQUIRED");
    }

    const verification = mandate.verifications.find(v =>
      v.verifiedAt !== null &&
      v.verifiedAt <= now &&
      Boolean(v.gatewayPaymentId)
    );

    if (!verification) {
      throw new Error("VERIFICATION_PAYMENT_REQUIRED");
    }

    const consent = mandate.consents.find(c =>
      c.recurringAmount.equals(subscription.agreedPrice) &&
      c.acceptedAt <= mandate.authorizedAt!
    );

    if (!consent) {
      throw new Error("CUSTOMER_CONSENT_REQUIRED");
    }

    const owner = await tx.user.findFirst({
      where: {
        id: consent.userId,
        storeId: subscription.storeId,
        role: "OWNER",
        isActive: true
      },
      select: { id: true }
    });

    if (!owner) {
      throw new Error("VALID_OWNER_CONSENT_REQUIRED");
    }

    const duplicatePayment =
      await tx.subscriptionVerification.findFirst({
        where: {
          gatewayPaymentId: verification.gatewayPaymentId!,
          id: { not: verification.id },
          mandate: {
            gateway: mandate.gateway,
            gatewayMode: mandate.gatewayMode
          }
        },
        select: { id: true }
      });

    if (duplicatePayment) {
      throw new Error("DUPLICATE_VERIFICATION_PAYMENT");
    }

    const trialStartedAt = now;

    const trialEndsAt = new Date(
      trialStartedAt.getTime() + TRIAL_DURATION_MS
    );

    // The payment gateway must not charge the
    // recurring subscription before trial expiry.

    if (
      !mandate.firstChargeAt ||
      mandate.firstChargeAt < trialEndsAt
    ) {
      throw new Error("FIRST_CHARGE_SCHEDULE_INVALID");
    }

    const updated = await tx.subscription.updateMany({
      where: {
        id: subscriptionId,
        status: "PENDING_AUTHORIZATION",
        trialStartedAt: null,
        trialEndsAt: null
      },
      data: {
        status: "TRIAL",
        trialStartedAt,
        trialEndsAt,
        autoRenew: true,
        graceEndsAt: null
      }
    });

    if (updated.count !== 1) {
      throw new Error("TRIAL_ACTIVATION_CONFLICT");
    }

    await tx.subscriptionEvent.create({
      data: {
        subscriptionId,
        action: "VERIFIED_TRIAL_ACTIVATED",
        actorType: "SYSTEM",
        metadata: {
          mandateId,
          verificationId: verification.id,
          consentId: consent.id,
          trialDays: TRIAL_DAYS,
          verificationAmount: "1.00",
          currency: "INR",
          trialStartedAt: trialStartedAt.toISOString(),
          trialEndsAt: trialEndsAt.toISOString()
        }
      }
    });

    return {
      activated: true,
      alreadyActivated: false,
      trialStartedAt,
      trialEndsAt
    };

  }, {
    isolationLevel:
      Prisma.TransactionIsolationLevel.Serializable
  });
}
