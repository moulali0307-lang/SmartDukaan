# Device and Razorpay acceptance

All boxes are open. Use a separate record for each build and platform. Record the commit, build ID, UTC time, device model, OS, browser or WebView, tester, observed result and redacted evidence. Stop on a wrong environment, real customer data, an unexpected transfer, a duplicate invoice or an unexplained balance. Keep receipts and provider IDs in restricted evidence storage. Never put tokens, cookies, credentials or personal details in Git.

## Physical devices

Use a signed internal build on one Android phone and one iPhone. Repeat the browser steps in Chrome on Android and Safari on iOS. Use a private HTTPS test frontend whose API connects only to verified local manabusiness_test. Check the actual hostname, API routing and database identity first. The checked-in Vercel rewrite targets staging. Do not connect this exercise to that backend. Use synthetic users, sandboxed test records and no real money.

- [ ] Install the build, open the trusted test URL, confirm HTTPS and confirm that external navigation cannot replace the trusted shop. Record whether the production URL is pinned. Log in as owner, sign out, reopen and confirm the previous session cannot resume. Log in as cashier and confirm restricted reports and refund controls are inaccessible.
- [ ] Prepare shop A in INR and Asia/Kolkata with tax disabled, a cash drawer opening of 200 and a product at 100 with stock 5. Use a printed EAN-13 barcode 4006381333931. Set up shop B with a different product using that same code. Record both starting quantities.
- [ ] Deny camera permission first. Verify manual lookup works. Re-enable camera access in system settings, scan once and verify one matching line in A. Bill one unit for synthetic cash 100. Record invoice ID, stock 4 and expected drawer 300. Close and reopen the app and verify the invoice still exists once.
- [ ] With offline capture and sync enabled only for this test, cache the product, enable airplane mode and record one offline cash sale of 100. Force-close and reopen. Check that the same pending draft survives. Restore connectivity, synchronize twice and verify one new server invoice, stock 3 and drawer 400. If offline startup fails, record it as a failure. Switch to B and check there is no A draft, invoice or stock leakage.
- [ ] Back in A as owner, return the first unit as resellable. Verify one refund of 100, stock 4, drawer 300, net sales 100 and zero tax. Retry the original request after an interrupted response and verify no additional movement. Close at 300 and verify zero difference. Check the second invoice cannot be refunded against the closed drawer.
- [ ] On an existing synthetic mixed-payment invoice, select a refund preference and inspect the per-method amounts. Confirm only cash immediately changes the register. Do not manually confirm any external transfer. Record split checkout as blocked until its separate gate is cleared.
- [ ] At portrait and landscape widths verify keyboard access, scrolling, amount visibility, back navigation and reconnect. Print the synthetic receipt on 58 mm, 80 mm and A4 devices. Compare item, tax, total, payment breakdown and margins. Download the PDF and workbook and compare both to the report. Open WhatsApp sharing, verify recipient and encoded invoice, then cancel before sending. Delivery requires approval and a controlled recipient.
- [ ] Record pass, fail or blocked for every step on each platform. Reconcile remaining test records with the fixture owner. Retain redacted evidence and any failure request IDs.

## Razorpay live certification

This checklist grants no authorization for payments, refunds, production writes or deployment. The current production gate denies ACTIVE paid subscriptions. The local test webhook is unsuitable for live traffic. Keep the release on hold until the following prerequisites and approvals are recorded.

### Before live access

- [ ] Assign merchant, engineering and finance reviewers. Verify merchant activation, approved domain, settlement account and capture policy. Obtain written authorization specifying account, payer, maximum amount, timing, permitted payment method, refund scope and stop conditions.
- [ ] Implement and review trusted live evidence before enabling paid access. Bind each order to the authenticated store, owner, request ID, plan, billing cycle, currency, server-calculated amount and consent. Keep test and live evidence separate. Review all four pending migrations and recovery procedures.
- [ ] Verify production HTTPS routing, exact origins, secret manager entries and rotation. Ensure the key secret and webhook secret stay server-side. Configure a dedicated live event endpoint. Review [Standard Checkout verification](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps) and [webhook handling](https://razorpay.com/docs/webhooks).
- [ ] In test mode verify cancellation, failed payment, authorized-only state, altered callback, lost callback, duplicate or out-of-order events, expired sessions and wrong-store access. Validate signatures using the stored order ID and the provider SDK. Validate the webhook against the original raw body, deduplicate event IDs and persist accepted events before acknowledging. Verify retry and recovery after interruption.

### Only after separate live approval

- [ ] Use one authorized low-value purchase. Record masked order and payment references. Confirm checkout signature and independent provider retrieval. Compare account, order, amount in minor units, currency and captured status before allowing exactly one subscription activation. A redirect or authorization alone is insufficient.
- [ ] Compare invoice, tax, subscription period and entitlement to the provider record. Confirm exactly one activation even when a callback and webhook both arrive. Check the payment cannot activate another store. Observe the real settlement and reconcile gross amount, fees, taxes, adjustments and net bank credit.
- [ ] Only with explicit refund approval, verify the allowable remaining amount and submit the approved refund once. On timeout retrieve the original status before considering a retry. Track the provider refund ID through pending, processed or failed states. Reconcile the ledger and any credit note. Confirm payer receipt separately. Never treat a POS refund confirmation as proof of a gateway transfer.
- [ ] On discrepancy suspend further checkout, retain evidence, reconcile pending orders and notify the designated reviewer. Do not replay transfers. Require merchant, engineering and finance sign-off before lifting the hold. Certify recurring mandates and renewals separately if offered.
