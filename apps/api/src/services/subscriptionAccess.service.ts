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
  const days = end ? Math.max(0, Math.ceil((end.getTime() - now.getTime()) / 86400000)) : null;
  const milestone = days === null ? null : days <= 1 ? 1 : days <= 3 ? 3 : days <= 7 ? 7 : null;
  const reminder = status === "EXPIRED" ? { kind: "EXPIRED", message: "Your subscription has expired. Review your renewal options." } : milestone !== null && ["ACTIVE", "TRIAL", "GRACE_PERIOD"].includes(status) ? { kind: `DUE_${milestone}`, message: `${status === "TRIAL" ? "Trial" : status === "GRACE_PERIOD" ? "Grace period" : "Subscription"} ends in ${days} day(s). Review your renewal options.` } : null;
  return { reminder, status, planName: s?.plan.name ?? null, enforcementEnabled, eligible, canWrite: !enforcementEnabled || eligible, daysRemaining: end ? Math.max(0, Math.ceil((end.getTime() - now.getTime()) / 86400000)) : null };
}