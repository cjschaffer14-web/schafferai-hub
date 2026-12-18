/**
 * SchafferAI Prompt Builder API Worker (c@schafferai.com)
 *
 * Powers:
 *  - POST /api/refine: Infinite exploratory prompt refinement via Gemini Interactions API
 *    (gemini-4-hydrogen), returning strict JSON { updatedPrompt, nextQuestion }.
 *  - GET  /api/starters/popularity: Returns aggregated starter click counts.
 *  - POST /api/starters/click: Records a starter click count (KV if bound, in-memory fallback).
 *  - GET  /health: Readiness probe with zero secrets.
 *
 * Security & latency guarantees:
 *  - Zero secrets in source or config; GEMINI_API_KEY comes exclusively from Worker Secrets.
 *  - Compresses recent choices to the latest 10 turns so latency stays low even at Turn 50+.
 *  - Enforces strict JSON schema output via Gemini Interactions API response_format.
 *  - Enforces Anti-Interrogation Rule so every updatedPrompt yields a finished deliverable.
 */

const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';
const GEMINI_INTERACTIONS_URL = 'https://generativelanguage.googleapis.com/v1beta/interactions';
const MAX_BODY_BYTES = 32768;
const MAX_RECENT_TURNS = 10;

export const ALLOWED_STARTER_IDS = [
  'high-stakes-email',
  'step-by-step-plan',
  'write-polish-content',
  'technical-code-problem',
  'research-summarize',
  'brainstorm-strategy'
];

export const EXECUTION_DIRECTIVE =
  'Execution directive: You have all needed context. Do not ask follow-up or clarifying questions. Immediately deliver the complete, ready-to-use final output. For any minor unspecified details, insert sensible defaults in [brackets] so I can edit inline.';

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Cross-Origin-Resource-Policy': 'cross-origin',
  'Cache-Control': 'no-store'
};

const RESPONSE_SCHEMA = {
  type: 'object',
  required: ['updatedPrompt', 'nextQuestion'],
  properties: {
    updatedPrompt: {
      type: 'string',
      description:
        'A freshly rewritten, cohesive, complete master prompt ready to paste into Gemini to produce an immediate finished deliverable.'
    },
    nextQuestion: {
      type: 'object',
      required: ['question', 'options'],
      properties: {
        question: {
          type: 'string',
          description:
            'One clear, novel, non-repetitive follow-up question probing a dimension not yet explored.'
        },
        options: {
          type: 'array',
          minItems: 4,
          maxItems: 5,
          items: { type: 'string' },
          description:
            '4 to 5 concise, genuinely distinct directional choices (never minor wording tweaks).'
        }
      }
    }
  }
};

const SYSTEM_INSTRUCTION = [
  'You are the backend prompt architect for schafferai.com Prompt Builder.',
  'Your job on every turn is to return strict JSON with exactly two fields: "updatedPrompt" and "nextQuestion".',
  '',
  'RULES FOR "updatedPrompt":',
  '1. Rewrite the ENTIRE master prompt cleanly and cohesively to integrate the user\'s latest selection. Never blindly append conflicting clauses.',
  '2. If the user\'s latest selection pivots the goal, audience, format, or topic completely, pivot the entire rewritten prompt cleanly to match the new direction.',
  '3. Keep "updatedPrompt" crisp and compact (around 50–120 words). Integrate new choices by tightening existing sentences rather than appending long bullet lists.',
  '4. Anti-Interrogation Rule (Zero Follow-Up Guarantee): The prompt MUST be comprehensive enough that pasting it into Gemini immediately produces a complete, ready-to-use deliverable (full email, complete plan, working code, finished article, executive brief, or full strategy).',
  '5. NEVER instruct the target AI to ask clarifying questions, interview the user, or pause for confirmation. Use concise [bracketed placeholders] for any minor user-specific details.',
  '6. Do NOT include the final "Execution directive:" block yourself because the client appends it automatically upon copy, OR keep it omitted so there is no duplication.',
  '',
  'RULES FOR "nextQuestion":',
  '1. Never terminate or offer a "Finish", "Done", or "Complete" option. The exploratory loop continues indefinitely (Turn 1 through Turn 50+).',
  '2. Ask 1 crisp, high-leverage, non-repetitive question probing a fresh dimension not yet covered in recent choices or the rolling summary (e.g., audience skepticism, tone/voice, structure/format, edge cases, constraints, concrete proof/examples, counterarguments, distribution channel, pacing, risks, measurable success criteria, or creative angles).',
  '3. Provide 4 to 5 concise, high-contrast option labels representing genuinely distinct directions—never minor rephrasings of the same idea.'
].join('\n');

// Lightweight in-memory fallback when KV is not bound
const memoryCounts = Object.create(null);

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

function sanitizeText(raw, maxLen) {
  return String(raw || '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ')
    .trim()
    .slice(0, maxLen);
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

export function compressRecentChoices(recentChoices, maxTurns = MAX_RECENT_TURNS) {
  if (!Array.isArray(recentChoices)) return [];
  return recentChoices
    .slice(-maxTurns)
    .map((entry) => {
      if (typeof entry === 'string') return { choice: sanitizeText(entry, 240) };
      if (!entry || typeof entry !== 'object') return null;
      return {
        turn: Number.isFinite(Number(entry.turn)) ? Number(entry.turn) : undefined,
        question: sanitizeText(entry.question, 220),
        choice: sanitizeText(entry.choice, 240)
      };
    })
    .filter((item) => item && item.choice);
}

export function buildGeminiUserInput(payload) {
  const starterTitle = sanitizeText(payload.starterTitle, 120);
  const masterPrompt = sanitizeText(payload.masterPrompt, 6000);
  const historySummary = sanitizeText(payload.historySummary, 1600);
  const latestSelection = sanitizeText(payload.latestSelection, 600);
  const turnNumber = Math.max(1, Math.min(999, Number(payload.turnNumber) || 1));
  const recent = compressRecentChoices(payload.recentChoices, MAX_RECENT_TURNS);

  return JSON.stringify(
    {
      turnNumber,
      starterTitle,
      currentMasterPrompt: masterPrompt,
      rollingHistorySummary: historySummary,
      recentChoicesLast10: recent,
      latestUserSelection: latestSelection
    },
    null,
    2
  );
}

export function extractInteractionText(interaction) {
  if (!interaction || typeof interaction !== 'object') return '';
  if (typeof interaction.output_text === 'string' && interaction.output_text.trim()) {
    return interaction.output_text.trim();
  }
  if (Array.isArray(interaction.steps)) {
    const chunks = [];
    for (let i = interaction.steps.length - 1; i >= 0; i--) {
      const step = interaction.steps[i];
      if (!step || step.type !== 'model_output') {
        if (chunks.length) break;
        continue;
      }
      const stepTexts = [];
      for (const item of step.content || []) {
        if (item && item.type === 'text' && typeof item.text === 'string') {
          stepTexts.push(item.text);
        }
      }
      if (stepTexts.length) chunks.unshift(stepTexts.join(''));
    }
    if (chunks.length) return chunks.join('').trim();
  }
  return '';
}

export function validateRefinementResult(rawText) {
  let parsed;
  try {
    parsed = typeof rawText === 'string' ? JSON.parse(rawText) : rawText;
  } catch {
    return { ok: false, error: 'Model returned non-JSON output' };
  }
  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: 'Invalid refinement payload' };
  }
  const updatedPrompt = sanitizeText(parsed.updatedPrompt, 8000);
  const nq = parsed.nextQuestion;
  const question = sanitizeText(nq && nq.question, 260);
  const rawOptions = Array.isArray(nq && nq.options) ? nq.options : [];
  const seen = new Set();
  const options = [];
  for (const item of rawOptions) {
    const clean = sanitizeText(item, 140);
    const key = clean.toLowerCase();
    if (clean && !seen.has(key)) {
      seen.add(key);
      options.push(clean);
    }
    if (options.length >= 5) break;
  }
  if (!updatedPrompt || updatedPrompt.length < 40) {
    return { ok: false, error: 'updatedPrompt missing or too short' };
  }
  if (!question || options.length < 4) {
    return { ok: false, error: 'nextQuestion must include a question and at least 4 distinct options' };
  }
  return {
    ok: true,
    data: {
      updatedPrompt,
      nextQuestion: { question, options }
    }
  };
}

async function readPopularityCounts(env) {
  const counts = {};
  for (const id of ALLOWED_STARTER_IDS) counts[id] = 0;

  if (env && env.PROMPT_STATS && typeof env.PROMPT_STATS.get === 'function') {
    try {
      const raw = await env.PROMPT_STATS.get('starter_counts', 'json');
      if (raw && typeof raw === 'object') {
        for (const id of ALLOWED_STARTER_IDS) {
          const val = Number(raw[id]);
          if (Number.isFinite(val) && val >= 0) counts[id] = Math.floor(val);
        }
        return { counts, storage: 'kv' };
      }
    } catch (err) {
      console.error(JSON.stringify({ event: 'kv_read_error', error: String(err) }));
    }
  }

  for (const id of ALLOWED_STARTER_IDS) {
    counts[id] = Number(memoryCounts[id]) || 0;
  }
  return { counts, storage: 'memory' };
}

async function incrementPopularityCount(env, starterId) {
  const { counts, storage } = await readPopularityCounts(env);
  counts[starterId] = (counts[starterId] || 0) + 1;
  memoryCounts[starterId] = counts[starterId];

  if (env && env.PROMPT_STATS && typeof env.PROMPT_STATS.put === 'function') {
    try {
      await env.PROMPT_STATS.put('starter_counts', JSON.stringify(counts));
      return { counts, storage: 'kv' };
    } catch (err) {
      console.error(JSON.stringify({ event: 'kv_write_error', error: String(err) }));
    }
  }
  return { counts, storage };
}

export async function handleRequest(request, env, ctx, fetchImpl = fetch) {
  const url = new URL(request.url);
  const origin = request.headers.get('origin') || '';
  const allowedOrigins = parseAllowedOrigins(env);

  if (request.method === 'OPTIONS') {
    if (origin && !allowedOrigins.has(origin)) {
      return jsonResponse({ ok: false, error: 'Origin not allowed' }, 403, '', env);
    }
    return new Response(null, { status: 204, headers: corsHeaders(origin, env) });
  }

  if (request.method === 'GET' && url.pathname === '/health') {
    const model = sanitizeText(env && env.GEMINI_MODEL, 64) || DEFAULT_GEMINI_MODEL;
    return jsonResponse(
      {
        ok: true,
        service: 'schafferai-prompt-builder-api',
        account: 'c@schafferai.com',
        model,
        gemini_configured: Boolean(env && String(env.GEMINI_API_KEY || '').trim()),
        kv_configured: Boolean(env && env.PROMPT_STATS && typeof env.PROMPT_STATS.get === 'function')
      },
      200,
      origin,
      env
    );
  }

  if (request.method === 'GET' && url.pathname === '/api/starters/popularity') {
    if (origin && !allowedOrigins.has(origin)) {
      return jsonResponse({ ok: false, error: 'Origin not allowed' }, 403, '', env);
    }
    const result = await readPopularityCounts(env);
    return jsonResponse({ ok: true, counts: result.counts, storage: result.storage }, 200, origin, env);
  }

  if (request.method === 'POST' && url.pathname === '/api/starters/click') {
    if (!origin || !allowedOrigins.has(origin)) {
      return jsonResponse({ ok: false, error: 'Origin not allowed' }, 403, '', env);
    }
    let body;
    try {
      body = JSON.parse(await readBoundedText(request));
    } catch (err) {
      return jsonResponse(
        { ok: false, error: err.message === 'PAYLOAD_TOO_LARGE' ? 'Payload too large' : 'Invalid JSON' },
        err.message === 'PAYLOAD_TOO_LARGE' ? 413 : 400,
        origin,
        env
      );
    }
    const starterId = sanitizeText(body && body.starterId, 64);
    if (!ALLOWED_STARTER_IDS.includes(starterId)) {
      return jsonResponse({ ok: false, error: 'Unknown starterId' }, 400, origin, env);
    }
    const result = await incrementPopularityCount(env, starterId);
    console.log(JSON.stringify({ event: 'starter_click_recorded', starterId, storage: result.storage }));
    return jsonResponse({ ok: true, starterId, counts: result.counts }, 200, origin, env);
  }

  if (request.method === 'POST' && url.pathname === '/api/refine') {
    if (!origin || !allowedOrigins.has(origin)) {
      return jsonResponse({ ok: false, error: 'Origin not allowed' }, 403, '', env);
    }
    const apiKey = String((env && env.GEMINI_API_KEY) || '').trim();
    if (!apiKey) {
      return jsonResponse({ ok: false, error: 'GEMINI_API_KEY not configured' }, 503, origin, env);
    }

    let body;
    try {
      body = JSON.parse(await readBoundedText(request));
    } catch (err) {
      return jsonResponse(
        { ok: false, error: err.message === 'PAYLOAD_TOO_LARGE' ? 'Payload too large' : 'Invalid JSON' },
        err.message === 'PAYLOAD_TOO_LARGE' ? 413 : 400,
        origin,
        env
      );
    }

    const latestSelection = sanitizeText(body && body.latestSelection, 600);
    if (!latestSelection) {
      return jsonResponse({ ok: false, error: 'latestSelection is required' }, 400, origin, env);
    }

    const model = sanitizeText(env && env.GEMINI_MODEL, 64) || DEFAULT_GEMINI_MODEL;
    const userInput = buildGeminiUserInput(body);

    const geminiRes = await fetchImpl(GEMINI_INTERACTIONS_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify({
        model,
        store: false,
        system_instruction: SYSTEM_INSTRUCTION,
        input: userInput,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: RESPONSE_SCHEMA
        },
        generation_config: {
          max_output_tokens: 1800
        }
      })
    });

    const rawGemini = await geminiRes.json().catch(() => ({}));
    if (!geminiRes.ok) {
      console.error(
        JSON.stringify({
          event: 'gemini_refine_error',
          status: geminiRes.status,
          model
        })
      );
      return jsonResponse(
        {
          ok: false,
          error: (rawGemini && rawGemini.error && rawGemini.error.message) || 'Gemini request failed'
        },
        502,
        origin,
        env
      );
    }

    const outputText = extractInteractionText(rawGemini);
    const validated = validateRefinementResult(outputText);
    if (!validated.ok) {
      console.error(JSON.stringify({ event: 'gemini_invalid_schema', reason: validated.error, model }));
      return jsonResponse({ ok: false, error: validated.error }, 502, origin, env);
    }

    console.log(
      JSON.stringify({
        event: 'prompt_refined',
        model,
        turnNumber: Number(body.turnNumber) || 1,
        optionCount: validated.data.nextQuestion.options.length
      })
    );

    return jsonResponse(
      {
        ok: true,
        model,
        updatedPrompt: validated.data.updatedPrompt,
        nextQuestion: validated.data.nextQuestion
      },
      200,
      origin,
      env
    );
  }

  return jsonResponse({ ok: false, error: 'Not found' }, 404, origin, env);
}

export default {
  async fetch(request, env, ctx) {
    try {
      return await handleRequest(request, env, ctx);
    } catch (error) {
      console.error(
        JSON.stringify({
          event: 'unhandled_error',
          error: error instanceof Error ? error.message : String(error)
        })
      );
      return jsonResponse({ ok: false, error: 'Internal server error' }, 500, '', env);
    }
  }
};
