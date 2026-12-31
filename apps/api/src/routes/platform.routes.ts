import { z } from "zod";
import { Prisma } from "../generated/prisma/index.js";
import type {
  PlatformAuthenticatedRequest
} from "../middleware/platformAuth.middleware.js";
import { Router } from "express";
import { prisma } from "../lib/prisma.js";

import {
  authenticatePlatform,
  requireSuperAdmin
} from "../middleware/platformAuth.middleware.js";

const router = Router();

router.use(authenticatePlatform, requireSuperAdmin);

router.use((_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});

router.get("/dashboard", async (_req, res, next) => {
  try {
    const [
      totalStores,
      activeStores,
      totalUsers,
      activeUsers,
      enabledCountries,
      totalCountries,
      recentStores
    ] = await prisma.$transaction([
      prisma.store.count(),
      prisma.store.count({
        where: { status: "ACTIVE" }
      }),
      prisma.user.count(),
      prisma.user.count({
        where: { isActive: true }
      }),
      prisma.platformCountry.count({
        where: { isEnabled: true }
      }),
      prisma.platformCountry.count(),
      prisma.store.findMany({
        take: 10,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          name: true,
          slug: true,
          country: true,
          currency: true,
          status: true,
          createdAt: true,
          _count: {
            select: { users: true }
          }
        }
      })
    ]);

    res.json({
      success: true,
      data: {
        totalStores,
        activeStores,
        inactiveStores: totalStores - activeStores,
        totalUsers,
        activeUsers,
        enabledCountries,
        totalCountries,
        recentStores
      }
    });

  } catch (error) {
    next(error);
  }
});

router.get("/merchant-payment-analytics", async (_req, res, next) => {
  try {
    const [merchantCollections, merchantRefunds, merchantStates, subscriptionRevenue] = await Promise.all([
      prisma.$queryRaw<{ currency: string; count: number; amount: string }[]>`
        SELECT COALESCE(s.currency, 'UNKNOWN') AS currency, COUNT(p.id)::int AS count,
          COALESCE(SUM(p.amount), 0)::text AS amount
        FROM "Payment" p INNER JOIN "Sale" s ON s.id = p."saleId"
        WHERE s.status = 'COMPLETED'
        GROUP BY s.currency ORDER BY s.currency` ,
      prisma.$queryRaw<{ currency: string; count: number; amount: string }[]>`
        SELECT COALESCE(s.currency, 'UNKNOWN') AS currency, COUNT(rf.id)::int AS count,
          COALESCE(SUM(rf.amount), 0)::text AS amount
        FROM "SaleRefund" rf INNER JOIN "SaleReturn" r ON r.id = rf."saleReturnId"
        INNER JOIN "Sale" s ON s.id = r."saleId" AND s."storeId" = r."storeId"
        WHERE rf.status = 'COMPLETED' AND s.status = 'COMPLETED'
        GROUP BY s.currency ORDER BY s.currency`,
      prisma.$queryRaw<{ currency: string; confirmationStatus: string; settlementStatus: string; method: string; count: number; amount: string }[]>`
        SELECT COALESCE(s.currency, 'UNKNOWN') AS currency, p."confirmationStatus"::text AS "confirmationStatus",
          p."settlementStatus"::text AS "settlementStatus", p.method::text AS method,
          COUNT(*)::int AS count, COALESCE(SUM(p.amount), 0)::text AS amount
        FROM "Payment" p INNER JOIN "Sale" s ON s.id = p."saleId"
        WHERE s.status = 'COMPLETED'
        GROUP BY s.currency, p."confirmationStatus", p."settlementStatus", p.method
        ORDER BY s.currency, p."confirmationStatus", p."settlementStatus", p.method`,
      prisma.subscriptionPayment.groupBy({
        by: ["currency", "status"],
        _count: { _all: true }, _sum: { totalAmount: true },
        where: { status: "PAID" }
      })
    ]);
    res.json({ success: true, data: {
      merchantCollections,
      merchantRefunds,
      merchantStates,
      platformSubscriptionRevenue: subscriptionRevenue.map(row => ({ currency: row.currency, status: row.status, count: row._count._all, amount: row._sum.totalAmount?.toString() ?? "0" })),
      separation: "Merchant sale collections and platform subscription revenue are separate reports. Merchant funds are not collected by the platform."
    } });
  } catch (error) { next(error); }
});

router.get("/stores", async (req, res, next) => {
  try {
    const rawPage = Number(req.query.page ?? 1);

    const page =
      Number.isSafeInteger(rawPage) &&
      rawPage >= 1 &&
      rawPage <= 100000
        ? rawPage
        : 1;

    const limit = 25;

    const search =
      typeof req.query.q === "string"
        ? req.query.q.trim().slice(0, 100)
        : "";

    const where = search
      ? {
          OR: [
            {
              name: {
                contains: search,
                mode: "insensitive" as const
              }
            },
            {
              slug: {
                contains: search,
                mode: "insensitive" as const
              }
            }
          ]
        }
      : {};

    const [total, stores] = await prisma.$transaction([
      prisma.store.count({ where }),
      prisma.store.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: [
          { createdAt: "desc" },
          { id: "desc" }
        ],
        select: {
          id: true,
          name: true,
          slug: true,
          country: true,
          currency: true,
          status: true,
          createdAt: true,
          _count: {
            select: {
              users: true,
              products: true
            }
          }
        }
      })
    ]);

    res.json({
      success: true,
      data: {
        stores,
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit))
      }
    });

  } catch (error) {
    next(error);
  }
});

router.get("/countries", async (_req, res, next) => {
  try {
    const countries = await prisma.platformCountry.findMany({
      orderBy: { name: "asc" }
    });

    res.json({
      success: true,
      data: countries
    });

  } catch (error) {
    next(error);
  }
});

router.get("/audit-logs", async (_req, res, next) => {
  try {
    const logs = await prisma.platformAuditLog.findMany({
      take: 100,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        action: true,
        entityType: true,
        entityId: true,
        createdAt: true,
        admin: {
          select: {
            name: true
          }
        }
      }
    });

    res.json({
      success: true,
      data: logs
    });

  } catch (error) {
    next(error);
  }
});

const shopStatusSchema = z.object({
  status: z.enum(["ACTIVE", "SUSPENDED"]),
  reason: z.string().trim().min(3).max(300)
}).strict();

router.patch("/stores/:id/status",
  async (req: PlatformAuthenticatedRequest, res, next) => {
    try {
      const parsed = shopStatusSchema.safeParse(req.body);
      const adminId = req.platformAuth?.adminId;
      const id = String(req.params.id);

      if (!adminId) {
        res.status(401).json({
          success: false,
          message: "Authentication required"
        });
        return;
      }

      if (!parsed.success) {
        res.status(400).json({
          success: false,
          message: "Valid status and reason required"
        });
        return;
      }

      const result = await prisma.$transaction(async tx => {
        const store = await tx.store.findUnique({
          where: { id },
          select: {
            id: true,
            name: true,
            status: true
          }
        });

        if (!store) return null;

        if (store.status === parsed.data.status) {
          return store;
        }

        const updated = await tx.store.update({
          where: { id },
          data: {
            status: parsed.data.status
          },
          select: {
            id: true,
            name: true,
            status: true
          }
        });

        await tx.refreshSession.updateMany({
          where: {
            user: { storeId: id },
            revokedAt: null
          },
          data: {
            revokedAt: new Date()
          }
        });

        await tx.passwordResetOtp.updateMany({
          where: {
            user: { storeId: id },
            usedAt: null
          },
          data: {
            usedAt: new Date()
          }
        });

        await tx.platformAuditLog.create({
          data: {
            adminId,
            action: parsed.data.status === "ACTIVE"
              ? "STORE_ACTIVATED"
              : "STORE_SUSPENDED",
            entityType: "Store",
            entityId: id,
            metadata: {
              storeName: store.name,
              previousStatus: store.status,
              newStatus: parsed.data.status,
              reason: parsed.data.reason
            }
          }
        });

        return updated;

      }, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable
      });

      if (!result) {
        res.status(404).json({
          success: false,
          message: "Shop not found"
        });
        return;
      }

      res.json({
        success: true,
        data: result
      });

    } catch (error) {
      next(error);
    }
  }
);

const countryControlSchema = z.object({
  isEnabled: z.boolean(),
  registrationEnabled: z.boolean()
}).strict();

router.patch("/countries/:id",
  async (req: PlatformAuthenticatedRequest, res, next) => {
    try {
      const parsed = countryControlSchema.safeParse(req.body);
      const adminId = req.platformAuth?.adminId;
      const id = String(req.params.id);

      if (!adminId) {
        res.status(401).json({
          success: false,
          message: "Authentication required"
        });
        return;
      }

      if (!parsed.success) {
        res.status(400).json({
          success: false,
          message: "Invalid country settings"
        });
        return;
      }

      if (!parsed.data.isEnabled &&
          parsed.data.registrationEnabled) {
        res.status(400).json({
          success: false,
          message: "Enable country before opening registration"
        });
        return;
      }

      const result = await prisma.$transaction(async tx => {
        const country = await tx.platformCountry.findUnique({
          where: { id }
        });

        if (!country) return null;

        const updated = await tx.platformCountry.update({
          where: { id },
          data: parsed.data
        });

        await tx.platformAuditLog.create({
          data: {
            adminId,
            action: "COUNTRY_SETTINGS_UPDATED",
            entityType: "PlatformCountry",
            entityId: id,
            metadata: {
              country: country.name,
              previousEnabled: country.isEnabled,
              previousRegistration: country.registrationEnabled,
              isEnabled: updated.isEnabled,
              registrationEnabled: updated.registrationEnabled
            }
          }
        });

        return updated;

      }, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable
      });

      if (!result) {
        res.status(404).json({
          success: false,
          message: "Country not found"
        });
        return;
      }

      res.json({
        success: true,
        data: result
      });

    } catch (error) {
      next(error);
    }
  }
);


const adminMoneySchema = z.string()
  .regex(/^\d{1,10}(\.\d{1,2})?$/)
  .refine(value => Number(value) > 0);

const adminPriceSchema = z.object({
  monthlyPrice: adminMoneySchema,
  yearlyPrice: adminMoneySchema,
  isActive: z.boolean(),
  expectedUpdatedAt: z.string().datetime()
}).strict();

router.get("/pricing-management", async (_req, res, next) => {
  try {
    const countries = await prisma.platformCountry.findMany({
      orderBy: { name: "asc" },
      include: {
        subscriptionPrices: {
          include: {
            plan: {
              select: {
                code: true,
                name: true,
                includedShops: true,
                includedUsers: true,
                sortOrder: true
              }
            }
          },
          orderBy: {
            plan: { sortOrder: "asc" }
          }
        },
        addonPrices: {
          orderBy: { type: "asc" }
        }
      }
    });

    res.json({
      success: true,
      data: countries
    });
  } catch (error) {
    next(error);
  }
});

router.patch("/pricing-management/:kind/:id",
  async (req: PlatformAuthenticatedRequest, res, next) => {
    try {
      const adminId = req.platformAuth?.adminId;
      const id = String(req.params.id);
      const kind = String(req.params.kind);
      const parsed = adminPriceSchema.safeParse(req.body);

      if (!adminId) {
        res.status(401).json({
          success: false,
          message: "Authentication required"
        });
        return;
      }

      if (!parsed.success || !["plan", "addon"].includes(kind)) {
        res.status(400).json({
          success: false,
          message: "Invalid pricing configuration"
        });
        return;
      }

      const input = parsed.data;

      const result = await prisma.$transaction(async tx => {
        const previous = kind === "plan"
          ? await tx.subscriptionPlanPrice.findUnique({
              where: { id },
              include: { country: true }
            })
          : await tx.subscriptionAddonPrice.findUnique({
              where: { id },
              include: { country: true }
            });

        if (!previous) {
          throw new Error("PRICE_NOT_FOUND");
        }

        if (previous.updatedAt.toISOString() !== input.expectedUpdatedAt) {
          throw new Error("PRICE_CHANGED");
        }

        if (previous.currency !== previous.country.currency) {
          throw new Error("CURRENCY_MISMATCH");
        }

        const data = {
          monthlyPrice: input.monthlyPrice,
          yearlyPrice: input.yearlyPrice,
          isActive: input.isActive
        };

        const updated = kind === "plan"
          ? await tx.subscriptionPlanPrice.update({
              where: { id },
              data
            })
          : await tx.subscriptionAddonPrice.update({
              where: { id },
              data
            });

        await tx.platformAuditLog.create({
          data: {
            adminId,
            action: "REGIONAL_PRICE_UPDATED",
            entityType: kind === "plan"
              ? "SubscriptionPlanPrice"
              : "SubscriptionAddonPrice",
            entityId: id,
            metadata: {
              country: previous.country.code,
              currency: previous.currency,
              previousMonthly: previous.monthlyPrice.toString(),
              previousYearly: previous.yearlyPrice.toString(),
              previousActive: previous.isActive,
              newMonthly: updated.monthlyPrice.toString(),
              newYearly: updated.yearlyPrice.toString(),
              newActive: updated.isActive
            }
          }
        });

        return updated;

      }, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable
      });

      res.json({
        success: true,
        data: result
      });

    } catch (error) {
      if (error instanceof Error) {
        if (error.message === "PRICE_NOT_FOUND") {
          res.status(404).json({
            success: false,
            message: "Price not found"
          });
          return;
        }

        if (["PRICE_CHANGED", "CURRENCY_MISMATCH"].includes(error.message)) {
          res.status(409).json({
            success: false,
            message: "Pricing changed or currency mismatch. Refresh and retry."
          });
          return;
        }
      }

      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2034"
      ) {
        res.status(409).json({
          success: false,
          message: "Concurrent update. Refresh and retry."
        });
        return;
      }

      next(error);
    }
  }
);

router.get("/subscription-summary", async (_req, res, next) => {
  try {

    const now = new Date();

    const upcoming = new Date(
      now.getTime() + 7 * 86400000
    );

    const data = await prisma.$transaction(async tx => {

      const [
        totalStores,
        activeStores,
        suspendedStores,
        totalSubscriptions,
        currentTrials,
        currentPaidPeriods,
        pendingAuthorization,
        expiredSubscriptions,
        cancelledSubscriptions,
        suspendedSubscriptions,
        autoRenewEnabled,
        autoRenewDisabled,
        monthlySubscriptions,
        yearlySubscriptions,
        trialsEndingSoon,
        renewalsDueSoon,
        failedPayments,
        paymentTotals,
        mandateSummary,
        globalControl
      ] = await Promise.all([

        tx.store.count(),

        tx.store.count({
          where: { status: "ACTIVE" }
        }),

        tx.store.count({
          where: { status: "SUSPENDED" }
        }),

        tx.subscription.count(),

        tx.subscription.count({
          where: {
            status: "TRIAL",
            trialStartedAt: { lte: now },
            trialEndsAt: { gt: now }
          }
        }),

        tx.subscription.count({
          where: {
            status: "ACTIVE",
            periodStartedAt: { lte: now },
            periodEndsAt: { gt: now }
          }
        }),

        tx.subscription.count({
          where: {
            status: "PENDING_AUTHORIZATION"
          }
        }),

        tx.subscription.count({
          where: {
            OR: [
              { status: "EXPIRED" },
              {
                status: "TRIAL",
                trialEndsAt: { lte: now }
              },
              {
                status: "ACTIVE",
                periodEndsAt: { lte: now }
              },
              {
                status: "GRACE_PERIOD",
                graceEndsAt: { lte: now }
              }
            ]
          }
        }),

        tx.subscription.count({
          where: { status: "CANCELLED" }
        }),

        tx.subscription.count({
          where: { status: "SUSPENDED" }
        }),

        tx.subscription.count({
          where: { autoRenew: true }
        }),

        tx.subscription.count({
          where: { autoRenew: false }
        }),

        tx.subscription.count({
          where: { billingCycle: "MONTHLY" }
        }),

        tx.subscription.count({
          where: { billingCycle: "YEARLY" }
        }),

        tx.subscription.count({
          where: {
            status: "TRIAL",
            trialEndsAt: {
              gt: now,
              lte: upcoming
            }
          }
        }),

        tx.subscription.count({
          where: {
            status: "ACTIVE",
            autoRenew: true,
            periodEndsAt: {
              gt: now,
              lte: upcoming
            }
          }
        }),

        tx.subscriptionPayment.count({
          where: { status: "FAILED" }
        }),

        tx.subscriptionPayment.groupBy({
          by: ["currency", "gateway"],
          where: {
            status: "PAID",
            paidAt: { not: null }
          },
          _sum: {
            amount: true,
            taxAmount: true,
            totalAmount: true
          },
          _count: {
            _all: true
          }
        }),

        tx.subscriptionMandate.groupBy({
          by: ["status", "gateway", "gatewayMode"],
          _count: {
            _all: true
          }
        }),

        tx.platformLaunchControl.findUnique({
          where: { id: "GLOBAL" }
        })

      ]);

      return {

        generatedAt: now.toISOString(),

        shops: {
          total: totalStores,
          active: activeStores,
          suspended: suspendedStores
        },

        subscriptions: {
          total: totalSubscriptions,
          currentTrials,
          currentPaidPeriods,
          pendingAuthorization,
          expired: expiredSubscriptions,
          cancelled: cancelledSubscriptions,
          suspended: suspendedSubscriptions,
          monthly: monthlySubscriptions,
          yearly: yearlySubscriptions
        },

        autoPay: {
          enabled: autoRenewEnabled,
          disabled: autoRenewDisabled,
          mandates: mandateSummary
        },

        upcoming: {
          monitoringDays: 7,
          trialsEnding: trialsEndingSoon,
          renewalsDue: renewalsDueSoon
        },

        payments: {

          failed: failedPayments,

          mockTotals: paymentTotals
            .filter(row => row.gateway === "MOCK"),

          otherRecordedTotals: paymentTotals
            .filter(row => row.gateway !== "MOCK"),

          liveRevenueVerified: false
        },

        platform: {
          launchEnabled:
            globalControl?.launchEnabled ?? false,

          registrationOpen:
            globalControl?.registrationOpen ?? false,

          maintenanceMode:
            globalControl?.maintenanceMode ?? false,

          livePaymentsEnabled: false
        }

      };

    }, {
      isolationLevel:
        Prisma.TransactionIsolationLevel.RepeatableRead
    });

    res.json({
      success: true,
      data
    });

  } catch (error) {
    next(error);
  }
});

router.get("/subscription-management", async (_req, res, next) => {
  try {
    const [
      total,
      active,
      trial,
      pending,
      expired,
      subscriptions,
      payments
    ] = await prisma.$transaction([
      prisma.subscription.count(),

      prisma.subscription.count({
        where: { status: "ACTIVE" }
      }),

      prisma.subscription.count({
        where: { status: "TRIAL" }
      }),

      prisma.subscription.count({
        where: { status: "PENDING_AUTHORIZATION" }
      }),

      prisma.subscription.count({
        where: { status: "EXPIRED" }
      }),

      prisma.subscription.findMany({
        take: 100,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          status: true,
          currency: true,
          agreedPrice: true,
          billingCycle: true,
          trialEndsAt: true,
          periodEndsAt: true,
          autoRenew: true,
          store: {
            select: { name: true, country: true }
          },
          plan: {
            select: { name: true }
          }
        }
      }),

      prisma.subscriptionPayment.findMany({
        take: 100,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          invoiceNumber: true,
          totalAmount: true,
          currency: true,
          status: true,
          paidAt: true,
          subscription: {
            select: {
              store: {
                select: { name: true }
              }
            }
          }
        }
      })
    ]);

    res.json({
      success: true,
      data: {
        total,
        active,
        trial,
        pending,
        expired,
        subscriptions,
        payments
      }
    });

  } catch (error) {
    next(error);
  }
});


const countryTaxAdminSchema = z.object({
  taxName: z.string().trim().min(2).max(50),

  subscriptionTaxRate: z.string()
    .regex(/^\d{1,3}(\.\d{1,3})?$/)
    .refine(value => Number(value) <= 100),

  taxRegistrationNumber: z.string().trim().max(100),

  taxInclusive: z.boolean(),

  expectedUpdatedAt: z.string().datetime()
}).strict();

router.get("/tax-management", async (_req, res, next) => {
  try {
    const countries = await prisma.platformCountry.findMany({
      orderBy: { name: "asc" },
      select: {
        id: true,
        code: true,
        name: true,
        currency: true,
        isEnabled: true,
        registrationEnabled: true,
        taxSetting: true
      }
    });

    res.json({
      success: true,
      data: countries
    });

  } catch (error) {
    next(error);
  }
});

router.patch("/tax-management/:countryId",
  async (req: PlatformAuthenticatedRequest, res, next) => {
    try {
      const adminId = req.platformAuth?.adminId;
      const countryId = String(req.params.countryId);
      const parsed = countryTaxAdminSchema.safeParse(req.body);

      if (!adminId) {
        res.status(401).json({
          success: false,
          message: "Authentication required"
        });
        return;
      }

      if (!parsed.success) {
        res.status(400).json({
          success: false,
          message: "Invalid tax settings"
        });
        return;
      }

      const input = parsed.data;

      const result = await prisma.$transaction(async tx => {

        const country = await tx.platformCountry.findUnique({
          where: { id: countryId },
          include: { taxSetting: true }
        });

        if (!country || !country.taxSetting) {
          throw new Error("TAX_NOT_FOUND");
        }

        if (
          country.taxSetting.updatedAt.toISOString() !==
          input.expectedUpdatedAt
        ) {
          throw new Error("SETTINGS_CHANGED");
        }

        const updated = await tx.countryTaxSetting.update({
          where: { countryId },
          data: {
            taxName: input.taxName,
            subscriptionTaxRate: input.subscriptionTaxRate,
            taxRegistrationNumber:
              input.taxRegistrationNumber || null,
            taxInclusive: input.taxInclusive,

            // Draft only until tax compliance is reviewed.
            isConfigured: false
          }
        });

        await tx.subscriptionPlanPrice.updateMany({
          where: { countryId },
          data: {
            taxInclusive: input.taxInclusive
          }
        });

        await tx.platformAuditLog.create({
          data: {
            adminId,
            action: "COUNTRY_TAX_DRAFT_UPDATED",
            entityType: "CountryTaxSetting",
            entityId: updated.id,
            metadata: {
              country: country.code,
              previousTaxName: country.taxSetting.taxName,
              previousTaxRate:
                country.taxSetting.subscriptionTaxRate.toString(),
              newTaxName: updated.taxName,
              newTaxRate:
                updated.subscriptionTaxRate.toString(),
              previousTaxInclusive:
                country.taxSetting.taxInclusive,
              newTaxInclusive: updated.taxInclusive,
              configured: false
            }
          }
        });

        return updated;

      }, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable
      });

      res.json({
        success: true,
        message: "Tax draft saved. Compliance review pending.",
        data: result
      });

    } catch (error) {

      if (error instanceof Error) {
        if (error.message === "TAX_NOT_FOUND") {
          res.status(404).json({
            success: false,
            message: "Country tax settings not found"
          });
          return;
        }

        if (error.message === "SETTINGS_CHANGED") {
          res.status(409).json({
            success: false,
            message: "Settings changed. Refresh and retry."
          });
          return;
        }
      }

      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2034"
      ) {
        res.status(409).json({
          success: false,
          message: "Concurrent update. Refresh and retry."
        });
        return;
      }

      next(error);
    }
  }
);

const trialPolicySchema = z.object({
  trialDays: z.literal(14),
  graceDays: z.number().int().min(0).max(30),
  expectedUpdatedAt: z.string().datetime()
}).strict();

router.get("/trial-policies", async (_req, res, next) => {
  try {
    const plans = await prisma.subscriptionPlan.findMany({
      orderBy: { sortOrder: "asc" },
      select: {
        id: true,
        code: true,
        name: true,
        trialDays: true,
        graceDays: true,
        isActive: true,
        updatedAt: true
      }
    });

    res.json({
      success: true,
      data: plans
    });

  } catch (error) {
    next(error);
  }
});

router.patch("/trial-policies/:id",
  async (req: PlatformAuthenticatedRequest, res, next) => {
    try {
      const adminId = req.platformAuth?.adminId;
      const id = String(req.params.id);
      const parsed = trialPolicySchema.safeParse(req.body);

      if (!adminId) {
        res.status(401).json({
          success: false,
          message: "Authentication required"
        });
        return;
      }

      if (!parsed.success) {
        res.status(400).json({
          success: false,
          message: "Invalid trial policy"
        });
        return;
      }

      const input = parsed.data;

      const result = await prisma.$transaction(async tx => {

        const previous = await tx.subscriptionPlan.findUnique({
          where: { id }
        });

        if (!previous) {
          throw new Error("PLAN_NOT_FOUND");
        }

        if (
          previous.updatedAt.toISOString() !==
          input.expectedUpdatedAt
        ) {
          throw new Error("POLICY_CHANGED");
        }

        const updated = await tx.subscriptionPlan.update({
          where: { id },
          data: {
            trialDays: input.trialDays,
            graceDays: input.graceDays
          },
          select: {
            id: true,
            name: true,
            trialDays: true,
            graceDays: true,
            updatedAt: true
          }
        });

        await tx.platformAuditLog.create({
          data: {
            adminId,
            action: "TRIAL_POLICY_UPDATED",
            entityType: "SubscriptionPlan",
            entityId: id,
            metadata: {
              plan: previous.code,
              previousTrialDays: previous.trialDays,
              previousGraceDays: previous.graceDays,
              newTrialDays: updated.trialDays,
              newGraceDays: updated.graceDays
            }
          }
        });

        return updated;

      }, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable
      });

      res.json({
        success: true,
        data: result
      });

    } catch (error) {

      if (error instanceof Error) {
        if (error.message === "PLAN_NOT_FOUND") {
          res.status(404).json({
            success: false,
            message: "Plan not found"
          });
          return;
        }

        if (error.message === "POLICY_CHANGED") {
          res.status(409).json({
            success: false,
            message: "Policy changed. Refresh and retry."
          });
          return;
        }
      }

      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2034"
      ) {
        res.status(409).json({
          success: false,
          message: "Concurrent update. Refresh and retry."
        });
        return;
      }

      next(error);
    }
  }
);

router.get("/renewal-monitor", async (_req, res, next) => {
  try {
    const now = new Date();

    const upcoming = new Date(
      now.getTime() + 7 * 24 * 60 * 60 * 1000
    );

    const [
      trialEnding,
      renewalDue,
      graceEnding,
      authorizationPending,
      mandates
    ] = await prisma.$transaction([

      prisma.subscription.count({
        where: {
          status: "TRIAL",
          trialEndsAt: {
            gte: now,
            lte: upcoming
          }
        }
      }),

      prisma.subscription.count({
        where: {
          status: "ACTIVE",
          periodEndsAt: {
            gte: now,
            lte: upcoming
          }
        }
      }),

      prisma.subscription.count({
        where: {
          status: "GRACE_PERIOD",
          graceEndsAt: {
            gte: now,
            lte: upcoming
          }
        }
      }),

      prisma.subscription.count({
        where: {
          status: "PENDING_AUTHORIZATION"
        }
      }),

      prisma.subscriptionMandate.groupBy({
        by: ["status", "gatewayMode"],
        _count: {
          _all: true
        }
      })
    ]);

    res.json({
      success: true,
      data: {
        monitoringWindowDays: 7,
        trialEnding,
        renewalDue,
        graceEnding,
        authorizationPending,
        mandates,
        automaticPaymentsEnabled: false,
        automatedRemindersEnabled: false
      }
    });

  } catch (error) {
    next(error);
  }
});

export default router;
