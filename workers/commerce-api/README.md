# SchafferAI Commerce & Webhook API Worker

Server-side HTTPS bridge for `https://schafferai.com` microsites, implementing the SchafferAI Stripe Integration Plan (`API 2026-11-18.endive`) and Zapier Catch Hook forwarding.

## Account Ownership
Deploy this Worker exclusively under **`c@schafferai.com`'s Cloudflare account** (never under personal `cjschaffer14@gmail.com`).

## Endpoints
- `GET /health`: Reports readiness (`stripe_configured`, `webhook_secret_configured`, `zapier_commerce_configured`, `zapier_lead_configured`, `test_mode_only`) with zero secrets.
- `POST /api/checkout-session`: Creates a Stripe Checkout Session (`mode: "payment" | "subscription"`) with Dynamic Payment Methods (omitting deprecated `payment_method_types`), `integration_identifier`, and `microsite_slug`. Live keys (`sk_live_` / `rk_live_`) are hard-blocked unless `ALLOW_LIVE_PAYMENTS=true`.
- `POST /api/webhooks/stripe`: Verifies `Stripe-Signature` HMAC-SHA256 over raw body bytes using Web Crypto constant-time comparison and a 5-minute replay window, gates fulfillment on `payment_status !== "unpaid"`, handles `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `invoice.paid`, `invoice.payment_failed`, and `credit_note.created`, and forwards normalized events to Zapier via `ctx.waitUntil()`.
- `POST /api/leads`: Validates microsite lead inquiries from `https://schafferai.com` and forwards them to `ZAPIER_LEAD_WEBHOOK_URL` (`https://hooks.zapier.com/hooks/catch/...`).

## Secrets Setup (Work Cloudflare Account)
```sh
wrangler secret put STRIPE_SECRET_KEY          # Least-privilege Sandbox rk_test_... key
wrangler secret put STRIPE_WEBHOOK_SECRET      # whsec_... from Stripe Workbench / Webhooks
wrangler secret put ZAPIER_COMMERCE_WEBHOOK_URL
wrangler secret put ZAPIER_LEAD_WEBHOOK_URL
wrangler deploy --config wrangler.jsonc
```

## Offline Tests
```sh
npm test
```
