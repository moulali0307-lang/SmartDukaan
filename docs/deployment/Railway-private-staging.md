# Private Railway staging preparation

Status: prepared locally only. No Railway project or service was linked, created, configured, or deployed. Keep production on HOLD.

## Target shape

- Create a team-owned, **private** Railway project with a separate `staging` environment. Do not connect it to production databases or local `manabusiness` / `manabusiness_test`.
- Add a new Railway PostgreSQL service in that environment. Keep its public TCP proxy disabled. Use a new staging database and least-privilege API role; never restore customer data unless an approved encrypted restore plan exists.
- Add an API service rooted at `/apps/api`, connected to that PostgreSQL service over Railway private networking. Do not create a public domain for the API. A private API will not serve the current public Vercel preview; do not expose it to make the preview work.
- Disable GitHub auto-deploys and automatic branch triggers in Railway before any checkpoint push. Do not configure a production environment or connect Railway to `main`.

Railway's current guidance says linked services can deploy on pushes to their configured trigger branch; auto-deploy must be disabled in service settings. Railway's PostgreSQL service is private by default and uses an SSL-enabled PostgreSQL image. Verify the specific connection's certificate/hostname behavior before use; the app's release validator requires `sslmode=verify-full`. Never weaken TLS to make a connection work. [Railway GitHub auto-deploy controls](https://docs.railway.com/deployments/github-autodeploys) · [Railway PostgreSQL](https://docs.railway.com/databases/postgresql).

## Service settings to enter after access and target approval

| Setting | Staging value |
| --- | --- |
| Root directory | `/apps/api` |
| Build command | `npm ci --include=dev && npx --no-install prisma generate && npm run build` |
| Start command | `npm start` |
| Health path | `/api/health` |
| Pre-deploy command | **None**; do not run migrations at build or startup |
| Public domain / TCP proxy | Disabled for the API and database |
| Branch trigger | None; manual deployment only after explicit staging approval |

If root directory or build behavior is changed in the Railway dashboard, record and review the effective settings there. Do not add a legacy `railway.json` / `railway.toml`: Railway now prefers its Infrastructure as Code approach for new services and documents the prior Config as Code path as deprecated. [Railway configuration guidance](https://docs.railway.com/config-as-code) · [Railway monorepo deployment](https://docs.railway.com/deployments/monorepo).

## Environment inputs

Use the Railway secret manager. Do not put values in this document, Git, build arguments, or frontend `VITE_*` variables.

- `NODE_ENV=production`
- `DATABASE_URL`: Railway staging PostgreSQL URL only, with verified host, database, role and `sslmode=verify-full`; set only after certificate and hostname verification.
- `WEB_ORIGIN`: exact HTTPS origin approved for the private test client, not a wildcard.
- `JWT_SECRET` and `OTP_HASH_SECRET`: independent, generated values of at least 32 characters.
- `RESEND_API_KEY` and `EMAIL_FROM`: restricted mail sandbox values if mail is needed for approved staging tests.
- `STAGING_LOCKDOWN=true`, `STAGING_ADMIN_AUTH_ENABLED=false`, `ENABLE_MOCK_PAYMENTS=false`, `OFFLINE_CASH_SYNC_ENABLED=false`.
- Leave all other `ENABLE_*` payment, synthetic, webhook, reconciliation, activation and scheduler switches absent or `false`. Keep all Razorpay keys absent, merchant payments manual, and Razorpay Route disabled.
- Do not set `PORT` unless Railway requires an override; the API must listen on Railway's injected `PORT`.

Before any deployment, use `node scripts/check-release-config.mjs api` inside the approved isolated staging environment without printing values. Verify `GET /api/health` returns HTTP 200 and `database: connected`. Separately verify the actual database identity and TLS read-only before any schema write. Migration rehearsal and explicit database approval remain prerequisites; migration deploy is not part of this prepared service configuration.

## External blockers

- Railway account/team, private project/environment, service IDs and access were not available to inspect.
- Railway trigger branch and auto-deploy disablement are not verified. **Do not push until an authorized operator confirms the relevant Railway service cannot deploy this checkpoint push.**
- The staging origin, restricted email sandbox, independent secrets, Railway database role/URL, certificate hostname, retention/backup policy and monitoring owner need approved values.
- Railway config preparation is not a deployment or evidence of a reachable staging service. See the [release checklist](O-series-checklist.md) and [V1.0 audit](V1-FINAL-READINESS-AUDIT.md).
