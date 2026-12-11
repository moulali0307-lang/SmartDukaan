import { prisma } from "../lib/prisma.js";

export async function getMandatorySubscriptionAccess(
  storeId: string
) {
  const now = new Date();

  const subscription = await prisma.subscription.findUnique({
    where: { storeId },
    select: {
      status: true,
      trialStartedAt: true,
      trialEndsAt: true,
      periodStartedAt: true,
      periodEndsAt: true,
      mandates: {
        select: {
          authorizedAt: true,
          gatewayMode: true,
          verifications: {
            where: {
              status: {
                in: ["CAPTURED", "REFUND_PENDING", "REFUNDED"]
              },
              verifiedAt: { not: null }
            },
            select: {
              amount: true,
              currency: true,
              verifiedAt: true
            }
          },
          consents: {
            select: {
              trialDays: true,
              acceptedAt: true
            }
          }
        }
      },
      payments: {
        where: {
          status: "PAID",
          paidAt: { not: null },
          gatewayPaymentId: { not: null },
          periodStartedAt: { lte: now },
          periodEndsAt: { gt: now }
        },
        select: {
          id: true
        },
        take: 1
      }
    }
  });

  if (!subscription) {
    return {
      allowed: false,
      code: "SUBSCRIPTION_REQUIRED",
      message: "Select a subscription plan to continue."
    };
  }

  if (
    subscription.status === "SUSPENDED" ||
    subscription.status === "CANCELLED"
  ) {
    return {
      allowed: false,
      code: "SUBSCRIPTION_UNAVAILABLE",
      message: "Your subscription is unavailable."
    };
  }

  if (
    subscription.status === "TRIAL" &&
    subscription.trialStartedAt &&
    subscription.trialStartedAt <= now &&
    subscription.trialEndsAt &&
    subscription.trialEndsAt > now
  ) {
    const verified = subscription.mandates.some(m =>
      m.authorizedAt !== null &&
      m.authorizedAt <= now &&
      (
        process.env.NODE_ENV !== "production" ||
        m.gatewayMode === "LIVE"
      ) &&
      m.verifications.some(v =>
        v.verifiedAt !== null &&
        v.verifiedAt <= subscription.trialStartedAt! &&
        v.amount.greaterThan(0) &&
        (v.currency !== "INR" || v.amount.equals(1))
      ) &&
      m.consents.some(c =>
        c.trialDays === 14 &&
        c.acceptedAt <= subscription.trialStartedAt!
      )
    );

    if (verified) {
      return {
        allowed: true,
        code: "TRIAL_ACTIVE",
        message: "Your verified free trial is active."
      };
    }

    return {
      allowed: false,
      code: "TRIAL_VERIFICATION_REQUIRED",
      message: "Complete payment verification and AutoPay authorization."
    };
  }

  // Production paid access remains disabled until
  // trusted LIVE gateway verification is implemented.
  if (
    process.env.NODE_ENV === "production" &&
    subscription.status === "ACTIVE"
  ) {
    return {
      allowed: false,
      code: "LIVE_PAYMENT_VERIFICATION_REQUIRED",
      message: "Live payment verification is required."
    };
  }

  if (
    subscription.status === "ACTIVE" &&
    subscription.periodStartedAt &&
    subscription.periodStartedAt <= now &&
    subscription.periodEndsAt &&
    subscription.periodEndsAt > now &&
    subscription.payments.length > 0
  ) {
    return {
      allowed: true,
      code: "SUBSCRIPTION_ACTIVE",
      message: "Your paid subscription is active."
    };
  }

  return {
    allowed: false,
    code: "SUBSCRIPTION_PAYMENT_REQUIRED",
    message: "Complete your subscription payment to continue."
  };
}
