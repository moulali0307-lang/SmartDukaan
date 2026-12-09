import { prisma } from "../lib/prisma.js";
import { Prisma } from "../generated/prisma/index.js";
const DAY = 86400000;
const include = { plan: { select: { name: true, graceDays: true } } } satisfies Prisma.SubscriptionInclude;
type Record = Prisma.SubscriptionGetPayload<{ include: typeof include }>;
export function calculateTransition(s: Record, now = new Date()) {
  const end = s.status === "TRIAL" ? s.trialEndsAt : s.status === "ACTIVE" ? s.periodEndsAt : s.status === "GRACE_PERIOD" ? s.graceEndsAt : null;
  if (!end || end > now) return null;
  const graceEndsAt = s.graceEndsAt ?? new Date(end.getTime() + s.plan.graceDays * DAY);
  const status = s.status === "GRACE_PERIOD" || graceEndsAt <= now ? "EXPIRED" as const : "GRACE_PERIOD" as const;
  return { status, graceEndsAt };
}
export async function synchronizeSubscription(storeId: string, now = new Date()) {
  return prisma.$transaction(async tx => {
    const s = await tx.subscription.findUnique({ where: { storeId }, include });
    if (!s) return null;
    const transition = calculateTransition(s, now);
    if (!transition || process.env.SUBSCRIPTION_EXPIRY_ENABLED !== "true") return s;
    const result = await tx.subscription.updateMany({ where: { id: s.id, status: s.status, updatedAt: s.updatedAt }, data: transition });
    if (result.count !== 1) throw new Error("SUBSCRIPTION_CONCURRENT_UPDATE");
    await tx.subscriptionEvent.create({ data: { subscriptionId: s.id, action: transition.status === "EXPIRED" ? "SUBSCRIPTION_EXPIRED" : "SUBSCRIPTION_GRACE_STARTED", actorType: "SYSTEM", metadata: { previousStatus: s.status, newStatus: transition.status, graceEndsAt: transition.graceEndsAt.toISOString() } } });
    return tx.subscription.findUnique({ where: { storeId }, include });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}
let timer: ReturnType<typeof setInterval> | undefined;
let running: Promise<void> | undefined;
async function sweep() {
  const now = new Date();
  let lastId: string | undefined;
  while (true) {
    const rows = await prisma.subscription.findMany({ where: { ...(lastId ? { id: { gt: lastId } } : {}), OR: [{ status: "TRIAL", trialEndsAt: { lte: now } }, { status: "ACTIVE", periodEndsAt: { lte: now } }, { status: "GRACE_PERIOD", graceEndsAt: { lte: now } }] }, select: { id: true, storeId: true }, orderBy: { id: "asc" }, take: 100 });
    for (const row of rows) {
      try { await synchronizeSubscription(row.storeId, now); } catch (error) { console.error("[Subscriptions] Sync failed", row.id, error); }
    }
    if (rows.length < 100) break;
    lastId = rows[rows.length - 1]!.id;
  }
}
function run() {
  if (!running) running = sweep().catch(error => { console.error("[Subscriptions] Sweep failed", error); }).finally(() => { running = undefined; });
}
export function startSubscriptionExpiryEngine() {
  if (timer) return;
  if (process.env.SUBSCRIPTION_EXPIRY_ENABLED !== "true") { console.log("[Subscriptions] Expiry engine installed. Automatic updates disabled."); return; }
  run();
  timer = setInterval(run, 300000);
  timer.unref();
}
export async function stopSubscriptionExpiryEngine() {
  if (timer) clearInterval(timer);
  timer = undefined;
  await running;
}