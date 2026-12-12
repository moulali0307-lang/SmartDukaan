import { prisma } from "../lib/prisma.js";

import {
  assertMockPaymentAllowed
} from "./mockPaymentGateway.service.js";

import {
  runMockRenewalScheduler
} from "./mockRenewalScheduler.service.js";

let timer: ReturnType<typeof setTimeout> | null = null;
let enabled = false;
let executing = false;
let activeRun: Promise<void> | null = null;

let lastRunAt: string | null = null;
let lastError: string | null = null;
let completedRuns = 0;
let failedRuns = 0;

interface TimerOptions {
  intervalMs?: number;
  dryRun?: boolean;
  limit?: number;
}

export function getMockSchedulerTimerStatus() {
  return {
    enabled,
    executing,
    lastRunAt,
    lastError,
    completedRuns,
    failedRuns,
    simulated: true
  };
}

export async function startMockSchedulerTimer(
  options: TimerOptions = {}
) {

  assertMockPaymentAllowed();

  if (
    process.env.ENABLE_MOCK_SCHEDULER !== "true"
  ) {
    throw new Error("MOCK_SCHEDULER_DISABLED");
  }

  if (enabled || executing) {
    return {
      started: false,
      reason: "SCHEDULER_ALREADY_RUNNING"
    };
  }

  const intervalMs = options.intervalMs ?? 60000;
  const dryRun = options.dryRun ?? true;
  const limit = options.limit ?? 25;

  if (
    !Number.isInteger(intervalMs) ||
    intervalMs < 1000 ||
    intervalMs > 3600000
  ) {
    throw new Error("INVALID_SCHEDULER_INTERVAL");
  }

  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100
  ) {
    throw new Error("INVALID_SCHEDULER_LIMIT");
  }

  const database = await prisma.$queryRaw<
    { database: string }[]
  >`SELECT current_database() AS database`;

  if (
    database[0]?.database !== "manabusiness_test"
  ) {
    throw new Error("ISOLATED_TEST_DATABASE_REQUIRED");
  }

  if (enabled || executing) {
    return {
      started: false,
      reason: "SCHEDULER_ALREADY_RUNNING"
    };
  }

  enabled = true;

  async function execute() {

    if (!enabled || executing) {
      return;
    }

    executing = true;

    try {

      assertMockPaymentAllowed();

      if (
        process.env.ENABLE_MOCK_SCHEDULER !== "true"
      ) {
        enabled = false;
        throw new Error("MOCK_SCHEDULER_DISABLED");
      }

      const result =
        await runMockRenewalScheduler({
          dryRun,
          limit,
          scenario: "SUCCESS"
        });

      if ("errors" in result && result.errors > 0) {
        throw new Error("SCHEDULER_BATCH_ERRORS");
      }

      completedRuns++;
      lastRunAt = new Date().toISOString();
      lastError = null;

      console.log(
        "[MOCK SCHEDULER]",
        JSON.stringify(result)
      );

    } catch (error) {

      failedRuns++;

      lastError =
        error instanceof Error
          ? error.message
          : "UNKNOWN_ERROR";

      console.error(
        "[MOCK SCHEDULER ERROR]",
        lastError
      );

      enabled = false;

    } finally {

      executing = false;

      if (enabled) {
        timer = setTimeout(launch, intervalMs);
      }
    }
  }

  function launch() {
    timer = null;
    activeRun = execute();
  }

  timer = setTimeout(launch, 0);

  return {
    started: true,
    intervalMs,
    dryRun,
    limit,
    simulated: true
  };
}

export async function stopMockSchedulerTimer() {

  enabled = false;

  if (timer) {
    clearTimeout(timer);
    timer = null;
  }

  if (activeRun) {
    await activeRun;
    activeRun = null;
  }

  return {
    stopped: true,
    ...getMockSchedulerTimerStatus()
  };
}
