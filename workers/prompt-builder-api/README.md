# SchafferAI Prompt Builder API Worker

Server-side HTTPS Worker powering `https://schafferai.com` Prompt Builder's infinite Gemini refinement loop and starter popularity counter.

## Account Ownership
Deploy this Worker exclusively under **`c@schafferai.com`'s Cloudflare account** (never under personal `cjschaffer14@gmail.com`).

## Endpoints
- `GET /health`: Readiness check (`model`, `gemini_configured`, `kv_configured`) with zero secrets.
- `POST /api/refine`: Sends `{ starterId, starterTitle, masterPrompt, historySummary, recentChoices (last 10), latestSelection, turnNumber }` to the Gemini Interactions API (`gemini-4-hydrogen` by default) with strict JSON schema `response_format` and returns `{ updatedPrompt, nextQuestion: { question, options } }`.
- `GET /api/starters/popularity`: Returns aggregated starter click counts.
- `POST /api/starters/click`: Increments a starter's click count in Cloudflare KV (`PROMPT_STATS`, with in-memory fallback).

## Secrets & Deployment (Work Cloudflare Account)
```sh
wrangler secret put GEMINI_API_KEY
wrangler deploy --config wrangler.jsonc
```

Optionally bind a KV namespace (`PROMPT_STATS`) in `wrangler.jsonc` for persistent global popularity counts across Worker isolates, and map the Worker to `https://prompt-api.schafferai.com` (or update `<meta name="prompt-builder-api" content="...">` in `index.html`).

## Offline Tests
```sh
npm test
```
