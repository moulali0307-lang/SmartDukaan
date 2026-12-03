
import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";
import jwt from "jsonwebtoken";
import { Prisma } from "../generated/prisma/index.js";
import { prisma } from "../lib/prisma.js";
import type {
  RegisterInput,
  LoginInput,
} from "../validators/auth.validator.js";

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
            create: {},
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
