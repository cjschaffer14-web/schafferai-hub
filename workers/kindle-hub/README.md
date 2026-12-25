# SchafferAI Kindle Hub Worker

Server side for the Kindle page (`/kindle/index.html`, built by Gemini). Deployed December 25, 2026 at `https://schafferai-kindle-hub.schafferai.workers.dev/kindle`.

## Account ownership
The other Workers here deploy only under the work Cloudflare account. This one runs in CJ's personal Cloudflare account by CJ's exception on December 25, 2026. Move it when the work account is reachable.

## Page
The Worker serves `/kindle` by fetching `PAGE_URL` (`https://schafferai.com/kindle/`), so page edits in this repo go live on both addresses. LIVE mode works only on the Worker address, where the page and API share a host.

## Access
| Level | How | Opens |
|---|---|---|
| `pin` | `KINDLE_PIN` secret, checked on the server; 5 wrong tries locks sign-in for 15 minutes | status, Hermes holding queue |
| `owner` | existing website password through Apps Script `auth_login`, one hour | Gemini, Google Voice messages |

Swap point for stronger auth: `handleLogin()` in `src/index.js`. Sessions use an HttpOnly, Secure, SameSite=Strict cookie.

## Endpoints (`/api/kindle`)
Bodies are flat JSON. Success has `ok: true`; errors are `{ ok: false, error: { code, message } }` with a 4xx/5xx status.

| Route | Request | Response |
|---|---|---|
| `POST /login` | `{ pin }` or `{ password }` | `{ level, expires_at }` + cookie |
| `POST /logout`, `GET /session` | | `{ level }` |
| `GET /status` | | `{ cloud, mac, grid, updatedAt }` (`mac` and `grid` are `UNKNOWN`) |
| `POST /gemini` | `{ prompt, history? }` | `{ reply, prompt, time }` |
| `GET /gemini` | | daily brief, same shape |
| `GET /hermes` | | `{ relay, snapshots, queue: [{ id, title, profile, priority, status, time }] }` |
| `POST /hermes` | `{ title, profile, priority }` | `{ item }` |
| `GET /messages` | | `{ relayStatus, smsStatus, items: [{ id, to, body, channel, time, can_reply }] }` |
| `POST /messages` | `{ id, body, to? }` | `{ sent, item }`; replies to an existing Google Voice text only |
| `/email`, `/agenda`, `/notes` | | `503 NOT_CONNECTED` |

## Not connected
- **Email:** the Apps Script web backend has no inbox list, read or reply action yet.
- **Hermes:** tasks are stored, not delivered. A relay should release only tasks saved at `owner` level.

## Tests
`MINIFLARE_PATH=<miniflare 4>/dist/src/index.js node --test test/kindle-hub.test.mjs`. The work account is simulated; no live call is made.
