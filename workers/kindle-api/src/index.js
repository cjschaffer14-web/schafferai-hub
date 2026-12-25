/**
 * SchafferAI Kindle hub API (Cloudflare Worker)
 *
 * Base path: /api/kindle
 * Every response is small JSON:
 *   success: { "ok": true,  "live": <bool>, "data": {...}, "text": "<plain text summary>" }
 *   failure: { "ok": false, "error": { "code": "<code>", "message": "<plain text>" } }
 *
 * TEST-ONLY GATE (2026-12-25): a 4-digit PIN checked on the server, exchanged for a
 * signed, expiring token. Failed PIN attempts are rate limited per IP and globally.
 * >>> AUTH-SWAP: before any live private email, message or send is exposed, replace
 * >>> handleAuth()/requireToken() with real owner sign-in (for example Cloudflare
 * >>> Access or Google sign-in limited to the owner) and an HttpOnly, Secure,
 * >>> SameSite=Strict session cookie. Search this file for AUTH-SWAP.
 *
 * Live vs stub (2026-12-25):
 *   /gemini   Gemini when the GEMINI_API_KEY secret is set; otherwise Google's open Gemma 4 model on
 *             Cloudflare Workers AI (binding AI, capped at AI_DAILY_CAP calls a day); otherwise a stub.
 *   /email    stub data. Live Gmail needs a Google OAuth client and refresh token held
 *             as Worker secrets, and real auth first. Sending is hard-off (SEND_ENABLED).
 *   /hermes   live cloud queue in KV (works with the Mac off). Mac pickup is not wired yet.
 *   /messages stub. Needs a texting provider account (owner's decision). Sending is off.
 *   /agenda, /notes  live lists in KV, entered from the Kindle. /status needs no token.
 * Responses also copy data's fields to the top level (res.items, res.reply, res.item)
 * to match the Gemini page's contract. Email reply and texting send answer 403 on purpose.
 *
 * Secrets (never in source): KINDLE_PIN, SESSION_SECRET, optional GEMINI_API_KEY.
 * Bindings: KV namespace KINDLE_KV.
 * No template literals in this file on purpose (it is pasted into an API upload).
 */

var VERSION = '0.3.0';
var AI_MODEL = '@cf/google/gemma-4-26b-a4b-it';
var AI_DAILY_CAP = 200; // keeps use far inside Workers AI's free daily allowance
var BASE = '/api/kindle';
var TOKEN_TTL_SECONDS = 12 * 60 * 60;
var PIN_FAILS_PER_IP = 5;
var PIN_WINDOW_SECONDS = 15 * 60;
var PIN_FAILS_GLOBAL = 30;
var GLOBAL_WINDOW_SECONDS = 60 * 60;
var MAX_BODY_BYTES = 8192;
var MAX_TEXT = 2000;
var DEFAULT_PER = 5;
var MAX_PER = 10;
var SEND_ENABLED = false; // Hard off. Turn on only after the owner approves real auth.

function json(status, obj, extraHeaders) {
  var h = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Kindle-Token',
    'Access-Control-Max-Age': '600',
    'X-Content-Type-Options': 'nosniff'
  };
  if (extraHeaders) { for (var k in extraHeaders) { h[k] = extraHeaders[k]; } }
  return new Response(JSON.stringify(obj), { status: status, headers: h });
}

function ok(data, text, live) {
  // Envelope plus the same fields at the top level, so pages that read res.items / res.reply work too.
  var out = { ok: true, live: !!live, data: data, text: text || '' };
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    for (var k in data) { if (out[k] === undefined) { out[k] = data[k]; } }
  }
  return json(200, out);
}

function fail(status, code, message, extra) {
  var body = { ok: false, error: { code: code, message: message } };
  if (extra) { for (var k in extra) { body.error[k] = extra[k]; } }
  return json(status, body);
}

function b64url(bytes) {
  var s = '';
  for (var i = 0; i < bytes.length; i++) { s += String.fromCharCode(bytes[i]); }
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlToStr(s) {
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) { s += '='; }
  return atob(s);
}

async function hmac(secret, msg) {
  var key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  var sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(msg));
  return b64url(new Uint8Array(sig));
}

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) { return false; }
  var r = 0;
  for (var i = 0; i < a.length; i++) { r |= a.charCodeAt(i) ^ b.charCodeAt(i); }
  return r === 0;
}

function nowSec() { return Math.floor(Date.now() / 1000); }

function clientIp(request) {
  return request.headers.get('CF-Connecting-IP') || 'unknown';
}

async function kvGetJson(env, key) {
  if (!env.KINDLE_KV) { return null; }
  var v = await env.KINDLE_KV.get(key);
  if (!v) { return null; }
  try { return JSON.parse(v); } catch (e) { return null; }
}

async function kvPutJson(env, key, value, ttl) {
  if (!env.KINDLE_KV) { return; }
  var opts = {};
  if (ttl) { opts.expirationTtl = Math.max(60, ttl); }
  await env.KINDLE_KV.put(key, JSON.stringify(value), opts);
}

async function readBody(request) {
  if (request.method !== 'POST') { return {}; }
  var raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) { throw { status: 413, code: 'too_large', message: 'Request is too large.' }; }
  if (!raw) { return {}; }
  // Accepts application/json or text/plain holding JSON (text/plain avoids a CORS preflight).
  try { var o = JSON.parse(raw); return (o && typeof o === 'object') ? o : {}; }
  catch (e) { throw { status: 400, code: 'bad_json', message: 'Body must be JSON.' }; }
}

function param(url, body, name) {
  if (body && body[name] !== undefined && body[name] !== null) { return String(body[name]); }
  var v = url.searchParams.get(name);
  return v === null ? '' : v;
}

function paging(url, body) {
  var page = parseInt(param(url, body, 'page'), 10) || 1;
  var per = parseInt(param(url, body, 'per'), 10) || DEFAULT_PER;
  if (page < 1) { page = 1; }
  if (per < 1) { per = 1; }
  if (per > MAX_PER) { per = MAX_PER; }
  return { page: page, per: per };
}

function pageOf(list, p) {
  var pages = Math.max(1, Math.ceil(list.length / p.per));
  var page = Math.min(p.page, pages);
  var start = (page - 1) * p.per;
  return { items: list.slice(start, start + p.per), page: page, pages: pages, per: p.per, total: list.length };
}

function clip(s, n) {
  s = String(s || '');
  return s.length > n ? s.slice(0, n) : s;
}

// ---------- auth (TEST ONLY, see AUTH-SWAP) ----------

async function handleAuth(request, env, body) {
  if (request.method !== 'POST') { return fail(405, 'method', 'Use POST with {"pin":"...."}.'); }
  if (!env.KINDLE_PIN || !env.SESSION_SECRET) { return fail(503, 'not_configured', 'Gate secrets are not set on the server.'); }
  var ip = clientIp(request);
  var ipKey = 'rl:ip:' + ip;
  var gKey = 'rl:global';
  var ipRec = (await kvGetJson(env, ipKey)) || { n: 0, until: 0 };
  var gRec = (await kvGetJson(env, gKey)) || { n: 0, until: 0 };
  var t = nowSec();
  if ((ipRec.until > t && ipRec.n >= PIN_FAILS_PER_IP) || (gRec.until > t && gRec.n >= PIN_FAILS_GLOBAL)) {
    var wait = Math.max(ipRec.n >= PIN_FAILS_PER_IP ? ipRec.until - t : 0, gRec.n >= PIN_FAILS_GLOBAL ? gRec.until - t : 0);
    return fail(429, 'locked', 'Too many wrong PINs. Try again later.', { retry_after_seconds: wait });
  }
  var pin = clip(param(new URL(request.url), body, 'pin'), 16);
  if (!safeEqual(pin, String(env.KINDLE_PIN))) {
    if (ipRec.until <= t) { ipRec = { n: 0, until: t + PIN_WINDOW_SECONDS }; }
    if (gRec.until <= t) { gRec = { n: 0, until: t + GLOBAL_WINDOW_SECONDS }; }
    ipRec.n += 1; gRec.n += 1;
    await kvPutJson(env, ipKey, ipRec, ipRec.until - t);
    await kvPutJson(env, gKey, gRec, gRec.until - t);
    return fail(401, 'bad_pin', 'Wrong PIN.', { attempts_left: Math.max(0, PIN_FAILS_PER_IP - ipRec.n) });
  }
  var exp = t + TOKEN_TTL_SECONDS;
  var payload = b64url(new TextEncoder().encode(JSON.stringify({ exp: exp, scope: 'kindle-test' })));
  var token = payload + '.' + (await hmac(env.SESSION_SECRET, payload));
  return ok({ token: token, expires_at: new Date(exp * 1000).toISOString(), ttl_seconds: TOKEN_TTL_SECONDS, mode: 'test_pin' },
    'Unlocked for 12 hours.', true);
}

async function requireToken(request, env, url, body) {
  // AUTH-SWAP: replace with a verified owner session cookie before live private data.
  var tok = request.headers.get('X-Kindle-Token') || param(url, body, 't') || param(url, body, 'token');
  if (!tok || !env.SESSION_SECRET) { return false; }
  var parts = tok.split('.');
  if (parts.length !== 2) { return false; }
  var want = await hmac(env.SESSION_SECRET, parts[0]);
  if (!safeEqual(want, parts[1])) { return false; }
  try {
    var p = JSON.parse(b64urlToStr(parts[0]));
    return p && p.exp > nowSec() && p.scope === 'kindle-test';
  } catch (e) { return false; }
}

// ---------- gemini ----------

function clockET() {
  return new Date().toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' });
}

function briefStub() {
  var d = new Date();
  var day = d.toLocaleDateString('en-US', { timeZone: 'America/New_York', weekday: 'long', month: 'long', day: 'numeric' });
  return 'Daily brief for ' + day + ' (sample text). Live briefs start once the Gemini key is set on the server.';
}

async function callGemini(env, prompt) {
  var model = env.GEMINI_MODEL || 'gemini-2.5-flash';
  var res = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: 'You answer on a Kindle e-ink screen. Plain text only, no markdown, under 120 words.' }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { maxOutputTokens: 400 }
    })
  });
  if (!res.ok) { throw { status: 502, code: 'gemini_error', message: 'Gemini returned ' + res.status + '.' }; }
  var j = await res.json();
  var c = j && j.candidates && j.candidates[0];
  var parts = (c && c.content && c.content.parts) || [];
  var text = parts.map(function (p) { return p.text || ''; }).join('').trim();
  return text || '(no answer)';
}

async function callWorkersAI(env, prompt) {
  var day = new Date().toISOString().slice(0, 10);
  var key = 'ai:count:' + day;
  var n = (await kvGetJson(env, key)) || 0;
  if (n >= AI_DAILY_CAP) { throw { status: 429, code: 'daily_cap', message: 'Daily AI limit reached. Try again tomorrow.' }; }
  await kvPutJson(env, key, n + 1, 2 * 24 * 60 * 60);
  var r = await env.AI.run(AI_MODEL, {
    messages: [
      { role: 'system', content: 'You answer on a Kindle e-ink screen. Plain text only, no markdown, under 120 words.' },
      { role: 'user', content: prompt }
    ],
    max_tokens: 400,
    chat_template_kwargs: { enable_thinking: false }
  });
  var text = '';
  if (r && r.choices && r.choices[0] && r.choices[0].message) { text = r.choices[0].message.content || ''; }
  else if (r && typeof r.response === 'string') { text = r.response; }
  text = String(text).trim();
  return text || '(no answer)';
}

async function answer(env, prompt) {
  if (env.GEMINI_API_KEY) { return { reply: await callGemini(env, prompt), model: env.GEMINI_MODEL || 'gemini-2.5-flash', live: true }; }
  if (env.AI) { return { reply: await callWorkersAI(env, prompt), model: 'gemma-4 (Cloudflare Workers AI)', live: true }; }
  return null;
}

async function handleGemini(request, env, url, body) {
  var prompt = clip(param(url, body, 'prompt'), MAX_TEXT).trim();
  var mode = param(url, body, 'mode') || (prompt ? 'prompt' : 'brief');
  var a;
  if (mode === 'brief') {
    a = await answer(env, 'Write a short, calm daily brief for ' + new Date().toLocaleDateString('en-US', { timeZone: 'America/New_York', weekday: 'long', month: 'long', day: 'numeric' }) + ': a greeting, one focus idea and one encouraging line.');
    var br = a ? a.reply : briefStub();
    return ok({ mode: 'brief', prompt: 'Daily brief', reply: br, model: a ? a.model : null, time: clockET() }, br, !!a);
  }
  if (!prompt) { return fail(400, 'missing_prompt', 'Send {"prompt":"..."}.'); }
  a = await answer(env, prompt);
  var rp = a ? a.reply : 'Sample answer. No AI model is connected on the server, so your prompt was not sent anywhere.';
  return ok({ mode: 'prompt', prompt: prompt, reply: rp, model: a ? a.model : null, time: clockET() }, rp, !!a);
}

// ---------- email (stub) ----------

var STUB_THREADS = [
  { id: 'demo-1', from: 'Sample Sender', subject: 'Sample: welcome to the Kindle hub', date: '2026-12-25T15:00:00Z', time: '10:00 AM', unread: true, urgent: false,
    body: 'This is sample mail. Real Gmail is not connected yet.' },
  { id: 'demo-2', from: 'Sample Team', subject: 'Sample: paging test', date: '2026-12-25T14:00:00Z', time: '9:00 AM', unread: false, urgent: false,
    body: 'Use page and per to move through the list.' },
  { id: 'demo-3', from: 'Sample Calendar', subject: 'Sample: reply test', date: '2026-12-25T13:00:00Z', time: '8:00 AM', unread: false, urgent: true,
    body: 'Replies are accepted by the API but not sent while sending is off.' }
];

function emailItem(t) {
  return { id: t.id, from: t.from, subject: t.subject, snippet: t.body.slice(0, 80), body: t.body, date: t.date, time: t.time,
    unread: t.unread, urgent: t.urgent, replies: [] };
}

async function handleEmail(request, env, url, body) {
  var action = param(url, body, 'action') || (request.method === 'POST' ? 'reply' : 'list');
  if (action === 'list') {
    var pg = pageOf(STUB_THREADS.map(emailItem), paging(url, body));
    return ok(pg, pg.total + ' sample threads (Gmail not connected).', false);
  }
  if (action === 'thread') {
    var id = param(url, body, 'id') || param(url, body, 'threadId');
    for (var i = 0; i < STUB_THREADS.length; i++) {
      if (STUB_THREADS[i].id === id) {
        var t = STUB_THREADS[i];
        return ok({ id: t.id, subject: t.subject, messages: [{ from: t.from, date: t.date, text: t.body }] }, t.body, false);
      }
    }
    return fail(404, 'not_found', 'No thread with that id.');
  }
  if (action === 'reply') {
    if (request.method !== 'POST') { return fail(405, 'method', 'Use POST for reply.'); }
    // SEND_ENABLED stays false until the owner approves real auth (AUTH-SWAP).
    // 403 on purpose, so a page never reports this as sent.
    return fail(403, 'sending_disabled', 'Not sent. Email sending is turned off until real sign-in is in place.', { sent: false });
  }
  return fail(400, 'bad_action', 'action must be list, thread or reply.');
}

// ---------- KV lists (hermes queue, agenda, notes) ----------

function newId(prefix) {
  return prefix + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);
}

async function loadList(env, key) { return (await kvGetJson(env, key)) || []; }

async function saveList(env, key, list) {
  if (list.length > 200) { list = list.slice(list.length - 200); }
  await kvPutJson(env, key, list);
}

async function handleHermes(request, env, url, body) {
  if (!env.KINDLE_KV) { return fail(503, 'not_configured', 'The cloud queue store is not bound.'); }
  var action = param(url, body, 'action') || (request.method === 'POST' ? 'submit' : 'list');
  var q = await loadList(env, 'hermes:queue');
  if (action === 'list') {
    var pg = pageOf(q.slice().reverse(), paging(url, body));
    pg.queue = pg.items;
    pg.snapshots = [{ code: 'BRIDGE', title: 'Hermes pickup', meta: 'not connected',
      text: 'Tasks wait in the cloud queue. Nothing moves them to the Mac yet.' }];
    pg.mac_pickup = 'not_connected';
    return ok(pg, pg.total + ' tasks in the cloud queue.', true);
  }
  if (action === 'status') {
    var id = param(url, body, 'id');
    for (var i = 0; i < q.length; i++) { if (q[i].id === id) { return ok({ item: q[i] }, q[i].status, true); } }
    return fail(404, 'not_found', 'No task with that id.');
  }
  if (action === 'submit') {
    if (request.method !== 'POST') { return fail(405, 'method', 'Use POST for submit.'); }
    var title = clip(param(url, body, 'title') || param(url, body, 'text'), MAX_TEXT).trim();
    if (!title) { return fail(400, 'missing_title', 'Send {"title":"..."}.'); }
    var item = { id: newId('hq-'), title: title, text: title, profile: clip(param(url, body, 'profile') || 'default', 40),
      priority: clip(param(url, body, 'priority') || 'NORMAL', 20), status: 'QUEUED_CLOUD', state: 'QUEUED_CLOUD',
      time: clockET(), created_at: new Date().toISOString(), source: 'kindle' };
    q.push(item);
    await saveList(env, 'hermes:queue', q);
    return ok({ item: item }, 'Queued in the cloud. It waits there until Hermes pickup is connected.', true);
  }
  return fail(400, 'bad_action', 'action must be list, status or submit.');
}

async function handleAgenda(request, env, url, body) {
  if (!env.KINDLE_KV) { return fail(503, 'not_configured', 'The store is not bound.'); }
  var list = await loadList(env, 'agenda:items');
  if (request.method === 'GET') {
    var pg = pageOf(list, paging(url, body));
    return ok(pg, pg.total + ' agenda items.', true);
  }
  var title = clip(param(url, body, 'title'), 200).trim();
  var time = clip(param(url, body, 'time'), 40).trim();
  if (!title || !time) { return fail(400, 'missing_fields', 'Send {"time":"...","title":"..."}.'); }
  var item = { id: newId('ag-'), time: time, title: title, note: clip(param(url, body, 'note'), 300),
    urgent: param(url, body, 'urgent') === 'true' };
  list.push(item);
  await saveList(env, 'agenda:items', list);
  return ok({ item: item }, 'Saved.', true);
}

async function handleNotes(request, env, url, body) {
  if (!env.KINDLE_KV) { return fail(503, 'not_configured', 'The store is not bound.'); }
  var list = await loadList(env, 'notes:items');
  if (request.method === 'GET') {
    var pg = pageOf(list.slice().reverse(), paging(url, body));
    return ok(pg, pg.total + ' notes.', true);
  }
  var action = param(url, body, 'action') || 'add';
  var id = param(url, body, 'id');
  var i;
  if (action === 'add') {
    var text = clip(param(url, body, 'text'), MAX_TEXT).trim();
    if (!text) { return fail(400, 'missing_text', 'Send {"action":"add","text":"..."}.'); }
    var item = { id: newId('nt-'), type: clip(param(url, body, 'type') || 'NOTE', 20), text: text, done: false, time: clockET() };
    list.push(item);
    await saveList(env, 'notes:items', list);
    return ok({ item: item }, 'Saved.', true);
  }
  for (i = 0; i < list.length; i++) {
    if (list[i].id === id) {
      if (action === 'toggle') { list[i].done = !list[i].done; var it = list[i]; await saveList(env, 'notes:items', list); return ok({ item: it }, 'Updated.', true); }
      if (action === 'delete') { var gone = list.splice(i, 1)[0]; await saveList(env, 'notes:items', list); return ok({ item: gone }, 'Deleted.', true); }
    }
  }
  if (action !== 'toggle' && action !== 'delete') { return fail(400, 'bad_action', 'action must be add, toggle or delete.'); }
  return fail(404, 'not_found', 'No note with that id.');
}

// ---------- messages (stub) ----------

async function handleMessages(request, env, url, body) {
  var action = param(url, body, 'action') || (request.method === 'POST' ? 'send' : 'list');
  if (action === 'list') {
    var pg = pageOf([], paging(url, body));
    pg.relayStatus = 'NOT CONNECTED';
    pg.smsStatus = 'NOT CONFIGURED';
    return ok(pg, 'Texting is not set up yet.', false);
  }
  if (action === 'send') {
    if (request.method !== 'POST') { return fail(405, 'method', 'Use POST for send.'); }
    return fail(403, 'not_configured', 'Not sent. Texting needs a provider account first.', { sent: false });
  }
  return fail(400, 'bad_action', 'action must be list or send.');
}

// ---------- status ----------

function handleStatus(env) {
  return ok({ cloud: 'ONLINE', mac: 'NOT CONNECTED', grid: 'NOT CONNECTED', updatedAt: clockET() + ' ET',
    gemini: env.GEMINI_API_KEY ? 'live' : (env.AI ? 'workers_ai_gemma' : 'stub'), email: 'stub', hermes: 'cloud_queue', messages: 'stub', sending: SEND_ENABLED ? 'on' : 'off' },
    'Cloud API online.', true);
}

// ---------- router ----------

async function route(request, env) {
  var url = new URL(request.url);
  var path = url.pathname.replace(/\/+$/, '');
  if (request.method === 'OPTIONS') { return json(200, { ok: true }); }
  if (request.method !== 'GET' && request.method !== 'POST') { return fail(405, 'method', 'Use GET or POST.'); }
  if (path === '' || path === BASE || path === BASE + '/health') {
    return ok({
      service: 'schafferai-kindle-api', version: VERSION, time: new Date().toISOString(), base: BASE,
      auth: 'test_pin', gemini: env.GEMINI_API_KEY ? 'live' : (env.AI ? 'workers_ai_gemma' : 'stub'), email: 'stub',
      hermes: env.KINDLE_KV ? 'cloud_queue' : 'not_configured', messages: 'stub', sending: SEND_ENABLED ? 'on' : 'off'
    }, 'Kindle hub API is up.', true);
  }
  var body = await readBody(request);
  if (path === BASE + '/auth') { return handleAuth(request, env, body); }
  if (path === BASE + '/status') { return handleStatus(env); }
  var handlers = { '/gemini': handleGemini, '/email': handleEmail, '/hermes': handleHermes, '/messages': handleMessages,
    '/agenda': handleAgenda, '/notes': handleNotes };
  var sub = path.indexOf(BASE) === 0 ? path.slice(BASE.length) : null;
  if (!sub || !handlers[sub]) { return fail(404, 'not_found', 'Unknown endpoint.'); }
  if (!(await requireToken(request, env, url, body))) { return fail(401, 'auth_required', 'Unlock with the PIN first.'); }
  return handlers[sub](request, env, url, body);
}

export default {
  async fetch(request, env) {
    try { return await route(request, env); }
    catch (e) {
      if (e && e.status && e.code) { return fail(e.status, e.code, e.message); }
      return fail(500, 'server_error', 'Something went wrong on the server.');
    }
  }
};
