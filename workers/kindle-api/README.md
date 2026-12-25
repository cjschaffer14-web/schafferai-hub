# SchafferAI Kindle hub API

Backend for the Kindle Paperwhite page at `https://schafferai.com/kindle/`. Owns the Kindle deployment (Chris's pick, 2026-12-25 1:12 PM ET).

- **Live URL:** `https://schafferai-kindle-api.schafferai.workers.dev` (page also served at `/kindle` on this host)
- **Base path:** `/api/kindle`
- **Host:** Cloudflare Worker `schafferai-kindle-api`, personal Cloudflare account (the only one reachable on 2026-12-25; Cloud Run had no sign-in). Move to the c@schafferai.com account when reachable.
- **Deployed:** v0.4.0, 2026-12-25, `src/index.js` sha256 `e3c17f2a…`.

## Format

Success: `{ "ok": true, "live": true, "data": {...}, "text": "...", ...data fields copied to the top level }`.
Failure: `{ "ok": false, "error": { "code": "UPPER_CASE", "message": "..." } }` with a 4xx/5xx status.
CORS: echoes `https://schafferai.com` / `www` with credentials; any origin without credentials.

## Sign-in

| Level | Request | Unlocks |
|---|---|---|
| `pin` | `POST /login {pin}` | summary, gemini, hermes, agenda, notes |
| `owner` | `POST /login {password}` (the website's work password, checked by the existing work-account Apps Script `auth_login`) | everything, including email, messages, calls |

Response: `{ level, token, expires_at, ttl_seconds }` plus an HttpOnly cookie. Send the token as `X-Kindle-Token` (cross-site from schafferai.com) or rely on the cookie (same host). `GET /session`, `POST /logout`. Five wrong tries per IP lock sign-in for 15 minutes. A pin session gets `403 OWNER_REQUIRED` on private routes.

**AUTH-SWAP:** the PIN is test-only and is in public site history. Private data is owner-only already.

## Endpoints

| Endpoint | Level | Request | Response |
|---|---|---|---|
| `GET /status` | none | | `{cloud, mac, grid, updatedAt, level, version, ...}` |
| `GET /summary` | pin | | `{status, brief:{reply,model,cached}, counts, hermes[3], agenda[3], notes[3], calls[3] (owner), email:{connected}}` — one call for first load; daily brief cached per day |
| `GET /gemini` | pin | | daily brief `{reply, prompt, time, model}` |
| `POST /gemini` | pin | `{prompt, action?, history?}` | `{reply, prompt, time, model}`. Owner: work-account Gemini (25 s timeout, then Gemma). Pin: Gemma 4 on Workers AI (15 s timeout, 200/day cap) |
| `GET /hermes` | pin | | `{items, queue, tasks, snapshots}` |
| `POST /hermes` | pin | `{title, profile, priority}` | `{item}` status `QUEUED_CLOUD` (not sent to the Mac yet) |
| `GET/POST /agenda` | pin | `{time, title, note?, urgent?}` | `{items, events}` / `{item}` |
| `GET/POST /notes` | pin | `{action: add/toggle/delete, kind, text, id}` | `{items, notes}` / `{item}` |
| `GET /email` | owner | `?per=&pageToken=` | `{items:[{id(threadId), threadId, messageId, from, subject, snippet, body, time, unread, urgent, replies}], nextPageToken}` |
| `GET /email?action=thread&id=` | owner | | `{id, subject, messages:[{id, from, to, date, text}]}` |
| `POST /email` | owner | reply `{threadId, body, to?, subject?}` / new `{to, subject, body}` | `{sent:true, item}` |
| `GET /google/start?return=` | owner | | redirects to Google approval (Gmail + Calendar); `?json=1` returns `{url}` |
| `GET /messages` | owner | | `{relayStatus, smsStatus, items:[{id, to, body, channel, status, time, can_reply}]}` (Google Voice + Mac relay) |
| `POST /messages` | owner | reply to a Voice text `{id, to, body}` / new text `{to, body}` | `{sent:true, item}` / `{queued:true, item}` (Mac relay) |
| `GET /calls` | owner | | `{items:[{id, contact, phone, date, time, note, status, calendar}]}` |
| `POST /calls` | owner | `{contact, phone, date: YYYY-MM-DD, time: "3:00 PM" or "15:00", note}` | `{item}`; `calendar` is `added` once Google is connected |

All email/Google failures say `GOOGLE_NOT_CONNECTED` until the owner approves Google once.

## Mac relay (iMessage)

Header `X-Relay-Key: <RELAY_KEY secret>`. 503 until the secret is set.

- `GET /relay/imessage` → `{items:[{id, to, body, created_at}]}` (up to 10; marks them CLAIMED)
- `POST /relay/imessage/ack` `{id, status: "SENT" | "FAILED", error?}`
- `POST /relay/imessage/inbox` `{items:[{from, body, time}]}` (incoming texts shown on the Kindle)

## Not done

- Google approval: needs a Google OAuth client (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` secrets) and the owner's one-time approval at `/google/start`. `OWNER_EMAIL` is set.
- `RELAY_KEY` not set and no Mac relay exists yet.
- Hermes pickup from the cloud queue is not wired.

## Tests

`npm test` (7 tests; Apps Script, Gmail and Calendar are mocked).
