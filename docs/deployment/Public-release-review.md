# Mana Business release review, 29 December 2026

Base main 5705b88. Hold public deployment and live payments.

## Local verification

- Reused the [O-series checklist](O-series-checklist.md) and README O.31E evidence for unchanged authentication, permissions, POS, splits, scanner, offline replay, returns, drawer, reports, PDF, Excel and WhatsApp URL generation.
- From apps/api run node scripts/test-release-http.mjs --product-only with the existing guarded local test database. Passed owner product creation, opening stock, lookup from the registering shop, second shop exclusion and rollback. The test includes platform session and role setup. The PostgreSQL driver warned about concurrent queries on one test connection.
- From apps/web run node scripts/test-pos-browser-local.mjs --public. Edge passed six public routes, login, registration and unauthenticated reports redirect at 320, 375, 768 and 1280 px. Monthly/yearly catalog checks use a synthetic fixture. The test measures document overflow and navigation, not visual quality or registration submission.
- From apps/web run npm run build and node scripts/test-public-seo.mjs. Both passed. Large chunk warnings remain. Serve dist using the rewrites in vercel.json. A generic SPA fallback alone would lose route metadata.
- Source scans covered web page and component files for common table and icon button issues. Full authenticated screen review across roles, premium themes and devices remains open.

## Configuration and approval

Set VITE_PUBLIC_SITE_URL to the verified HTTPS origin without a path, VITE_PUBLIC_CONTACT_EMAIL to a verified public mailbox and VITE_GOOGLE_SITE_VERIFICATION to the Search Console token if using meta verification. Rebuild. Without an origin the generated files block crawling and omit sitemap entries and canonicals. Verify each public URL, robots.txt and sitemap.xml on the intended host before submission.

From apps/api run node scripts/check-release-config.mjs with --self-test, then separately with web, api and mobile in their respective deployment environments. Synthetic checks passed. Current shell lacks production settings. The API rewrite targets staging. Confirm the approved target, mobile URL, TLS, credentials, origin, mail delivery and disabled mock settings. Never put secrets into VITE variables.

Checkout stays disabled. Keep the LIVE evidence gate in place. Follow [device and Razorpay acceptance](Device-and-Razorpay-acceptance.md) and the remaining O-series migration, recovery, split payment and release approval steps. No provider call, deployment or message delivery was attempted.

## Final verification from the local working tree

API typecheck and build, mobile typecheck and production web build passed. The first web wrapper stopped on Vite stderr. The direct rerun exited zero. The ExcelJS bundle exceeds 500 kB. Git diff validation passed with line ending notices. Keep the unrelated untracked audits, admin scripts and mobile files outside this checkpoint.

Run the following from apps/api. The first four scripts use synthetic data without a database. The last two require the dedicated loopback test configuration. Each checks the URL and queries the database name and server address inside the rollback transaction before fixture writes. Stop if either identity check fails. Do not point the separate provider suites at this database.

| Node script under scripts/ | Observed result |
| --- | --- |
| test-razorpay-contract.mjs | Synthetic order, checkout signature, webhook signature, raw-body tamper, duplicate event comparison, contradictory failure rejection, unavailable persistence and production disablement passed. |
| test-trial-access.mjs | In-memory monthly and yearly 14-day activation, first charge timing, cancelled mandate, repeat activation, expiry, cancelled access and test mandate rejection in production passed. |
| test-subscription-renewal-regression.mjs | 12 renewal checks passed, including leap dates, preserved time, grace and cancellation. |
| check-release-config.mjs --self-test | Synthetic acceptance and rejection checks passed. |
| test-release-http.mjs | Verified loopback manabusiness_test. Health, allowed and disallowed CORS, credentials, Helmet headers, role and session checks, operational flows, grace and expiry passed. Rolled back. |
| test-return-reports.mjs | Verified loopback manabusiness_test. Mixed returns, stock, drawer, GST, costs, reports, offline replay, store isolation and rollback passed. |

### Payment limits

The test gateway uses synthetic transport. The webhook inbox locks event ID and payload hash, compares the stored event and rejects reuse with a different payload. Only the comparison was exercised for duplicate handling. Durable persistence, concurrent delivery, provider reconciliation and customer cancellation at the provider remain unverified. Their separate database is outside the permitted scope. A failed attempt must leave subscription status unchanged. The reconciliation source implements that rule. No live payment, refund or subscription activation was attempted. The current shell does not supply RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET or RAZORPAY_WEBHOOK_SECRET. Keep them absent from public builds. Test credentials belong only in a separately authorized provider test environment.

## Staging runbook for an approved deployment

1. Review the candidate file list and obtain deployment approval for an exact commit. Disable automatic production promotion. Check the actual Render and Vercel project links and branch filters. The checked-in Vercel exclusion covers a specific older branch only.
2. Provision separate staging PostgreSQL with no production access. Verify host, database, role, TLS certificate, ownership, migration history and recovery point before any deployment. Use a restricted runtime role and a separate migration identity. Stop for separate approval of any schema changes. Never run the local test suites on staging.
3. Set Render root to apps/api. Use npm ci --include=dev, npx --no-install prisma generate and npm run build in sequence. Start with npm start. Let Render set PORT. Configure /api/health as the probe. Require NODE_ENV=production, a dedicated DATABASE_URL with sslmode=verify-full, exact staging WEB_ORIGIN, independent JWT_SECRET and OTP_HASH_SECRET, and a restricted mail sandbox for RESEND_API_KEY and EMAIL_FROM. Use STAGING_LOCKDOWN=true and STAGING_ADMIN_AUTH_ENABLED=false. Disable mock, synthetic, provider, split test and offline cash flags. Keep registration closed. Check the single trusted proxy hop against the deployed network.
4. Set Vercel root to apps/web, install with npm ci, build with npm run build and serve dist. Confirm the staging /api rewrite reaches the intended Render service. On the configured staging hostname the API client uses that same-origin proxy. Omit the public site origin and Google token for staging so pages stay unindexed. Keep offline capture and PWA disabled.
5. After approval and deployment, confirm HTTPS, health 200 with connected database, public pages, catalog and noindex. Check disallowed origins, authentication restrictions, blocked writes, payment disablement and absence of secrets in logs. The lockdown deliberately limits authenticated testing. Do not relax it without a separately approved plan. On failure halt promotion, retain sanitized logs and revert to the prior compatible artifacts.

## Production sign-off checklist

- [ ] Review a clean candidate SHA, dependency findings, durable uploads, release window, owners and rollback artifacts. Follow [approved release commands](Approved-release-commands.md) only after authorization.
- [ ] Supply verified domain, contact mailbox, production API origin and mobile URL. Replace the staging proxy. Check cookie behavior, exact HTTPS origins, rate limiting, reset delivery and deployed headers. Confirm the configured production host and Google token before submitting the sitemap.
- [ ] Verify actual deployment variables with the three offline checks. The shell checks currently report HOLD. Hosting dashboards and secret stores were not inspected. Render hook and Vercel token were absent from the shell. Use approved deployment identities.
- [ ] Compare migration history with the four previously pending migrations. Obtain an encrypted database and uploads backup. Restore into a separately approved recovery environment and validate schema, roles, sequences, files, row totals, invoice continuity, stock and register balances. Record recovery time and recovery point. The previous local table comparison does not establish full recovery.
- [ ] Review trial eligibility and paid-access policy with the owner. Keep live payments disabled. Resolve the production paid-access gate before offering paid subscriptions. Require separate provider sign-off for durable replay, cancellation and failed-payment recovery.
- [ ] Confirm EXPO_PUBLIC_WEB_URL is pinned in the signed mobile build. The current mobile fallback permits manual HTTPS setup when the configured origin is missing. Verify Android app bundle, physical iOS target, signing and camera permission. Test devices, scanner, printer, offline recovery, WhatsApp handoff and premium themes across authenticated roles.
- [ ] Obtain explicit launch authorization. Monitor health, duplicate invoices, payment discrepancies and stock after rollout. On divergence pause writes, preserve evidence and use compatible rollback artifacts. Never replay external payments or restore a database automatically.

## Candidate files relative to repository root
- apps/api/scripts/check-release-config.mjs
- apps/api/scripts/test-razorpay-contract.mjs
- apps/api/scripts/test-release-http.mjs
- apps/api/src/services/providerPaymentVerification.service.ts
- apps/api/src/services/providerWebhookInbox.service.ts
- apps/web/.env.production.example
- apps/web/package.json
- apps/web/scripts/test-pos-browser-local.mjs
- apps/web/src/App.css
- apps/web/src/App.tsx
- apps/web/src/index.css
- apps/web/src/pages/Pricing.css
- apps/web/src/pages/Pricing.tsx
- apps/web/src/pages/auth/Login.css
- apps/web/src/pages/auth/Register.tsx
- apps/web/vercel.json
- apps/api/scripts/test-trial-access.mjs
- apps/web/scripts/public-browser.client.tsx
- apps/web/scripts/public-seo.mjs
- apps/web/scripts/test-public-seo.mjs
- apps/web/src/pages/PublicSite.css
- apps/web/src/pages/PublicSite.tsx
- apps/web/src/publicPages.json
- docs/deployment/Public-release-review.md
