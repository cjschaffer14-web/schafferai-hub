'use strict';
// Tests for the homepage prompt builder (v3.2: every question multiple choice with a write-in, never-ending).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const LIB = require('./prompt-builder/library.js');
const PB = require('./prompt-builder/builder.js');

const BAD = /\bundefined\b|\bnull\b|\bNaN\b|\[object |\.\.(?!\.)|\s,|,,/;

function allAnswered(task, n) {
  const answers = {};
  for (let i = 0; i < n; i++) {
    const q = PB.questionAt(task, LIB, i);
    answers[q.id] = i % 5 === 4 ? { text: 'sample answer ' + i } : { pick: q.multi ? [0, 1] : [0] };
  }
  return answers;
}

test('the first question lists tasks, most common uses first', () => {
  assert(LIB.tasks.length >= 12);
  assert.equal(LIB.tasks[0].id, 'email');
  assert.equal(LIB.tasks[LIB.tasks.length - 1].id, 'other');
  const ids = new Set(LIB.tasks.map((t) => t.id));
  assert.equal(ids.size, LIB.tasks.length, 'task ids are unique');
});

test('every task and option builds clean text', () => {
  for (const task of LIB.tasks) {
    for (const k of ['title', 'role', 'goal', 'deliverable']) assert(task[k], task.id + ' missing ' + k);
    const list = PB.questionsFor(task, LIB);
    const qids = new Set();
    for (const q of list) {
      assert(!qids.has(q.id), task.id + ' repeats question ' + q.id);
      qids.add(q.id);
      if (q.open) continue;
      q.options.forEach((o, i) => {
        const text = PB.buildPrompt(task, LIB, { [q.id]: { pick: [i] } }, list.length);
        assert(!BAD.test(text), task.id + '/' + q.id + '/' + i + ' gave: ' + text.match(BAD));
      });
    }
  }
});

test('the prompt grows as answers are added', () => {
  for (const task of LIB.tasks) {
    let last = PB.wordCount(PB.buildPrompt(task, LIB, {}, 0));
    for (const n of [3, 8, 15]) {
      const words = PB.wordCount(PB.buildPrompt(task, LIB, allAnswered(task, n), n));
      assert(words > last, task.id + ' did not grow at ' + n + ' answers');
      last = words;
    }
  }
});

test('earlier answers stay in the prompt after many more answers', () => {
  const task = LIB.tasks.find((t) => t.id === 'email');
  const answers = allAnswered(task, 40);
  answers.fill = { text: 'asking Dana for a 15-minute call' };
  const text = PB.buildPrompt(task, LIB, answers, 40);
  assert.match(text, /asking Dana for a 15-minute call/);
  assert.match(text, /Who it is to: Someone I have never met\./);
});

test('every prompt tells the AI not to ask questions and to deliver now', () => {
  for (const task of LIB.tasks) {
    const text = PB.buildPrompt(task, LIB, {}, 0);
    assert.match(text, /Do not ask me any questions/);
    assert.match(text, /Give me now:/);
    assert.match(text, /\[square brackets\]/);
  }
});

test('questions never run out, each one is new, and each one is multiple choice', () => {
  const task = LIB.tasks[0];
  const seen = new Set();
  const seenText = new Set();
  for (let n = 0; n < 2000; n++) {
    const q = PB.questionAt(task, LIB, n);
    assert(q && q.q, 'question ' + n + ' exists');
    assert(!seen.has(q.id), 'question id ' + q.id + ' repeats');
    assert(!seenText.has(q.q), 'question text repeats: ' + q.q);
    seen.add(q.id); seenText.add(q.q);
    assert(!q.open, 'question ' + n + ' (' + q.id + ') is text-only');
    assert(q.options && q.options.length >= 2, 'question ' + n + ' (' + q.id + ') has choices');
  }
});

test('every question of every task is multiple choice', () => {
  for (const task of LIB.tasks) {
    for (const q of PB.questionsFor(task, LIB)) {
      assert(!q.open, task.id + '/' + q.id + ' is text-only');
      assert(q.options && q.options.length >= 2, task.id + '/' + q.id + ' has choices');
    }
  }
});

test('extra questions build clean text, also when read back later', () => {
  const task = LIB.tasks[0];
  const base = PB.questionsFor(task, LIB).length;
  for (const k of [1, 15, 30, 31, 100, 221, 222, 1361, 1400, 6000]) {
    const q = PB.moreAt(LIB, k);
    q.options.forEach((o, i) => {
      const text = PB.buildPrompt(task, LIB, { [q.id]: { pick: [i] } }, 0);
      assert(!BAD.test(text), q.id + '/' + i + ' gave: ' + text.match(BAD));
      assert(text.includes((o.t || o.l).replace(/[.]$/, '').slice(1, 20)), q.id + '/' + i + ' answer is in the prompt');
    });
  }
  assert.equal(PB.questionAt(task, LIB, base).id, 'more-1');
});

test('a picked or written topic replaces the bracket in the goal', () => {
  for (const task of LIB.tasks.filter((t) => t.fill)) {
    assert(/\[[^\]]+\]/.test(task.goal), task.id + ' goal has a bracket to fill');
    const typed = PB.buildPrompt(task, LIB, { fill: { text: 'ZZTOPIC' } }, 1);
    assert.match(typed, /ZZTOPIC/);
    task.fill.options.forEach((o, i) => {
      const text = PB.buildPrompt(task, LIB, { fill: { pick: [i] } }, 1);
      const goal = text.split('\n\n')[1];
      const want = (o.t || o.l).replace(/[.]$/, '');
      assert(goal.toLowerCase().includes(want.toLowerCase()), task.id + ' fill ' + i + ' gave goal: ' + goal);
      assert(!BAD.test(goal), task.id + ' fill ' + i + ' gave: ' + goal);
    });
  }
});

test('a written answer to a choice question goes into the prompt', () => {
  const task = LIB.tasks[0];
  const text = PB.buildPrompt(task, LIB, { who: { text: 'the hiring manager at Acme' }, 'tr-short': { text: 'short but warm' } }, 60);
  assert.match(text, /Who it is to: The hiring manager at Acme\./);
  assert.match(text, /short but warm/i);
});

test('tasks that work on your own text ask you to paste it', () => {
  for (const id of ['edit', 'summarize', 'resume']) {
    const task = LIB.tasks.find((t) => t.id === id);
    assert.match(PB.buildPrompt(task, LIB, {}, 0), /Material:\n\[Paste it here\]/);
  }
  const email = LIB.tasks.find((t) => t.id === 'email');
  assert.doesNotMatch(PB.buildPrompt(email, LIB, {}, 0), /Paste it here/);
  const reply = email.questions.find((q) => q.id === 'situation').options.findIndex((o) => /pasted at the end/.test(o.t || ''));
  assert.match(PB.buildPrompt(email, LIB, { situation: { pick: [reply] } }, 5), /Paste it here/);
});

test('"Not sure" answers are handed to the AI to decide', () => {
  const task = LIB.tasks[0];
  const text = PB.buildPrompt(task, LIB, { tone: { unsure: true } }, 10);
  assert.match(text, /Choose these for me[^\n]*\n- Tone/);
});

test('Gemini gets a plain link; Claude and ChatGPT are prefilled only when short', () => {
  const short = PB.aiLinks('hello world');
  assert.equal(short.gemini, 'https://gemini.google.com/app');
  assert.match(short.claude, /^https:\/\/claude\.ai\/new\?q=hello%20world$/);
  assert.match(short.chatgpt, /^https:\/\/chatgpt\.com\/\?q=hello%20world$/);
  const long = PB.aiLinks('x'.repeat(7000));
  assert.equal(long.claude, 'https://claude.ai/new');
  assert.equal(long.chatgpt, 'https://chatgpt.com/');
});

test('the homepage keeps AdSense, the Login link and the builder elements', () => {
  const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  assert.match(html, /<meta name="google-adsense-account" content="ca-pub-3186388156350962"/);
  assert.match(html, /adsbygoogle\.js\?client=ca-pub-3186388156350962/);
  assert.match(html, /<span class="ad-label">Advertisement<\/span>/);
  assert.match(html, /href="\.\/me\/" rel="nofollow">Login</);
  for (const id of ['pb-prompt', 'pb-text', 'pb-q', 'pb-options', 'pb-own-input', 'pb-gemini', 'pb-copy', 'pb-claude', 'pb-chatgpt', 'pb-status']) {
    assert.match(html, new RegExp('id="' + id + '"'), 'missing #' + id);
  }
  // The prompt sits above the questions.
  assert(html.indexOf('id="pb-prompt"') < html.indexOf('id="pb-q"'));
  // The ad sits after the question box, not between the buttons.
  assert(html.indexOf('class="ad-section"') > html.indexOf('id="pb-nav"'));
});

test('the builder makes no network calls and stores nothing', () => {
  const src = fs.readFileSync(path.join(__dirname, 'prompt-builder/builder.js'), 'utf8') +
    fs.readFileSync(path.join(__dirname, 'prompt-builder/library.js'), 'utf8');
  assert.doesNotMatch(src, /\bfetch\(|XMLHttpRequest|localStorage|sessionStorage|document\.cookie|sendBeacon/);
});
