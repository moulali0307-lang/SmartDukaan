# Mana Business

Smart retail billing, inventory and business management platform.

Mana Business is a multi-tenant retail management application designed
for small shops, supermarkets and growing businesses.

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
