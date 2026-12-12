import { validateTimezone } from "../lib/timezone.js";

import bcrypt from "bcryptjs";
import {
  randomBytes,
  randomInt,
  createHmac,
  timingSafeEqual,
} from "node:crypto";
import jwt from "jsonwebtoken";
import { Prisma } from "../generated/prisma/index.js";
import { prisma } from "../lib/prisma.js";

import type {
  RegisterInput,
  LoginInput,
  ForgotPasswordInput,
  ResetPasswordInput,
} from "../validators/auth.validator.js";

import { sendPasswordResetEmail } from "./email.service.js";

const OTP_EXPIRY_MINUTES = 10;
const MAX_OTP_ATTEMPTS = 5;

function hashOtp(otp: string): string {
  const secret = process.env.OTP_HASH_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error("OTP_HASH_SECRET_NOT_CONFIGURED");
  }

  return createHmac("sha256", secret).update(otp).digest("hex");
}

function otpMatches(otp: string, storedHash: string): boolean {
  const suppliedHash = Buffer.from(hashOtp(otp), "hex");
  const expectedHash = Buffer.from(storedHash, "hex");

  return (
    suppliedHash.length === expectedHash.length &&
    timingSafeEqual(suppliedHash, expectedHash)
  );
}

// REGISTER SHOP AND OWNER
export async function registerStore(input: RegisterInput) {
  const email = input.email.toLowerCase();
  const passwordHash = await bcrypt.hash(input.password, 12);

  const baseSlug =
    input.storeName
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 50) || "store";

  try {
    return await prisma.$transaction(async (tx) => {
      const launchControl =
        await tx.platformLaunchControl.findUnique({
          where: { id: "GLOBAL" }
        });

      if (
        !launchControl?.registrationOpen ||
        !launchControl.launchEnabled ||
        launchControl.maintenanceMode
      ) {
        throw new Error("GLOBAL_REGISTRATION_DISABLED");
      }

      const country = await tx.platformCountry.findUnique({
        where: { code: input.countryCode }
      });

      if (
        !country ||
        !country.isEnabled ||
        !country.registrationEnabled
      ) {
        throw new Error("COUNTRY_REGISTRATION_DISABLED");
      }
      const city = await tx.platformCity.findFirst({
        where: {
          id: input.cityId,
          stateId: input.stateId,
          accessBlocked: false,
          state: {
            countryId: country.id,
            accessBlocked: false
          }
        }
      });

      if (!city) {
        throw new Error("COUNTRY_REGISTRATION_DISABLED");
      }

      const businessType = await tx.businessType.findFirst({
          where: {
            code: input.businessTypeCode,
            isActive: true,
            registrationEnabled: true,
          },
          select: {
            id: true,
            code: true,
            name: true,
          },
        });

        if (!businessType) {
            throw new Error("BUSINESS_TYPE_UNAVAILABLE");
         }
      const price = await tx.subscriptionPlanPrice.findFirst({
        where: {
          countryId: country.id,
          currency: country.currency,
          isActive: true,
          plan: {
            code: input.planCode,
            isActive: true,
            isPublic: true
          }
        },
        include: {
          plan: true
        }
      });

      if (!price) {
        throw new Error("SUBSCRIPTION_PLAN_UNAVAILABLE");
      }

      if (
        country.code === "IN" &&
        input.phone &&
        !/^[0-9]{10}$/.test(input.phone)
      ) {
        throw new Error("INVALID_COUNTRY_PHONE");
      }

      const agreedPrice =
        input.billingCycle === "MONTHLY"
          ? price.monthlyPrice
          : price.yearlyPrice;

      const existingOwner = await tx.user.findFirst({
        where: {
          email,
          role: "OWNER",
        },
        select: { id: true },
      });

      if (existingOwner) {
        throw new Error("EMAIL_ALREADY_REGISTERED");
      }

      let slug = baseSlug;
      let attempt = 0;

      while (
        await tx.store.findUnique({
          where: { slug },
          select: { id: true },
        })
      ) {
        attempt += 1;

        if (attempt >= 5) {
          throw new Error("STORE_SLUG_GENERATION_FAILED");
        }

        slug = `${baseSlug}-${randomBytes(3).toString("hex")}`;
      }

      const store = await tx.store.create({
        data: {
          name: input.storeName,
          launchCityId: city.id,
          businessTypeId: businessType.id,
          country: country.name,
          currency: country.currency,
          slug,
          ...(input.phone ? { phone: input.phone } : {}),
          users: {
            create: {
              name: input.ownerName,
              email,
              passwordHash,
              role: "OWNER",
            },
          },
          settings: {
            create: {
              timezone: validateTimezone(country.timezone)
            },
          },
          subscription: {
            create: {
              planId: price.plan.id,
              billingCountryId: country.id,
              status: "PENDING_AUTHORIZATION",
              billingCycle: input.billingCycle,
              currency: country.currency,
              agreedPrice,
              shopLimit: price.plan.includedShops,
              userLimit: price.plan.includedUsers,
              featureSnapshot:
                price.plan.features as Prisma.InputJsonValue,
              autoRenew: false
            }
          },
        },
        select: {
          id: true,
          name: true,
          slug: true,
          currency: true,
          country: true,
          users: {
            select: {
              id: true,
              name: true,
              email: true,
              role: true,
            },
          },
          settings: {
            select: {
              id: true,
            },
          },
        },
      });

      return {
        store: {
          id: store.id,
          name: store.name,
          slug: store.slug,
          currency: store.currency,
          country: store.country,
          businessType,
        },
        owner: store.users[0],
      };
    });
  } catch (error) {
    if (error instanceof Error) {
      if (
        error.message === "EMAIL_ALREADY_REGISTERED" ||
        error.message === "STORE_SLUG_GENERATION_FAILED"
      ) {
        throw error;
      }
    }

    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw new Error("EMAIL_OR_STORE_ALREADY_EXISTS");
    }

    throw error;
  }
}

// LOGIN
export async function loginUser(input: LoginInput) {
  const email = input.email.toLowerCase();
  const storeSlug = input.storeSlug.toLowerCase();

  const user = await prisma.user.findFirst({
    where: {
      email,
      isActive: true,
      store: {
        slug: storeSlug,
        status: "ACTIVE",
      },
    },
    select: {
      id: true,
      storeId: true,
      name: true,
      email: true,
      passwordHash: true,
      role: true,
      store: {
        select: {
          id: true,
          name: true,
          slug: true,
          currency: true,
          country: true,
          businessType: {
            select: {
              id: true,
              code: true,
              name: true,
            },
          },
        },
      },
    },
  });

  if (!user) {
    throw new Error("INVALID_CREDENTIALS");
  }

  const passwordMatches = await bcrypt.compare(
    input.password,
    user.passwordHash
  );

  if (!passwordMatches) {
    throw new Error("INVALID_CREDENTIALS");
  }

  const secret = process.env.JWT_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error("JWT_SECRET_NOT_CONFIGURED");
  }

  const accessToken = jwt.sign(
    {
      userId: user.id,
      storeId: user.storeId,
      role: user.role,
    },
    secret,
    {
      algorithm: "HS256",
      expiresIn: "15m",
      issuer: "smart-dukaan-api",
      audience: "smart-dukaan-app",
    }
  );

  return {
    accessToken,
    tokenType: "Bearer",
    expiresIn: 900,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
    },
    store: user.store,
  };
}

// REQUEST PASSWORD RESET OTP
export async function requestPasswordReset(
  input: ForgotPasswordInput
): Promise<void> {
  const user = await prisma.user.findFirst({
    where: {
      email: input.email,
      isActive: true,
      store: {
        slug: input.storeSlug,
        status: "ACTIVE",
      },
    },
    select: {
      id: true,
      email: true,
    },
  });

  // Do not reveal whether an account exists.
  if (!user) {
    return;
  }

  const otp = randomInt(100000, 1000000).toString();
  const otpHash = hashOtp(otp);

  const expiresAt = new Date(
    Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000
  );

  await prisma.$transaction(async (tx) => {
    await tx.passwordResetOtp.updateMany({
      where: {
        userId: user.id,
        usedAt: null,
      },
      data: {
        usedAt: new Date(),
      },
    });

    await tx.passwordResetOtp.create({
      data: {
        userId: user.id,
        otpHash,
        expiresAt,
      },
    });
  });

  try {
    await sendPasswordResetEmail(user.email, otp);
  } catch (error) {
    await prisma.passwordResetOtp.updateMany({
      where: {
        userId: user.id,
        otpHash,
        usedAt: null,
      },
      data: {
        usedAt: new Date(),
      },
    });

    console.error("Password reset email could not be sent:", error);
    throw new Error("PASSWORD_RESET_EMAIL_FAILED");
  }
}

// VERIFY OTP AND RESET PASSWORD
export async function resetPassword(
  input: ResetPasswordInput
): Promise<void> {
  const user = await prisma.user.findFirst({
    where: {
      email: input.email,
      isActive: true,
      store: {
        slug: input.storeSlug,
        status: "ACTIVE",
      },
    },
    select: {
      id: true,
    },
  });

  if (!user) {
    throw new Error("INVALID_OR_EXPIRED_OTP");
  }

  const otpRecord = await prisma.passwordResetOtp.findFirst({
    where: {
      userId: user.id,
      usedAt: null,
      expiresAt: {
        gt: new Date(),
      },
    },
    orderBy: {
      createdAt: "desc",
    },
  });

  if (!otpRecord) {
    throw new Error("INVALID_OR_EXPIRED_OTP");
  }

  if (otpRecord.attempts >= MAX_OTP_ATTEMPTS) {
    throw new Error("OTP_ATTEMPTS_EXCEEDED");
  }

  const matches = otpMatches(input.otp, otpRecord.otpHash);

  if (!matches) {
    const attemptUpdate = await prisma.passwordResetOtp.updateMany({
      where: {
        id: otpRecord.id,
        attempts: otpRecord.attempts,
        usedAt: null,
        expiresAt: {
          gt: new Date(),
        },
      },
      data: {
        attempts: {
          increment: 1,
        },
      },
    });

    if (attemptUpdate.count === 0) {
      throw new Error("INVALID_OR_EXPIRED_OTP");
    }

    if (otpRecord.attempts + 1 >= MAX_OTP_ATTEMPTS) {
      throw new Error("OTP_ATTEMPTS_EXCEEDED");
    }

    throw new Error("INVALID_OR_EXPIRED_OTP");
  }

  const passwordHash = await bcrypt.hash(input.newPassword, 12);

  await prisma.$transaction(async (tx) => {
    const consumed = await tx.passwordResetOtp.updateMany({
      where: {
        id: otpRecord.id,
        attempts: otpRecord.attempts,
        usedAt: null,
        expiresAt: {
          gt: new Date(),
        },
      },
      data: {
        usedAt: new Date(),
      },
    });

    if (consumed.count !== 1) {
      throw new Error("INVALID_OR_EXPIRED_OTP");
    }

    await tx.user.update({
      where: {
        id: user.id,
      },
      data: {
        passwordHash,
      },
    });

    await tx.refreshSession.updateMany({
      where: {
        userId: user.id,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });

// Invalidate any other outstanding OTPs for this user.
    await tx.passwordResetOtp.updateMany({
      where: {
        userId: user.id,
        usedAt: null,
      },
      data: {
        usedAt: new Date(),
      },
    });
  });
}
