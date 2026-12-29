# Mana Business release checklist - 29 December 2026

**Hold deployment until the outstanding gates have evidence and release approval.**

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

## Before approval

- [ ] Resolve the paid production access gate in subscriptionGate.service.ts with approved LIVE verification. Verify trusted payment evidence and renewal end to end before enabling paid access. Keep test payment execution and real transfers disabled during local testing.
- [ ] Review the four unapplied migrations and actual target migration history. Validate constraints, ownership and deployment permissions on an authorized isolated target before applying anything.
- [x] Independent serializable HTTP races on two PostgreSQL backends passed for identical and distinct request IDs, and register close against a refund. One request succeeded and the other received 409 in each pair. Replays, stock movements, drawer totals and scoped cleanup passed.
- [ ] Keep split checkout disabled until its guarded integration suite can run under separately approved isolation. Existing disposable POS and provider database suites were excluded. Reconcile their old blocked-refund expectations with the O-series contract before using them as release gates.
- [ ] Verify live host HTTPS, allowed origins, cookie behavior, secret manager entries, email delivery, least privilege, dependency advisories, monitoring and alert ownership. Review the large web chunk and PostgreSQL driver warnings and run representative load tests.
- [ ] Review cross-country tax rounding, negative returns and report layouts with the business owner. Test supported regions and timezones beyond India.
- [ ] Verify Android and iOS signed builds, offline reconnect, camera scanning, printer sizes and WhatsApp handoff on physical devices. Require approval before sending anything.
- [ ] Obtain an authorized encrypted deployment backup including uploads, then restore on a separate approved recovery target. Validate schema, permissions, sequences, invoices and stock. Record recovery time and recovery point.
- [ ] Review the exact checkpoint file list, including prior register and return changes. Retain previous API and web artifacts. Obtain explicit release approval and define a maintenance window.

## Approved rollout only

- [ ] Deploy compatible artifacts, verify health and authentication, then reconcile reports and register balances against known baselines. Monitor duplicate requests, stock conflicts and error rates.
- [ ] On mismatch pause writes, retain logs and request IDs, revert compatible application artifacts and reconcile in-flight offline requests. Require separate authorization for any database recovery. Never replay external transfers automatically.
