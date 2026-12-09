import { prisma } from "../lib/prisma.js";
import type { Prisma } from "../generated/prisma/index.js";
export async function getEntitlements(storeId: string, db: Prisma.TransactionClient = prisma) {
  const sub = await db.subscription.findUnique({ where: { storeId }, select: { status: true, featureSnapshot: true, userLimit: true, shopLimit: true, trialEndsAt: true, periodEndsAt: true, graceEndsAt: true } });
  const activeUsers = await db.user.count({ where: { storeId, isActive: true } });
  const raw = sub?.featureSnapshot;
  const features = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const end = sub?.status === "TRIAL" ? sub.trialEndsAt : sub?.status === "ACTIVE" ? sub.periodEndsAt : sub?.status === "GRACE_PERIOD" ? sub.graceEndsAt : null;
  const eligible = !!end && end > new Date();
  return { features, activeUsers, userLimit: sub?.userLimit ?? 0, shopLimit: sub?.shopLimit ?? 0, eligible, status: sub?.status ?? "NO_SUBSCRIPTION", renewalDate: end };
}
export function featureFor(path: string, method: string): string | undefined {
  if (["GET", "HEAD", "OPTIONS"].includes(method)) {
    if (["/api/reports/profit-loss", "/api/reports/monthly-trends"].includes(path)) return "advancedReports";
    return undefined;
  }
  // Only new records; historical settlements, returns and closing remain available.
  if (method === "POST") {
    const routes: Record<string, string> = { "/api/suppliers": "suppliers", "/api/purchases": "purchases", "/api/expenses": "expenses", "/api/cash-register/open": "cashRegister" };
    return routes[path];
  }
  return undefined;
}
export async function assertUserCapacity(tx: Prisma.TransactionClient, storeId: string) {
  if (process.env.SUBSCRIPTION_FEATURE_ENFORCEMENT !== "true") return;
  const e = await getEntitlements(storeId, tx);
  if (!e.eligible || e.activeUsers >= e.userLimit) throw new Error("SUBSCRIPTION_USER_LIMIT");
}