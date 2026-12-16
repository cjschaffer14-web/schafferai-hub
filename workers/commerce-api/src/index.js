/**
 * SchafferAI Commerce & Webhook API Worker (c@schafferai.com)
 *
 * Bridges static schafferai.com microsites -> Stripe (API 2026-11-18.endive) -> Zapier Catch Hooks.
 * Security guarantees:
 *  - Hard-blocks live Stripe keys unless ALLOW_LIVE_PAYMENTS === "true".
 *  - Never passes deprecated payment_method_types (uses Dynamic Payment Methods + Link).
 *  - Verifies Stripe-Signature HMAC-SHA256 over exact raw request bytes in constant time.
 *  - Gates checkout fulfillment on payment_status !== "unpaid".
 *  - Allowlists Zapier forwarding exclusively to https://hooks.zapier.com/hooks/catch/...
 *  - Zero secrets in source or config; all keys come from Worker Secrets (`env`).
 */

const DEFAULT_STRIPE_API_VERSION = '2026-11-18.endive';
const MAX_BODY_BYTES = 65536;
const WEBHOOK_TOLERANCE_SECONDS = 300;
const ZAPIER_HOOK_RE = /^https:\/\/hooks\.zapier\.com\/hooks\/catch\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\/?$/;

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Cross-Origin-Resource-Policy': 'same-site',
  'Cache-Control': 'no-store'
};

function parseAllowedOrigins(env) {
  const raw = String((env && env.ALLOWED_ORIGINS) || 'https://schafferai.com,https://www.schafferai.com');
  return new Set(raw.split(',').map((s) => s.trim()).filter(Boolean));
}

function corsHeaders(origin, env) {
  const allowed = parseAllowedOrigins(env);
  const headers = { ...SECURITY_HEADERS, Vary: 'Origin' };
  if (origin && allowed.has(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Content-Type';
  }
  return headers;
}

function jsonResponse(body, status, origin, env) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...corsHeaders(origin, env)
    }
  });
}

function randomSuffix(length = 8) {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz';
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < length; i++) out += alphabet[bytes[i] % alphabet.length];
  return out;
}

function bytesToHex(buffer) {
  const arr = new Uint8Array(buffer);
  let hex = '';
  for (let i = 0; i < arr.length; i++) hex += arr[i].toString(16).padStart(2, '0');
  return hex;
}

async function constantTimeEqualHex(a, b) {
  const enc = new TextEncoder();
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(String(a || ''))),
    crypto.subtle.digest('SHA-256', enc.encode(String(b || '')))
  ]);
  if (typeof crypto.subtle.timingSafeEqual === 'function') {
    return crypto.subtle.timingSafeEqual(ha, hb);
  }
  const va = new Uint8Array(ha);
  const vb = new Uint8Array(hb);
  let diff = va.length ^ vb.length;
  for (let i = 0; i < va.length; i++) diff |= va[i] ^ vb[i];
  return diff === 0;
}

export async function verifyStripeSignature(rawBody, sigHeader, secret, nowSeconds = Math.floor(Date.now() / 1000)) {
  if (!sigHeader || !secret) return { valid: false, reason: 'missing_signature_or_secret' };
  const parts = String(sigHeader).split(',').map((p) => p.trim());
  let timestamp = '';
  const v1Sigs = [];
  for (const part of parts) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const k = part.slice(0, eq).trim();
    const v = part.slice(eq + 1).trim();
    if (k === 't') timestamp = v;
    else if (k === 'v1' && /^[a-f0-9]{64}$/i.test(v)) v1Sigs.push(v.toLowerCase());
  }
  const tsNum = Number(timestamp);
  if (!timestamp || !Number.isFinite(tsNum) || !v1Sigs.length) return { valid: false, reason: 'malformed_header' };
  if (Math.abs(nowSeconds - tsNum) > WEBHOOK_TOLERANCE_SECONDS) return { valid: false, reason: 'timestamp_out_of_tolerance' };

  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, enc.encode(`${timestamp}.${rawBody}`));
  const expected = bytesToHex(mac);
  for (const sig of v1Sigs) {
    if (await constantTimeEqualHex(sig, expected)) return { valid: true, timestamp: tsNum };
  }
  return { valid: false, reason: 'signature_mismatch' };
}

function validateStripeKey(env) {
  const key = String((env && env.STRIPE_SECRET_KEY) || '').trim();
  const allowLive = String((env && env.ALLOW_LIVE_PAYMENTS) || 'false').toLowerCase() === 'true';
  if (!key) return { ok: false, status: 503, error: 'STRIPE_SECRET_KEY not configured' };
  if (/^(?:sk|rk)_live_/i.test(key) && !allowLive) {
    return { ok: false, status: 403, error: 'Live Stripe keys are disabled in sandbox mode' };
  }
  if (!/^(?:sk|rk)_(?:test|live)_[A-Za-z0-9]{10,}/i.test(key)) {
    return { ok: false, status: 503, error: 'Invalid Stripe key format' };
  }
  return { ok: true, key, livemode: /^(?:sk|rk)_live_/i.test(key) };
}

function sanitizeText(raw, maxLen) {
  return String(raw || '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function isAllowedZapierHook(url) {
  return ZAPIER_HOOK_RE.test(String(url || '').trim());
}

async function forwardToZapier(webhookUrl, eventEnvelope, fetchImpl) {
  if (!isAllowedZapierHook(webhookUrl)) return { dispatched: false, reason: 'zapier_webhook_unconfigured' };
  const res = await fetchImpl(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': 'SchafferAI-CommerceAPI/1.0' },
    body: JSON.stringify(eventEnvelope)
  });
  return { dispatched: res.ok, http_status: res.status };
}

async function readBoundedText(request) {
  const lenHeader = Number(request.headers.get('content-length') || 0);
  if (Number.isFinite(lenHeader) && lenHeader > MAX_BODY_BYTES) {
    throw new Error('PAYLOAD_TOO_LARGE');
  }
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) throw new Error('PAYLOAD_TOO_LARGE');
  return text;
}

export async function handleRequest(request, env, ctx, fetchImpl = fetch) {
  const url = new URL(request.url);
  const origin = request.headers.get('origin') || '';
  const allowedOrigins = parseAllowedOrigins(env);

  if (request.method === 'OPTIONS') {
    if (origin && !allowedOrigins.has(origin)) return jsonResponse({ ok: false, error: 'Origin not allowed' }, 403, '', env);
    return new Response(null, { status: 204, headers: corsHeaders(origin, env) });
  }

  if (request.method === 'GET' && url.pathname === '/health') {
    const keyState = validateStripeKey(env);
    return jsonResponse({
      ok: true,
      service: 'schafferai-commerce-api',
      account: 'c@schafferai.com',
      api_version: (env && env.STRIPE_API_VERSION) || DEFAULT_STRIPE_API_VERSION,
      commerce_mode: (env && env.COMMERCE_MODE) || 'test_sandbox',
      test_mode_only: String((env && env.ALLOW_LIVE_PAYMENTS) || 'false').toLowerCase() !== 'true',
      stripe_configured: keyState.ok,
      webhook_secret_configured: Boolean(env && env.STRIPE_WEBHOOK_SECRET),
      zapier_commerce_configured: isAllowedZapierHook(env && env.ZAPIER_COMMERCE_WEBHOOK_URL),
      zapier_lead_configured: isAllowedZapierHook(env && env.ZAPIER_LEAD_WEBHOOK_URL)
    }, 200, origin, env);
  }

  if (request.method === 'POST' && url.pathname === '/api/checkout-session') {
    if (!origin || !allowedOrigins.has(origin)) return jsonResponse({ ok: false, error: 'Origin not allowed' }, 403, '', env);
    const keyState = validateStripeKey(env);
    if (!keyState.ok) return jsonResponse({ ok: false, error: keyState.error }, keyState.status, origin, env);

    let body;
    try { body = JSON.parse(await readBoundedText(request)); }
    catch (err) { return jsonResponse({ ok: false, error: err.message === 'PAYLOAD_TOO_LARGE' ? 'Payload too large' : 'Invalid JSON' }, err.message === 'PAYLOAD_TOO_LARGE' ? 413 : 400, origin, env); }

    const priceId = sanitizeText(body && body.price_id, 64);
    const micrositeSlug = sanitizeText(body && body.microsite_slug, 64).toLowerCase().replace(/[^a-z0-9-]/g, '');
    const mode = body && body.mode === 'subscription' ? 'subscription' : 'payment';
    if (!/^price_[A-Za-z0-9]+$/.test(priceId) || !micrositeSlug) {
      return jsonResponse({ ok: false, error: 'Valid price_id and microsite_slug required' }, 400, origin, env);
    }

    const params = new URLSearchParams();
    params.set('mode', mode);
    params.set('line_items[0][price]', priceId);
    params.set('line_items[0][quantity]', '1');
    params.set('success_url', `${origin}/tools/?checkout=success&slug=${encodeURIComponent(micrositeSlug)}&session_id={CHECKOUT_SESSION_ID}`);
    params.set('cancel_url', `${origin}/tools/?checkout=canceled&slug=${encodeURIComponent(micrositeSlug)}`);
    params.set('client_reference_id', micrositeSlug);
    params.set('metadata[account]', 'c@schafferai.com');
    params.set('metadata[microsite_slug]', micrositeSlug);
    params.set('metadata[integration_identifier]', `schafferai-microsite-${randomSuffix(8)}`);
    // Intentionally omit payment_method_types so Stripe Dynamic Payment Methods + Link apply automatically.

    const stripeRes = await fetchImpl('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${keyState.key}`,
        'Stripe-Version': (env && env.STRIPE_API_VERSION) || DEFAULT_STRIPE_API_VERSION,
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: params.toString()
    });
    const session = await stripeRes.json().catch(() => ({}));
    if (!stripeRes.ok) {
      console.error(JSON.stringify({ event: 'stripe_checkout_error', status: stripeRes.status, slug: micrositeSlug }));
      return jsonResponse({ ok: false, error: (session && session.error && session.error.message) || 'Stripe Checkout creation failed' }, 502, origin, env);
    }
    console.log(JSON.stringify({ event: 'stripe_checkout_created', session_id: session.id, slug: micrositeSlug, livemode: !!session.livemode }));
    return jsonResponse({ ok: true, session_id: session.id, url: session.url, livemode: !!session.livemode }, 200, origin, env);
  }

  if (request.method === 'POST' && url.pathname === '/api/webhooks/stripe') {
    let rawBody;
    try { rawBody = await readBoundedText(request); }
    catch { return jsonResponse({ ok: false, error: 'Payload too large' }, 413, '', env); }

    const sigCheck = await verifyStripeSignature(rawBody, request.headers.get('stripe-signature'), env && env.STRIPE_WEBHOOK_SECRET);
    if (!sigCheck.valid) {
      console.error(JSON.stringify({ event: 'stripe_webhook_rejected', reason: sigCheck.reason }));
      return jsonResponse({ ok: false, error: 'Invalid Stripe-Signature', reason: sigCheck.reason }, 400, '', env);
    }

    let stripeEvent;
    try { stripeEvent = JSON.parse(rawBody); }
    catch { return jsonResponse({ ok: false, error: 'Malformed event JSON' }, 400, '', env); }

    const eventType = String(stripeEvent.type || '');
    const obj = (stripeEvent.data && stripeEvent.data.object) || {};
    let fulfillmentAction = 'ignored';
    if (eventType === 'checkout.session.completed' || eventType === 'checkout.session.async_payment_succeeded') {
      fulfillmentAction = obj.payment_status && obj.payment_status !== 'unpaid' ? 'fulfill_order' : 'awaiting_payment_settlement';
    } else if (eventType === 'checkout.session.async_payment_failed' || eventType === 'invoice.payment_failed') {
      fulfillmentAction = 'notify_payment_failed';
    } else if (eventType === 'invoice.paid') {
      fulfillmentAction = 'reconcile_invoice_paid';
    } else if (eventType === 'credit_note.created') {
      fulfillmentAction = 'reconcile_credit_note';
    }

    const normalized = {
      event: `stripe.${eventType}`,
      account: 'c@schafferai.com',
      stripe_event_id: stripeEvent.id || null,
      livemode: !!stripeEvent.livemode,
      fulfillment_action: fulfillmentAction,
      object_id: obj.id || null,
      payment_status: obj.payment_status || obj.status || null,
      amount_total: typeof obj.amount_total === 'number' ? obj.amount_total : (typeof obj.amount_paid === 'number' ? obj.amount_paid : null),
      currency: obj.currency || null,
      microsite_slug: (obj.metadata && obj.metadata.microsite_slug) || obj.client_reference_id || null,
      received_at: new Date().toISOString()
    };

    console.log(JSON.stringify({ event: 'stripe_webhook_verified', stripe_event_id: normalized.stripe_event_id, type: eventType, fulfillment_action: fulfillmentAction }));
    if (fulfillmentAction !== 'ignored' && isAllowedZapierHook(env && env.ZAPIER_COMMERCE_WEBHOOK_URL)) {
      const forwardPromise = forwardToZapier(env.ZAPIER_COMMERCE_WEBHOOK_URL, normalized, fetchImpl);
      if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(forwardPromise);
      else await forwardPromise;
    }
    return jsonResponse({ ok: true, received: true, fulfillment_action: fulfillmentAction, stripe_event_id: normalized.stripe_event_id }, 200, '', env);
  }

  if (request.method === 'POST' && url.pathname === '/api/leads') {
    if (!origin || !allowedOrigins.has(origin)) return jsonResponse({ ok: false, error: 'Origin not allowed' }, 403, '', env);
    let body;
    try { body = JSON.parse(await readBoundedText(request)); }
    catch (err) { return jsonResponse({ ok: false, error: err.message === 'PAYLOAD_TOO_LARGE' ? 'Payload too large' : 'Invalid JSON' }, err.message === 'PAYLOAD_TOO_LARGE' ? 413 : 400, origin, env); }

    const email = sanitizeText(body && body.email, 160);
    const slug = sanitizeText(body && body.microsite_slug, 64).toLowerCase().replace(/[^a-z0-9-]/g, '');
    const notes = sanitizeText(body && body.use_case, 600);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !slug) {
      return jsonResponse({ ok: false, error: 'Valid email and microsite_slug required' }, 400, origin, env);
    }

    const envelope = {
      event: 'microsite.lead_submitted',
      account: 'c@schafferai.com',
      idempotency_key: `lead-${slug}-${crypto.randomUUID()}`,
      emitted_at: new Date().toISOString(),
      payload: { microsite_slug: slug, email, use_case: notes, offer_interest: sanitizeText(body && body.offer_interest, 120) }
    };
    const zapier = await forwardToZapier(env && env.ZAPIER_LEAD_WEBHOOK_URL, envelope, fetchImpl);
    console.log(JSON.stringify({ event: 'microsite_lead_received', slug, dispatched: zapier.dispatched }));
    return jsonResponse({ ok: true, accepted: true, zapier_dispatched: zapier.dispatched, idempotency_key: envelope.idempotency_key }, 200, origin, env);
  }

  return jsonResponse({ ok: false, error: 'Not found' }, 404, origin, env);
}

export default {
  async fetch(request, env, ctx) {
    try {
      return await handleRequest(request, env, ctx);
    } catch (error) {
      console.error(JSON.stringify({ event: 'unhandled_error', error: error instanceof Error ? error.message : String(error) }));
      return jsonResponse({ ok: false, error: 'Internal server error' }, 500, '', env);
    }
  }
};
