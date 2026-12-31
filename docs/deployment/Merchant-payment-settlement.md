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

The API contract test checks UPI ID and manual settlement input validation, owner-only settings payload separation, and unique reference formatting. Typecheck/build checks do not exercise the database or provider. Database integration, concurrent settlement/refund, webhook-to-merchant-payment, and live merchant-provider verification remain pending until an isolated disposable test database and provider-approved test environment are available. Live payments remain disabled.
