# Vercel payment and delivery setup

Set these **server-side** environment variables in Vercel for each deployment environment:

| Setting | Purpose |
| --- | --- |
| `APP_URL` | Public HTTPS storefront URL. SabPaisa callbacks and email links use this origin. |
| `FIREBASE_DATABASE_URL` | Firebase Realtime Database URL. |
| `FIREBASE_DATABASE_AUTH` (or `FIREBASE_DATABASE_SECRET`) | Existing private Firebase Realtime Database REST credential. It must keep working after database rules are locked. A short-lived user ID token is unsuitable for a permanent Vercel server. No Firebase Admin SDK is installed. |
| `SABPAISA_CLIENT_CODE`, `SABPAISA_API_KEY`, `SABPAISA_SECRET_KEY` | SabPaisa PG 3.0 credentials (`CLIENT CODE`, `API KEY`, `SECRET KEY`) for the selected environment. Optional `SABPAISA_WEBHOOK_SECRET` defaults to `SABPAISA_SECRET_KEY`. |
| `SABPAISA_ENV` | `test` for staging/UAT credentials, `prod` for live credentials. Set this explicitly for each Vercel environment. |
| `RESEND_API_KEY`, `RESEND_FROM_EMAIL` | Resend key and a sender on a verified domain. Needed for purchase email. |
| `CRON_SECRET` | Private secret used by Vercel Cron to authenticate the daily recovery request. |
| `PRODUCT_DOWNLOAD_URL_<PRODUCT_ID>` | Private HTTPS or complete MEGA ZIP source for each sold product; replace punctuation in the ID with `_` and uppercase it. |

Use separate SabPaisa staging and live credentials. A successful staging transaction cannot be retrieved with live credentials, and vice versa. Redeploy after changing Vercel environment variables. If `SABPAISA_ENV` is omitted, the application defaults to `test`. The scheduled recovery runs once daily at 03:00 UTC, which also fits Vercel Hobby plans. Signed payment webhooks and return callbacks are verified immediately; the server's automatic Status Enquiry lookup and cron cover missing callbacks or temporary database and email errors.

For server-to-server notifications, configure SabPaisa to send signed webhooks (`X-SabPaisa-Signature`) to `https://<your-app-domain>/api/payments/sabpaisa/webhook` in the corresponding staging or live dashboard. Browser return callbacks hit `https://<your-app-domain>/api/payments/sabpaisa/callback`. Both routes validate HMAC-SHA256 signatures using `SABPAISA_SECRET_KEY` / `SABPAISA_WEBHOOK_SECRET`, verify `merchant_txn_id` and amount, and confirm payment via Status Enquiry (`/api/v2/payments/enquiry`) when `status === 'SUCCESS'` (`statusCode === '0000'`). Unsigned or malformed webhooks are rejected.

The checkout shows **Payment Successful** once the server order is confirmed paid, even while file delivery or email is still being prepared. It shows **Payment Pending** when SabPaisa has not confirmed an outcome and **Payment Failed** for a verified failure report (`status: 'FAILED'`, `'EXPIRED'`, `'CANCELLED'`, etc.). A browser return alone never grants downloads. Checkout creates a server-to-server SabPaisa PG 3.0 session (`POST /api/v2/payments`) and redirects the buyer to the validated SabPaisa HTTPS checkout URL with the per-session `clientSecret` returned by the gateway (not the merchant secret key); callback, webhook, and Status Enquiry lookup share the same paid-order completion logic. Deterministic purchase/download IDs and a Resend idempotency key avoid duplicate delivery when notifications overlap.

The order stores the buyer's full name, phone, India country, purchased items, original checkout time, payment initiation time and IP, terms acceptance time and policies, and request ID in Firebase. Client IP depends on Vercel's forwarded client IP header and can be absent if no valid IP is available.

Customer accounts use a passwordless, browser-stored dashboard backed by an HTTP-only `sid` cookie and localStorage. Admin access uses server-verified admin credentials at `/admin`.

## Lock Firebase rules before taking more payments

The live database was found readable without authentication on 2026-09-24: anonymous shallow reads of `users` and `orders` both returned existing record keys. Do not use open rules for this server. The repository includes [database.rules.json](database.rules.json), which denies all direct client reads and writes. Before applying those rules, confirm that the existing `FIREBASE_DATABASE_AUTH` or `FIREBASE_DATABASE_SECRET` is a privileged REST credential that can still read and write with closed rules. Then apply the rules in the **Firebase Realtime Database Rules** tab. This repository does not deploy Firebase rules automatically.

After applying rules, an unauthenticated request to `users.json` and `orders.json` must be denied. Then check `/api/firebase-status` and create a synthetic account/order in a safe test environment to confirm Vercel can still write. Never paste the service account JSON, database secret or customer records into a support chat or commit.

## What Firebase stores

An order is written atomically to `orders/<orderId>` and `users/<userId>/orders/<orderId>`. Once payment starts, the same write also saves `paymentTxnIndex/<clientTxnId>` so callbacks and webhooks can find it without scanning all orders. Older orders still use the original lookup fallback. After SabPaisa confirms the transaction ID and amount, the order receives `paymentVerifiedAt` and an immutable `invoiceNumber` (`INV-<orderId>`). Fulfillment creates mirrored `purchases` records and account download records, then adds `fulfilledAt` and `deliveredAt`. Purchase email attempts and Resend's accepted message ID are in `order.emailDelivery`. Audit entries have their own timestamp in `auditLogs`, `orderAuditIndex`, and user activity. Email links and download tokens are stored in Firebase with expiry and usage metadata. The invoice PDF is generated from the paid order; its number and payment time come from that record.

The customer's delivery email is their checkout email. The dashboard retains downloads and offers an authenticated invoice PDF when email delivery is delayed. Profile changes and newsletter subscriptions are also saved through server routes into Firebase. Resend accepting an email does not prove it reached the inbox; check the Resend delivery events and the recipient's spam folder if the order records `emailDelivery.status: sent` but no message arrives.

After successful payment and delivery, the purchase email contains the order number and paid date, purchased product names and amounts, total, expiring private download links, a private invoice link, dashboard link, and support/policy links. It attaches the PDF invoice/receipt. The email does not include the customer's IP or terms consent record; those stay in Firebase for the order audit. `emailDelivery.status: sent` means Resend accepted the request, not that the recipient opened the message.

## Verification after deployment

1. Confirm `/api/firebase-status` reports `connected: true` on the deployed site. This is a connectivity check, not a complete data audit. Verify the server's REST credential can read and write after rules are closed.
2. Make a small SabPaisa **test** purchase on a Preview deployment configured with `SABPAISA_ENV=test`. Check the order in Firebase for `paymentStatus: PAID`, `paymentVerifiedAt`, `invoiceNumber`, `deliveryStatus: DELIVERED`, `fulfilledAt`, `deliveredAt`, `emailDelivery`, its purchase record, and its audit timeline.
3. Check Resend for the order's `emailId`. Open the invoice and a download link. Check that the download requires a paid, delivered order.
4. Only after the test path passes, repeat a small live purchase with `SABPAISA_ENV=prod` and live credentials on Production. Do not use a staging transaction to validate live mode.

Never put the Firebase credential, SabPaisa `apiKey`/`secretKey`/`webhookSecret`, Resend key, private product URL or cron secret in `VITE_` variables or browser code.
