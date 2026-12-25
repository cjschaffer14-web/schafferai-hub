/**
 * SchafferAI Kindle hub API (Cloudflare Worker) v0.4.0
 * Owns the Kindle deployment (owner's pick, 2026-12-25 1:12 PM ET).
 *
 * Base path /api/kindle. Page also served at /kindle on this host (same-origin cookie mode).
 * Success: { ok: true, live, data, text, ...data's fields copied to the top level }
 * Failure: { ok: false, error: { code, message } } with a 4xx/5xx status. Codes are UPPER_CASE.
 *
 * Sign-in levels
 *   pin    POST /login {pin}. Test gate, KINDLE_PIN secret, rate limited. Non-private routes only.
 *   owner  POST /login {password}. Checked by the existing work-account Apps Script (auth_login),
 *          the same password the website's work tools use. Unlocks private routes.
 *   The session is an encrypted, expiring token (AES-GCM, SESSION_SECRET). It is returned in the
 *   body as data.token (send it as X-Kindle-Token) and also set as an HttpOnly cookie.
 *   AUTH-SWAP: the PIN gate is test-only; the PIN is in public site history. Retire it before
 *   anything private is reachable at pin level. Private routes already require owner.
 *
 * Private routes (owner): email, messages, calls, google/start.
 *   email     Gmail API through Google OAuth (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET secrets,
 *             refresh token stored encrypted in KV after the owner approves once at /google/start).
 *   messages  Google Voice inbox and reply-to-a-text through the work-account Apps Script;
 *             a text to a new number goes into the Mac relay queue (iMessage) for the Mac to send.
 *   calls     KV call queue, plus a Google Calendar event when Google is connected.
 * Mac relay (RELAY_KEY secret, header X-Relay-Key): GET /relay/imessage, POST /relay/imessage/ack,
 *   POST /relay/imessage/inbox. Returns 503 until RELAY_KEY is set.
 *
 * Every upstream call has a timeout. No template literals here on purpose (pasted into an API upload).
 */

var VERSION = '0.4.0';
var BASE = '/api/kindle';
var WORKER_ORIGIN = 'https://schafferai-kindle-api.schafferai.workers.dev';
var PAGE_URL = 'https://schafferai.com/kindle/';
var WORK_API_URL = 'https://script.google.com/macros/s/AKfycby9xnYQnxcZdUWSpv3YXk6kMtGeYu6JlUOBei0PM8sSuiFHm9mCvPFCP41j8PTa1TcS/exec';
var ALLOWED_ORIGINS = ['https://schafferai.com', 'https://www.schafferai.com', WORKER_ORIGIN];
var PIN_TTL = 12 * 3600;
var OWNER_TTL_MAX = 3600;
var PIN_FAILS_PER_IP = 5;
var PIN_WINDOW_SECONDS = 15 * 60;
var PIN_FAILS_GLOBAL = 30;
var GLOBAL_WINDOW_SECONDS = 60 * 60;
var MAX_BODY_BYTES = 16384;
var MAX_TEXT = 4000;
var DEFAULT_PER = 5;
var MAX_PER = 10;
var AI_MODEL = '@cf/google/gemma-4-26b-a4b-it';
var AI_DAILY_CAP = 200;
var T_FAST = 6000;      // Gmail, Calendar, Voice inbox
var T_AI = 15000;       // Workers AI
var T_WORK_CHAT = 25000; // work-account Gemini chat, then fall back to Workers AI
var GOOGLE_SCOPES = 'openid email https://www.googleapis.com/auth/gmail.modify https://www.googleapis.com/auth/calendar.events';
var BRIEF_PROMPT = 'Give me my daily brief for today: calendar, email that needs a reply, and anything urgent. Read only: do not create, send, book or change anything. Plain text, no Markdown, under 200 words.';

// ---------- responses ----------

function json(status, obj, extra) {
  var h = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
  if (extra) { for (var k in extra) { h[k] = extra[k]; } }
  return new Response(JSON.stringify(obj), { status: status, headers: h });
}

function ok(data, text, live, extra) {
  var out = { ok: true, live: live !== false, data: data, text: text || '' };
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    for (var k in data) { if (out[k] === undefined) { out[k] = data[k]; } }
  }
  return json(200, out, extra);
}

function fail(status, code, message, extra, headers) {
  var body = { ok: false, error: { code: code, message: message } };
  if (extra) { for (var k in extra) { body.error[k] = extra[k]; } }
  return json(status, body, headers);
}

function withCors(request, res) {
  var origin = request.headers.get('Origin');
  var h = new Headers(res.headers);
  if (origin && ALLOWED_ORIGINS.indexOf(origin) >= 0) {
    h.set('Access-Control-Allow-Origin', origin);
    h.set('Access-Control-Allow-Credentials', 'true');
    h.set('Vary', 'Origin');
  } else if (!origin) {
    h.set('Access-Control-Allow-Origin', '*');
  }
  h.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  h.set('Access-Control-Allow-Headers', 'Content-Type, Accept, X-Kindle-Token');
  h.set('Access-Control-Max-Age', '600');
  return new Response(res.body, { status: res.status, headers: h });
}

// ---------- small helpers ----------

function nowSec() { return Math.floor(Date.now() / 1000); }
function clockET(ms) {
  return new Date(ms || Date.now()).toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' });
}
function dayET() { return new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' }); }
function clip(s, n) { s = String(s == null ? '' : s); return s.length > n ? s.slice(0, n) : s; }
function oneLine(s, n) { return clip(String(s == null ? '' : s).replace(/[\r\n]+/g, ' ').trim(), n); }
function safeId(v) { return String(v || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 128); }
function newId(prefix) { return prefix + Date.now().toString(36) + Math.floor(Math.random() * 1e9).toString(36); }
function clientIp(request) { return request.headers.get('CF-Connecting-IP') || 'unknown'; }
function maskPhone(p) { p = String(p || ''); return p.length > 4 ? '***' + p.slice(-4) : p; }

function b64urlBytes(bytes) {
  var s = '';
  for (var i = 0; i < bytes.length; i++) { s += String.fromCharCode(bytes[i]); }
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function b64urlToBytes(s) {
  s = String(s).replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) { s += '='; }
  var bin = atob(s), out = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) { out[i] = bin.charCodeAt(i); }
  return out;
}
function utf8ToB64url(str) { return b64urlBytes(new TextEncoder().encode(str)); }
function b64urlToUtf8(s) { return new TextDecoder().decode(b64urlToBytes(s)); }

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) { return false; }
  var r = 0;
  for (var i = 0; i < a.length; i++) { r |= a.charCodeAt(i) ^ b.charCodeAt(i); }
  return r === 0;
}

async function aesKey(env, label) {
  var raw = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(env.SESSION_SECRET) + ':' + label));
  return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}
async function seal(env, label, obj) {
  var iv = crypto.getRandomValues(new Uint8Array(12));
  var ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, await aesKey(env, label), new TextEncoder().encode(JSON.stringify(obj))));
  var all = new Uint8Array(12 + ct.length); all.set(iv, 0); all.set(ct, 12);
  return b64urlBytes(all);
}
async function unseal(env, label, tok) {
  try {
    var all = b64urlToBytes(tok);
    if (all.length < 29) { return null; }
    var pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.slice(0, 12) }, await aesKey(env, label), all.slice(12));
    return JSON.parse(new TextDecoder().decode(pt));
  } catch (e) { return null; }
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
async function loadList(env, key) { return (await kvGetJson(env, key)) || []; }
async function saveList(env, key, list) {
  if (list.length > 200) { list = list.slice(list.length - 200); }
  await kvPutJson(env, key, list);
}

async function fetchT(url, opts, ms) {
  opts = opts || {};
  opts.signal = AbortSignal.timeout(ms);
  return fetch(url, opts);
}

async function readBody(request) {
  if (request.method !== 'POST') { return {}; }
  var raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) { throw { status: 413, code: 'TOO_LARGE', message: 'Request is too large.' }; }
  if (!raw) { return {}; }
  try { var o = JSON.parse(raw); return (o && typeof o === 'object') ? o : {}; }
  catch (e) { throw { status: 400, code: 'BAD_JSON', message: 'Body must be JSON.' }; }
}
function param(url, body, name) {
  if (body && body[name] !== undefined && body[name] !== null) { return String(body[name]); }
  var v = url.searchParams.get(name);
  return v === null ? '' : v;
}
function paging(url, body) {
  var page = parseInt(param(url, body, 'page'), 10) || 1;
  var per = parseInt(param(url, body, 'per'), 10) || DEFAULT_PER;
  return { page: Math.max(1, page), per: Math.min(MAX_PER, Math.max(1, per)) };
}
function pageOf(list, p) {
  var pages = Math.max(1, Math.ceil(list.length / p.per));
  var page = Math.min(p.page, pages);
  var start = (page - 1) * p.per;
  return { items: list.slice(start, start + p.per), page: page, pages: pages, per: p.per, total: list.length };
}

// ---------- sessions ----------

function readCookie(request) {
  var c = request.headers.get('Cookie') || '';
  var m = c.match(/(?:^|;\s*)kh=([A-Za-z0-9_-]+)/);
  return m ? m[1] : '';
}
function cookieHeader(value, seconds) {
  return { 'Set-Cookie': 'kh=' + value + '; Path=/api/kindle; Max-Age=' + seconds + '; HttpOnly; Secure; SameSite=None' };
}
async function getSession(request, env, url, body) {
  if (!env.SESSION_SECRET) { return null; }
  var tok = request.headers.get('X-Kindle-Token') || param(url, body, 't') || param(url, body, 'token') || readCookie(request);
  if (!tok) { return null; }
  var s = await unseal(env, 'session', tok);
  if (!s || !s.exp || s.exp <= nowSec() || (s.lvl !== 'pin' && s.lvl !== 'owner')) { return null; }
  return s;
}

async function workAccount(payload, ms) {
  try {
    var res = await fetchT(WORK_API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(payload) }, ms);
    var d = await res.json();
    return (d && typeof d === 'object') ? d : { ok: false, code: 'UPSTREAM_UNAVAILABLE' };
  } catch (e) {
    return { ok: false, code: (e && e.name === 'TimeoutError') ? 'UPSTREAM_TIMEOUT' : 'UPSTREAM_UNAVAILABLE' };
  }
}

async function handleLogin(request, env, body) {
  if (request.method !== 'POST') { return fail(405, 'METHOD_NOT_ALLOWED', 'Use POST.'); }
  if (!env.SESSION_SECRET) { return fail(503, 'NOT_CONFIGURED', 'Sign-in is not set up on the server.'); }
  var pin = clip(body.pin, 32), password = typeof body.password === 'string' ? body.password.slice(0, 256) : '';
  if (!pin && !password) { return fail(400, 'BAD_REQUEST', 'Send JSON with pin or password.'); }
  var ip = clientIp(request), ipKey = 'rl:ip:' + ip, gKey = 'rl:global', t = nowSec();
  var ipRec = (await kvGetJson(env, ipKey)) || { n: 0, until: 0 };
  var gRec = (await kvGetJson(env, gKey)) || { n: 0, until: 0 };
  if ((ipRec.until > t && ipRec.n >= PIN_FAILS_PER_IP) || (gRec.until > t && gRec.n >= PIN_FAILS_GLOBAL)) {
    return fail(429, 'LOCKED', 'Too many wrong tries. Wait 15 minutes.', { retry_after_seconds: Math.max(ipRec.until - t, 0) });
  }
  async function wrong(code, msg) {
    if (ipRec.until <= t) { ipRec = { n: 0, until: t + PIN_WINDOW_SECONDS }; }
    if (gRec.until <= t) { gRec = { n: 0, until: t + GLOBAL_WINDOW_SECONDS }; }
    ipRec.n += 1; gRec.n += 1;
    await kvPutJson(env, ipKey, ipRec, ipRec.until - t);
    await kvPutJson(env, gKey, gRec, gRec.until - t);
    return fail(401, code, msg, { attempts_left: Math.max(0, PIN_FAILS_PER_IP - ipRec.n) });
  }
  var sess;
  if (password) {
    var d = await workAccount({ action: 'auth_login', password: password }, 20000);
    password = '';
    if (d.ok !== true || typeof d.token !== 'string') {
      if (d.code === 'AUTH_REQUIRED' || d.code === 'WRONG_PASSWORD' || d.code === 'INVALID_PASSWORD') { return wrong('WRONG_PASSWORD', 'That password did not work.'); }
      return fail(502, 'UPSTREAM_ERROR', 'Owner sign-in is unavailable right now. Nothing was changed.');
    }
    var exp = Math.min(nowSec() + OWNER_TTL_MAX, Math.floor((Date.parse(d.expires_at) || (Date.now() + OWNER_TTL_MAX * 1000)) / 1000));
    sess = { lvl: 'owner', exp: exp, ut: d.token };
  } else {
    if (!env.KINDLE_PIN || !safeEqual(pin, String(env.KINDLE_PIN))) { return wrong('WRONG_PIN', 'That PIN did not work.'); }
    sess = { lvl: 'pin', exp: nowSec() + PIN_TTL };
  }
  var token = await seal(env, 'session', sess);
  return ok({ level: sess.lvl, token: token, expires_at: new Date(sess.exp * 1000).toISOString(), ttl_seconds: sess.exp - nowSec() },
    sess.lvl === 'owner' ? 'Signed in as owner.' : 'Unlocked with PIN.', true, cookieHeader(token, sess.exp - nowSec()));
}

// ---------- AI ----------

function briefStub() {
  return 'Daily brief for ' + new Date().toLocaleDateString('en-US', { timeZone: 'America/New_York', weekday: 'long', month: 'long', day: 'numeric' }) + '. No AI model answered in time.';
}

async function callWorkersAI(env, prompt) {
  if (!env.AI) { return null; }
  var key = 'ai:count:' + dayET();
  var n = (await kvGetJson(env, key)) || 0;
  if (n >= AI_DAILY_CAP) { throw { status: 429, code: 'DAILY_CAP', message: 'Daily AI limit reached. Try again tomorrow.' }; }
  await kvPutJson(env, key, n + 1, 2 * 86400);
  var run = env.AI.run(AI_MODEL, {
    messages: [
      { role: 'system', content: 'You answer on a Kindle e-ink screen. Plain text only, no markdown, under 120 words.' },
      { role: 'user', content: prompt }
    ],
    max_tokens: 400,
    chat_template_kwargs: { enable_thinking: false }
  });
  var timer = new Promise(function (resolve) { setTimeout(function () { resolve('__timeout__'); }, T_AI); });
  var r = await Promise.race([run, timer]);
  if (r === '__timeout__') { return null; }
  var text = '';
  if (r && r.choices && r.choices[0] && r.choices[0].message) { text = r.choices[0].message.content || ''; }
  else if (r && typeof r.response === 'string') { text = r.response; }
  text = String(text).trim();
  return text || null;
}

async function cachedBrief(env, ctx) {
  var key = 'brief:' + dayET();
  var c = await kvGetJson(env, key);
  if (c && c.reply) { return { reply: c.reply, model: c.model, cached: true }; }
  var reply = null;
  try { reply = await callWorkersAI(env, 'Write a short, calm daily brief for ' + new Date().toLocaleDateString('en-US', { timeZone: 'America/New_York', weekday: 'long', month: 'long', day: 'numeric' }) + ': a greeting, one focus idea and one encouraging line.'); } catch (e) { reply = null; }
  if (!reply) { return { reply: briefStub(), model: null, cached: false }; }
  await kvPutJson(env, key, { reply: reply, model: 'gemma-4 (Cloudflare Workers AI)' }, 2 * 86400);
  return { reply: reply, model: 'gemma-4 (Cloudflare Workers AI)', cached: false };
}

async function handleGemini(request, env, url, body, sess, ctx) {
  var prompt = clip(param(url, body, 'prompt'), MAX_TEXT).trim();
  var isBrief = request.method === 'GET' || param(url, body, 'mode') === 'brief' || param(url, body, 'action') === 'daily_brief';
  if (!isBrief && !prompt) { return fail(400, 'BAD_REQUEST', 'Type a question first.'); }
  if (sess.lvl === 'owner' && sess.ut) {
    var history = Array.isArray(body.history) ? body.history.slice(-8).filter(function (h) { return h && typeof h.text === 'string'; })
      .map(function (h) { return { role: h.role === 'model' ? 'model' : 'user', text: h.text.slice(0, 2000) }; }) : [];
    var d = await workAccount({ action: 'chat', token: sess.ut, message: isBrief ? BRIEF_PROMPT : prompt, history: history }, T_WORK_CHAT);
    if (d.ok === true && d.reply) {
      return ok({ reply: String(d.reply), prompt: isBrief ? 'Daily brief' : prompt, model: 'gemini (work account)', time: clockET() }, String(d.reply), true);
    }
  }
  if (isBrief) {
    var b = await cachedBrief(env, ctx);
    return ok({ reply: b.reply, prompt: 'Daily brief', model: b.model, cached: b.cached, time: clockET() }, b.reply, !!b.model);
  }
  var r = await callWorkersAI(env, prompt);
  if (!r) { return fail(504, 'AI_TIMEOUT', 'The AI did not answer in time. Try again.'); }
  return ok({ reply: r, prompt: prompt, model: 'gemma-4 (Cloudflare Workers AI)', time: clockET() }, r, true);
}

// ---------- Google (Gmail + Calendar) ----------

function googleConfigured(env) { return !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.OWNER_EMAIL); }

async function googleAccessToken(env) {
  var cached = await kvGetJson(env, 'google:access');
  if (cached && cached.exp > nowSec() + 60) {
    var a = await unseal(env, 'google', cached.v);
    if (a && a.t) { return a.t; }
  }
  var stored = await kvGetJson(env, 'google:refresh');
  if (!stored) { return null; }
  var rt = await unseal(env, 'google', stored.v);
  if (!rt || !rt.t) { return null; }
  var res = await fetchT('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, refresh_token: rt.t, grant_type: 'refresh_token' })
  }, T_FAST);
  if (!res.ok) { return null; }
  var j = await res.json();
  if (!j.access_token) { return null; }
  await kvPutJson(env, 'google:access', { v: await seal(env, 'google', { t: j.access_token }), exp: nowSec() + (j.expires_in || 3600) }, j.expires_in || 3600);
  return j.access_token;
}

async function gapi(env, method, url, payload) {
  var tok = await googleAccessToken(env);
  if (!tok) { throw { status: 503, code: 'GOOGLE_NOT_CONNECTED', message: 'Gmail and Calendar need your one-time Google approval.' }; }
  var opts = { method: method, headers: { Authorization: 'Bearer ' + tok } };
  if (payload) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(payload); }
  var res;
  try { res = await fetchT(url, opts, T_FAST); }
  catch (e) { throw { status: 504, code: 'UPSTREAM_TIMEOUT', message: 'Google did not answer in time. Nothing was sent; try again.' }; }
  if (!res.ok) { throw { status: 502, code: 'GOOGLE_ERROR', message: 'Google returned ' + res.status + '.' }; }
  return res.json();
}

function allowedReturn(u) {
  try { var x = new URL(u); return ALLOWED_ORIGINS.indexOf(x.origin) >= 0 ? x.origin + x.pathname : null; } catch (e) { return null; }
}

async function handleGoogleStart(request, env, url, body, sess) {
  if (!googleConfigured(env)) { return fail(503, 'GOOGLE_NOT_CONFIGURED', 'Google sign-in is not set up on the server yet.'); }
  var ret = allowedReturn(param(url, body, 'return')) || PAGE_URL;
  var state = await seal(env, 'oauth', { exp: nowSec() + 600, ret: ret });
  var q = new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, redirect_uri: WORKER_ORIGIN + BASE + '/google/callback', response_type: 'code',
    scope: GOOGLE_SCOPES, access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true', state: state });
  var link = 'https://accounts.google.com/o/oauth2/v2/auth?' + q.toString();
  if (param(url, body, 'json') === '1') { return ok({ url: link }, 'Open this link to approve Gmail and Calendar.', true); }
  return Response.redirect(link, 302);
}

async function handleGoogleCallback(request, env, url) {
  var st = await unseal(env, 'oauth', url.searchParams.get('state') || '');
  if (!st || st.exp < nowSec()) { return fail(400, 'BAD_STATE', 'This approval link expired. Start again from the Kindle page.'); }
  var code = url.searchParams.get('code');
  if (!code) { return fail(400, 'NO_CODE', 'Google did not approve access.'); }
  var res = await fetchT('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code: code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, redirect_uri: WORKER_ORIGIN + BASE + '/google/callback', grant_type: 'authorization_code' })
  }, T_FAST);
  var j = await res.json();
  if (!res.ok || !j.access_token) { return fail(502, 'GOOGLE_ERROR', 'Google did not finish the approval.'); }
  var ui = await (await fetchT('https://openidconnect.googleapis.com/v1/userinfo', { headers: { Authorization: 'Bearer ' + j.access_token } }, T_FAST)).json();
  if (!ui || !ui.email_verified || String(ui.email).toLowerCase() !== String(env.OWNER_EMAIL).toLowerCase()) {
    return fail(403, 'WRONG_ACCOUNT', 'That Google account is not the owner account. Nothing was saved.');
  }
  if (j.refresh_token) { await kvPutJson(env, 'google:refresh', { v: await seal(env, 'google', { t: j.refresh_token }), at: new Date().toISOString() }); }
  await kvPutJson(env, 'google:access', { v: await seal(env, 'google', { t: j.access_token }), exp: nowSec() + (j.expires_in || 3600) }, j.expires_in || 3600);
  return Response.redirect(st.ret + '#google=connected', 302);
}

function header(msg, name) {
  var hs = (msg.payload && msg.payload.headers) || [];
  for (var i = 0; i < hs.length; i++) { if (String(hs[i].name).toLowerCase() === name.toLowerCase()) { return hs[i].value; } }
  return '';
}
function plainBody(part) {
  if (!part) { return ''; }
  if (part.mimeType === 'text/plain' && part.body && part.body.data) { return b64urlToUtf8(part.body.data); }
  var parts = part.parts || [];
  for (var i = 0; i < parts.length; i++) { var t = plainBody(parts[i]); if (t) { return t; } }
  if (part.mimeType === 'text/html' && part.body && part.body.data) { return b64urlToUtf8(part.body.data).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '); }
  return '';
}
function validEmails(s) {
  var list = String(s || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean);
  if (!list.length || list.length > 10) { return null; }
  for (var i = 0; i < list.length; i++) { if (!/^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/.test(list[i])) { return null; } }
  return list.join(', ');
}
function rawMessage(to, subject, body, inReplyTo) {
  var lines = ['To: ' + to, 'Subject: =?UTF-8?B?' + btoa(unescape(encodeURIComponent(subject))) + '?=', 'MIME-Version: 1.0', 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64'];
  if (inReplyTo) { lines.push('In-Reply-To: ' + inReplyTo); lines.push('References: ' + inReplyTo); }
  return utf8ToB64url(lines.join('\r\n') + '\r\n\r\n' + btoa(unescape(encodeURIComponent(body))).replace(/(.{76})/g, '$1\r\n'));
}

async function handleEmail(request, env, url, body) {
  if (!googleConfigured(env) || !(await kvGetJson(env, 'google:refresh'))) {
    return fail(503, 'GOOGLE_NOT_CONNECTED', 'Gmail needs your one-time Google approval. Nothing was read or sent.',
      { signin: googleConfigured(env) ? BASE + '/google/start' : null });
  }
  var G = 'https://gmail.googleapis.com/gmail/v1/users/me/';
  var action = param(url, body, 'action') || (request.method === 'POST' ? 'send' : 'list');
  if (request.method === 'GET' && action === 'list') {
    var p = paging(url, body);
    var q = new URLSearchParams({ labelIds: 'INBOX', maxResults: String(p.per) });
    if (param(url, body, 'pageToken')) { q.set('pageToken', param(url, body, 'pageToken')); }
    var lst = await gapi(env, 'GET', G + 'messages?' + q.toString());
    var msgs = await Promise.all((lst.messages || []).map(function (m) {
      return gapi(env, 'GET', G + 'messages/' + encodeURIComponent(m.id) + '?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date')
        .catch(function () { return null; });
    }));
    var items = msgs.filter(Boolean).map(function (m) {
      var labels = m.labelIds || [];
      return { id: m.threadId, messageId: m.id, threadId: m.threadId, from: oneLine(header(m, 'From'), 120), subject: oneLine(header(m, 'Subject') || '(no subject)', 160),
        snippet: oneLine(m.snippet, 200), body: oneLine(m.snippet, 200), time: clockET(Number(m.internalDate) || Date.now()), date: header(m, 'Date'),
        unread: labels.indexOf('UNREAD') >= 0, urgent: labels.indexOf('IMPORTANT') >= 0, priority: labels.indexOf('IMPORTANT') >= 0 ? 'urgent' : 'normal', replies: [] };
    });
    return ok({ items: items, nextPageToken: lst.nextPageToken || null }, items.length + ' inbox messages.', true);
  }
  if (request.method === 'GET' && action === 'thread') {
    var tid = safeId(param(url, body, 'id') || param(url, body, 'threadId'));
    if (!tid) { return fail(400, 'BAD_REQUEST', 'Send id.'); }
    var th = await gapi(env, 'GET', G + 'threads/' + tid + '?format=full');
    var out = (th.messages || []).slice(-10).map(function (m) {
      return { id: m.id, from: oneLine(header(m, 'From'), 120), to: oneLine(header(m, 'To'), 200), date: header(m, 'Date'), text: clip(plainBody(m.payload).trim(), 3000) };
    });
    var subj = th.messages && th.messages[0] ? oneLine(header(th.messages[0], 'Subject'), 160) : '';
    return ok({ id: tid, subject: subj, messages: out }, out.length ? out[out.length - 1].text : '', true);
  }
  if (request.method !== 'POST') { return fail(405, 'METHOD_NOT_ALLOWED', 'Use POST to send.'); }
  var text = clip(param(url, body, 'body') || param(url, body, 'text'), 20000).trim();
  if (!text) { return fail(400, 'BAD_REQUEST', 'Type a message first.'); }
  var threadId = safeId(param(url, body, 'threadId'));
  var to = validEmails(oneLine(param(url, body, 'to'), 1000));
  var subject = oneLine(param(url, body, 'subject'), 200);
  var inReplyTo = '';
  if (threadId) {
    var t2 = await gapi(env, 'GET', G + 'threads/' + threadId + '?format=metadata&metadataHeaders=From&metadataHeaders=Reply-To&metadataHeaders=Subject&metadataHeaders=Message-ID');
    var last = (t2.messages || [])[(t2.messages || []).length - 1];
    if (!last) { return fail(404, 'NOT_FOUND', 'No thread with that id.'); }
    inReplyTo = oneLine(header(last, 'Message-ID'), 300);
    if (!to) { var rt = header(last, 'Reply-To') || header(last, 'From'); var m = rt.match(/<([^>]+)>/); to = validEmails(m ? m[1] : rt); }
    if (!subject) { subject = oneLine(header(last, 'Subject'), 200); if (!/^re:/i.test(subject)) { subject = 'Re: ' + subject; } }
  }
  if (!to) { return fail(400, 'BAD_RECIPIENT', 'Give a valid email address in "to".'); }
  if (!subject) { subject = '(no subject)'; }
  var sent = await gapi(env, 'POST', G + 'messages/send', threadId ? { raw: rawMessage(to, subject, text, inReplyTo), threadId: threadId } : { raw: rawMessage(to, subject, text, '') });
  return ok({ sent: true, item: { id: sent.id, threadId: sent.threadId, to: to, subject: subject, time: clockET() }, time: clockET(), text: text },
    'Sent to ' + to + '.', true);
}

// ---------- messages: Google Voice (work account) + Mac relay queue ----------

async function handleMessages(request, env, url, body, sess) {
  if (request.method === 'GET') {
    var relay = (await loadList(env, 'relay:imessage')).slice(-10).reverse().map(function (r) {
      return { id: r.id, to: r.to, body: r.body, channel: 'IMESSAGE (MAC RELAY)', status: r.status, time: r.time, can_reply: false };
    });
    var inbox = (await loadList(env, 'relay:inbox')).slice(-10).reverse().map(function (r) {
      return { id: r.id, to: r.from, body: r.body, channel: 'IMESSAGE (FROM MAC)', status: 'RECEIVED', time: r.time, can_reply: false };
    });
    var voice = [], voiceStatus = 'GOOGLE VOICE';
    if (sess.ut) {
      var d = await workAccount({ action: 'voice_inbox', token: sess.ut, limit: 12 }, T_FAST);
      if (d.ok === true && Array.isArray(d.items)) {
        voice = d.items.map(function (m) {
          return { id: safeId(m.message_id), to: String(m.from || ''), body: clip(m.text, 600), channel: String(m.kind || 'sms').toUpperCase(), time: String(m.date || ''), can_reply: m.can_reply_sms === true };
        });
      } else { voiceStatus = d.code === 'UPSTREAM_TIMEOUT' ? 'GOOGLE VOICE SLOW' : 'GOOGLE VOICE UNAVAILABLE'; }
    }
    var items = voice.concat(inbox, relay);
    return ok({ relayStatus: env.RELAY_KEY ? 'WAITING FOR MAC' : 'MAC RELAY NOT SET UP', smsStatus: voiceStatus, items: items }, items.length + ' messages.', true);
  }
  var reply = clip(param(url, body, 'body') || param(url, body, 'text'), 800).trim();
  if (!reply) { return fail(400, 'BAD_REQUEST', 'Type a message first.'); }
  var mid = safeId(param(url, body, 'id'));
  if (mid) {
    if (!sess.ut) { return fail(403, 'OWNER_REQUIRED', 'Sign in with your website password to reply.'); }
    var v = await workAccount({ action: 'voice_reply', token: sess.ut, message_id: mid, body: reply }, 20000);
    if (v.ok !== true || v.sent !== true) {
      return fail(502, 'UPSTREAM_ERROR', v.code === 'UPSTREAM_TIMEOUT' ? 'Google Voice did not confirm in time. Check before sending again.' : 'Google Voice did not send it.');
    }
    return ok({ sent: true, item: { id: mid, to: oneLine(param(url, body, 'to'), 120), body: reply, channel: 'GOOGLE VOICE', time: clockET() } }, 'Sent.', true);
  }
  var to = oneLine(param(url, body, 'to'), 120);
  if (!to) { return fail(400, 'BAD_REQUEST', 'Pick a message to reply to, or give "to" for a new text.'); }
  var list = await loadList(env, 'relay:imessage');
  var item = { id: newId('im-'), to: to, body: reply, status: 'QUEUED', time: clockET(), created_at: new Date().toISOString() };
  list.push(item);
  await saveList(env, 'relay:imessage', list);
  return ok({ sent: false, queued: true, item: { id: item.id, to: to, body: reply, channel: 'IMESSAGE (MAC RELAY)', status: 'QUEUED', time: item.time } },
    'Queued for your Mac to send when it is awake.', true);
}

async function handleRelay(request, env, url, body, sub) {
  if (!env.RELAY_KEY) { return fail(503, 'RELAY_NOT_CONFIGURED', 'The Mac relay key is not set on the server.'); }
  if (!safeEqual(request.headers.get('X-Relay-Key') || '', String(env.RELAY_KEY))) { return fail(401, 'BAD_RELAY_KEY', 'Wrong relay key.'); }
  var list = await loadList(env, 'relay:imessage');
  if (sub === '/relay/imessage' && request.method === 'GET') {
    var due = list.filter(function (r) { return r.status === 'QUEUED'; }).slice(0, 10);
    for (var i = 0; i < list.length; i++) { if (list[i].status === 'QUEUED' && due.indexOf(list[i]) >= 0) { list[i].status = 'CLAIMED'; list[i].claimed_at = new Date().toISOString(); } }
    await saveList(env, 'relay:imessage', list);
    return ok({ items: due.map(function (r) { return { id: r.id, to: r.to, body: r.body, created_at: r.created_at }; }) }, due.length + ' to send.', true);
  }
  if (sub === '/relay/imessage/ack' && request.method === 'POST') {
    var id = safeId(body.id), st = body.status === 'SENT' ? 'SENT' : 'FAILED';
    for (var j = 0; j < list.length; j++) {
      if (list[j].id === id) { list[j].status = st; list[j].error = oneLine(body.error, 200); list[j].done_at = new Date().toISOString(); await saveList(env, 'relay:imessage', list); return ok({ id: id, status: st }, 'Recorded.', true); }
    }
    return fail(404, 'NOT_FOUND', 'No queued text with that id.');
  }
  if (sub === '/relay/imessage/inbox' && request.method === 'POST') {
    var inc = Array.isArray(body.items) ? body.items.slice(0, 50) : [];
    var inbox = await loadList(env, 'relay:inbox');
    inc.forEach(function (m) { inbox.push({ id: newId('in-'), from: oneLine(m.from, 120), body: clip(m.body, 800), time: oneLine(m.time, 40) || clockET() }); });
    await saveList(env, 'relay:inbox', inbox);
    return ok({ received: inc.length }, 'Saved.', true);
  }
  return fail(404, 'NOT_FOUND', 'Unknown relay endpoint.');
}

// ---------- calls ----------

function parseWhen(date, time) {
  var dm = String(date || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  var tm = String(time || '').trim().match(/^(\d{1,2}):(\d{2})\s*([AaPp][Mm])?$/);
  if (!dm || !tm) { return null; }
  var h = parseInt(tm[1], 10), mi = parseInt(tm[2], 10);
  if (tm[3]) { var pm = /p/i.test(tm[3]); if (h === 12) { h = pm ? 12 : 0; } else if (pm) { h += 12; } }
  if (h > 23 || mi > 59) { return null; }
  var pad = function (n) { return (n < 10 ? '0' : '') + n; };
  var start = dm[1] + '-' + dm[2] + '-' + dm[3] + 'T' + pad(h) + ':' + pad(mi) + ':00';
  var endMin = h * 60 + mi + 30, eh = Math.floor(endMin / 60), em = endMin % 60;
  if (eh > 23) { eh = 23; em = 59; }
  return { start: start, end: dm[1] + '-' + dm[2] + '-' + dm[3] + 'T' + pad(eh) + ':' + pad(em) + ':00' };
}

async function handleCalls(request, env, url, body, sess) {
  var list = await loadList(env, 'calls:items');
  if (request.method === 'GET') {
    var pg = pageOf(list.slice().reverse(), paging(url, body));
    return ok(pg, pg.total + ' scheduled calls.', true);
  }
  var contact = oneLine(param(url, body, 'contact'), 120), phone = oneLine(param(url, body, 'phone'), 40);
  var date = oneLine(param(url, body, 'date'), 20), time = oneLine(param(url, body, 'time'), 20), note = clip(param(url, body, 'note'), 500);
  if (!contact || !date || !time) { return fail(400, 'BAD_REQUEST', 'Send contact, date (YYYY-MM-DD) and time.'); }
  var when = parseWhen(date, time);
  var item = { id: newId('cl-'), contact: contact, phone: phone, date: date, time: time, note: note, status: 'SCHEDULED', calendar: 'not_added', created_at: new Date().toISOString() };
  if (when && googleConfigured(env) && (await kvGetJson(env, 'google:refresh'))) {
    try {
      var ev = await gapi(env, 'POST', 'https://www.googleapis.com/calendar/v3/calendars/primary/events', {
        summary: 'Call ' + contact, description: (phone ? 'Phone: ' + phone + '\n' : '') + (note || '') + '\nAdded from the Kindle hub.',
        start: { dateTime: when.start, timeZone: 'America/New_York' }, end: { dateTime: when.end, timeZone: 'America/New_York' },
        reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 10 }] }
      });
      item.calendar = 'added'; item.eventId = ev.id;
    } catch (e) { item.calendar = 'failed'; }
  } else if (!when) { item.calendar = 'bad_date_or_time'; }
  list.push(item);
  await saveList(env, 'calls:items', list);
  return ok({ item: item }, item.calendar === 'added' ? 'Call scheduled and added to your calendar.' : 'Call saved to the queue.', true);
}

// ---------- hermes, agenda, notes (KV) ----------

async function handleHermes(request, env, url, body) {
  var q = await loadList(env, 'hermes:queue');
  if (request.method === 'GET') {
    var pg = pageOf(q.slice().reverse(), paging(url, body));
    pg.queue = pg.items; pg.tasks = pg.items; pg.relay = 'not_connected';
    pg.snapshots = [{ code: 'RELAY', title: 'Hermes pickup', meta: 'not connected', text: 'Tasks are saved in the cloud. Nothing sends them to the Mac yet.' }];
    return ok(pg, pg.total + ' tasks in the cloud queue.', true);
  }
  var title = clip(param(url, body, 'title') || param(url, body, 'text'), 1000).trim();
  if (!title) { return fail(400, 'BAD_REQUEST', 'Type a task first.'); }
  var pr = String(param(url, body, 'priority') || 'normal').toLowerCase() === 'urgent' ? 'urgent' : 'normal';
  var item = { id: newId('hq-'), title: title, text: title, profile: clip(param(url, body, 'profile') || 'default', 40), priority: pr,
    status: 'QUEUED_CLOUD', time: clockET(), created_at: new Date().toISOString(), source: 'kindle' };
  q.push(item);
  await saveList(env, 'hermes:queue', q);
  return ok({ item: item }, 'Queued in the cloud. Nothing sends it to the Mac yet.', true);
}

async function handleAgenda(request, env, url, body) {
  var list = await loadList(env, 'agenda:items');
  if (request.method === 'GET') { var pg = pageOf(list, paging(url, body)); pg.events = pg.items; return ok(pg, pg.total + ' agenda items.', true); }
  var title = oneLine(param(url, body, 'title'), 200), time = oneLine(param(url, body, 'time'), 40);
  if (!title || !time) { return fail(400, 'BAD_REQUEST', 'Send time and title.'); }
  var item = { id: newId('ag-'), time: time, title: title, note: clip(param(url, body, 'note'), 300), urgent: param(url, body, 'urgent') === 'true', priority: param(url, body, 'urgent') === 'true' ? 'urgent' : 'normal' };
  list.push(item);
  await saveList(env, 'agenda:items', list);
  return ok({ item: item }, 'Saved.', true);
}

async function handleNotes(request, env, url, body) {
  var list = await loadList(env, 'notes:items');
  if (request.method === 'GET') { var pg = pageOf(list.slice().reverse(), paging(url, body)); pg.notes = pg.items; return ok(pg, pg.total + ' notes.', true); }
  var action = param(url, body, 'action') || 'add', id = param(url, body, 'id'), i;
  if (action === 'add') {
    var text = clip(param(url, body, 'text'), MAX_TEXT).trim();
    if (!text) { return fail(400, 'BAD_REQUEST', 'Type a note first.'); }
    var kind = clip(param(url, body, 'kind') || param(url, body, 'type') || 'note', 20);
    var item = { id: newId('nt-'), kind: kind, type: kind, text: text, done: false, priority: 'normal', time: clockET() };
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
  if (action !== 'toggle' && action !== 'delete') { return fail(400, 'BAD_ACTION', 'action must be add, toggle or delete.'); }
  return fail(404, 'NOT_FOUND', 'No note with that id.');
}

// ---------- status + summary ----------

function statusData(env, sess) {
  return { cloud: 'ONLINE', mac: 'NOT CONNECTED', grid: 'NOT CONNECTED', updatedAt: clockET() + ' ET', level: sess ? sess.lvl : null,
    gemini: 'gemma-4 (Workers AI); work-account Gemini when signed in as owner', email: googleConfigured(env) ? 'google_ready' : 'google_not_configured',
    hermes: 'cloud_queue', messages: 'google_voice_and_mac_relay', relay: env.RELAY_KEY ? 'ready' : 'not_configured', version: VERSION };
}

async function handleSummary(request, env, url, body, sess, ctx) {
  var lists = await Promise.all([loadList(env, 'hermes:queue'), loadList(env, 'agenda:items'), loadList(env, 'notes:items'), loadList(env, 'calls:items'), loadList(env, 'relay:imessage')]);
  var b = await cachedBrief(env, ctx);
  var owner = sess.lvl === 'owner';
  var calls = lists[3].slice(-3).reverse().map(function (c) { return { id: c.id, contact: c.contact, phone: c.phone, date: c.date, time: c.time, status: c.status }; });
  return ok({
    status: statusData(env, sess),
    brief: { reply: b.reply, model: b.model, cached: b.cached },
    counts: { hermes: lists[0].length, agenda: lists[1].length, notes: lists[2].length, calls: owner ? lists[3].length : null, relay_queued: owner ? lists[4].filter(function (r) { return r.status === 'QUEUED'; }).length : null },
    hermes: lists[0].slice(-3).reverse(), agenda: lists[1].slice(0, 3), notes: lists[2].slice(-3).reverse(), calls: owner ? calls : [],
    email: { connected: googleConfigured(env) && !!(await kvGetJson(env, 'google:refresh')), owner_required: true }
  }, 'Summary ready.', true);
}

// ---------- page ----------

async function servePage(request) {
  var src = null;
  try { src = await fetchT(PAGE_URL, { cf: { cacheTtl: 60 } }, T_FAST); } catch (e) { src = null; }
  if (!src || !src.ok) { return fail(502, 'PAGE_UNAVAILABLE', 'The page did not load. Try again.'); }
  return new Response(request.method === 'HEAD' ? null : await src.text(), { headers: {
    'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"
  } });
}

// ---------- router ----------

var OPEN_ROUTES = { '/health': 1, '/status': 1 };
var PIN_ROUTES = { '/summary': handleSummary, '/gemini': handleGemini, '/hermes': handleHermes, '/agenda': handleAgenda, '/notes': handleNotes };
var OWNER_ROUTES = { '/email': handleEmail, '/messages': handleMessages, '/calls': handleCalls, '/google/start': handleGoogleStart };

async function route(request, env, ctx) {
  var url = new URL(request.url);
  var path = url.pathname.replace(/\/+$/, '');
  if (request.method === 'OPTIONS') { return new Response(null, { status: 204 }); }
  if (request.method !== 'GET' && request.method !== 'POST' && request.method !== 'HEAD') { return fail(405, 'METHOD_NOT_ALLOWED', 'Use GET or POST.'); }
  if (path === '') { return Response.redirect(url.origin + '/kindle', 302); }
  if (path === '/kindle') { return servePage(request); }
  if (path.indexOf(BASE) !== 0) { return fail(404, 'NOT_FOUND', 'No such page.'); }
  var sub = path.slice(BASE.length) || '/health';
  if (sub === '/google/callback' && request.method === 'GET') { return handleGoogleCallback(request, env, url); }
  var body = await readBody(request);
  if (sub.indexOf('/relay/') === 0) { return handleRelay(request, env, url, body, sub); }
  if (sub === '/login' || sub === '/auth') { return handleLogin(request, env, body); }
  if (sub === '/logout') { return ok({ level: null }, 'Signed out.', true, cookieHeader('', 0)); }
  var sess = await getSession(request, env, url, body);
  if (sub === '/session') { return ok({ level: sess ? sess.lvl : null, expires_at: sess ? new Date(sess.exp * 1000).toISOString() : null }, sess ? 'Signed in.' : 'Not signed in.', true); }
  if (OPEN_ROUTES[sub]) { return ok(statusData(env, sess), 'Kindle hub API is up.', true); }
  var h = PIN_ROUTES[sub] || OWNER_ROUTES[sub];
  if (!h) { return fail(404, 'NOT_FOUND', 'Unknown endpoint.'); }
  if (!sess) { return fail(401, 'SIGN_IN_REQUIRED', 'Enter your PIN or owner password.'); }
  if (OWNER_ROUTES[sub] && sess.lvl !== 'owner') { return fail(403, 'OWNER_REQUIRED', 'Sign in with your website password to use this.'); }
  return h(request, env, url, body, sess, ctx);
}

export default {
  async fetch(request, env, ctx) {
    var res;
    try { res = await route(request, env, ctx); }
    catch (e) {
      if (e && e.status && e.code) { res = fail(e.status, e.code, e.message); }
      else { res = fail(500, 'SERVER_ERROR', 'Something went wrong on the server.'); }
    }
    if (res.status >= 300 && res.status < 400) { return res; }
    return withCors(request, res);
  }
};
