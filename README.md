# Mana Business

Smart retail billing, inventory and business management platform.

Mana Business is a multi-tenant retail management application designed
for small shops, supermarkets and growing businesses.

## Development checkpoint, 31 December 2026

**Local verification passed. Production launch remains on hold.** Live payments and production split billing remain disabled. The Vercel API rewrite targets staging.

### Final remaining batch — 31 December 2026

- API typecheck/build and the 16-case country plan, monthly/yearly, and capacity regression passed. Existing subscription records are checked against plan limits before first selection as well as plan changes.
- Edge tests passed the mocked Batch-2 registration/login, selection, dashboard states and all ten themes at 375/768/1366 px. A new mocked Super Admin browser check verified non-admin rejection, analytics separation and INR/USD display at those widths. It exposed and fixed horizontal overflow in the analytics table wrapper. The browser runner now records timestamped startup, stdout/stderr, exit and timeout diagnostics in the OS temporary directory.
- Mobile typecheck and the mocked WebView navigation test passed. These checks do not certify signed builds, physical devices, camera, printer or external WhatsApp handoff.
- A private Railway staging runbook is prepared, but no Railway project, credentials, database or deployment was accessed. Railway auto-deploy state is unknown; disable/verify it before pushing a branch connected to Railway. See the [V1.0 readiness audit](docs/deployment/V1-FINAL-READINESS-AUDIT.md) for the evidence-based GO/NO-GO and exact blockers.

### Global text visibility and theme compatibility

Pricing and shared application surfaces now use theme-aware text, surface, accent and semantic status tokens. Pearl White and Arctic Silver use darker muted text for WCAG AA normal-text contrast; transaction/inventory badges, charts, dialogs and disabled labels receive readable theme colors. A browser contrast regression passes all ten premium themes at 375, 768 and 1366 px, checking pricing, shared controls, tables, badges, chart labels, invoice preview, dialogs, focus and disabled states. Full-screen visual review and PWA/physical-device rendering remain manual. No checkout state or price values changed.

The application includes store registration, role-based access, POS billing, barcode inventory, customer and supplier ledgers, offline cash replay, returns, cash registers and financial reports. Public pages cover features, subscription pricing, company and founder information and contact details. The build generates search metadata, structured data, robots.txt and a sitemap. Set a verified public origin and contact address before indexing.

Railway staging remains preparation only. The runbook specifies static web, API and private PostgreSQL settings plus the read-only Super Admin lockdown. A target-bound one-time bootstrap script now verifies the Railway staging environment, private database host, DB/role and TLS before creating the first Super Admin. Its live target, ingress gate, secrets and disabled auto-deploy state still require operator verification before staging access or a push to any Railway-linked branch.

### Merchant payment execution batch

Shop owners can configure an India/INR merchant UPI ID. POS renders a local amount-specific QR addressed to that shop; cash, UPI and external card-terminal payments remain clearly labelled manual confirmations. The payment ledger, settlement status, audit events and currency-separated merchant/subscription reports are implemented. The 36-migration rehearsal, 36 POS HTTP checks, 43 mixed-payment POS checks, 25 financial/report checks, and refund rollback check passed on fresh disposable databases. The existing `manabusiness_test` and main `manabusiness` databases were not modified. Merchant-specific signed webhook replay and provider-verified payment tests remain blocked pending an approved merchant provider integration. Razorpay Route and live payments remain disabled. See [merchant payment and settlement behavior](docs/deployment/Merchant-payment-settlement.md).

### Batch 2 verification

First-time plan selection now enforces active-user and shop limits before writing a subscription. The API build and targeted tests passed. In the local payment sandbox, two synthetic failed-payment events verified durable inbox deduplication and retries without contacting Razorpay. AutoPay mandate and renewal tests used simulated records. They do not certify bank authorization or settlement.

Set EXPO_PUBLIC_WEB_URL to the trusted HTTPS web origin for every packaged build, including internal previews. Manual address entry is available only in development. The WebView now routes requests through the app's navigation checks before handing off approved WhatsApp links. Mobile typecheck and offline Android and iOS exports passed. See the [Batch 2 checklist](docs/deployment/O-series-checklist.md#batch-2) for test boundaries and remaining device checks.

### Batch 1 verification

- The local migration clone matched all 35 repository migration checksums. Prisma reported no SQL differences against the current schema. The [migration rehearsal](docs/deployment/Migration-rehearsal.md) identifies the four migrations absent from the staging snapshot and records the index, constraint and row checks. Hosted migration status is unverified.
- The new refund rollback regression exercised the real serializable return transaction on the isolated clone. A partial return restored one unit, recorded a pending card refund of 80 and a cash refund of 38, and reduced expected drawer cash from 356 to 318. An injected failure before commit left no return, refund, stock movement or fixture rows.
- To run only this probe from apps/api after building, set MB_MIGRATION_CLONE to the disposable clone name and supply its matching loopback DATABASE_URL through the process environment. Run `node scripts/test-refund-rollback.mjs`. Never use a live database.
- The [O-series evidence](docs/deployment/O-series-checklist.md) covers refund races, duplicate requests, drawer reconciliation, return-adjusted reporting, offline replay, stock consistency and store isolation. O.31E below records the export checks. Batch 1 reused the passing API and web builds and mobile typecheck from 6a3222d because only a standalone regression script and this guide changed. Physical scanner, printer, signed-device reconnect and export layout sign-off remain open.

### Verification evidence

- API typecheck and build, web production build and mobile typecheck passed. Earlier checks covered nine browser routes, report exports, trial and renewal rules, and synthetic payment and webhook validation.
- A local read-only PostgreSQL dump restored on a separate temporary instance. All 54 tables, 153,442 rows, 31 migration records, 191 indexes and 133 keys and checks matched. The encrypted recovery archive passed a 730-file extraction and checksum comparison. Keep all archives, uploads and real environment files outside Git.
- The [staging recovery rehearsal](docs/deployment/Staging-recovery-rehearsal.md) restored a different snapshot with 153,375 rows. A [separate migration clone](docs/deployment/Migration-rehearsal.md) advanced from 31 to 35 migrations. All 153,344 application rows retained identical hashes after migration and rollback testing. Neither result establishes the current schema of a hosted service.

### Launch blockers

Verify hosting settings, mail delivery, trusted mobile URL, production API routing, public domain and support email. Recheck the actual staging migration history and a fresh recovery point before any authorized deployment. Provider reconciliation, durable concurrent webhook handling, live-payment controls, full recovery of external assets, signed device tests and printer acceptance still need sign-off. See the [release review](docs/deployment/Public-release-review.md) and [deployment guide](docs/deployment/README.md). Older milestone notes below describe earlier states.

## Core Modules

- Business registration and authentication
- Business dashboard and analytics
- POS billing and barcode scanning
- Product and category management
- Inventory and stock management
- Customer management and credit ledger
- Supplier and purchase management
- Expense management
- Cash register management
- Sales returns and refund workflows
- Transactions and financial reports
- Staff and role management
- Invoice and receipt management
- Subscription management foundations
- Merchant-directed UPI payment requests and manual payment/settlement ledger
- Super Admin and regional administration

## Global Business Architecture

- Country, state and city registration
- Country-level registration controls
- Regional launch approval controls
- Regional access restrictions
- Country-specific subscription foundations
- India-first rollout strategy

The worldwide location catalog contains approximately:

- 250 countries and territories
- 4,963 states and administrative regions
- 148,038 cities

Actual country availability is controlled through platform administration.

## Offline POS Foundations

- Local billing draft storage
- Previously loaded product caching
- Cached barcode lookup
- Offline cash transaction queue
- Idempotent synchronization foundation
- Financial snapshot validation
- Pending transaction review interface
- Development-only offline cash capture

Production offline cash functionality must remain disabled until
isolated integration testing and reconciliation are completed.

## Progressive Web App

- Web application manifest
- Application branding and icon
- Service worker foundation
- Public offline fallback page
- Authenticated API caching exclusions

Full offline application reload and cross-browser installation
compatibility require further verification.

## Technology Stack

### Frontend

- React
- TypeScript
- Vite
- IndexedDB
- Progressive Web App foundations

### Backend

- Node.js
- Express
- TypeScript
- Prisma ORM
- PostgreSQL
- JWT authentication

## Project Structure

```text
ManaBusiness/
  apps/
    api/
      prisma/
        migrations/
        schema.prisma
      src/
        routes/
        services/
        middleware/
    web/
      public/
      src/
        components/
        pages/
        services/
        config/
  packages/
  README.md
```

Frontend application code belongs in apps/web.

Backend application code belongs in apps/api.

Shared packages belong in packages.

## Local Development

Install dependencies from the repository root:

```bash
npm install
```

Configure local environment variables securely.

Never commit actual environment credentials.

### Terminal 1 - Backend

```bash
cd apps/api
npm run dev
```

Default API address:

http://localhost:4000

### Terminal 2 - Frontend

```bash
cd apps/web
npm run dev
```

Default frontend address:

http://localhost:5173

## Verification Commands

Backend:

```bash
cd apps/api
npx prisma validate
npx prisma migrate status
npx tsc --noEmit
```

Frontend:

```bash
cd apps/web
npm run build
```

## Security

- Tenant-scoped business operations
- Role-based authorization
- Protected API endpoints
- Environment credential isolation
- Offline transaction feature flags
- Financial validation before offline synchronization
- Public-only service worker caching policy

Security controls require ongoing testing and review.

## Payment Integration

Subscription and payment integration foundations are available.

Live payment activation requires valid gateway credentials,
webhook verification, reconciliation and production approval.

## Development Status

Latest local verification:

- Backend TypeScript compilation passed
- Frontend production build passed
- PostgreSQL migration status up to date
- 31 database migrations detected
- Backend health endpoint passed
- Protected API smoke tests passed
- 11 frontend HTML delivery checks passed
- Git whitespace validation passed

## Remaining Production Requirements

- Authenticated end-to-end business testing
- Multi-tenant isolation testing
- Credential rotation and secret scanning
- Payment gateway integration testing
- Offline transaction reconciliation testing
- Production deployment and monitoring
- Database backup and recovery verification
- Mobile application development
- Browser compatibility and accessibility testing

This repository is under active development.
Successful compilation does not constitute production certification.

<!-- MB-DEVELOPMENT-STATUS-START -->

## Development Status ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â December 13, 2026

Mana Business is under active development.

### Implemented modules

- Authentication and account management
- Dashboard and business analytics
- POS billing and barcode management
- Products and inventory
- Customer management and credit ledger
- Suppliers and purchase management
- Sales returns and refunds
- Cash register management
- Reports and export foundations
- Staff and business settings
- Super Admin and regional access controls
- Global location registration
- Subscription management foundations
- Offline billing foundations
- Progressive Web App foundations

### Verification status

- Backend TypeScript compilation passed.
- Frontend production build passed.
- Read-only module audits completed.
- Test database connection verified.
- Dependency security audit completed with unresolved findings.

### Outstanding release requirements

- Six high and six moderate dependency findings remain.
- Authenticated end-to-end testing is pending.
- Multi-tenant access isolation testing is pending.
- Raw SQL and potential credential matches require review.
- Dedicated test database credentials are required.
- Offline cash synchronization requires isolated runtime testing.
- Production payment integration remains pending.
- Production deployment and recovery testing remain pending.

This checkpoint is for development purposes.
It is not a production security certification or release approval.

<!-- MB-DEVELOPMENT-STATUS-END -->


## Development Checkpoint - December 13, 2026

### Infrastructure and Security

- Prisma 7 migration and PostgreSQL adapter integration.
- Backend and frontend compilation verified.
- Dedicated restricted test database role configured.
- Main and test database connection isolation verified.
- Sensitive file exclusion and Git ignore rules hardened.
- Main and test database encrypted backups created.
- Main database recovery tested in an isolated database.
- Restored tables and migration checksums verified.
- Windows DPAPI encryption and SHA256 integrity verified.
- Automatic local backup script executed successfully.
- Daily Windows backup task registered.
- Final scheduled execution confirmation remains pending.

### Module Review

- POS, inventory, customers, credit and purchases reviewed.
- Returns, refunds, cash register and reports reviewed.
- Global administration and subscription foundations reviewed.
- Offline POS, PWA and responsive UI foundations reviewed.

### Remaining Production Requirements

- Resolve outstanding dependency security advisories.
- Complete authenticated end-to-end functional testing.
- Verify multi-store access isolation through runtime tests.
- Complete real billing and barcode testing.
- Complete offline checkout and synchronization testing.
- Verify WhatsApp invoice sharing.
- Complete Razorpay subscriptions and UPI AutoPay integration.
- Configure production hosting, domain and SSL.
- Configure portable offsite backups and uploaded file backups.
- Complete final production security and release approval.

Production release is not yet approved.
Live payments and real offline checkout remain disabled.


<!-- MB-SECURITY-CHECKPOINT-START -->

## Security and Development Checkpoint

Last verified: 2026-12-14 14:54:52

### Dependency Security

| Module | Scope | Critical | High | Moderate | Low | Total |
|---|---|---:|---:|---:|---:|---:|
| api | FULL | 0 | 0 | 0 | 0 | 0 |
| api | RUNTIME | 0 | 0 | 0 | 0 | 0 |
| web | FULL | 0 | 0 | 0 | 0 | 0 |
| web | RUNTIME | 0 | 0 | 0 | 0 | 0 |
| mobile | FULL | 0 | 3 | 15 | 2 | 20 |
| mobile | RUNTIME | 0 | 0 | 0 | 0 | 0 |

### Build Verification

- Prisma schema validation: Passed
- Prisma client generation: Passed
- Backend TypeScript verification: Passed
- Backend production build: Passed
- Web frontend build: Passed
- Mobile TypeScript verification: Passed
- Expo dependency compatibility: Passed
- Android JavaScript export: Passed
- iOS JavaScript export: Passed

### Release Status

Development checkpoint only.

- Remaining dependency vulnerabilities require review.
- Production security approval is pending.
- Cloud hosting, trusted HTTPS origins and domain are pending.
- Android APK and signed AAB generation are pending.
- Physical Android and iOS device testing is pending.
- Razorpay live subscriptions and webhook verification are pending.
- End-to-end billing and tenant isolation testing are pending.
- Production backup and recovery verification is pending.
- Google Play Store and Apple App Store submissions are pending.

JavaScript exports are not signed APK, AAB or IPA files.

No database migration, database reset, live payment activation
or application store submission was performed by this checkpoint.

<!-- MB-SECURITY-CHECKPOINT-END -->


## Super Admin Stability Checkpoint - December 15, 2026

### Completed

- Backend health-check rate-limit exemption.
- Backend API path normalization.
- Shared Super Admin network protection utility.
- Nine administrative API request integrations.
- Safe JSON and unexpected HTML response handling.
- Bounded GET retries for temporary network failures.
- Request timeout and cancellation protection.
- No automatic retries for administrative write requests.
- Frontend API trailing-slash normalization.
- 14 network behavior tests passed.
- 8 URL normalization tests passed.
- Backend and frontend typechecks and builds passed.

### Staging Safety

- Global launch remains disabled.
- Public merchant registration remains closed.
- Live payments remain disabled.
- Staging lockdown remains enabled.
- No database changes in this checkpoint.

### Remaining Development

- Cloud runtime verification of stability changes.
- Full timeout and session revocation testing.
- Super Admin floating button cleanup.
- Professional administration interface redesign.
- Secure administrative write permissions.
- Country, state and city management verification.
- Pricing, tax and trial policy save verification.
- Mobile and tablet responsiveness.
- Cloud backup and recovery.
- Production readiness verification.

This is a development checkpoint, not a production release.

## Super Admin Enterprise UI Checkpoint - 2026-12-15

### Completed development

- Enterprise Super Admin dashboard and authentication UI.
- Responsive desktop and mobile administration layout.
- Super Admin floating install and theme controls hidden.
- Searchable global country directory.
- Enabled countries displayed first.
- Direct country service access controls.
- Inline country, state and city access management.
- Collapsible global platform controls.
- Existing administrative reason and access APIs preserved.
- Global Pricing Enterprise Pro remains pending.
- Backend typecheck and production build passed.
- Frontend TypeScript and production build passed.

### Remaining verification

- Complete browser and physical-device regression testing.
- Regional access and pricing write-operation verification.
- Subscription management enterprise UI.
- Tax configuration and trial-renewal UI improvements.
- Super Admin session and permission verification.
- Cloud backup and recovery verification.
- Production security and payment integration testing.

### Deployment status

Development checkpoint only. Production release is not approved.
Live payment activation and public registration remain subject to
separate deployment and security verification.

## Development Checkpoint - December 15, 2026 - Enterprise and Payments

### Super Admin Enterprise Pro

- Modern global pricing management.
- Regional monthly and yearly price editors.
- Unsaved change detection and discard controls.
- Subscription and payment history directory.
- Subscription search, filters and pagination.
- Country-specific tax configuration.
- Tax-inclusive and tax-exclusive calculation previews.
- Trial and grace period management.
- Renewal monitoring and mandate status filters.
- Enterprise audit log directory.
- Audit search, administrator and date filters.
- Filtered CSV export with formula injection protection.
- Responsive layouts and navigation improvements.
- Login state cleanup and scroll position corrections.
- Explicit one-month and one-year registration labels.

### One-Time Subscription Payment Foundation

- Monthly and yearly subscription period calculation.
- Decimal-based payment and tax calculations.
- Minor currency unit conversion.
- Month-end and leap-year handling.
- Existing paid period and remaining trial preservation.
- Razorpay test order creation foundation.
- Test key validation and production order blocking.
- Payment signature verification foundation.
- Gateway order and payment lookup foundations.
- Unknown gateway outcome handling without automatic retry.
- Owner and store validation for payment reservation.
- Serializable payment reservation transactions.
- Duplicate request and pending payment checks.
- Regional price and tax configuration validation.
- Existing AutoPay mandate conflict protection.
- Payment reservation audit snapshots.

### Verification

- Backend TypeScript and production builds passed.
- Frontend production builds passed.
- Earlier Super Admin automated checks passed after frontend retest.
- 11 payment calculation tests passed.
- 12 mocked Razorpay gateway tests passed.
- 3 pre-database payment reservation guard tests passed.
- Isolated test database readiness audit completed.

### Known Limitations and Pending Work

- Latest UI corrections require browser regression testing.
- Actual database payment reservation testing is pending.
- Concurrent payment request testing is pending.
- Authenticated cross-store isolation testing is pending.
- Test database tax configuration is currently incomplete.
- Dedicated payment test fixtures are required.
- Gateway order linking and reconciliation are pending.
- Captured payment verification is pending.
- Subscription activation after verified payment is pending.
- Merchant payment checkout integration is pending.
- Webhook verification and recovery testing are pending.
- Server-side logout and session security testing remain pending.
- Live payment processing remains disabled.
- Production release approval has not been granted.

### Deployment Safety

- This checkpoint is for development and staging.
- No production payment activation is included.
- No database migration is required for this checkpoint.
- Existing business prices remain unchanged.
- No actual GST configuration changes are included.
- No real payment was created during these tests.
- Environment files and private credentials must not be committed.
- Cloud deployment and runtime verification are separate steps.

## Payment Engineering Checkpoint - 16 December 2026

### Verified Foundations

- Razorpay Test Orders and Payments API authentication.
- Local test credential configuration.
- Payment reservation and order claim services.
- Synthetic order linking and reconciliation.
- Synthetic captured payment validation and persistence.
- Synthetic monthly and yearly subscription activation.
- Subscription renewal period calculation.
- Synthetic payment evidence uniqueness migrations.
- Provider payment verification foundation.
- Merchant manual checkout UI foundation.
- Backend typecheck and production build.
- Frontend production build.
- Mobile TypeScript verification.

### Pending Integration

- Actual provider test order lifecycle.
- Merchant Razorpay checkout.
- Provider-backed payment persistence and activation.
- Webhook ingestion, deduplication and reconciliation.
- Authenticated end-to-end payment testing.
- AutoPay subscription API authorization.
- Production tax and payment configuration.
- Production release approval.

### Safety

- Live payments remain disabled.
- Synthetic payments must not activate real subscriptions.
- Private environment files must not be committed.
- Payment test migrations require deployment review.
- This is a development checkpoint, not a production release.

## Payment Integration Checkpoint - 2026-12-16

### Completed and verified

- Razorpay test-mode order creation.
- Actual provider test payment verification.
- Payment signature and captured amount validation.
- Isolated subscription activation.
- Monthly and yearly subscription period calculations.
- Duplicate payment and activation protection.
- Payment recovery and reconciliation foundations.
- Signed webhook inbox foundation.
- Merchant checkout UI and API integration.
- Server-side price and consent validation.
- Owner-only checkout authorization.
- Cross-store access protection.
- Production payment execution restrictions.
- Isolated India launch configuration.
- Authenticated checkout HTTP tests: 20/20 passed.
- Backend typecheck and build passed.
- Frontend production build passed.
- Mobile TypeScript verification passed.

### Remaining work

- Fresh end-to-end merchant browser checkout.
- Automatic webhook reconciliation worker.
- Complete subscription renewal and expiry testing.
- Optional UPI AutoPay integration.
- Offline POS and physical barcode testing.
- Android and iOS device verification.
- Final production security and performance audit.

### Release status

Development checkpoint only.
Live payments remain disabled.
Production launch approval is pending.
Test database configuration and credentials are not committed.

## Payment test checkpoint â€” 28 December 2026

- Isolated Razorpay TEST manual checkout, request-ID recovery, captured-payment API reconciliation and duplicate activation replay verified.
- Separate API reconciliation evidence does not claim a checkout signature.
- Local signed webhook processing and failure/replay checks verified against an existing captured TEST payment; delivery from Razorpay to a public endpoint remains untested.
- Renewal period regression, backend/frontend builds and mobile typecheck passed.
- Fresh browser callback retest, production permissions, live payments and optional AutoPay remain pending. Only the isolated payment test database received the new migration and restricted webhook status permissions.

## O-series release verification - 29 December 2026

**Release held.** [Deployment checklist and remaining gates](docs/deployment/O-series-checklist.md).

- O.30A-D invoice search, remaining quantities, preview through submission, inventory restoration, request replay, history and store isolation passed targeted checks.
- O.30E supports partial and mixed original payments. The selected method is used first. Remaining amounts use available cash, UPI and card balances in that order. Cash reduces the open register immediately. External refunds remain pending until confirmed. No gateway transfers occur through this flow.
- O.31A-D deduct returns on the return business date. Invoice counts exclude credits and voids. Only restocked items reverse historical cost. Collections deduct completed refunds on the settlement date. Recent invoice amounts remain original face values.
- O.31E generated a PDF and reopened an Excel workbook with a negative amount in summary and detail. Visual review of all layouts remains open.
- O.31F partial regression passed. API typecheck/build, web production build and mobile typecheck passed. The web build warned about large chunks. Node PostgreSQL warned about concurrent queries on one client.

From apps/api after building, run node scripts/test-return-reports.mjs with the local .env.test configured for manabusiness_test on loopback port 5432. The test checks server identity before writes, exercises services and route handlers in a rollback-only transaction, checks contention on a second connection and verifies fixture removal. It does not test the entire HTTP middleware chain. Registration, login, pending subscription, offline cash replay, barcode lookup, purchasing, expenses and role guards passed.

Existing suites passed 43 POS industry checks, 12 renewal checks and 13 local Edge browser checks. From apps/web run node scripts/test-report-exports.cjs for export smoke checks. Physical devices, message delivery, live payments, production split billing and full recovery remain unverified. The separate disposable POS and payment database suites were excluded by database scope.

## Final local verification - 29 December 2026

**Hold paid production release.** The production subscription gate rejects ACTIVE paid subscriptions with LIVE_PAYMENT_VERIFICATION_REQUIRED. Live verification has not been implemented or approved. Split checkout remains restricted to disposable POS databases.

The follow-up HTTP suite in apps/api/scripts/test-release-http.mjs uses an ephemeral loopback server, actual authentication middleware, synthetic entitlements and one rollback-only transaction on verified manabusiness_test. Run it from apps/api after building with node scripts/test-release-http.mjs. It covers registration, login, refresh rotation and revocation, owner/manager/cashier and platform roles, subscription grace and expiry, shop isolation, ledgers, offline replay, cash and damaged returns, closing and post-close rejection. Independent transaction races remain open.

The API typecheck/build, Prisma schema validation, production web build, mobile typecheck, targeted mobile lint and local Expo Android/iOS bundle exports passed. These exports do not establish native device compatibility. From apps/web run node scripts/test-pos-browser-local.mjs --returns for the mocked 375 px and 1280 px Edge refund checks.

Production web requests now default to the site origin when VITE_API_URL is omitted. Configure a same-origin API proxy or an HTTPS API URL. Set WEB_ORIGIN to a comma-separated list of exact HTTPS origins without trailing slashes. Production API startup rejects a missing or invalid list. Supply independent JWT_SECRET and OTP_HASH_SECRET values through deployment secrets. The production template contains no new secrets.

The encrypted local backup was reopened and 153,477 rows across 54 public tables matched after a temporary-table restore. Four payment migrations remain unapplied on the test database. Their SQL bodies passed an isolated table rehearsal. See the [release gates](docs/deployment/O-series-checklist.md) and [explicit checkpoint paths](docs/deployment/O-series-files.txt).

## Independent transaction checkpoint - 29 December 2026

Run node scripts/test-return-races.mjs from apps/api after building. Unlike the rollback-only suites, this test commits short-lived synthetic shops in the verified local manabusiness_test database. It verifies database identity inside transactions, requires two PostgreSQL backend IDs and removes only its generated fixtures. The test requires a local enabled India configuration, an active plan and an open launch gate.

All three authenticated races passed. Identical and distinct return requests each produced one success, one conflict, one refund and one stock movement. A concurrent register close succeeded and blocked the refund. The drawer reconciled and the cleanup checks passed. This covers the observed transaction orderings without claiming sustained load testing.

The checkpoint branch checkpoint/o-series-20261229 is excluded from Vercel Git deployment. The checked-in API rewrite targets staging. No deployed service settings were verified. Paid production access remains blocked. Follow the [physical-device and Razorpay acceptance instructions](docs/deployment/Device-and-Razorpay-acceptance.md) and [release checklist](docs/deployment/O-series-checklist.md) before launch.

## Release certification follow-up from 6f31216

**Release hold continues.** Local split checkout now has a separate synthetic fixture guard. Only an explicitly opted-in test process using a generated shop on the verified loopback test database can use this new path. The original disposable suite keeps its own guard. Production split checkout and live paid subscription authorization remain disabled.

Run these commands from the repository root using PowerShell. The API checkout suite requires an existing local .env.test, an enabled India fixture configuration, an active plan and an open launch gate. It commits temporary synthetic rows, checks the connected database before writes and removes its own shop. Do not interrupt it. It does not contact a payment gateway.

~~~powershell
Set-Location apps/api
npm.cmd run typecheck
npm.cmd run build
node scripts/test-return-races.mjs --checkout
node scripts/test-razorpay-contract.mjs
node scripts/check-release-config.mjs --self-test
Set-Location ../web
node scripts/test-pos-browser-local.mjs --checkout
node scripts/test-pos-browser-local.mjs --scanner
npm.cmd run build
Set-Location ../mobile
npm.cmd run typecheck
Set-Location ../..
~~~

The checkout suite passed individual and mixed tenders, duplicate and conflicting retries, concurrent checkout and offline synchronization, last-unit contention, pre-commit rollback and register reconciliation. The browser runs used mocked billing responses and a simulated camera stream. The Razorpay contract suite uses ephemeral signing material, intercepted provider responses and a deliberately unavailable inbox. It checks rejection and retry behavior without transferring funds. Physical devices, genuine provider delivery and durable payment replay remain unverified.

The API configuration check inspects only process environment variables. It never loads dotenv files, prints values or opens a database connection. Run **node apps/api/scripts/check-release-config.mjs api** in the approved API configuration context. Use **web** or **mobile** instead of **api** in the corresponding build context. The checker expects an explicit verify-full PostgreSQL URL profile and dedicated HTTPS origins. Alternative managed TLS or proxy setups require separate review. The current local environment reports HOLD for all three. Staging DNS and TLS handshakes passed. No production hosting controls were inspected.

See the [updated readiness gates](docs/deployment/O-series-checklist.md) and [device, desktop, scanner, printer and Razorpay instructions](docs/deployment/Device-and-Razorpay-acceptance.md). The earlier checkpoint manifest describes the previous commit only.

## Local startup and certification status

From the repository root with app dependencies installed and apps/api/.env.test configured for loopback PostgreSQL on port 5432, run:

~~~powershell
node apps/api/scripts/start-local-stack.mjs
~~~

The launcher verifies manabusiness_test before starting the API on port 4000, Vite at http://localhost:5173 and Expo Metro on port 8081. Use a private development machine and synthetic records only. Each launch generates temporary authentication secrets. Sign in again after restarting. Press Ctrl+C to stop. Add --check for preflight or --smoke to start, check and stop all three services. The smoke test passed. Metro serves the bundle. Physical WebView testing requires a signed build and a trusted HTTPS frontend reachable from the device.

**Release remains on hold.** The genuine read-only Razorpay TEST connection check returned HTTP 401. Replace or reauthorize the test key pair through the secret manager before retrying. No order, transfer or refund was requested. Synthetic signature and checkout checks passed separately. The production database and hosting settings are unverified, the checked-in rewrite points to staging, four payment migrations require review, and paid access and production split billing remain disabled.

### Physical acceptance quick check

- [ ] Android and iPhone — install signed builds, verify trusted URL, sign-in, camera denial and retry, and offline restart with one synchronized invoice.
- [ ] Desktop and scanner — check Edge and Chrome, scan 4006381333931 once and confirm one item, one sale and one stock movement.
- [ ] Printers — print at 58 mm, 80 mm and A4. Check totals, margins and reprint without another sale.
- [ ] Verify shop switching, return stock, drawer balance and WhatsApp preview. Cancel before sending. Record device, build and redacted results using the [full procedure](docs/deployment/Device-and-Razorpay-acceptance.md).
