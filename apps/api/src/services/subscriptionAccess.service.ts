import { prisma } from "../lib/prisma.js";
import { calculateTransition } from "./subscriptionExpiry.service.js";
export async function getSubscriptionAccess(storeId: string) {
  const now = new Date();
  const s = await prisma.subscription.findUnique({ where: { storeId }, include: { plan: { select: { name: true, graceDays: true } } } });
  const enforcementEnabled = process.env.SUBSCRIPTION_STRICT_ACCESS === "true";
  const transition = s ? calculateTransition(s, now) : null;
  const status = transition?.status ?? s?.status ?? "NO_SUBSCRIPTION";
  const end = status === "TRIAL" ? s?.trialEndsAt : status === "ACTIVE" ? s?.periodEndsAt : status === "GRACE_PERIOD" ? transition?.graceEndsAt ?? s?.graceEndsAt : null;
  const eligible = !!end && end > now && ["TRIAL", "ACTIVE", "GRACE_PERIOD"].includes(status);
  return { status, planName: s?.plan.name ?? null, enforcementEnabled, eligible, canWrite: !enforcementEnabled || eligible, daysRemaining: end ? Math.max(0, Math.ceil((end.getTime() - now.getTime()) / 86400000)) : null };
}