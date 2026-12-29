# Mana Business migration rehearsal and staging runbook

29 December 2026. Local result passed on checkpoint 717e003 plus the six files listed below. Staging remains on hold for explicit approval. No staging state was read or changed during this rehearsal.

## Evidence

The [recovery procedure](Staging-recovery-rehearsal.md) describes the original 18.7 archive and 18.6 restore. Its script passed the offline checksum and inventory preflight. Do not restore again to repeat this migration rehearsal. The reference mb_recovery_20261229102714164_924a915e11 was used only as a PostgreSQL template. Neither its schema nor its data was changed. The separate retained clone is mb_migration_cb2e74aab2bd4822e5436833 on 127.0.0.1 port 5432, PostgreSQL 18.6. Keep both copies private and disconnected from application workers.

| Migration | Effect reviewed and exercised |
| --- | --- |
| 20261216110139_synthetic_capture_evidence_uniqueness | One metadata check and two partial unique indexes on payment and gateway payment IDs |
| 20261216112828_synthetic_activation_uniqueness | One activation check and three partial unique indexes including evidence ID |
| 20261216160000_provider_payment_uniqueness | One provider check and seven partial unique indexes across order, capture and activation |
| 20261228120000_provider_api_reconciliation_evidence | Checks the old definition, tests temporary controls and replaces the provider check to distinguish signed checkout from API reconciliation. A ten-second lock timeout applies here. |

All four change SubscriptionEvent evidence rules. No existing event matched the five affected actions. All 12 preflight duplicate queries and four check predicates passed. Temporary copies of deployed constraints and indexes rejected each duplicate independently, rejected incomplete metadata and accepted distinct valid verification paths. A rollback-only insert into PaymentWebhookEvent proved rejection of a second event with the same gateway, mode and event ID.

| Measurement | Before | After deployment and after regression |
| --- | ---: | ---: |
| Successful migration names and SHA256 checksums | 31 | 35 |
| Public tables including Prisma history | 54 | 54 |
| Application rows | 153344 | 153344 |
| Valid indexes | 191 | 203 |
| Primary keys, foreign keys and checks | 133 | 136 |
| Foreign keys | 79 | 79 |

All original key and index definitions matched. All checked constraints were validated and enforced. The post-migration orphan scan found zero. The script hashes the JSONB representation of each row, sorts the digests within each table and compares every table count and digest. The aggregate SHA256 was identical before deployment, after deployment and after the rollback tests.

~~~text
b7343e5de66e2eabd023203bab04283f8f78d1eca1065793be9db6ce84ff3591
~~~

API typecheck and build, web build, mobile typecheck, SEO and synthetic configuration checks passed. The web build warns about large bundles and missing public origin or contact configuration. Financial tests covered mixed and full returns, drawer, stock, GST, reporting, offline replay and isolation. Both trial cycles, 12 renewal rules and the synthetic Razorpay contract passed. Full provider reconciliation, concurrent durable inbox delivery and provider callbacks require a separate approved environment. The provider test harness insists on its own restricted database, runtime role, test credentials and reconciliation fixtures. Do not remove those checks or point it at this clone.

## Repeat locally only with authorization for another database

From apps/api, run node scripts/rehearse-staging-restore.cjs without arguments for the pinned archive check. Run node scripts/rehearse-migrations.cjs without arguments for the repository inventory. With the API already built and a local CREATEDB owner configured, node scripts/rehearse-migrations.cjs --execute creates a fresh random clone, checks identity, runs Prisma deploy on that clone, verifies the catalog and invokes the financial suite in clone mode. Never run the financial suite directly for this procedure because its normal default targets a different database. Stop on any unexpected error. Retain the clone and record the last completed step. Each migration has its own transaction. A later failure can leave earlier migrations applied.

## Staging instructions for a separately authorized window

### Before releasing

1. Select a clean, approved Git SHA. Record the exact Render staging service, PostgreSQL instance identifier, Vercel staging project, previous good artifacts and operator. Confirm both staging hostnames below in the dashboards. Disable automatic promotion and stop if any target is ambiguous. Obtain separate approval for schema changes.
2. Freeze staging writes and workers. Capture and verify a fresh encrypted database backup and uploads with a tested recovery path. Confirm the actual target host, TLS certificate, database, role, owner and migration privileges using the staging secret manager. Require sslmode=verify-full. Never use local .env files or expose connection strings. Run the following read-only checks inside the approved staging session.

~~~sql
BEGIN READ ONLY;
SELECT current_database(), current_user, inet_server_addr(), inet_server_port(), current_setting('server_version');
SELECT ssl, version FROM pg_stat_ssl WHERE pid = pg_backend_pid();
SELECT migration_name, checksum, finished_at IS NOT NULL AS complete, rolled_back_at IS NOT NULL AS rolled_back
FROM public._prisma_migrations ORDER BY migration_name;
SELECT action, count(*) FROM public."SubscriptionEvent"
WHERE action IN ('SYNTHETIC_CAPTURE_EVIDENCE_RECORDED','SYNTHETIC_SUBSCRIPTION_ACTIVATED',
'PROVIDER_TEST_ORDER_LINKED','PROVIDER_TEST_CAPTURE_VERIFIED','PROVIDER_TEST_SUBSCRIPTION_ACTIVATED')
GROUP BY action;
COMMIT;
~~~

3. Require the approved staging instance, database manabusiness_staging, TLS, exactly the first 31 matching completed migration names and checksums, no rollback and zero matching events for this specific plan. Compare each file with Get-FileHash -Algorithm SHA256 on its migration.sql. If history, schema, or relevant data differs, stop and rehearse the new snapshot independently. Confirm no pending unrelated migrations or manual schema changes. Reserve a write-free maintenance window for the table locks and index builds.

### Render API

Use the [Render deployment controls](https://render.com/docs/deploys) on the staging service only. Set root apps/api, Node 24 matching the local runtime, health path /api/health and Render-provided PORT. Keep the runtime role restricted. Supply independent JWT_SECRET and OTP_HASH_SECRET, restricted staging RESEND_API_KEY and EMAIL_FROM, and the verified staging DATABASE_URL through Render secrets.

~~~text
NODE_ENV=production
WEB_ORIGIN=https://mana-business-staging.vercel.app
STAGING_LOCKDOWN=true
STAGING_ADMIN_AUTH_ENABLED=false
SUBSCRIPTION_EXPIRY_ENABLED=false
ENABLE_MOCK_PAYMENTS=false
OFFLINE_CASH_SYNC_ENABLED=false
~~~

Keep all other ENABLE_* test, synthetic, payment, webhook, scheduler and activation switches false. Leave Razorpay keys absent. Do not use a production database or a live payment provider.

- Build command is npm ci --include=dev && npx --no-install prisma generate && npm run build
- Approved schema step is npx --no-install prisma migrate deploy --config prisma.config.ts followed by npx --no-install prisma migrate status --config prisma.config.ts
- Start command is npm start

Run the schema step exactly once in the approved staging migration job from apps/api for that SHA, using the verified migration identity. If using a Render pre-deploy command instead, ensure that the selected plan supports it and that the migration identity is restricted to that step. Never put migration deployment in the build or runtime start commands. Confirm all 35 records and application totals before opening traffic. Use Manual Deploy, Deploy a specific commit, and select the approved SHA. Confirm the health check returns HTTP 200 and database connected. Keep lockdown enabled.

### Vercel web preview

Use the staging-only Vercel project with repository root linked, project Root Directory apps/web, framework Vite, install npm ci, build npm run build and output dist. Check that /api/:path* rewrites to https://mana-business-staging-api.onrender.com/api/:path*. Keep VITE_API_URL unset for the same-origin proxy. Leave VITE_PUBLIC_SITE_URL, VITE_GOOGLE_SITE_VERIFICATION and unverified contact values unset. Set VITE_OFFLINE_CASH_ENABLED, VITE_OFFLINE_CASH_CAPTURE_ENABLED and VITE_PWA_ENABLED to false. Never add server secrets to VITE variables.

From a clean checkout in the repository root with the Vercel CLI authenticated and the staging project already linked, verify the team and project ID. Run only after approval. See [Vercel CLI deployment](https://vercel.com/docs/cli/deploy).

~~~powershell
if ($env:APPROVED_STAGING_SHA -notmatch '^[0-9a-f]{40}$' -or (git rev-parse HEAD) -ne $env:APPROVED_STAGING_SHA -or (git status --porcelain)) { throw 'Unapproved checkout' }
vercel deploy --target=preview
if ($LASTEXITCODE) { throw 'Preview failed' }
~~~

Do not promote to production or change DNS. Verify the preview URL, same-origin /api/health, /api/subscription-catalog/countries and /api/subscription-catalog/plans?country=IN. Check /, /features, /pricing, /about, /founder, /contact, /login and /register. Confirm robots disallows crawling, pages show noindex and checkout remains disabled. A GET to a protected non-allowlisted route such as /api/reports/sales should return the staging lockdown 503. No write probes or payment calls.

If any check fails, halt promotion, keep writes paused and preserve sanitized logs. Revert only to schema-compatible approved artifacts. Investigate incomplete migrations before resuming. No automatic database restoration, migration reset or payment replay.

## Next GitHub checkpoint inventory

Review exactly these six files against 717e003. Keep local backups, credentials, audit reports, admin utilities and unrelated untracked files outside the checkpoint. Nothing is staged by this runbook.

- apps/api/scripts/rehearse-staging-restore.cjs
- apps/api/scripts/rehearse-migrations.cjs
- apps/api/scripts/test-return-reports.mjs
- docs/deployment/README.md
- docs/deployment/Staging-recovery-rehearsal.md
- docs/deployment/Migration-rehearsal.md
