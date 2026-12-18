'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

let modPromise;
function loadWorker() {
  if (!modPromise) modPromise = import('../src/index.js');
  return modPromise;
}

const ORIGIN = 'https://schafferai.com';

test('GET /health reports readiness without leaking secrets', async () => {
  const { handleRequest } = await loadWorker();
  const res = await handleRequest(
    new Request('https://prompt-api.schafferai.com/health', { headers: { Origin: ORIGIN } }),
    { GEMINI_API_KEY: 'AIza-secret-test-value', ALLOWED_ORIGINS: ORIGIN }
  );
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.ok, true);
  assert.equal(data.model, 'gemini-4-hydrogen');
  assert.equal(data.gemini_configured, true);
  assert(!JSON.stringify(data).includes('AIza-secret'));
});

test('POST /api/refine rejects disallowed origins and missing API key', async () => {
  const { handleRequest } = await loadWorker();
  const badOrigin = await handleRequest(
    new Request('https://prompt-api.schafferai.com/api/refine', {
      method: 'POST',
      headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' },
      body: JSON.stringify({ latestSelection: 'Executive tone' })
    }),
    { GEMINI_API_KEY: 'key', ALLOWED_ORIGINS: ORIGIN }
  );
  assert.equal(badOrigin.status, 403);

  const noKey = await handleRequest(
    new Request('https://prompt-api.schafferai.com/api/refine', {
      method: 'POST',
      headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ latestSelection: 'Executive tone' })
    }),
    { ALLOWED_ORIGINS: ORIGIN }
  );
  assert.equal(noKey.status, 503);
});

test('POST /api/refine sends last 10 turns to Gemini Interactions API and returns strict JSON', async () => {
  const { handleRequest } = await loadWorker();
  let capturedUrl = '';
  let capturedHeaders = null;
  let capturedPayload = null;

  const mockFetch = async (url, init) => {
    capturedUrl = url;
    capturedHeaders = init.headers;
    capturedPayload = JSON.parse(init.body);
    return new Response(
      JSON.stringify({
        id: 'inter_123',
        status: 'completed',
        steps: [
          {
            type: 'model_output',
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  updatedPrompt:
                    'You are a senior executive communications strategist. Draft a crisp, high-stakes board update email to [Executive Name] outlining Q3 milestones, budget variance, and a clear decision request by [Friday 5pm].',
                  nextQuestion: {
                    question: 'How should you handle the most sensitive risk in this email?',
                    options: [
                      'Lead with the mitigation plan up front',
                      'Frame it as a trade-off with two concrete options',
                      'Keep the email high-level and attach a brief risk table',
                      'Ask for a 15-minute alignment call after stating the recommendation'
                    ]
                  }
                })
              }
            ]
          }
        ]
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  const recentChoices = Array.from({ length: 18 }, (_, i) => ({
    turn: i + 1,
    question: `Question ${i + 1}`,
    choice: `Choice ${i + 1}`
  }));

  const res = await handleRequest(
    new Request('https://prompt-api.schafferai.com/api/refine', {
      method: 'POST',
      headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        starterId: 'high-stakes-email',
        starterTitle: 'Draft a High-Stakes Email',
        masterPrompt: 'Draft an executive update email.',
        historySummary: 'Audience: board; Tone: calm and direct.',
        recentChoices,
        latestSelection: 'Keep it under 180 words with bulleted next steps',
        turnNumber: 19
      })
    }),
    { GEMINI_API_KEY: 'test-key', ALLOWED_ORIGINS: ORIGIN },
    null,
    mockFetch
  );

  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert(body.updatedPrompt.includes('executive communications strategist'));
  assert.equal(body.nextQuestion.options.length, 4);

  // Verify Gemini Interactions API request format
  assert(capturedUrl.includes('generativelanguage.googleapis.com/v1beta/interactions'));
  assert.equal(capturedHeaders['x-goog-api-key'], 'test-key');
  assert.equal(capturedPayload.model, 'gemini-4-hydrogen');
  assert.equal(capturedPayload.store, false);
  assert.equal(capturedPayload.response_format.type, 'text');
  assert.equal(capturedPayload.response_format.mime_type, 'application/json');
  assert.equal(capturedPayload.generation_config.temperature, undefined);

  // Verify rolling window compression to last 10 turns
  const parsedInput = JSON.parse(capturedPayload.input);
  assert.equal(parsedInput.recentChoicesLast10.length, 10);
  assert.equal(parsedInput.recentChoicesLast10[0].turn, 9);
  assert.equal(parsedInput.recentChoicesLast10[9].turn, 18);
});

test('starter click counter persists to KV binding and rejects invalid IDs', async () => {
  const { handleRequest } = await loadWorker();
  const store = new Map();
  const fakeKv = {
    async get(k, type) {
      const v = store.get(k);
      if (!v) return null;
      return type === 'json' ? JSON.parse(v) : v;
    },
    async put(k, v) {
      store.set(k, v);
    }
  };
  const env = { ALLOWED_ORIGINS: ORIGIN, PROMPT_STATS: fakeKv };

  const bad = await handleRequest(
    new Request('https://prompt-api.schafferai.com/api/starters/click', {
      method: 'POST',
      headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ starterId: 'unknown-id' })
    }),
    env
  );
  assert.equal(bad.status, 400);

  const clickRes = await handleRequest(
    new Request('https://prompt-api.schafferai.com/api/starters/click', {
      method: 'POST',
      headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ starterId: 'high-stakes-email' })
    }),
    env
  );
  assert.equal(clickRes.status, 200);
  const clickBody = await clickRes.json();
  assert.equal(clickBody.counts['high-stakes-email'], 1);

  const getRes = await handleRequest(
    new Request('https://prompt-api.schafferai.com/api/starters/popularity', {
      headers: { Origin: ORIGIN }
    }),
    env
  );
  assert.equal(getRes.status, 200);
  const getBody = await getRes.json();
  assert.equal(getBody.counts['high-stakes-email'], 1);
  assert.equal(getBody.storage, 'kv');
});
