'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const LIB = require('./prompt-builder/library.js');
const PB = require('./prompt-builder/builder.js');

const BAD_TEXT = /\bundefined\b|\bnull\b|\bNaN\b|\[object /;

test('library has popular tasks with complete, unique questions', () => {
  assert(LIB.tasks.length >= 6, 'expected at least 6 popular tasks');
  const ids = new Set();
  for (const t of LIB.tasks) {
    assert(!ids.has(t.id), `duplicate task id ${t.id}`); ids.add(t.id);
    for (const k of ['title', 'naive', 'blurb', 'role', 'goal', 'deliverable']) assert(t[k] && t[k].length > 3, `${t.id} missing ${k}`);
    assert(t.questions.length >= 4, `${t.id} needs at least 4 questions`);
    assert(t.pitfalls.length >= 3, `${t.id} needs at least 3 pitfalls`);
    const qids = new Set();
    for (const q of t.questions) {
      assert(!qids.has(q.id) && q.id !== 'start', `${t.id}: duplicate or reserved question id ${q.id}`); qids.add(q.id);
      assert(q.label && q.q && q.why, `${t.id}.${q.id} missing label, question or why`);
      assert(q.options.length >= 2, `${t.id}.${q.id} needs at least 2 options`);
      for (const o of q.options) assert(o.l && o.l.trim().length >= 1, `${t.id}.${q.id} has an empty option`);
    }
  }
});

test('prompt grows with each answer and asks questions first by default', () => {
  const task = LIB.tasks.find(t => t.id === 'website');
  const empty = PB.buildPrompt(task, LIB, {});
  assert(empty.startsWith('You are an experienced web designer'));
  assert(empty.includes('ask me any remaining questions'), 'default should ask questions first');
  let answers = {}, last = empty.length;
  for (const q of task.questions) {
    answers = Object.assign({}, answers, { [q.id]: q.multi ? [0, 1] : 0 });
    const p = PB.buildPrompt(task, LIB, answers);
    assert(p.length > last, `prompt should grow after answering ${q.id}`);
    last = p.length;
  }
  const p = PB.buildPrompt(task, LIB, answers);
  assert(p.includes("What I've decided:"));
  assert(p.includes('Pages needed: Home and about.'));
  assert(p.includes('Avoid these common mistakes:'));
  assert(p.includes('What to give me:'));
  assert(PB.wordCount(p) > 10 * PB.wordCount(task.naive));
});

test('"I\'m not sure" turns into a request for a recommendation', () => {
  const task = LIB.tasks.find(t => t.id === 'resume');
  const p = PB.buildPrompt(task, LIB, { stage: 'unsure', strengths: ['unsure'] });
  assert(p.includes("What I'm not sure about yet:"));
  assert(p.includes('recommend an option'));
  assert(p.includes('- Career stage'));
  assert(p.includes('- What should stand out'));
  assert(!p.includes("What I've decided:"), 'unsure-only answers should not add decided items');
});

test('the "how to begin" answer changes the working instruction', () => {
  const task = LIB.tasks.find(t => t.id === 'trip');
  const draft = LIB.startQuestion.options.findIndex(o => o.t === 'draft-first');
  const p = PB.buildPrompt(task, LIB, { start: draft });
  assert(p.includes('Give me a quick first draft'));
  assert(!p.includes('ask me any remaining questions'));
});

test('free text is added only when present', () => {
  const task = LIB.tasks.find(t => t.id === 'email');
  assert(!PB.buildPrompt(task, LIB, {}, '   ').includes('Anything else'));
  assert(PB.buildPrompt(task, LIB, {}, 'Due Friday').includes('Anything else you should know:\nDue Friday'));
});

test('every option of every task builds clean text', () => {
  for (const task of LIB.tasks) {
    for (const q of PB.questionsFor(task, LIB)) {
      q.options.forEach((_, i) => {
        const p = PB.buildPrompt(task, LIB, { [q.id]: q.multi ? [i] : i });
        assert(!BAD_TEXT.test(p), `${task.id}.${q.id}[${i}] produced bad text`);
      });
    }
    const sections = PB.buildSections(task, LIB, {});
    for (const s of sections) assert(s.why, `${task.id}: section ${s.key} missing why note`);
  }
});

test('open-in-AI links prefill only when short enough and never send elsewhere', () => {
  const short = PB.aiLinks('Hello & welcome');
  assert.equal(short.find(l => l.id === 'claude').url, 'https://claude.ai/new?q=Hello%20%26%20welcome');
  assert.equal(short.find(l => l.id === 'chatgpt').url, 'https://chatgpt.com/?q=Hello%20%26%20welcome');
  assert.equal(short.find(l => l.id === 'gemini').url, 'https://gemini.google.com/app');
  const long = PB.aiLinks('x'.repeat(7000));
  assert.equal(long.find(l => l.id === 'claude').url, 'https://claude.ai/new');
  for (const l of long) assert.equal(l.prefilled, false);
  for (const l of short) assert(/^https:\/\/(claude\.ai|chatgpt\.com|gemini\.google\.com)\//.test(l.url));
});
