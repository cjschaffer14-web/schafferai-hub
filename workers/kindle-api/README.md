# SchafferAI Kindle hub API

Small JSON API for the Kindle Paperwhite page at `https://schafferai.com/kindle/`.

- **Live URL (2026-12-25):** `https://schafferai-kindle-api.schafferai.workers.dev`
- **Base path:** `/api/kindle`
- **Host:** Cloudflare Worker `schafferai-kindle-api` in the personal Cloudflare account (the only Cloudflare account reachable on 2026-12-25; Cloud Run in `alert-maker-509913-m7` had no signed-in credentials). Move to the c@schafferai.com account when it is reachable.
- **Source of truth:** this folder. Deployed with the Cloudflare API on 2026-12-25 (v0.3.0, `src/index.js` sha256 `1bf3902f…`).

## Response format

Every response is JSON:

```json
{ "ok": true, "live": false, "data": { }, "text": "plain text to show" }
{ "ok": false, "error": { "code": "auth_required", "message": "Unlock with the PIN first." } }
```

`live` is `false` when the data is sample data. Lists are paged: `data.items`, `data.page`, `data.pages`, `data.per`, `data.total`; ask with `page` and `per` (default 5, max 10).

POST bodies are JSON. Send them as `Content-Type: text/plain` to avoid a CORS preflight on old browsers. CORS allows any origin (the token is not a cookie).

## Auth (TEST ONLY)

`POST /api/kindle/auth` with `{"pin":"...."}` returns `data.token` (12 hours). Send the token as header `X-Kindle-Token`, query `t=`, or body field `token`. Five wrong PINs per IP lock that IP for 15 minutes; 30 wrong PINs overall lock the gate for an hour.

**AUTH-SWAP:** before live private email, messages or any send, replace the PIN gate with real owner sign-in (Cloudflare Access or Google sign-in limited to the owner) and an HttpOnly, Secure, SameSite=Strict session cookie. Marked in `src/index.js`.

## Endpoints (v0.2.0, matches the contract in `kindle/index.html`)

Every success also copies `data`'s fields to the top level, so `res.items`, `res.reply`, `res.item` work directly.

| Endpoint | Request | Response fields | Status 2026-12-25 |
|---|---|---|---|
| `GET /health` | no token | service, version, which parts are live | live |
| `GET /status` | no token | `{cloud, mac, grid, updatedAt}` | live (mac and grid report NOT CONNECTED) |
| `POST /auth` | `{pin}` | `{token, expires_at, ttl_seconds, mode}` | live |
| `POST /gemini` | `{prompt, action}` | `{reply, prompt, time, model}` | live: Gemini if `GEMINI_API_KEY` is set, otherwise Google Gemma 4 on Cloudflare Workers AI (200 calls a day cap) |
| `GET /gemini?mode=brief` | token | `{reply, prompt, time, model}` | live, same as above |
| `GET /email?page=&per=` | token | `{items:[{id, from, subject, time, unread, urgent, body, replies}], page, pages}` | sample data |
| `GET /email?action=thread&id=` | token | `{id, subject, messages:[{from, date, text}]}` | sample data |
| `POST /email` | `{threadId, text}` | 403 `sending_disabled` | sending off on purpose |
| `GET /hermes` | token | `{snapshots, queue:[{id, title, profile, priority, status, time}]}` | live cloud queue (KV) |
| `POST /hermes` | `{title, profile, priority}` | `{item}` with `status: QUEUED_CLOUD` | live; Mac pickup not wired |
| `GET /messages` | token | `{relayStatus, smsStatus, items}` | stub |
| `POST /messages` | `{to, body}` | 403 `not_configured` | needs a texting provider |
| `GET /agenda` / `POST /agenda` | `{time, title, note, urgent}` | `{items}` / `{item}` | live (KV) |
| `GET /notes` / `POST /notes` | `{action: add/toggle/delete, id, type, text}` | `{items}` / `{ok, item}` | live (KV) |

All paths are under `/api/kindle`. The older `action=` forms (`action=list|thread|reply|status|submit|send`) still work.

## Not done yet

- Real Gmail: needs a Google OAuth client and refresh token as Worker secrets, and AUTH-SWAP first. Sending stays off (`SEND_ENABLED = false`) until the owner approves.
- Hermes pickup: tasks wait in the cloud queue; nothing moves them to the Hermes bridge yet.
- Texting: needs a provider account (owner's decision). iMessage can't run without an awake Mac.

## Tests

```sh
npm test
```
