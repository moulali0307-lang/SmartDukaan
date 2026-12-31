require("dotenv/config");

const bcrypt = require("bcryptjs");
const { PrismaPg } = require("@prisma/adapter-pg");
const { PrismaClient } = require("../src/generated/prisma");

function stagingTarget() {
  if (process.env.RAILWAY_ENVIRONMENT_NAME !== "staging" ||
      process.env.STAGING_ADMIN_BOOTSTRAP_ALLOWED !== "true") {
    throw new Error("RAILWAY_STAGING_BOOTSTRAP_NOT_ENABLED");
  }

  const raw = process.env.DATABASE_URL;
  const expectedDatabase = process.env.MB_STAGING_DATABASE_NAME;
  const expectedRole = process.env.MB_STAGING_DATABASE_ROLE;
  if (!raw || !expectedDatabase || !expectedRole) {
    throw new Error("STAGING_DATABASE_IDENTITY_REQUIRED");
  }

  const url = new URL(raw);
  const database = decodeURIComponent(url.pathname.slice(1));
  if (!(["postgres:", "postgresql:"].includes(url.protocol)) ||
      !url.hostname.endsWith(".railway.internal") ||
      database !== expectedDatabase ||
      url.username !== expectedRole ||
      ["manabusiness", "manabusiness_test"].includes(database) ||
      url.searchParams.get("sslmode") !== "verify-full") {
    throw new Error("STAGING_DATABASE_TARGET_REJECTED");
  }

  return { url, database, role: expectedRole };
}

async function main() {
  const target = stagingTarget();
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: target.url.toString() })
  });

  try {
    const verifyIdentity = async tx => {
      const rows = await tx.$queryRaw`
        SELECT current_database() AS database_name,
               session_user AS login_role,
               current_user AS effective_role,
               (SELECT ssl FROM pg_stat_ssl WHERE pid = pg_backend_pid()) AS tls
      `;
      const identity = rows[0];
      if (identity?.database_name !== target.database ||
          identity?.login_role !== target.role ||
          identity?.effective_role !== target.role ||
          identity?.tls !== true) {
        throw new Error("STAGING_DATABASE_IDENTITY_OR_TLS_REJECTED");
      }
    };

    await verifyIdentity(prisma);

    let input = "";
    for await (const chunk of process.stdin) input += chunk;
    const { name, email, password } = JSON.parse(input);
    const cleanName = String(name ?? "").trim();
    const cleanEmail = String(email ?? "").trim().toLowerCase();
    if (cleanName.length < 2 || cleanName.length > 100 ||
        cleanEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) ||
        typeof password !== "string" || password.length < 16 ||
        Buffer.byteLength(password, "utf8") > 72) {
      throw new Error("INVALID_STAGING_ADMIN_INPUT");
    }

    const passwordHash = await bcrypt.hash(password, 12);
    await prisma.$transaction(async tx => {
      await verifyIdentity(tx);
      if (await tx.platformAdmin.count() !== 0) {
        throw new Error("STAGING_ADMIN_ALREADY_EXISTS");
      }
      const admin = await tx.platformAdmin.create({
        data: { name: cleanName, email: cleanEmail, passwordHash,
          role: "SUPER_ADMIN", isActive: true },
        select: { id: true }
      });
      await tx.platformAuditLog.create({
        data: { adminId: admin.id, action: "STAGING_SUPER_ADMIN_BOOTSTRAP",
          entityType: "PlatformAdmin", entityId: admin.id }
      });
    }, { isolationLevel: "Serializable" });

    console.log("STAGING SUPER ADMIN CREATED; secret input was not logged");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch(error => {
  console.error("Staging admin bootstrap failed:", error.message);
  process.exitCode = 1;
});
