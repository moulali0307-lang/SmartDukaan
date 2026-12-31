# Mana Business release checklist - 29 December 2026

**Hold deployment until the outstanding gates have evidence and release approval.**

## Batch 2

- [x] From apps/api after building, node scripts/test-country-plans.mjs exercised 16 mocked plan selections across INR and USD, monthly and yearly, first and pending plans, shop and user limits. A read-only local clone check found nine active price rows across three countries, all positive with matching currencies.
- [x] node scripts/test-mandate-lifecycle.mjs exercised simulated consent, 14-day trial, cancellation replay, blocked renewals, success, failure, grace expiry, seat limits and feature mapping. The test uses in-memory service doubles only.
- [x] node scripts/test-inbox-retry.mjs used the restricted local payment test runtime, synthetic signatures and disabled fetch. Two synthetic failed-payment events remain in the dedicated inbox. Concurrent delivery, reconnect, changed content, payload replay, active and expired claims and failed-state recovery passed. Supply the restricted test URL only through the process environment. Never reuse a hosted database.
- [x] From apps/web, node scripts/test-pos-browser-local.mjs --batch2 exercised mocked registration and login, country, business type and pricing selection, dashboard loading, error, retry and empty states, empty checkout, and ten theme selections on Dashboard and POS at 375, 768 and 1366 px. Width and token assertions do not establish visual quality on every screen. Existing receipt and WhatsApp URL evidence remains applicable.
- [x] From apps/mobile, node test-navigation.cjs exercised the installed WebView dispatcher with mocked native links. Confirmed blocking untrusted schemes, credential-bearing URLs and unconfigured release startup. Typecheck and both offline platform exports passed.
- [x] Final remaining batch reran the loopback Edge Batch-2 fixture with captured timestamped stdout/stderr and passed all three result groups. A separate `--super-admin` fixture rejected a non-admin session, loaded separated merchant/subscription analytics, checked INR/USD and verified no horizontal overflow at 375, 768 and 1366 px. The test found and fixed the analytics table wrapper overflow.
- [x] The API plan selection route now checks shop and active-user limits before either first subscription creation or pending-plan changes. API build/typecheck and `node scripts/test-country-plans.mjs` passed 16 synthetic cases.
- [x] Private Railway API/database staging instructions are prepared in `Railway-private-staging.md`. No Railway project was accessed or deployed; verify private project, SSL identity, secrets and disabled branch auto-deploy before staging or push.
- [ ] Verify signed devices, camera, offline reconnect, printers, WhatsApp app handoff and visual acceptance. Confirm provider-side UPI AutoPay consent, cancellation and settlement, genuine signed delivery and provider recovery in a separately approved environment. Live payments remain disabled.

## Local evidence

- [x] API typecheck and build, web build and mobile typecheck.
- [x] Synthetic return of 118 against 236 collected. Cash reduced by 38 and card pending for 80. After confirmation, collections were 118, tax 18, pretax revenue 100 and cost 60.
- [x] Duplicate replay, conflicting payload, concurrent insert lock, full return, over-return rejection, return-only month, void exclusion and transaction rollback.
- [x] Edge offline queue, reconnect, account isolation, receipt output, PDF blob and WhatsApp URL generation. No message sent.
- [x] Authenticated loopback HTTP with synthetic fixtures and forced rollback. Registration, refresh rotation, invalid origins, logout, cashier limits, suspended stores, two-store isolation, Super Admin and support sessions, subscription grace and expiry passed.
- [x] Customer credit and repayment, supplier purchase and payment, purchase receive replay, expense replay and conflict, barcode search, offline conflict and replay, negative drawer protection, damaged returns, historical costs, close replay and closed-register rejection passed.
- [x] Edge mocked refund screens at 375 and 1280 px. Mobile TypeScript and targeted ESLint passed. Expo exported Android and iOS JavaScript bundles locally.
- [x] Local HTTPS origin validation, development and production URL defaults, Prisma validation and top-level runtime dependency tree checks passed. This did not audit deployed secrets or dependency advisories.
- [x] PostgreSQL 18 custom backup of local manabusiness_test encrypted with Windows CurrentUser DPAPI outside Git. Reopened the encrypted archive, restored public table data to temporary tables, compared all 153,477 rows across 54 tables in both directions, then rolled back. Keep access to the original Windows profile. This drill used existing table definitions and did not restore a standalone server, roles, sequences or uploads.
- [x] 31 of 35 local migrations recorded with no unresolved failures. Rehearsed the remaining four SQL bodies against a temporary copy of SubscriptionEvent with rollback. No migration history changes. The pending migrations cover synthetic capture and activation uniqueness, provider payment uniqueness and API reconciliation evidence.

See the [device and Razorpay sign-off procedure](Device-and-Razorpay-acceptance.md). The Vercel API rewrite currently points at staging. Confirm the intended production destination separately before any release.

## Follow-up certification on checkpoint 6f31216

- [x] A scoped shop in verified loopback manabusiness_test passed cash, UPI, card, two-way and three-way splits. Tested disabled configuration, disabled card, amount precision, payment order normalization, duplicate methods, changed payload and actor conflicts.
- [x] Two database backends raced on checkout, offline replay and the final stock unit. Assertions verified one logical transaction and stock movement. A forced failure after sale insertion rolled back invoice numbering, stock, movements and payment rows. The drawer closed at 525 with no difference. Synthetic shops were removed.
- [x] Edge billing screen with mocked responses checked one-paisa underpayment, two and three methods, duplicate clicks and checkout journal clearance. Edge scanner decoded generated EAN-13 video and handled missing APIs, denial, retry, absent cameras and track release.
- [x] Synthetic Razorpay transport and loopback webhook contract checks passed. No provider request, provider inbox write or subscription activation occurred. Verify genuine provider test credentials, callback, durable webhook deduplication and reconciliation separately in an approved environment.
- [x] Configured staging frontend and API hosts resolved and passed TLS 1.3 certificate verification. No production database connection was attempted. API and web builds, mobile typecheck and local Android and iOS Expo exports passed.
- [ ] Run the offline configuration checks with actual authorized deployment settings. This workspace lacked production values. Replace the staging API rewrite before using this configuration for production. Confirm the mobile build receives its trusted URL and prevent untrusted initial setup on distributed builds.

## Before approval

- [ ] Resolve the paid production access gate in subscriptionGate.service.ts with approved LIVE verification. Verify trusted payment evidence and renewal end to end before enabling paid access. Keep test payment execution and real transfers disabled during local testing.
- [ ] Review the four unapplied migrations and actual target migration history. Validate constraints, ownership and deployment permissions on an authorized isolated target before applying anything.
- [x] Independent serializable HTTP races on two PostgreSQL backends passed for identical and distinct request IDs, and register close against a refund. One request succeeded and the other received 409 in each pair. Replays, stock movements, drawer totals and scoped cleanup passed.
- [ ] Obtain separate approval for production split billing. The local fixture guard is test-only. The disposable POS and provider suites remain excluded. Two older suites have updated refund assertions and passed syntax checks only.
- [ ] Verify live host HTTPS, allowed origins, cookie behavior, secret manager entries, email delivery, least privilege, dependency advisories, monitoring and alert ownership. Review the large web chunk and PostgreSQL driver warnings and run representative load tests.
- [ ] Review cross-country tax rounding, negative returns and report layouts with the business owner. Test supported regions and timezones beyond India.
- [ ] Verify Android and iOS signed builds, offline reconnect, camera scanning, printer sizes and WhatsApp handoff on physical devices. Require approval before sending anything.
- [ ] Obtain an authorized encrypted deployment backup including uploads, then restore on a separate approved recovery target. Validate schema, permissions, sequences, invoices and stock. Record recovery time and recovery point.
- [ ] Review the exact checkpoint file list, including prior register and return changes. Retain previous API and web artifacts. Obtain explicit release approval and define a maintenance window.

## Approved rollout only

- [ ] Deploy compatible artifacts, verify health and authentication, then reconcile reports and register balances against known baselines. Monitor duplicate requests, stock conflicts and error rates.
- [ ] On mismatch pause writes, retain logs and request IDs, revert compatible application artifacts and reconcile in-flight offline requests. Require separate authorization for any database recovery. Never replay external transfers automatically.
