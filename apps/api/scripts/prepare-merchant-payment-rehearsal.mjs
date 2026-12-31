import assert from "node:assert/strict";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import pg from "pg";

dotenv.config({ path: ".env", quiet: true });
const project = process.cwd();
const configured = new URL(process.env.DATABASE_URL ?? "");
assert.equal(configured.protocol, "postgresql:");
assert.equal(configured.hostname, "127.0.0.1");
assert.equal(configured.port, "5432");
assert.equal(configured.pathname, "/manabusiness");
assert.equal(configured.search, "?schema=public");
assert.equal(configured.hash, "");

const adminUrl = new URL(configured);
adminUrl.pathname = "/postgres";
adminUrl.search = "";
const quote = value => `"${value.replaceAll('"', '""')}"`;
const migrationDirs = fs.readdirSync(path.join(project, "prisma/migrations"), { withFileTypes: true })
  .filter(item => item.isDirectory()).map(item => item.name).sort();
assert.equal(migrationDirs.at(-1), "20261231120000_merchant_payment_ledger");

async function makeDatabase(existingName) {
  const name = existingName ?? `mb_mp_rehearsal_${crypto.randomBytes(6).toString("hex")}`;
  assert.match(name, /^mb_mp_rehearsal_[a-f0-9]{12}$/);
  const admin = new pg.Client({ connectionString: adminUrl.href });
  await admin.connect();
  const [adminIdentity] = (await admin.query(`
    SELECT current_database() AS database, current_user AS role,
      host(inet_server_addr()) AS host, inet_server_port() AS port,
      (SELECT rolsuper FROM pg_roles WHERE rolname=current_user) AS superuser,
      (SELECT rolcreatedb FROM pg_roles WHERE rolname=current_user) AS can_create_database,
      (SELECT datdba=(SELECT oid FROM pg_roles WHERE rolname=current_user) FROM pg_database WHERE datname='manabusiness_test') AS owns_test`)).rows;
  assert.deepEqual({ database: adminIdentity.database, host: adminIdentity.host, port: adminIdentity.port },
    { database: "postgres", host: "127.0.0.1", port: 5432 });
  assert.equal(adminIdentity.superuser, false);
  assert.equal(adminIdentity.can_create_database, true);
  assert.equal(adminIdentity.owns_test, true);
  const existing = await admin.query("SELECT datdba=(SELECT oid FROM pg_roles WHERE rolname=current_user) AS owned FROM pg_database WHERE datname=$1", [name]);
  if (existingName) assert.equal(existing.rows[0]?.owned, true);
  else {
    assert.equal(existing.rowCount, 0);
    await admin.query(`CREATE DATABASE ${quote(name)} TEMPLATE template0 ENCODING 'UTF8'`);
  }
  await admin.end();

  const targetUrl = new URL(configured);
  targetUrl.pathname = `/${name}`;
  targetUrl.search = "";
  const pgUrl = new URL(targetUrl);
  pgUrl.search = "";
  const db = new pg.Client({ connectionString: pgUrl.href });
  await db.connect();
  const [targetIdentity] = (await db.query(`SELECT current_database() AS database, current_user AS role,
    host(inet_server_addr()) AS host, inet_server_port() AS port,
    (SELECT rolsuper FROM pg_roles WHERE rolname=current_user) AS superuser`)).rows;
  assert.deepEqual({ database: targetIdentity.database, host: targetIdentity.host, port: targetIdentity.port, superuser: targetIdentity.superuser },
    { database: name, host: "127.0.0.1", port: 5432, superuser: false });
  await db.end();

  const childEnv = { ...process.env, DATABASE_URL: targetUrl.href, DOTENV_CONFIG_PATH: ".env.merchant-rehearsal-absent" };
  const migration = spawnSync(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy", "--config", "prisma.config.ts"],
    { cwd: project, env: childEnv, encoding: "utf8", windowsHide: true });
  if (migration.status !== 0) {
    const safeOutput = `${migration.stdout ?? ""}${migration.stderr ?? ""}`.replace(/postgres(?:ql)?:\/\/[^\s]+/gi, "<database-url-redacted>");
    console.error("Migration stopped; isolated database retained:", name, safeOutput.slice(-1500));
    process.exit(1);
  }

  const verify = new pg.Client({ connectionString: pgUrl.href });
  await verify.connect();
  const history = await verify.query(`SELECT migration_name, checksum FROM public."_prisma_migrations"
    WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name`);
  assert.equal(history.rowCount, migrationDirs.length);
  for (let index = 0; index < migrationDirs.length; index++) {
    const migrationName = migrationDirs[index];
    const sql = fs.readFileSync(path.join(project, "prisma/migrations", migrationName, "migration.sql"));
    assert.equal(history.rows[index].migration_name, migrationName);
    assert.equal(history.rows[index].checksum, crypto.createHash("sha256").update(sql).digest("hex"));
  }
  const [identity] = (await verify.query(`SELECT current_database() AS database, host(inet_server_addr()) AS host,
    inet_server_port() AS port, (SELECT rolsuper FROM pg_roles WHERE rolname=current_user) AS superuser`)).rows;
  assert.deepEqual(identity, { database: name, host: "127.0.0.1", port: 5432, superuser: false });
  await verify.end();
  console.log(`PASS isolated schema ${name}; ${history.rowCount} migration checksums verified`);
  return { name, targetUrl: targetUrl.href };
}

function runTest(file, target, extra = {}) {
  const env = {
    ...process.env,
    DATABASE_URL: target.targetUrl,
    NODE_ENV: "test",
    MB_MERCHANT_PAYMENT_DB: target.name,
    MB_POS_ISOLATED_DB: target.name,
    MB_MIGRATION_CLONE: target.name,
    MB_POS_TEST_CONFIRMED: "yes",
    ENABLE_POS_TEST_SPLIT_PAYMENTS: "false",
    ENABLE_MERCHANT_TEST_EXECUTION: "false",
    ENABLE_RAZORPAY_TEST_ORDERS: "false",
    ENABLE_PROVIDER_API_RECONCILIATION: "false",
    ENABLE_PROVIDER_WEBHOOK_INBOX: "false",
    ENABLE_PROVIDER_WEBHOOK_RECONCILIATION: "false",
    ENABLE_PROVIDER_SUBSCRIPTION_ACTIVATION: "false",
    ENABLE_PROVIDER_PAYMENT_VERIFICATION: "false",
    ENABLE_MOCK_PAYMENTS: "false",
    OFFLINE_CASH_SYNC_ENABLED: "true",
    DOTENV_CONFIG_PATH: ".env.merchant-rehearsal-absent",
    ...extra
  };
  const result = spawnSync(process.execPath, [file], { cwd: project, env, encoding: "utf8", windowsHide: true });
  const safeOutput = `${result.stdout ?? ""}${result.stderr ?? ""}`.replace(/postgres(?:ql)?:\/\/[^\s]+/gi, "<database-url-redacted>");
  process.stdout.write(safeOutput);
  assert.equal(result.status, 0, `${file} failed on ${target.name}`);
}

if (process.argv.includes("--reports-only")) {
  const reportDb = await makeDatabase();
  runTest("scripts/test-business-ledgers-reports-integration.mjs", reportDb);
  console.log(`PAYMENT REPORT REHEARSAL PASSED: ${reportDb.name}`);
} else {
  const posDb = await makeDatabase(process.env.MB_REHEARSAL_FIRST_DB);
  runTest("scripts/test-pos-http-integration.mjs", posDb);
  runTest("scripts/test-refund-rollback.mjs", posDb);
  const splitDb = await makeDatabase();
  runTest("scripts/test-pos-split-integration.mjs", splitDb);
  const reportDb = await makeDatabase();
  runTest("scripts/test-business-ledgers-reports-integration.mjs", reportDb);
  console.log(`MERCHANT PAYMENT REHEARSAL PASSED: ${posDb.name}, ${splitDb.name}, ${reportDb.name}`);
}
