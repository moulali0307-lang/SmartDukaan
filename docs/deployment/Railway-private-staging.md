# Railway private staging preparation

**Status: prepared locally only.** No Railway project or service was linked, created, configured, or deployed. Keep production on HOLD. This guide contains dashboard values and gates; it is not an applied Railway IaC plan.

## Service layout and settings

Create a team-owned Railway project with a separate `staging` environment. Do not connect `main`, production, local `manabusiness`, or `manabusiness_test`.

| Resource | Settings to enter after owner approval |
| --- | --- |
| PostgreSQL | New staging-only Railway Postgres service; private networking; public TCP proxy off; separate least-privilege app role; backup/retention configured before data is entered. Do not import customer data. |
| API service | Root `/apps/api`; build `npm ci --include=dev && npx --no-install prisma generate && npm run build`; start `npm start`; health `/api/health`; no pre-deploy migration command. |
| Web service | Railway **Website**, static; root `/apps/web`; build `npm ci && npm run build`; output `dist`; SPA fallback `index.html`; no start command. |

The browser cannot resolve Railway private service names. The static web app therefore needs an HTTPS API origin in `VITE_API_URL`; the API needs the exact web HTTPS origin in `WEB_ORIGIN`. Do not put credentials or private service URLs in `VITE_*`. Because that makes an API domain reachable from the public network, do not expose either web or API until both have the same verified ingress gate: Railway Edge Rules allowing an owner-controlled fixed office/VPN IPv4 CIDR followed by a deny rule, or an approved identity-aware gateway on an owner-controlled custom domain. Edge Rules require a public domain and an eligible plan; if neither option is available, staging access remains blocked. CORS is not an access-control boundary. [Railway Websites](https://docs.railway.com/websites) · [Railway Edge Rules](https://docs.railway.com/networking/edge-rules).

Railway Postgres is private by default and uses its SSL-enabled Postgres image. Confirm the actual hostname/certificate against the app's `sslmode=verify-full` requirement before setting `DATABASE_URL`; never weaken TLS. [Railway PostgreSQL](https://docs.railway.com/databases/postgresql).

## Environment variables

Set server values only in Railway's secret manager. Keep production keys and local database URLs out of Railway staging.

| Service | Required values |
| --- | --- |
| API | `NODE_ENV=production`; staging-only `DATABASE_URL`; exact HTTPS `WEB_ORIGIN`; independent generated `JWT_SECRET` and `OTP_HASH_SECRET` (32+ characters); `STAGING_LOCKDOWN=true`; `STAGING_ADMIN_AUTH_ENABLED=true` only after the network gate and dedicated staging admin are ready; `ENABLE_MOCK_PAYMENTS=false`; `OFFLINE_CASH_SYNC_ENABLED=false`; use restricted sandbox `RESEND_API_KEY`/`EMAIL_FROM` only if needed. Let Railway set `PORT`. |
| Web build | `VITE_API_URL=https://<approved-staging-api-host>`; `VITE_OFFLINE_CASH_ENABLED=false`; `VITE_OFFLINE_CASH_CAPTURE_ENABLED=false`; `VITE_PWA_ENABLED=false`; keep public-site origin, contact and Google verification unset until verified. |
| Database | No app secrets are placed in the database service. Keep public TCP proxy disabled. |

Leave other `ENABLE_*` payment, synthetic, webhook, reconciliation, activation and scheduler switches absent or false. Keep all Razorpay keys absent, merchant payments manual, and Razorpay Route disabled.

## Super Admin staging access

The API's `STAGING_LOCKDOWN=true` gate returns 503 for business mutations. With `STAGING_ADMIN_AUTH_ENABLED=true`, only platform login/session routes and an explicit GET-only allowlist are opened; this does not authorize write operations. The network ingress gate above must protect both website and API before this flag is enabled. Use a dedicated staging-only Super Admin with a unique password delivered out of band; never reuse production identity or credentials.

Current bootstrap scripts are not approved for Railway staging: one is generic and does not verify database identity, while the cloud bootstrap script is pinned to a different host/database. Do not execute either against Railway. Provisioning is blocked until a Railway-specific one-time path verifies database, role and TLS before creating an admin, or an owner-approved equivalent is reviewed. Do not paste credentials into Git, shell history, build arguments, chat, or logs.

## Safe preparation and validation sequence

1. An authorized operator creates the isolated project/environment and three resources manually, then records service IDs and confirms no service is connected to `main` or a deployment-triggering branch.
2. Confirm auto-deploy is disabled on every Railway code service before any checkpoint push. Linked branches otherwise deploy automatically. Keep manual deploy approval required. [Railway auto-deploy controls](https://docs.railway.com/deployments/github-autodeploys).
3. Configure the ingress gate and secret manager. Confirm the deny rule and test an allowed and a denied client before enabling admin auth.
4. Verify the Railway database target read-only: database, login/effective role, TLS and certificate hostname. Compare the exact identity against approved staging values. Stop on any mismatch.
5. Run `node scripts/check-release-config.mjs api` in the approved isolated environment without printing values. Do not run migrations in build/start/pre-deploy. Any migration requires a separate approved backup, rehearsal, target identity check and explicit operator action.
6. Only after a separately approved staging deploy, verify HTTP 200 at `/api/health`, DB connectivity, the exact web origin, admin read-only restrictions and absence of live payment configuration.

## Remaining blockers

- Railway team/project/environment, service IDs, ingress protection and dashboard settings are not available here; auto-deploy disablement is unverified. **Do not push a branch linked to Railway until an authorized operator verifies the trigger state.**
- No owner-approved staging domain or fixed ingress CIDR/gateway, Railway DB connection with verified TLS identity, secret values, restricted email sandbox, admin bootstrap path, backup policy or monitoring owner is available.
- Railway staging is **not configured or deployable yet**. These settings are preparation only. See the [release checklist](O-series-checklist.md) and [V1.0 audit](V1-FINAL-READINESS-AUDIT.md).
