// Needs miniflare 4. Run: MINIFLARE_PATH=<path to miniflare/dist/src/index.js> node --test test/kindle-hub.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const { Miniflare, Response: R } = createRequire(import.meta.url)(process.env.MINIFLARE_PATH || 'miniflare');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../src');
const O = 'https://kindle.test', PIN = '9081', PW = 'fixture-password';

async function setup() {
  const calls = [];
  const state = { expired: false };
  const mf = new Miniflare({
    modules: true, modulesRoot: root, scriptPath: path.join(root, 'index.js'),
    modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }],
    compatibilityDate: '2026-06-01', bindings: { KINDLE_PIN: PIN, PAGE_URL: 'https://page.test/', WORK_API_URL: 'https://work.test/exec' },
    durableObjects: { STORE: { className: 'KindleStore', useSQLite: true } },
    outboundService: async (req) => {
      if (req.url === 'https://page.test/') return new R('<!DOCTYPE html><title>page</title>');
      const b = JSON.parse(await req.text()); calls.push(b);
      const j = (v) => new R(JSON.stringify(v));
      if (b.action === 'auth_login') return j(b.password === PW ? { ok: true, token: 'upstream-token', expires_at: new Date(Date.now() + 3600000).toISOString() } : { ok: false, code: 'AUTH_REQUIRED' });
      if (state.expired || b.token !== 'upstream-token') return j({ ok: false, code: 'AUTH_REQUIRED' });
      if (b.action === 'chat') return j({ ok: true, reply: 'echo ' + b.message });
      if (b.action === 'voice_inbox') return j({ ok: true, items: [{ message_id: 'm1', kind: 'sms', from: 'A', text: 'hi', date: 'd', can_reply_sms: true, thread_id: 'x' }] });
      return j({ ok: true, sent: true });
    },
  });
  const call = async (method, route, body, cookie, headers) => {
    const res = await mf.dispatchFetch(O + '/api/kindle/' + route, { method, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body), headers: { ...(cookie ? { Cookie: cookie } : {}), ...headers } });
    return { status: res.status, json: await res.json(), set: res.headers.get('set-cookie') || '' };
  };
  const login = async (b) => (await call('POST', 'login', b)).set.split(';')[0];
  return { mf, calls, state, call, login };
}
const t = (name, fn) => test(name, async () => { const s = await setup(); try { await fn(s); } finally { await s.mf.dispose(); } });

t('page loads and holds no secret', async ({ mf }) => {
  const res = await mf.dispatchFetch(O + '/kindle'); const html = await res.text();
  assert.equal(res.status, 200); assert.match(html, /<title>page/); assert.ok(!html.includes(PIN)); assert.match(res.headers.get('content-security-policy'), /default-src 'none'/);
});
t('every private endpoint refuses strangers and never reaches the work account', async ({ call, calls }) => {
  for (const r of ['status', 'gemini', 'email', 'hermes', 'messages', 'agenda', 'notes']) for (const m of ['GET', 'POST'])
    assert.equal((await call(m, r, m === 'POST' ? {} : undefined, '__Host-kindle=' + 'a'.repeat(64))).status, 401);
  assert.equal(calls.length, 0);
});
t('PIN opens only the queue; private endpoints need the owner', async ({ call, login, calls }) => {
  const first = await call('POST', 'login', { pin: PIN });
  assert.match(first.set, /HttpOnly; Secure; SameSite=Strict/);
  const c = first.set.split(';')[0];
  for (const r of ['gemini', 'email', 'messages', 'agenda', 'notes']) for (const m of ['GET', 'POST'])
    assert.equal((await call(m, r, m === 'POST' ? { prompt: 'x', id: 'x', text: 'x' } : undefined, c)).json.error.code, 'OWNER_REQUIRED');
  assert.equal(calls.length, 0);
  assert.equal((await call('POST', 'hermes', { title: 'check disk' }, c)).json.item.status, 'QUEUED');
  const l = (await call('GET', 'hermes', undefined, c)).json;
  assert.equal(l.relay, 'not_connected'); assert.equal(l.queue[0].title, 'check disk');
});
t('parallel wrong PINs lock out, including the right PIN afterwards', async ({ call }) => {
  const rs = await Promise.all(Array.from({ length: 12 }, () => call('POST', 'login', { pin: '0000' })));
  assert.equal(rs.filter((r) => r.status === 401).length, 5); assert.equal(rs.filter((r) => r.status === 429).length, 7);
  assert.equal((await call('POST', 'login', { pin: PIN })).status, 429);
});
t('owner sign-in unlocks Gemini and messages; token stays server-side', async ({ call }) => {
  const s = await call('POST', 'login', { password: PW }); assert.ok(!(JSON.stringify(s.json) + s.set).includes('upstream-token'));
  const c = s.set.split(';')[0];
  assert.equal((await call('POST', 'gemini', { prompt: 'hello' }, c)).json.reply, 'echo hello');
  assert.match((await call('GET', 'gemini', undefined, c)).json.prompt, /Daily Brief/);
  assert.deepEqual((await call('GET', 'messages', undefined, c)).json.items[0], { id: 'm1', to: 'A', body: 'hi', channel: 'SMS', time: 'd', can_reply: true });
  assert.equal((await call('POST', 'messages', { id: 'm1', body: 'ok' }, c)).json.sent, true);
  assert.equal((await call('GET', 'email', undefined, c)).json.error.code, 'NOT_CONNECTED');
});
t('expired work session signs the Kindle out', async ({ call, login, state }) => {
  const c = await login({ password: PW }); state.expired = true;
  assert.equal((await call('POST', 'gemini', { prompt: 'x' }, c)).status, 401);
  assert.equal((await call('GET', 'session', undefined, c)).json.level, null);
});
t('logout, foreign origin, bad JSON and wrong password are handled', async ({ call, login }) => {
  const c = await login({ pin: PIN });
  assert.equal((await call('POST', 'hermes', { title: 'x' }, c, { Origin: 'https://evil.test' })).status, 403);
  assert.equal((await call('POST', 'hermes', '{nope', c)).status, 400);
  assert.equal((await call('POST', 'hermes', 'x'.repeat(20000), c)).status, 400);
  await call('POST', 'logout', {}, c); assert.equal((await call('GET', 'hermes', undefined, c)).status, 401);
  assert.equal((await call('POST', 'login', { password: 'nope' })).json.error.code, 'WRONG_PASSWORD');
});
