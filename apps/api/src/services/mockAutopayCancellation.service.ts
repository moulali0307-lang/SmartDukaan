import { prisma } from "../lib/prisma.js";
import {
  assertMockPaymentAllowed
} from "./mockPaymentGateway.service.js";

interface CancelMockAutopayInput {
  storeId: string;
  userId: string;
}

export async function cancelMockAutopay(
  input: CancelMockAutopayInput
) {
  assertMockPaymentAllowed();

  return prisma.$transaction(async tx => {

    const database = await tx.$queryRaw<
      { database: string }[]
    >`SELECT current_database() AS database`;

    if (database[0]?.database !== "manabusiness_test") {
      throw new Error("ISOLATED_TEST_DATABASE_REQUIRED");
    }

    const owner = await tx.user.findFirst({
      where: {
        id: input.userId,
        storeId: input.storeId,
        role: "OWNER",
        isActive: true
      }
    });

    if (!owner) {
      throw new Error("OWNER_AUTHORIZATION_REQUIRED");
    }

    const subscription =
      await tx.subscription.findUnique({
        where: {
          storeId: input.storeId
        }
      });

    if (!subscription) {
      throw new Error("SUBSCRIPTION_REQUIRED");
    }

    const mandates =
      await tx.subscriptionMandate.findMany({
        where: {
          subscriptionId: subscription.id
        }
      });

    if (
      mandates.length === 0 ||
      mandates.some(m =>
        m.gateway !== "MOCK" ||
        m.gatewayMode !== "TEST"
      )
    ) {
      throw new Error("MOCK_MANDATE_REQUIRED");
    }

    if (
      !subscription.autoRenew &&
      mandates.every(m => m.status === "CANCELLED")
    ) {
      return {
        cancelled: true,
        alreadyCancelled: true,
        trialEndsAt: subscription.trialEndsAt,
        autoRenew: false,
        simulated: true
      };
    }

    const now = new Date();

    await tx.subscriptionMandate.updateMany({
      where: {
        subscriptionId: subscription.id,
        gateway: "MOCK",
        gatewayMode: "TEST",
        status: {
          not: "CANCELLED"
        }
      },
      data: {
        status: "CANCELLED",
        cancelledAt: now,
        nextChargeAt: null
      }
    });

    await tx.subscriptionConsent.updateMany({
      where: {
        mandateId: {
          in: mandates.map(m => m.id)
        },
        withdrawnAt: null
      },
      data: {
        withdrawnAt: now
      }
    });

    await tx.subscription.update({
      where: {
        id: subscription.id
      },
      data: {
        autoRenew: false
      }
    });

    await tx.subscriptionEvent.create({
      data: {
        subscriptionId: subscription.id,
        action: "MOCK_AUTOPAY_CANCELLED",
        actorType: "USER",
        actorId: input.userId,
        metadata: {
          simulated: true,
          trialPreserved: true,
          autoRenew: false,
          cancelledAt: now.toISOString()
        }
      }
    });

    return {
      cancelled: true,
      alreadyCancelled: false,
      autoRenew: false,
      trialEndsAt: subscription.trialEndsAt,
      simulated: true
    };

  }, {
    isolationLevel: "Serializable"
  });
}
