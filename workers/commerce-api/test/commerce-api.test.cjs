'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

let modPromise;
function loadWorker() {
  if (!modPromise) {
    modPromise = import(pathToFileURL(path.join(__dirname, '..', 'src', 'index.js')).href);
  }
  return modPromise;
}

function signStripe(rawBody, secret, timestamp) {
  const mac = crypto.createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest('hex');
  return `t=${timestamp},v1=${mac}`;
}

test('GET /health reports readiness truthfully without exposing secrets', async () => {
  const { handleRequest } = await loadWorker();
  const env = {
    STRIPE_SECRET_KEY: 'rk_test_0123456789abcdef',
    STRIPE_WEBHOOK_SECRET: 'whsec_test_0123456789abcdef',
    ZAPIER_COMMERCE_WEBHOOK_URL: 'https://hooks.zapier.com/hooks/catch/1234/abcd/'
  };
  const res = await handleRequest(new Request('https://api.schafferai.com/health', { headers: { Origin: 'https://schafferai.com' } }), env);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.account, 'c@schafferai.com');
  assert.equal(body.api_version, '2026-11-18.endive');
  assert.equal(body.test_mode_only, true);
  assert.equal(body.stripe_configured, true);
  assert.equal(body.zapier_commerce_configured, true);
  assert(!JSON.stringify(body).includes('rk_test_'));
  assert(!JSON.stringify(body).includes('whsec_'));
});

test('POST /api/checkout-session enforces origin, blocks live keys, omits payment_method_types, and tags integration_identifier', async () => {
  const { handleRequest } = await loadWorker();
  const calls = [];
  const fakeFetch = async (url, init) => {
    calls.push({ url, init });
    return new Response(JSON.stringify({ id: 'cs_test_123', url: 'https://checkout.stripe.com/c/pay/cs_test_123', livemode: false }), { status: 200 });
  };

  // Disallowed origin rejected
  const badOrigin = await handleRequest(new Request('https://api.schafferai.com/api/checkout-session', {
    method: 'POST',
    headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' },
    body: JSON.stringify({ price_id: 'price_123', microsite_slug: 'billing-matrix' })
  }), { STRIPE_SECRET_KEY: 'rk_test_0123456789abcdef' }, null, fakeFetch);
  assert.equal(badOrigin.status, 403);

  // Live Stripe key hard-blocked when ALLOW_LIVE_PAYMENTS !== 'true'
  const blockedLive = await handleRequest(new Request('https://api.schafferai.com/api/checkout-session', {
    method: 'POST',
    headers: { Origin: 'https://schafferai.com', 'Content-Type': 'application/json' },
    body: JSON.stringify({ price_id: 'price_123', microsite_slug: 'billing-matrix' })
  }), { STRIPE_SECRET_KEY: 'sk_live_0123456789abcdef', ALLOW_LIVE_PAYMENTS: 'false' }, null, fakeFetch);
  assert.equal(blockedLive.status, 403);

  // Valid test-mode request succeeds
  const okRes = await handleRequest(new Request('https://api.schafferai.com/api/checkout-session', {
    method: 'POST',
    headers: { Origin: 'https://schafferai.com', 'Content-Type': 'application/json' },
    body: JSON.stringify({ price_id: 'price_abc123', microsite_slug: 'billing-matrix' })
  }), { STRIPE_SECRET_KEY: 'rk_test_0123456789abcdef' }, null, fakeFetch);
  assert.equal(okRes.status, 200);
  const okBody = await okRes.json();
  assert.equal(okBody.session_id, 'cs_test_123');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].init.headers['Stripe-Version'], '2026-11-18.endive');
  const form = new URLSearchParams(calls[0].init.body);
  assert.equal(form.has('payment_method_types'), false);
  assert.match(form.get('metadata[integration_identifier]'), /^schafferai-microsite-[a-z]{8}$/);
  assert.equal(form.get('metadata[account]'), 'c@schafferai.com');
});

test('POST /api/webhooks/stripe verifies raw HMAC signature, gates unpaid sessions, and forwards paid events to Zapier', async () => {
  const { handleRequest } = await loadWorker();
  const secret = 'whsec_test_signing_secret_123456';
  const now = Math.floor(Date.now() / 1000);
  const forwarded = [];
  const waitPromises = [];
  const ctx = { waitUntil: (p) => waitPromises.push(p) };
  const fakeFetch = async (url, init) => {
    forwarded.push({ url, body: JSON.parse(init.body) });
    return new Response('{"status":"success"}', { status: 200 });
  };
  const env = {
    STRIPE_WEBHOOK_SECRET: secret,
    ZAPIER_COMMERCE_WEBHOOK_URL: 'https://hooks.zapier.com/hooks/catch/5555/zzzz/'
  };

  // Tampered signature rejected
  const rawPaid = JSON.stringify({
    id: 'evt_test_paid',
    type: 'checkout.session.completed',
    livemode: false,
    data: { object: { id: 'cs_test_paid', payment_status: 'paid', amount_total: 2900, currency: 'usd', metadata: { microsite_slug: 'billing-matrix' } } }
  });
  const badSig = await handleRequest(new Request('https://api.schafferai.com/api/webhooks/stripe', {
    method: 'POST',
    headers: { 'Stripe-Signature': `t=${now},v1=${'0'.repeat(64)}` },
    body: rawPaid
  }), env, ctx, fakeFetch);
  assert.equal(badSig.status, 400);

  // Stale timestamp rejected
  const staleSig = await handleRequest(new Request('https://api.schafferai.com/api/webhooks/stripe', {
    method: 'POST',
    headers: { 'Stripe-Signature': signStripe(rawPaid, secret, now - 600) },
    body: rawPaid
  }), env, ctx, fakeFetch);
  assert.equal(staleSig.status, 400);

  // Valid unpaid session does NOT fulfill
  const rawUnpaid = JSON.stringify({
    id: 'evt_test_unpaid',
    type: 'checkout.session.completed',
    livemode: false,
    data: { object: { id: 'cs_test_unpaid', payment_status: 'unpaid', amount_total: 2900, currency: 'usd' } }
  });
  const unpaidRes = await handleRequest(new Request('https://api.schafferai.com/api/webhooks/stripe', {
    method: 'POST',
    headers: { 'Stripe-Signature': signStripe(rawUnpaid, secret, now) },
    body: rawUnpaid
  }), env, ctx, fakeFetch);
  assert.equal(unpaidRes.status, 200);
  assert.equal((await unpaidRes.json()).fulfillment_action, 'awaiting_payment_settlement');

  // Valid paid session fulfills and forwards to Zapier via ctx.waitUntil
  const paidRes = await handleRequest(new Request('https://api.schafferai.com/api/webhooks/stripe', {
    method: 'POST',
    headers: { 'Stripe-Signature': signStripe(rawPaid, secret, now) },
    body: rawPaid
  }), env, ctx, fakeFetch);
  assert.equal(paidRes.status, 200);
  assert.equal((await paidRes.json()).fulfillment_action, 'fulfill_order');
  await Promise.all(waitPromises);
  assert.equal(forwarded.length, 2);
  assert.equal(forwarded[1].body.event, 'stripe.checkout.session.completed');
  assert.equal(forwarded[1].body.fulfillment_action, 'fulfill_order');
  assert.equal(forwarded[1].body.microsite_slug, 'billing-matrix');
});

test('POST /api/leads validates payload and forwards to allowlisted Zapier Catch Hook', async () => {
  const { handleRequest } = await loadWorker();
  const calls = [];
  const fakeFetch = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) });
    return new Response('{"status":"success"}', { status: 200 });
  };
  const res = await handleRequest(new Request('https://api.schafferai.com/api/leads', {
    method: 'POST',
    headers: { Origin: 'https://schafferai.com', 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'buyer@example.com', microsite_slug: 'freelance-billing-model-matrix', use_case: 'Need Stripe invoicing setup' })
  }), { ZAPIER_LEAD_WEBHOOK_URL: 'https://hooks.zapier.com/hooks/catch/7777/aaaa/' }, null, fakeFetch);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.zapier_dispatched, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].body.account, 'c@schafferai.com');
  assert.equal(calls[0].body.payload.microsite_slug, 'freelance-billing-model-matrix');
});
