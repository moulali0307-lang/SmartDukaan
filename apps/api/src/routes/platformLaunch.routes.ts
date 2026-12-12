import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { Prisma } from "../generated/prisma/index.js";

import {
  authenticatePlatform,
  requireSuperAdmin,
  type PlatformAuthenticatedRequest
} from "../middleware/platformAuth.middleware.js";

const router = Router();

router.use(authenticatePlatform, requireSuperAdmin);

router.use((_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});

class LaunchError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
  }
}

const idSchema = z.string().trim().min(1).max(100);
const reasonSchema = z.string().trim().min(3).max(300);

const globalSchema = z.object({
  launchEnabled: z.boolean(),
  registrationOpen: z.boolean(),
  maintenanceMode: z.boolean(),
  reason: reasonSchema
}).strict();

const approvalSchema = z.object({
  approved: z.boolean(),
  reason: reasonSchema
}).strict();

const locationSchema = z.object({
  parentId: idSchema,
  code: z.string().trim().toUpperCase()
    .regex(/^[A-Z0-9_-]{2,50}$/),
  name: z.string().trim().min(2).max(100)
}).strict();

const assignmentSchema = z.object({
  cityId: idSchema,
  reason: reasonSchema
}).strict();

const shopSchema = z.object({
  storeIds: z.array(idSchema).min(1).max(10)
    .refine(ids => new Set(ids).size === ids.length),
  status: z.enum([
    "PENDING",
    "APPROVED",
    "REJECTED",
    "SUSPENDED"
  ]),
  reason: reasonSchema
}).strict();

function adminId(req: PlatformAuthenticatedRequest) {
  if (!req.platformAuth ||
      req.platformAuth.role !== "SUPER_ADMIN") {
    throw new LaunchError(403, "Super Admin required.");
  }

  return req.platformAuth.adminId;
}

async function audit(
  tx: Prisma.TransactionClient,
  actor: string,
  action: string,
  entityType: string,
  entityId: string,
  metadata: Prisma.InputJsonValue
) {
  await tx.platformAuditLog.create({
    data: {
      adminId: actor,
      action,
      entityType,
      entityId,
      metadata
    }
  });
}

const transactionOptions = {
  isolationLevel:
    Prisma.TransactionIsolationLevel.Serializable
};

// GLOBAL CONTROL AND APPROVAL OVERVIEW

router.get("/", async (_req, res, next) => {
  try {
    const [control, countries, counts] =
      await prisma.$transaction([
        prisma.platformLaunchControl.findUnique({
          where: { id: "GLOBAL" }
        }),

        prisma.platformCountry.findMany({
          orderBy: { name: "asc" },
          select: {
            id: true,
            code: true,
            name: true,
            currency: true,
            isEnabled: true,
            registrationEnabled: true
          }
        }),

        prisma.store.groupBy({
          by: ["launchApprovalStatus"],
          _count: { _all: true }
        })
      ]);

    res.json({
      success: true,
      data: {
        control: control ?? {
          id: "GLOBAL",
          launchEnabled: false,
          registrationOpen: false,
          maintenanceMode: false
        },
        countries,
        counts
      }
    });

  } catch (error) {
    next(error);
  }
});

// GLOBAL MASTER SWITCH

router.patch("/global",
  async (req: PlatformAuthenticatedRequest, res, next) => {
    try {
      const actor = adminId(req);
      const input = globalSchema.parse(req.body);

      const data = {
        launchEnabled: input.launchEnabled,
        registrationOpen: input.registrationOpen,
        maintenanceMode: input.maintenanceMode,
        updatedByAdminId: actor
      };

      const result = await prisma.$transaction(async tx => {
        const previous =
          await tx.platformLaunchControl.findUnique({
            where: { id: "GLOBAL" }
          });

        const updated =
          await tx.platformLaunchControl.upsert({
            where: { id: "GLOBAL" },
            create: { id: "GLOBAL", ...data },
            update: data
          });

        await audit(
          tx, actor, "GLOBAL_LAUNCH_UPDATED",
          "PlatformLaunchControl", "GLOBAL",
          {
            previous: {
              launchEnabled: previous?.launchEnabled ?? false,
              registrationOpen: previous?.registrationOpen ?? false,
              maintenanceMode: previous?.maintenanceMode ?? false
            },
            current: data,
            reason: input.reason
          }
        );

        return updated;
      }, transactionOptions);

      res.json({ success: true, data: result });

    } catch (error) {
      next(error);
    }
  }
);

// COUNTRY APPROVAL

router.patch("/countries/:id",
  async (req: PlatformAuthenticatedRequest, res, next) => {
    try {
      const actor = adminId(req);
      const id = idSchema.parse(req.params.id);
      const input = approvalSchema.parse(req.body);

      const result = await prisma.$transaction(async tx => {
        const previous = await tx.platformCountry.findUnique({
          where: { id }
        });

        if (!previous) {
          throw new LaunchError(404, "Country not found.");
        }

        if (input.approved && !previous.isEnabled) {
          throw new LaunchError(
            409, "Enable the country configuration first."
          );
        }

        const updated = await tx.platformCountry.update({
          where: { id },
          data: { launchApproved: input.approved }
        });

        await audit(
          tx, actor, "COUNTRY_LAUNCH_UPDATED",
          "PlatformCountry", id,
          {
            previous: previous.launchApproved,
            approved: input.approved,
            reason: input.reason
          }
        );

        return updated;
      }, transactionOptions);

      res.json({ success: true, data: result });

    } catch (error) {
      next(error);
    }
  }
);

// CREATE STATE - DEFAULT HOLD

router.post("/states",
  async (req: PlatformAuthenticatedRequest, res, next) => {
    try {
      const actor = adminId(req);
      const input = locationSchema.parse(req.body);

      const result = await prisma.$transaction(async tx => {
        const country = await tx.platformCountry.findUnique({
          where: { id: input.parentId }
        });

        if (!country) {
          throw new LaunchError(404, "Country not found.");
        }

        const state = await tx.platformState.create({
          data: {
            countryId: country.id,
            code: input.code,
            name: input.name,
            launchApproved: false
          }
        });

        await audit(
          tx, actor, "LAUNCH_STATE_CREATED",
          "PlatformState", state.id,
          { name: state.name, countryId: country.id }
        );

        return state;
      }, transactionOptions);

      res.status(201).json({ success: true, data: result });

    } catch (error) {
      next(error);
    }
  }
);

// CREATE CITY - DEFAULT HOLD

router.post("/cities",
  async (req: PlatformAuthenticatedRequest, res, next) => {
    try {
      const actor = adminId(req);
      const input = locationSchema.parse(req.body);

      const result = await prisma.$transaction(async tx => {
        const state = await tx.platformState.findUnique({
          where: { id: input.parentId }
        });

        if (!state) {
          throw new LaunchError(404, "State not found.");
        }

        const city = await tx.platformCity.create({
          data: {
            stateId: state.id,
            code: input.code,
            name: input.name,
            launchApproved: false
          }
        });

        await audit(
          tx, actor, "LAUNCH_CITY_CREATED",
          "PlatformCity", city.id,
          { name: city.name, stateId: state.id }
        );

        return city;
      }, transactionOptions);

      res.status(201).json({ success: true, data: result });

    } catch (error) {
      next(error);
    }
  }
);

// STATE APPROVAL

router.patch("/states/:id",
  async (req: PlatformAuthenticatedRequest, res, next) => {
    try {
      const actor = adminId(req);
      const id = idSchema.parse(req.params.id);
      const input = approvalSchema.parse(req.body);

      const result = await prisma.$transaction(async tx => {
        const previous = await tx.platformState.findUnique({
          where: { id },
          include: { country: true }
        });

        if (!previous) {
          throw new LaunchError(404, "State not found.");
        }

        if (input.approved && !previous.country.isEnabled) {
          throw new LaunchError(409, "Enable country configuration first.");
        }

        const updated = await tx.platformState.update({
          where: { id },
          data: { launchApproved: input.approved }
        });

        await audit(
          tx, actor, "STATE_LAUNCH_UPDATED",
          "PlatformState", id,
          {
            previous: previous.launchApproved,
            approved: input.approved,
            reason: input.reason
          }
        );

        return updated;
      }, transactionOptions);

      res.json({ success: true, data: result });

    } catch (error) {
      next(error);
    }
  }
);

// CITY APPROVAL

router.patch("/cities/:id",
  async (req: PlatformAuthenticatedRequest, res, next) => {
    try {
      const actor = adminId(req);
      const id = idSchema.parse(req.params.id);
      const input = approvalSchema.parse(req.body);

      const result = await prisma.$transaction(async tx => {
        const previous = await tx.platformCity.findUnique({
          where: { id },
          include: {
            state: { include: { country: true } }
          }
        });

        if (!previous) {
          throw new LaunchError(404, "City not found.");
        }

        if (input.approved && !previous.state.country.isEnabled) {
          throw new LaunchError(
            409, "Enable country configuration first."
          );
        }

        const updated = await tx.platformCity.update({
          where: { id },
          data: { launchApproved: input.approved }
        });

        await audit(
          tx, actor, "CITY_LAUNCH_UPDATED",
          "PlatformCity", id,
          {
            previous: previous.launchApproved,
            approved: input.approved,
            reason: input.reason
          }
        );

        return updated;
      }, transactionOptions);

      res.json({ success: true, data: result });

    } catch (error) {
      next(error);
    }
  }
);

// SEARCH SHOPS WITH PAGINATION

router.get("/stores", async (req, res, next) => {
  try {
    const input = z.object({
      page: z.coerce.number().int().min(1).max(100000).default(1),
      q: z.string().trim().max(100).default(""),
      status: z.enum([
        "PENDING", "APPROVED", "REJECTED", "SUSPENDED"
      ]).optional()
    }).parse(req.query);

    const where: Prisma.StoreWhereInput = {
      ...(input.status
        ? { launchApprovalStatus: input.status }
        : {}),
      ...(input.q ? {
        OR: [
          { name: { contains: input.q, mode: "insensitive" } },
          { slug: { contains: input.q, mode: "insensitive" } }
        ]
      } : {})
    };

    const [total, stores] = await prisma.$transaction([
      prisma.store.count({ where }),
      prisma.store.findMany({
        where,
        skip: (input.page - 1) * 25,
        take: 25,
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
          launchApprovalStatus: true,
          launchApprovedAt: true,
          launchApprovalNote: true,
          launchCity: {
            include: {
              state: { include: { country: true } }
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
        page: input.page,
        totalPages: Math.max(1, Math.ceil(total / 25))
      }
    });

  } catch (error) {
    next(error);
  }
});

// ASSIGN VERIFIED SHOP LOCATION

router.patch("/stores/:id/location",
  async (req: PlatformAuthenticatedRequest, res, next) => {
    try {
      const actor = adminId(req);
      const id = idSchema.parse(req.params.id);
      const input = assignmentSchema.parse(req.body);

      const result = await prisma.$transaction(async tx => {
        const store = await tx.store.findUnique({
          where: { id }
        });

        const city = await tx.platformCity.findUnique({
          where: { id: input.cityId },
          include: {
            state: { include: { country: true } }
          }
        });

        if (!store || !city) {
          throw new LaunchError(404, "Shop or city not found.");
        }

        if (store.country !== city.state.country.name ||
            store.currency !== city.state.country.currency) {
          throw new LaunchError(
            409, "Shop country or currency does not match."
          );
        }

        const updated = await tx.store.update({
          where: { id },
          data: {
            launchCityId: city.id
          }
        });

        await audit(
          tx, actor, "STORE_LOCATION_ASSIGNED",
          "Store", id,
          {
            previousCityId: store.launchCityId,
            previousStatus: store.launchApprovalStatus,
            cityId: city.id,
            reason: input.reason
          }
        );

        return updated;
      }, transactionOptions);

      res.json({ success: true, data: result });

    } catch (error) {
      next(error);
    }
  }
);

// INDIVIDUAL AND BULK SHOP APPROVAL

router.patch("/stores/approval",
  async (req: PlatformAuthenticatedRequest, res, next) => {
    try {
      const actor = adminId(req);
      const input = shopSchema.parse(req.body);

      const result = await prisma.$transaction(async tx => {
        const stores = await tx.store.findMany({
          where: { id: { in: input.storeIds } },
          include: {
            launchCity: {
              include: {
                state: { include: { country: true } }
              }
            }
          }
        });

        if (stores.length !== input.storeIds.length) {
          throw new LaunchError(404, "One or more shops not found.");
        }

        if (input.status === "APPROVED") {
          for (const store of stores) {

            if (store.status !== "ACTIVE") {
              throw new LaunchError(
                409,
                `Restore shop account status first: ${store.name}`
              );
            }

            const country = await tx.platformCountry.findFirst({
              where: {
                name: store.country,
                currency: store.currency,
                isEnabled: true
              }
            });

            if (!country) {
              throw new LaunchError(
                409,
                `Country configuration unavailable: ${store.name}`
              );
            }
          }
        }

        if (input.status === "PENDING") {
          for (const store of stores) {
            if (
              store.launchApprovalStatus === "SUSPENDED" ||
              store.launchApprovalStatus === "REJECTED"
            ) {
              throw new LaunchError(
                409,
                "Use explicit shop restoration."
              );
            }
          }
        }

        const now = new Date();

        for (const store of stores) {
          await tx.store.update({
            where: { id: store.id },
            data: {
              launchApprovalStatus: input.status,
              launchApprovedAt:
                input.status === "APPROVED" ? now : null,
              launchApprovedById:
                input.status === "APPROVED" ? actor : null,
              launchApprovalNote: input.reason
            }
          });

          await audit(
            tx, actor, "STORE_LAUNCH_APPROVAL_UPDATED",
            "Store", store.id,
            {
              previous: store.launchApprovalStatus,
              current: input.status,
              reason: input.reason
            }
          );
        }

        return {
          updatedCount: stores.length,
          storeIds: input.storeIds,
          status: input.status
        };
      }, transactionOptions);

      res.json({ success: true, data: result });

    } catch (error) {
      next(error);
    }
  }
);

const regionalAccessSchema = z.object({
  blocked: z.boolean(),
  reason: reasonSchema
}).strict();

router.patch(
  "/states/:id/access",
  async (req: PlatformAuthenticatedRequest, res, next) => {
    try {
      const actor = adminId(req);
      const id = idSchema.parse(req.params.id);
      const input = regionalAccessSchema.parse(req.body);

      const result = await prisma.$transaction(async tx => {
        const previous = await tx.platformState.findUnique({
          where: { id }
        });

        if (!previous) {
          throw new LaunchError(404, "State not found.");
        }

        const updated = await tx.platformState.update({
          where: { id },
          data: { accessBlocked: input.blocked }
        });

        await audit(
          tx, actor, "STATE_ACCESS_UPDATED",
          "PlatformState", id,
          {
            previous: previous.accessBlocked,
            blocked: input.blocked,
            reason: input.reason
          }
        );

        return updated;
      }, transactionOptions);

      res.json({ success: true, data: result });

    } catch (error) {
      next(error);
    }
  }
);

router.patch(
  "/cities/:id/access",
  async (req: PlatformAuthenticatedRequest, res, next) => {
    try {
      const actor = adminId(req);
      const id = idSchema.parse(req.params.id);
      const input = regionalAccessSchema.parse(req.body);

      const result = await prisma.$transaction(async tx => {
        const previous = await tx.platformCity.findUnique({
          where: { id }
        });

        if (!previous) {
          throw new LaunchError(404, "City not found.");
        }

        const updated = await tx.platformCity.update({
          where: { id },
          data: { accessBlocked: input.blocked }
        });

        await audit(
          tx, actor, "CITY_ACCESS_UPDATED",
          "PlatformCity", id,
          {
            previous: previous.accessBlocked,
            blocked: input.blocked,
            reason: input.reason
          }
        );

        return updated;
      }, transactionOptions);

      res.json({ success: true, data: result });

    } catch (error) {
      next(error);
    }
  }
);


// LOAD REGIONS ON DEMAND

router.get("/countries/:id/states", async (req, res, next) => {
  try {
    const id = idSchema.parse(req.params.id);

    const states = await prisma.platformState.findMany({
      where: { countryId: id },
      select: {
        id: true,
        name: true,
        accessBlocked: true
      },
      orderBy: { name: "asc" }
    });

    res.json({ success: true, data: states });
  } catch (error) {
    next(error);
  }
});

router.get("/states/:id/cities", async (req, res, next) => {
  try {
    const id = idSchema.parse(req.params.id);

    const input = z.object({
      page: z.coerce.number().int().min(1).max(10000).default(1),
      q: z.string().trim().max(100).default("")
    }).parse(req.query);

    const where: Prisma.PlatformCityWhereInput = {
      stateId: id,
      ...(input.q ? {
        name: {
          contains: input.q,
          mode: "insensitive"
        }
      } : {})
    };

    const [total, cities] = await prisma.$transaction([
      prisma.platformCity.count({ where }),
      prisma.platformCity.findMany({
        where,
        select: {
          id: true,
          name: true,
          accessBlocked: true
        },
        orderBy: [{ name: "asc" }, { id: "asc" }],
        skip: (input.page - 1) * 50,
        take: 50
      })
    ]);

    res.json({
      success: true,
      data: {
        cities,
        total,
        page: input.page,
        totalPages: Math.max(1, Math.ceil(total / 50))
      }
    });
  } catch (error) {
    next(error);
  }
});

// COUNTRY MASTER ACCESS AND REGISTRATION CONTROL

router.patch(
  "/countries/:id/access",
  async (req: PlatformAuthenticatedRequest, res, next) => {
    try {
      const actor = adminId(req);
      const id = idSchema.parse(req.params.id);

      const input = z.object({
        isEnabled: z.boolean(),
        registrationEnabled: z.boolean(),
        reason: reasonSchema
      }).strict().parse(req.body);

      if (!input.isEnabled && input.registrationEnabled) {
        throw new LaunchError(
          400,
          "Registration requires country access."
        );
      }

      const result = await prisma.$transaction(async tx => {
        const previous = await tx.platformCountry.findUnique({
          where: { id }
        });

        if (!previous) {
          throw new LaunchError(404, "Country not found.");
        }

        const updated = await tx.platformCountry.update({
          where: { id },
          data: {
            isEnabled: input.isEnabled,
            registrationEnabled: input.registrationEnabled
          }
        });

        await audit(
          tx,
          actor,
          "COUNTRY_ACCESS_UPDATED",
          "PlatformCountry",
          id,
          {
            previous: {
              isEnabled: previous.isEnabled,
              registrationEnabled: previous.registrationEnabled
            },
            current: {
              isEnabled: input.isEnabled,
              registrationEnabled: input.registrationEnabled
            },
            reason: input.reason
          }
        );

        return updated;
      }, transactionOptions);

      res.json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  }
);

// SAFE API ERROR RESPONSES

router.use((
  error: unknown,
  _req: PlatformAuthenticatedRequest,
  res: import("express").Response,
  next: import("express").NextFunction
) => {
  if (error instanceof LaunchError) {
    res.status(error.status).json({
      success: false,
      message: error.message
    });
    return;
  }

  if (error instanceof z.ZodError) {
    res.status(400).json({
      success: false,
      message: "Invalid launch control input."
    });
    return;
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (["P2002", "P2034"].includes(error.code)) {
      res.status(409).json({
        success: false,
        message: "Duplicate or concurrent update. Refresh and retry."
      });
      return;
    }
  }

  next(error);
});

export default router;
