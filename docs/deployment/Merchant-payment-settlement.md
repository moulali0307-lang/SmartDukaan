# Merchant payment and settlement behavior

## Merchant destination and checkout

Shop owners configure a shop UPI ID in **Settings → Billing & POS**. The destination is accepted only for shops registered in India with INR currency. Managers and staff cannot change it. Cashiers can read the destination in POS to display a payment request. The app does not collect or route customer funds.

POS builds the UPI QR locally from the configured shop destination and the current payable amount. Cash, UPI and external card-terminal collections are recorded as **manual confirmations**. A QR scan, screenshot, app return, or entered reference does not count as provider verification. Provider verified payment status is reserved for an approved merchant provider integration; none is enabled for customer sales.

Every payment gets a unique Mana Business transaction reference. Payment confirmation and bank settlement are stored separately. UPI/card settlement can be marked settled only by an owner or manager who enters a bank settlement reference; this is labelled manual and is not independently verified by Mana Business. Cash cannot be marked as bank settled.

Refunds continue to use the existing return workflow. External UPI/card refunds remain pending until an owner or manager records the external refund reference. That action is manual and audit logged. Cash refunds retain the existing cash-register workflow. Store reports include payment confirmation/settlement status and export through the existing PDF/Excel report flow. Super Admin aggregates merchant sales payments separately from paid subscription revenue.

## Provider boundary

Razorpay Route is disabled. No Route credentials, live merchant payment API call, automatic settlement assertion, or provider KYC/approval state is configured. Do not enable Route until provider approval, merchant KYC, reviewed credential storage, verified webhook handling, and isolated integration tests are complete. Subscription payment credentials must not be used as a merchant destination.

## Schema rollout

The migration `20261231120000_merchant_payment_ledger` adds a merchant UPI setting, transaction references, manual/verified payment status fields, separate settlement fields, refund confirmation metadata, indexes, and audit records. It initializes existing payment rows as manually recorded and unreconciled, and assigns transaction references without changing amounts or sales. Apply only through the approved migration rehearsal and staging process after confirming a current backup and exact database identity. No migration was run as part of this local implementation.

## Verification

The existing `manabusiness_test` configuration was inspected read-only: loopback PostgreSQL, non-superuser test role, no CONNECT privilege to `manabusiness`, and 31 applied migrations. It was not changed. The integration runner creates two uniquely named databases from `template0`, checks host/database/role identity, applies all repository migrations, verifies all 36 migration checksums, and keeps both databases for inspection; it never drops them. Run after an API build with `npm run test:merchant-payment-integration` from `apps/api`.

Verified disposable databases `mb_mp_rehearsal_47ea0daeafbc`, `mb_mp_rehearsal_43cea559d7a6`, `mb_mp_rehearsal_63a432c0fb27`, and `mb_mp_rehearsal_3272342a20e1` passed the 36-migration rehearsal. The authenticated POS HTTP suite passed 36 assertions, the mixed-payment POS suite passed 43 assertions, the business ledger/report suite passed 25 assertions, and the refund rollback rehearsal passed. Coverage included owner-only merchant settings, cross-shop sale and settings isolation, manual cash/UPI/card status, unique payment references, duplicate checkout replay, manual settlement replay and cross-shop denial, mixed payment amount mismatch, mixed refunds, rollback, stock/drawer invariants, offline replay, store payment reports, and Super Admin currency-separated merchant/subscription revenue. The contract test passed VPA, settlement-reference, and reference-format checks.

Merchant-specific signed webhook replay and provider-verified amount/currency checks remain **blocked**: there is no merchant provider webhook integration or approved merchant test credentials. Existing subscription webhook coverage does not prove merchant sale payment verification. No QR scan or screenshot is treated as evidence. The Super Admin financial view builds and separates merchant flows from subscription revenue, but no live provider settlement was tested. Live payments and Razorpay Route remain disabled.
