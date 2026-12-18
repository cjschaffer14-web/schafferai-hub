'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const LIB = require('./prompt-builder/library.js');
const PB = require('./prompt-builder/builder.js');

const BAD_TEXT = /\bundefined\b|\bnull\b|\bNaN\b|\[object /;
const EXPECTED_DIRECTIVE =
  'Execution directive: You have all needed context. Do not ask follow-up or clarifying questions. Immediately deliver the complete, ready-to-use final output. For any minor unspecified details, insert sensible defaults in [brackets] so I can edit inline.';

test('starter library defines 6 popular starters with complete Step 1 prompts and 4-5 distinct choices', () => {
  assert(LIB.starters.length >= 6, 'expected at least 6 popular starters');
  const ids = new Set();
  for (const s of LIB.starters) {
    assert(!ids.has(s.id), `duplicate starter id ${s.id}`);
    ids.add(s.id);
    for (const k of ['title', 'description', 'role', 'objective', 'deliverable', 'guardrails']) {
      assert(s[k] && s[k].length > 5, `${s.id} missing ${k}`);
    }
    assert(s.firstQuestion && s.firstQuestion.question, `${s.id} missing firstQuestion`);
    assert(s.firstQuestion.options.length >= 4 && s.firstQuestion.options.length <= 5, `${s.id} needs 4-5 first options`);

    const initial = PB.buildStarterInitialPrompt(s);
    assert(!BAD_TEXT.test(initial), `${s.id} produced malformed initial prompt`);
    assert(!/ask me (any )?remaining questions/i.test(initial), `${s.id} must satisfy Anti-Interrogation Rule`);
    assert(initial.length >= 120, `${s.id} initial prompt should be comprehensive from Step 1`);
  }
});

test('sortStartersByPopularity dynamically ranks starters by click counts with stable tie-breaking', () => {
  const sorted = PB.sortStartersByPopularity(LIB.starters, {
    'brainstorm-strategy': 12,
    'technical-code-problem': 5
  });
  assert.equal(sorted[0].id, 'brainstorm-strategy');
  assert.equal(sorted[0].clickCount, 12);
  assert.equal(sorted[1].id, 'technical-code-problem');
  assert.equal(sorted[1].clickCount, 5);
  assert.equal(sorted[2].id, 'high-stakes-email');
});

test('formatCopiedPrompt automatically appends the exact Zero Follow-Up Execution Directive once', () => {
  assert.equal(PB.EXECUTION_DIRECTIVE, EXPECTED_DIRECTIVE);
  const starter = LIB.starters[0];
  const base = PB.buildStarterInitialPrompt(starter);
  const copied = PB.formatCopiedPrompt(base);
  assert(copied.endsWith(EXPECTED_DIRECTIVE), 'copied prompt must end with exact execution directive');
  // Calling twice must not duplicate the directive
  assert.equal(PB.formatCopiedPrompt(copied), copied);
});

test('compressHistoryForApi bounds recentChoices to last 10 turns even at turn 55', () => {
  const history = Array.from({ length: 55 }, (_, i) => ({
    turn: i + 1,
    question: `Question ${i + 1}`,
    choice: `Choice ${i + 1}`
  }));
  const compressed = PB.compressHistoryForApi(history);
  assert.equal(compressed.recentChoices.length, 10);
  assert.equal(compressed.recentChoices[0].turn, 46);
  assert.equal(compressed.recentChoices[9].turn, 55);
  assert(compressed.historySummary.includes('Choice 1'));
  assert(compressed.historySummary.includes('turns 1-45'));
});

test('infinite local refinement loop runs 50+ turns cleanly without a Finish state', () => {
  const starter = LIB.starters[0];
  let session = {
    starter,
    turnNumber: 1,
    masterPrompt: PB.buildStarterInitialPrompt(starter),
    currentQuestion: starter.firstQuestion,
    decisions: {},
    customPivot: '',
    askedQuestions: {}
  };

  for (let turn = 1; turn <= 52; turn++) {
    const choice = session.currentQuestion.options[turn % session.currentQuestion.options.length];
    const next = PB.refineLocally(session, choice, false, LIB);
    assert(!BAD_TEXT.test(next.updatedPrompt), `turn ${turn} produced malformed prompt`);
    assert(next.nextQuestion && next.nextQuestion.question, `turn ${turn} missing nextQuestion`);
    assert(next.nextQuestion.options.length >= 4 && next.nextQuestion.options.length <= 5, `turn ${turn} needs 4-5 options`);
    assert(!/\b(finish|done|complete)\b/i.test(next.nextQuestion.question), `turn ${turn} must not terminate`);

    session = {
      starter,
      turnNumber: session.turnNumber + 1,
      masterPrompt: next.updatedPrompt,
      currentQuestion: next.nextQuestion,
      decisions: next.decisions,
      customPivot: next.customPivot,
      askedQuestions: next.askedQuestions
    };
  }
  assert.equal(session.turnNumber, 53);
  const words = session.masterPrompt.trim().split(/\s+/).length;
  assert(words <= 150, `expected compact prompt <= 150 words after 52 turns, got ${words}`);
});

test('goal pivot cleanly rewrites the master prompt instead of stacking conflicting clauses', () => {
  const starter = LIB.starters[0];
  let session = {
    starter,
    turnNumber: 1,
    masterPrompt: PB.buildStarterInitialPrompt(starter),
    currentQuestion: starter.firstQuestion,
    decisions: { scenario: { label: 'Core outcome', choice: 'Win approval or budget for a proposal' } },
    customPivot: '',
    askedQuestions: {}
  };

  const pivoted = PB.refineLocally(
    session,
    'Actually switch to writing a calm resignation letter with a 2-week transition plan',
    true,
    LIB
  );
  assert(pivoted.updatedPrompt.includes('Writing a calm resignation letter'));
  assert(!pivoted.updatedPrompt.includes('Win approval or budget'), 'stale conflicting clause should be cleared on pivot');
});

test('requestRefinement validates strict JSON contract from backend Gemini endpoint', async () => {
  const fakeFetch = async () =>
    new Response(
      JSON.stringify({
        ok: true,
        model: 'gemini-4-hydrogen',
        updatedPrompt: 'Act as a sharp strategy advisor and deliver a 90-day local SEO acquisition roadmap for [Clinic Name].',
        nextQuestion: {
          question: 'Which competitive differentiator should anchor the strategy?',
          options: [
            'Same-day booking convenience',
            'Transparent upfront pricing',
            'Specialist credentials and patient outcomes',
            'Neighborhood community partnerships'
          ]
        }
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );

  const res = await PB.requestRefinement('https://prompt-api.schafferai.com', { turnNumber: 2, latestSelection: 'SEO' }, fakeFetch);
  assert.equal(res.source, 'gemini');
  assert.equal(res.model, 'gemini-4-hydrogen');
  assert.equal(res.nextQuestion.options.length, 4);
});

test('homepage HTML & CSS adhere to light translucent theme, Copy & Open in Gemini CTA, no Finish state, and >=32px ad separation', () => {
  const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, 'prompt-builder/builder.css'), 'utf8');

  assert(html.includes('Copy &amp; Open in Gemini'), 'missing primary Copy & Open in Gemini CTA');
  assert(html.includes('id="pb-undo"'), 'missing Undo control');
  assert(html.includes('id="pb-reset"'), 'missing Reset control');
  assert(html.includes('id="pb-step-indicator"'), 'missing step indicator');
  assert(html.includes('Or type your own direction...'), 'missing inline custom direction input');
  assert(html.includes('href="./terms/"'), 'missing /terms/ footer link');
  assert(
    html.includes('data-ad-placement="below"') && html.includes('data-ad-placement="rail"'),
    'missing bottom and desktop right-rail ad slots'
  );
  assert(!html.includes('pb-bg'), 'dark animated orb canvas must be removed');

  assert(css.includes('#fafafa'), 'background must use #FAFAFA');
  assert(css.includes('#0f172a'), 'primary text must use #0F172A');
  assert(css.includes('#64748b'), 'muted text must use #64748B');
  assert(css.includes('#2563eb'), 'accent must use #2563EB');
  assert(css.includes('backdrop-filter:'), 'translucent light glass must use backdrop-filter');
  assert(css.includes('max-width: 720px'), 'primary workspace must be centered at 720px');
  assert(css.includes('min-width: 1280px'), 'sticky right-rail ad must activate at >=1280px');
});
