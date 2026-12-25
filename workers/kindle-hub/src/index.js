/**
 * SchafferAI Kindle Hub Worker. Serves /kindle and /api/kindle/*.
 *
 * Access levels:
 *   pin    prototype PIN. Shell, session and the Hermes holding queue only.
 *   owner  the existing Apps Script website sign-in (auth_login, one hour).
 *          Required for Gemini, email and messages, because that backend can
 *          read and act on the work account.
 *
 * SWAP POINT FOR PROPER AUTH: handleLogin(). Remove the PIN there and issue the
 * session from an identity provider; everything else checks session.level.
 */
import { DurableObject } from 'cloudflare:workers';

const COOKIE = '__Host-kindle';
const PIN_SESSION_MS = 12 * 3600 * 1000;
const FAIL_LIMIT = 5;
const FAIL_WINDOW_MS = 15 * 60 * 1000;
const MAX_BODY = 16384;
const MAX_TASKS = 50;
const BRIEF_PROMPT = 'Give me my daily brief for today: calendar, email that needs a reply, and anything urgent. Read only: do not create, send, book or change anything. Plain text, no Markdown, no tables, under 200 words.';

const SECURITY = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow',
  'X-Frame-Options': 'DENY',
};

function json(status, body, headers) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...SECURITY, 'Content-Type': 'application/json; charset=utf-8', ...(headers || {}) },
  });
}
// Flat bodies: the page reads res.reply, res.items, res.item directly.
const ok = (data, headers) => json(200, { ok: true, ...data }, headers);
const clock = (ms) => new Date(ms).toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' });
const fail = (status, code, message, headers) => json(status, { ok: false, error: { code, message } }, headers);

async function sha256(text) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
async function sameSecret(a, b) {
  const [x, y] = await Promise.all([sha256(a), sha256(b)]);
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return d === 0;
}
function readCookie(request) {
  const m = (request.headers.get('Cookie') || '').match(/(?:^|;\s*)__Host-kindle=([a-f0-9]{64})(?:;|$)/);
  return m ? m[1] : null;
}
const setCookie = (id, seconds) => ({
  'Set-Cookie': COOKIE + '=' + id + '; Path=/; Max-Age=' + seconds + '; HttpOnly; Secure; SameSite=Strict',
});
async function readBody(request) {
  const raw = await request.text();
  if (raw.length > MAX_BODY) return null;
  try {
    const v = JSON.parse(raw);
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
  } catch { return null; }
}
// The page puts ids inside onclick handlers, so they must never carry quotes.
const safeId = (v) => String(v || '').replace(/[^A-Za-z0-9_-]/g, '');
const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** One instance holds sessions, sign-in lockout and the task queue. */
export class KindleStore extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    const sql = ctx.storage.sql;
    sql.exec('CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY, level TEXT, token TEXT, expires INTEGER)');
    sql.exec('CREATE TABLE IF NOT EXISTS fails(ts INTEGER)');
    sql.exec('CREATE TABLE IF NOT EXISTS tasks(id TEXT PRIMARY KEY, body TEXT, profile TEXT, priority TEXT, level TEXT, state TEXT, created INTEGER)');
  }
  // Counts the attempt before it is checked, so parallel guesses cannot slip past.
  beginAttempt() {
    const now = Date.now(), sql = this.ctx.storage.sql;
    sql.exec('DELETE FROM fails WHERE ts < ?', now - FAIL_WINDOW_MS);
    if (sql.exec('SELECT COUNT(*) AS n FROM fails').one().n >= FAIL_LIMIT) return false;
    sql.exec('INSERT INTO fails VALUES (?)', now);
    return true;
  }
  attemptSucceeded() { this.ctx.storage.sql.exec('DELETE FROM fails'); }
  putSession(id, level, token, expires) {
    const sql = this.ctx.storage.sql;
    sql.exec('DELETE FROM sessions WHERE expires < ?', Date.now());
    sql.exec('INSERT OR REPLACE INTO sessions VALUES (?,?,?,?)', id, level, token, expires);
  }
  getSession(id) {
    return this.ctx.storage.sql.exec('SELECT level, token, expires FROM sessions WHERE id=? AND expires>?', id, Date.now()).toArray()[0] || null;
  }
  dropSession(id) { this.ctx.storage.sql.exec('DELETE FROM sessions WHERE id=?', id); }
  addTask(body, profile, priority, level) {
    const sql = this.ctx.storage.sql;
    if (sql.exec("SELECT COUNT(*) AS n FROM tasks WHERE state='held'").one().n >= MAX_TASKS) return null;
    const t = { id: 'hq-' + crypto.randomUUID(), body, profile, priority, level, state: 'held', created: Date.now() };
    sql.exec('INSERT INTO tasks VALUES (?,?,?,?,?,?,?)', t.id, t.body, t.profile, t.priority, t.level, t.state, t.created);
    return t;
  }
  listTasks() { return this.ctx.storage.sql.exec('SELECT * FROM tasks ORDER BY created DESC LIMIT 20').toArray(); }
}

/** Calls the work account's existing Apps Script backend. Never retried: a lost reply must not repeat an action. */
async function workAccount(env, payload, timeoutMs) {
  let res, data;
  try {
    res = await fetch(env.WORK_API_URL, {
      method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload), signal: AbortSignal.timeout(timeoutMs || 100000),
    });
    data = await res.json();
  } catch { return { ok: false, code: 'UPSTREAM_UNAVAILABLE' }; }
  return data && typeof data === 'object' ? data : { ok: false, code: 'UPSTREAM_UNAVAILABLE' };
}
async function upstreamFail(data, store, id) {
  if (data.code === 'AUTH_REQUIRED') {
    await store.dropSession(id);
    return fail(401, 'SIGN_IN_REQUIRED', 'Your sign-in ended. Sign in again.', setCookie('', 0));
  }
  return fail(502, 'UPSTREAM_ERROR', text(data.error, 200) || 'The work account did not answer. Check before trying again.');
}

async function handleLogin(request, env, store) {
  const body = await readBody(request);
  if (!body) return fail(400, 'BAD_REQUEST', 'Send JSON with pin or password.');
  const pin = text(body.pin, 32), password = typeof body.password === 'string' ? body.password.slice(0, 256) : '';
  if (!pin && !password) return fail(400, 'BAD_REQUEST', 'Send JSON with pin or password.');
  if (!(await store.beginAttempt())) return fail(429, 'LOCKED', 'Too many tries. Wait 15 minutes.');

  let level, token = null, expires;
  if (password) {
    const d = await workAccount(env, { action: 'auth_login', password }, 30000);
    if (d.ok !== true || typeof d.token !== 'string') {
      if (d.code === 'AUTH_REQUIRED') return fail(401, 'WRONG_PASSWORD', 'That password did not work.');
      return fail(502, 'UPSTREAM_ERROR', text(d.error, 200) || 'Sign-in is unavailable right now.');
    }
    level = 'owner'; token = d.token; expires = Date.parse(d.expires_at) || Date.now() + 3000000;
  } else {
    if (!env.KINDLE_PIN || !(await sameSecret(pin, env.KINDLE_PIN))) return fail(401, 'WRONG_PIN', 'That PIN did not work.');
    level = 'pin'; expires = Date.now() + PIN_SESSION_MS;
  }
  await store.attemptSucceeded();
  const old = readCookie(request);
  if (old) await store.dropSession(old);
  const id = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('');
  await store.putSession(id, level, token, expires);
  return ok({ level, expires_at: new Date(expires).toISOString() }, setCookie(id, Math.max(1, Math.floor((expires - Date.now()) / 1000))));
}

// QUEUED means saved here. No relay to Hermes exists yet, and snapshots say so.
const taskOut = (t) => ({ id: t.id, title: t.body, profile: t.profile, priority: t.priority, status: 'QUEUED', time: clock(t.created) });
const PROFILES = ['default', 'ops', 'files'];

export default {
  async fetch(request, env) {
    const url = new URL(request.url), path = url.pathname.replace(/\/+$/, ''), method = request.method;

    if (path === '' || path === '/kindle') {
      if (path === '') return Response.redirect(url.origin + '/kindle', 302);
      if (method !== 'GET' && method !== 'HEAD') return fail(405, 'METHOD_NOT_ALLOWED', 'Use GET.');
      // The page lives in this repo at /kindle/index.html. Serving it from here keeps the sign-in cookie on one host.
      const src = await fetch(env.PAGE_URL, { cf: { cacheTtl: 60 } }).catch(() => null);
      if (!src || !src.ok) return fail(502, 'PAGE_UNAVAILABLE', 'The page did not load. Try again.');
      return new Response(method === 'HEAD' ? null : await src.text(), { headers: {
        ...SECURITY, 'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
      } });
    }
    if (!path.startsWith('/api/kindle/')) return fail(404, 'NOT_FOUND', 'No such page.');
    const route = path.slice('/api/kindle/'.length);
    if (route === 'health') return ok({ service: 'kindle-hub', version: '0.1.0' });

    if (method !== 'GET' && method !== 'POST') return fail(405, 'METHOD_NOT_ALLOWED', 'Use GET or POST.');
    const origin = request.headers.get('Origin');
    if (method === 'POST' && origin && origin !== url.origin) return fail(403, 'BAD_ORIGIN', 'Requests must come from the Kindle page.');

    const store = env.STORE.get(env.STORE.idFromName('main'));
    if (route === 'login' && method === 'POST') return handleLogin(request, env, store);

    const id = readCookie(request), session = id ? await store.getSession(id) : null;
    if (route === 'logout' && method === 'POST') {
      if (id) await store.dropSession(id);
      return ok({ level: null }, setCookie('', 0));
    }
    if (route === 'session' && method === 'GET') {
      return ok({ level: session ? session.level : null, expires_at: session ? new Date(session.expires).toISOString() : null });
    }
    if (!['status', 'gemini', 'email', 'hermes', 'messages', 'agenda', 'notes'].includes(route)) return fail(404, 'NOT_FOUND', 'No such endpoint.');
    if (!session) return fail(401, 'SIGN_IN_REQUIRED', 'Enter your PIN.');

    let body = null;
    if (method === 'POST') {
      body = await readBody(request);
      if (!body) return fail(400, 'BAD_REQUEST', 'Send a JSON object under 16 KB.');
    }

    if (route === 'status') {
      if (method !== 'GET') return fail(405, 'METHOD_NOT_ALLOWED', 'Use GET.');
      return ok({ cloud: 'ONLINE', mac: 'UNKNOWN', grid: 'UNKNOWN', updatedAt: clock(Date.now()) });
    }
    if (route === 'hermes') {
      if (method === 'GET') {
        return ok({ relay: 'not_connected', snapshots: [{ code: 'RELAY', title: 'Hermes relay not connected', meta: 'Cloud queue', text: 'Tasks are saved here. Nothing sends them to Hermes yet.' }], queue: (await store.listTasks()).map(taskOut) });
      }
      const task = text(body.title, 1000);
      if (!task) return fail(400, 'BAD_REQUEST', 'Type a task first.');
      const t = await store.addTask(task, PROFILES.includes(body.profile) ? body.profile : 'default', body.priority === 'urgent' ? 'urgent' : 'normal', session.level);
      return t ? ok({ item: taskOut(t) }) : fail(409, 'QUEUE_FULL', 'The queue is full.');
    }

    // Everything below touches private work-account data.
    if (session.level !== 'owner') return fail(403, 'OWNER_REQUIRED', 'Sign in with your website password to use this.');

    if (route === 'email' || route === 'agenda' || route === 'notes') return fail(503, 'NOT_CONNECTED', 'This is not connected yet. Nothing was saved or sent.');

    if (route === 'gemini') {
      const prompt = method === 'GET' ? BRIEF_PROMPT : text(body.prompt, 4000);
      if (!prompt) return fail(400, 'BAD_REQUEST', 'Type a question first.');
      const history = method === 'POST' && Array.isArray(body.history)
        ? body.history.slice(-8).filter((h) => h && typeof h.text === 'string').map((h) => ({ role: h.role === 'model' ? 'model' : 'user', text: h.text.slice(0, 2000) })) : [];
      const d = await workAccount(env, { action: 'chat', token: session.token, message: prompt, history });
      if (d.ok !== true) return upstreamFail(d, store, id);
      return ok({ reply: String(d.reply || ''), prompt: method === 'GET' ? 'Daily Brief' : prompt, time: clock(Date.now()) });
    }

    // messages: Google Voice through the work account.
    if (method === 'GET') {
      const d = await workAccount(env, { action: 'voice_inbox', token: session.token, limit: 12 });
      if (d.ok !== true) return upstreamFail(d, store, id);
      return ok({ relayStatus: 'NOT CONNECTED', smsStatus: 'GOOGLE VOICE', items: (Array.isArray(d.items) ? d.items : []).map((m) => ({
        id: safeId(m.message_id), to: String(m.from || ''), body: String(m.text || '').slice(0, 600),
        channel: String(m.kind || 'sms').toUpperCase(), time: String(m.date || ''), can_reply: m.can_reply_sms === true })) });
    }
    // Replies to an existing Google Voice text only; there is no way to text a new number.
    const messageId = text(body.id, 128), reply = text(body.body, 800);
    if (!messageId || !reply) return fail(400, 'BAD_REQUEST', 'Pick a message and type a reply.');
    const d = await workAccount(env, { action: 'voice_reply', token: session.token, message_id: messageId, body: reply });
    if (d.ok !== true || d.sent !== true) return upstreamFail(d, store, id);
    return ok({ sent: true, item: { id: safeId(messageId), to: text(body.to, 120), body: reply, channel: 'GOOGLE VOICE', time: clock(Date.now()) } });
  },
};
