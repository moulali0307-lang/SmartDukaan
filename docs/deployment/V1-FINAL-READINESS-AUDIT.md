# Mana Business V1.0 final readiness audit

**Assessment date:** 31 December 2026
**Checkpoint under review:** `fe58613b` plus the current local changes recorded in this release batch
**Recommendation: NO-GO for public production launch.** Local targeted checks pass, but external provider, deployment, recovery, hardware, operational, and legal gates remain open. No production launch is authorized.

This audit classifies the evidence available in the repository and the local runs recorded below. “PASS” is limited to the stated scope. A mocked browser, synthetic record, migration clone, or service double does not prove production or provider behavior.

## Module assessment

| # | Module | Status | Evidence and limits |
| --- | --- | --- | --- |
| 01 | Authentication and registration | PARTIAL | Loopback integration suites cover registration, login, refresh, logout, role and session cases; current Edge fixture passed mocked registration/login. Deployed mail, reset delivery, session policy and external identity are not verified. |
| 02 | Super Admin and country controls | PARTIAL | API/report suites exercise Super Admin access; current Edge fixture rejected a non-admin and loaded Super Admin analytics. Country/month/year prices and limits passed 16 mocked API cases. Full control-panel actions and deployed authorization were not exercised. |
| 03 | Multi-shop and tenant isolation | PASS | Isolated POS/financial regression evidence covers cross-shop access denial and scoped reports/settings. No production tenant data was used. |
| 04 | Staff roles and permissions | PARTIAL | Local HTTP tests cover cashier/report/refund and role guards; current Super Admin browser fixture rejects a staff role. Full staff UI review on real sessions remains open. |
| 05 | Subscription plans and limits | PARTIAL | Monthly/yearly country pricing, trial lifecycle, entitlement and capacity checks use mocks/service doubles. Trusted paid activation and provider renewals are not certified. |
| 06 | Razorpay payments and AutoPay | BLOCKED | Synthetic signature/contract and inbox tests exist. Live provider credentials, provider-side mandate, cancellation, settlement and production webhook evidence are unavailable. Live payment remains disabled. |
| 07 | POS billing and invoice accuracy | PARTIAL | POS HTTP/split tests cover totals, retries, duplicate requests, concurrency and rollback on disposable databases. Hardware receipt acceptance is open. |
| 08 | Barcode scanning and generation | PARTIAL | Generated-code and simulated camera/browser checks passed historically. Physical camera and external scanner devices are not evidenced. |
| 09 | Products, categories and pricing | PARTIAL | Owner registration/lookup/other-shop exclusion and plan pricing tests passed locally. Full hosted role and catalog acceptance is pending. |
| 10 | Inventory and stock movements | PASS | Isolated integration evidence covers stock movement, final-unit contention, rollback and return restoration. Physical receiving workflow acceptance remains open. |
| 11 | Customers and credit ledger | PARTIAL | Local business-operation regression evidence covers credit and repayment. No user acceptance or hosted records were tested. |
| 12 | Suppliers and purchases | PARTIAL | Local business-operation tests cover purchase, supplier payment and receive replay. Full device and hosted acceptance remains open. |
| 13 | Cash register and reconciliation | PASS | Isolated regression covers drawer totals, close/replay, negative balance guards and return adjustment. Physical cash-count reconciliation is not evidenced. |
| 14 | Returns and refund accounting | PASS | Partial/mixed returns, duplicate protection, concurrency, register effects, report adjustment and forced transaction rollback passed in isolated database tests. External bank refunds are manual and not provider-verified. |
| 15 | GST, tax and currency precision | PARTIAL | INR return/tax totals and currency-separated analytics passed targeted tests. Cross-country tax rules, rounding and business-owner sign-off are incomplete. |
| 16 | Reports, dashboard and profit calculations | PARTIAL | Local financial suites cover return-adjusted sales, tax, cost/profit and dashboard totals. Current Super Admin browser fixture checked INR/USD revenue stream separation only; broader screen/data acceptance remains open. |
| 17 | PDF, Excel and invoice printing | PARTIAL | Export smoke checks and generated PDF/workbook evidence are recorded. Large ExcelJS chunk warning remains; printer output and full workbook reconciliation on devices are not verified. |
| 18 | WhatsApp invoice sharing | PARTIAL | Invoice URL generation and encoded preview passed. Current mobile navigation mock permits supported WhatsApp handoff. No message was sent and app handoff/delivery is unverified. |
| 19 | Offline POS and synchronization | PARTIAL | Browser/API regression covers offline replay, account scoping, conflict and duplicate prevention. Signed-device close/reopen/reconnect is still pending. |
| 20 | Mobile responsiveness and WebView | PARTIAL | Dashboard, POS and Super Admin mocks passed overflow checks at 375/768/1366 px; WebView navigation mock and mobile TypeScript pass. This is not an all-screen visual audit or physical device check. |
| 21 | Themes and language support | PARTIAL | The current browser contrast regression exercises Pricing and shared application controls, tables, badges, chart labels, invoice preview and dialogs across ten premium themes at 375/768/1366 px. Every route and all language/currency/timezone combinations are not covered. |
| 22 | Security and sensitive-data protection | PARTIAL | Local role, tenant, CORS/security-header and secret-safety checks are recorded; proposed checkpoint still requires final scanner review. Hosted secrets, threat assessment and dependency advisories are not verified. |
| 23 | Database backup and recovery | PARTIAL | Encrypted local backup integrity and isolated logical/schema restore rehearsals are recorded. Current hosted database and uploads recovery, roles, sequences and measured recovery objectives are not certified. |
| 24 | Performance and concurrency | PARTIAL | Checkout, offline replay, last-stock-unit and refund races passed isolated tests. Representative staging load tests and capacity evidence are absent. |
| 25 | Hosting, SSL and deployment | BLOCKED | Render/Vercel runbooks exist; Railway frontend, API and database settings are prepared in the runbook only. Railway dashboard, ingress gate, auto-deploy state, TLS identity and hosted health remain unverified. |
| 26 | Monitoring and error handling | BLOCKED | Local health endpoint and error/retry tests exist. Production log access, alert routing, SLOs and incident owner are not verified. |
| 27 | Safe software updates and rollback | PARTIAL | Compatible migration/rollback guidance exists. No current hosted rollback rehearsal or approved rollback owner/evidence is available. |
| 28 | Customer data preservation during upgrades | PARTIAL | Isolated clone data hash/count comparisons and migration integrity checks are documented. No current hosted backup or staging data comparison was performed in this batch. |
| 29 | Privacy policy and terms readiness | NOT IMPLEMENTED | No public privacy policy or terms route/content was found in the audited web pages. Legal text and data-retention/disclosure review are required before launch. |
| 30 | Complete end-to-end regression testing | PARTIAL | Targeted API, web, mobile and mocked Edge checks passed; no complete deployed end-to-end run across all roles/devices/providers exists. |

## Verified in this batch

- API `npm run typecheck` and `npm run build` passed.
- `node scripts/test-country-plans.mjs` passed 16 synthetic cases for country currency, monthly/yearly selection, first and pending subscriptions, user/shop caps and timezone rollover. No database was used by this test.
- Web `npm run build` passed TypeScript and production bundling. Vite reported the existing 927 kB ExcelJS chunk warning; SEO generation reported `Release pending verified website origin or public email` because those public values are not configured.
- Mobile `npm run typecheck` and `node test-navigation.cjs` passed. The test mocks WebView dispatch and native link handling.
- Edge `node scripts/test-pos-browser-local.mjs --batch2` passed mocked registration/login, country and business selection, dashboard loading/error/retry/empty states, empty checkout and ten themes on Dashboard/POS at 375/768/1366 px.
- Edge `node scripts/test-pos-browser-local.mjs --super-admin` passed mocked non-Super-Admin rejection/session logout; Super Admin dashboard and merchant/subscription revenue separation; INR/USD display; and 375/768/1366 px overflow checks. The test found and fixed the unscrollable analytics table wrapper.
- Browser tests used a loopback Vite fixture, isolated temporary Edge profiles and synthetic data. Their runner now records timestamped diagnostics and captured stdout/stderr. No database, API host, provider or external payment was contacted.
- The mobile/WebView, Super Admin and subscription-capacity working-tree changes were included in this reviewed batch. Previously verified merchant-payment integration tests were not repeated.

## Text visibility and theme compatibility

- Fixed pricing cards to use active theme surface/text tokens, so prices no longer inherit pale theme text over fixed white cards. Country controls/options, currency figures, monthly/yearly selection, savings, labels, badges, disabled checkout copy and focus indicators now use theme-aware colors. Checkout remains disabled.
- Darkened the muted token in Pearl White and Arctic Silver to meet 4.5:1 on page and card surfaces. Added readable semantic status text tokens for transaction/inventory badges, movement values, export labels, errors and chart labels. Preserved receipt/invoice paper styling.
- Improved disabled controls without changing their state or behavior. Added theme surfaces and readable foregrounds for transaction tables, inputs, dialogs and disabled labels. Darkened the green/orange Inventory card gradients so white small text remains legible.
- Edge contrast regression uses computed rendered colors. It checks Pricing plus shared app controls, tables, status badges, chart labels, invoice preview and dialog content under all ten themes: Signature Emerald, Royal Blue, Luxury Gold, Midnight Purple, Pearl White, Ocean Breeze, Rose Premium, Graphite Black, Sunset Orange and Arctic Silver. It checks widths 375, 768 and 1366 px, INR/USD and monthly/yearly amounts, selected/unselected controls, focus rings and disabled checkout. Every checked normal-text pair met 4.5:1; gradient-card text met at least 3:1. Theme hover rules were reviewed for token use.
- The automated fixture checks shared style contracts and selected real pages; it is not a pixel-by-pixel audit of every route or physical/PWA standalone rendering. Printer output remains a manual check.

## Critical launch blockers

1. Keep production launch on HOLD until authorized operators inspect target hosting, database identity/TLS, secret manager, mail, CORS and health status.
2. Keep live merchant payments, platform charges, AutoPay and Razorpay Route disabled until provider approval, KYC, durable merchant webhook verification, trusted reconciliation and separate payment authorization are complete.
3. Supply verified public domain/contact data and complete privacy policy and terms review before public SEO/indexing or launch.
4. Complete signed Android/iOS and real-device browser, camera/scanner, offline reconnect, printer and WhatsApp handoff tests.
5. Verify a current encrypted hosted database plus uploads backup with an isolated restore, including roles, sequences, invoice continuity, inventory and cash balances; record recovery objectives.
6. Establish monitoring, alert ownership, load limits, dependency review, rollback owner and a release window.
7. Railway service access/target, ingress protection, TLS behavior, staging secrets, runtime validation of the target-bound Super Admin bootstrap and branch auto-deploy disablement are unknown. See [private Railway staging preparation](Railway-private-staging.md).

## Remaining tasks, prioritized

### P0 — before any public launch

- Obtain the owner-approved privacy policy and terms; verify data processing, deletion, retention, export and support contact information.
- Review actual staging migration inventory and permissions, obtain a fresh encrypted backup, and restore database plus uploads into a separate authorized recovery target.
- Complete safe host config checks for exact origin, SSL, DB, role, health, mail, secret storage and lockdown; verify no mock/payment/offline test flags are enabled.
- Keep provider tests in an approved sandbox and complete missing merchant provider verification only after supported integration and provider credentials exist.
- Run signed Android/iOS builds on real devices; record model/OS/build/SHA and test POS, reconnect, scanner, camera, printers, exports and cancelled WhatsApp share.
- Set monitoring and rollback owners and complete an approved load/error exercise.

### P1 — before general availability

- Review all authenticated workflows across owner, manager, staff and Super Admin, all supported themes, currencies, timezones and screen sizes.
- Reconcile PDF/Excel exports against approved fixtures and actual print layouts; reduce or explicitly accept the ExcelJS bundle warning.
- Test region-specific GST/rounding and return policy with the business owner.
- Complete full end-to-end staging acceptance after a separately authorized, private staging deployment.

### P2 — post-launch improvements

- Add dependency update and vulnerability review cadence, service-level targets and documented incident drills.
- Improve large export loading/download behavior after measuring representative data sizes.
- Broaden automated accessibility, visual regression and timezone/locale coverage.

## Staging and release recommendation

**Private Railway staging readiness: PREPARED, NOT CONFIGURED.** The runbook now specifies Railway Website, API and PostgreSQL settings, exact environment variables, ingress protection and read-only Super Admin lockdown. A one-time bootstrap script requires an explicit staging opt-in and verifies private Railway hostname, DB/role and TLS before account creation, but its live staging target has not been available for runtime validation. The Railway project, ingress gate, secrets and disabled auto-deploy state have not been verified. No deployment occurred.

**GitHub checkpoint readiness: code review and internal checks passed for the current changes, but push is held until Railway auto-deploy is confirmed disabled for the checkpoint branch.** Vercel explicitly disables this branch; Railway trigger configuration is unknown, and Railway documents that linked branches may deploy automatically on push.

**Production readiness: NO-GO / HOLD.** The product has strong local regression evidence, but the critical external and legal launch gates above are incomplete. No tests establish live payment/provider behavior, public hosting readiness, signed-device compatibility, or complete disaster recovery.
