import { prisma } from "../lib/prisma.js";

import {
  assertMockPaymentAllowed
} from "./mockPaymentGateway.service.js";

import {
  renewMockSubscription
} from "./mockSubscriptionRenewal.service.js";

let running = false;

interface SchedulerOptions {
  dryRun?: boolean;
  limit?: number;
  scenario?: "SUCCESS" | "FAILED";
}

export async function runMockRenewalScheduler(
  options: SchedulerOptions = {}
) {

  assertMockPaymentAllowed();

  if (running) {
    return {
      skipped: true,
      reason: "SCHEDULER_ALREADY_RUNNING"
    };
  }

  running = true;

  try {

    const database = await prisma.$queryRaw<
      { database: string }[]
    >`SELECT current_database() AS database`;

    if (database[0]?.database !== "manabusiness_test") {
      throw new Error("ISOLATED_TEST_DATABASE_REQUIRED");
    }

    const now = new Date();

    const dryRun = options.dryRun ?? true;
    const limit = options.limit ?? 25;
    const scenario = options.scenario ?? "SUCCESS";

    if (
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 100
    ) {
      throw new Error("INVALID_SCHEDULER_LIMIT");
    }

    if (
      scenario !== "SUCCESS" &&
      scenario !== "FAILED"
    ) {
      throw new Error("INVALID_PAYMENT_SCENARIO");
    }

    const subscriptions =
      await prisma.subscription.findMany({
        where: {

          autoRenew: true,
          currency: "INR",

          store: {
            status: "ACTIVE",
            country: "India",
            currency: "INR",
            launchApprovalStatus: {
              notIn: ["SUSPENDED", "REJECTED"]
            }
          },

          OR: [
            {
              status: "TRIAL",
              trialEndsAt: { lte: now }
            },
            {
              status: "ACTIVE",
              periodEndsAt: { lte: now }
            }
          ],

          mandates: {
            some: {
              gateway: "MOCK",
              gatewayMode: "TEST",
              status: {
                in: ["AUTHORIZED", "ACTIVE"]
              },
              cancelledAt: null,
              firstChargeAt: { lte: now },
              nextChargeAt: { lte: now }
            }
          }
        },

        select: {
          id: true,
          storeId: true,
          status: true,
          billingCycle: true,
          agreedPrice: true,
          currency: true,
          store: {
            select: {
              slug: true,
              name: true
            }
          }
        },

        orderBy: [
          { updatedAt: "asc" },
          { id: "asc" }
        ],

        take: limit
      });

    const results: {
      store: string;
      status: string;
      detail: string;
    }[] = [];

    let renewed = 0;
    let failed = 0;
    let skipped = 0;
    let errors = 0;

    for (const subscription of subscriptions) {

      if (dryRun) {

        results.push({
          store: subscription.store.slug,
          status: "DUE",
          detail:
            `${subscription.currency} ` +
            `${subscription.agreedPrice.toString()} ` +
            `${subscription.billingCycle}`
        });

        continue;
      }

      try {

        const result =
          await renewMockSubscription({
            storeId: subscription.storeId,
            scenario
          });

        if (result.renewed) {

          renewed++;

          results.push({
            store: subscription.store.slug,
            status: "RENEWED",
            detail: "Mock payment successful"
          });

        } else if (
          result.paymentStatus === "FAILED"
        ) {

          failed++;

          results.push({
            store: subscription.store.slug,
            status: "FAILED",
            detail: "Mock payment failed"
          });

        } else {

          skipped++;

          results.push({
            store: subscription.store.slug,
            status: "SKIPPED",
            detail: "Renewal not processed"
          });
        }

      } catch (error) {

        errors++;

        results.push({
          store: subscription.store.slug,
          status: "ERROR",
          detail:
            error instanceof Error
              ? error.message
              : "UNKNOWN_ERROR"
        });
      }
    }

    return {
      simulated: true,
      dryRun,
      scannedAt: now.toISOString(),
      dueSubscriptions: subscriptions.length,
      renewed,
      failed,
      skipped,
      errors,
      realMoneyCollected: false,
      results
    };

  } finally {
    running = false;
  }
}
