import { randomBytes, createHash } from "node:crypto";
import { prisma } from "../lib/prisma.js";

const SESSION_DURATION_MS = 7 * 24 * 60 * 60 * 1000;

function generateToken(): string {
  return randomBytes(32).toString("hex");
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function isValidToken(token: string): boolean {
  return /^[a-f0-9]{64}$/.test(token);
}

export async function createRefreshSession(userId: string) {
  const token = generateToken();

  const expiresAt = new Date(
    Date.now() + SESSION_DURATION_MS
  );

  await prisma.refreshSession.create({
    data: {
      userId,
      tokenHash: hashToken(token),
      expiresAt,
    },
  });

  return { token, expiresAt };
}

export async function rotateRefreshSession(token: string) {
  if (!isValidToken(token)) {
    return null;
  }

  const now = new Date();
  const nextToken = generateToken();

  return prisma.$transaction(async (tx) => {
    const session = await tx.refreshSession.findUnique({
      where: {
        tokenHash: hashToken(token),
      },
      include: {
        user: {
          select: {
            id: true,
            storeId: true,
            role: true,
            isActive: true,
            store: {
              select: {
                status: true,
              },
            },
          },
        },
      },
    });

    if (
      !session ||
      session.revokedAt ||
      session.expiresAt <= now ||
      !session.user.isActive ||
      session.user.store.status !== "ACTIVE"
    ) {
      return null;
    }

    const updated = await tx.refreshSession.updateMany({
      where: {
        id: session.id,
        tokenHash: hashToken(token),
        revokedAt: null,
        expiresAt: { gt: now },
      },
      data: {
        tokenHash: hashToken(nextToken),
      },
    });

    if (updated.count !== 1) {
      return null;
    }

    return {
      token: nextToken,
      expiresAt: session.expiresAt,
      userId: session.user.id,
      storeId: session.user.storeId,
      role: session.user.role,
    };
  });
}

export async function revokeRefreshSession(token: string) {
  if (!isValidToken(token)) {
    return;
  }

  await prisma.refreshSession.updateMany({
    where: {
      tokenHash: hashToken(token),
      revokedAt: null,
    },
    data: {
      revokedAt: new Date(),
    },
  });
}

export async function revokeAllRefreshSessions(
  userId: string
) {
  await prisma.refreshSession.updateMany({
    where: {
      userId,
      revokedAt: null,
    },
    data: {
      revokedAt: new Date(),
    },
  });
}