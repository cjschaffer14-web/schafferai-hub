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
    const need = task.media ? ['title', 'goal', 'apps'] : ['title', 'role', 'goal', 'deliverable'];
    for (const k of need) assert(task[k], task.id + ' missing ' + k);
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
  for (const task of LIB.tasks.filter((t) => !t.media)) {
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
      const goal = text.split('\n\n')[task.media ? 0 : 1];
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

test('the Adsterra ads are labeled, sit below the builder, and never open on their own', () => {
  const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  const rail = html.slice(html.indexOf('class="ad-rail"'), html.indexOf('class="info"'));
  assert(html.indexOf('class="ad-rail"') > html.indexOf('id="pb-nav"'), 'ads come after the question box');
  assert.match(rail, /class="ad-bubble" href="https:\/\/arwf\.org\/4\/[0-9a-f]{32}" target="_blank" rel="sponsored nofollow noopener"><span class="ad-tag">Ad<\/span>/);
  assert.match(rail, /<span class="ad-label">Advertisement<\/span>/);
  assert.match(rail, /'width' : 160/);
  // Only the banner unit's own script; no pop-under, social bar or redirect code.
  const scripts = rail.match(/<script[^>]*src="[^"]+"/g) || [];
  assert.equal(scripts.length, 1);
  assert.doesNotMatch(html, /window\.location\s*=|location\.href\s*=|window\.open\(/);
});

test('the builder makes no network calls and stores nothing', () => {
  const src = fs.readFileSync(path.join(__dirname, 'prompt-builder/builder.js'), 'utf8') +
    fs.readFileSync(path.join(__dirname, 'prompt-builder/library.js'), 'utf8');
  assert.doesNotMatch(src, /\bfetch\(|XMLHttpRequest|localStorage|sessionStorage|document\.cookie|sendBeacon/);
});

// A tiny stand-in for the page, enough to mount the builder outside a browser.
function fakePage() {
  function Node(tag) {
    this.tag = tag; this.children = []; this.attrs = {}; this.handlers = {}; this.hidden = false;
    this.value = ''; this.placeholder = ''; this.className = ''; this._text = '';
  }
  Object.defineProperty(Node.prototype, 'textContent', {
    get() { return this._text + this.children.map((c) => c.textContent).join(''); },
    set(v) { this._text = String(v); this.children = []; }
  });
  Node.prototype.appendChild = function (c) { this.children.push(c); return c; };
  Node.prototype.setAttribute = function (k, v) { this.attrs[k] = v; if (k === 'class') this.className = v; };
  Node.prototype.addEventListener = function (k, f) { this.handlers[k] = f; };
  Node.prototype.focus = function () {};
  Node.prototype.click = function () { if (this.handlers.click) this.handlers.click({ preventDefault() {} }); };
  Node.prototype.querySelectorAll = function () { return this.children.filter((c) => /pb-opt/.test(c.className)); };
  const ids = {};
  const doc = {
    getElementById: (id) => ids[id] || (ids[id] = new Node('div')),
    createElement: (t) => new Node(t),
    addEventListener() {},
    execCommand: () => true
  };
  return { doc, ids };
}

test('a tapped bubble idea starts the builder with that topic already answered', () => {
  const { doc, ids } = fakePage();
  const app = PB.mount(doc, LIB, { navigator: {} });
  const OC = require('./prompt-builder/ocean.js');
  const ideas = OC.starters(LIB);
  const withTopic = ideas.find((i) => i.task === 'email' && i.opt === 0);
  assert(withTopic, 'expected an email topic idea');
  assert.equal(app.startIdea(withTopic.task, withTopic.opt), true);
  assert.equal(app.state.task.id, 'email');
  assert.equal(app.state.n, 1, 'the topic question is answered, so the builder moves on');
  assert.match(ids['pb-text'].textContent, /It is about: asking for a short call or meeting/);
  // An idea with no topic just picks the task and asks the topic question.
  const plain = ideas.find((i) => i.task === 'trip' && i.opt === null);
  assert.equal(app.startIdea(plain.task, plain.opt), true);
  assert.equal(app.state.task.id, 'trip');
  assert.equal(app.state.n, 0);
  assert.equal(app.startIdea('no-such-task', 0), false);
});

test('bubble ideas come only from the library, are short, and each maps to a real task and topic', () => {
  const OC = require('./prompt-builder/ocean.js');
  const ideas = OC.starters(LIB);
  assert(ideas.length >= 60, 'expected plenty of ideas, got ' + ideas.length);
  const ids = new Set(LIB.tasks.map((t) => t.id));
  const texts = new Set();
  for (const i of ideas) {
    assert(i.text.length <= 44, 'too long: ' + i.text);
    assert(!/=>|\[|\]/.test(i.text), 'raw prompt text leaked into a bubble: ' + i.text);
    assert(ids.has(i.task), 'unknown task for ' + i.text);
    if (i.opt !== null) assert(LIB.tasks.find((t) => t.id === i.task).fill.options[i.opt], 'bad topic for ' + i.text);
    assert(!texts.has(i.text), 'repeated bubble: ' + i.text); texts.add(i.text);
  }
});

test('the ocean background is light on battery and respects reduce motion', () => {
  const src = fs.readFileSync(path.join(__dirname, 'prompt-builder/ocean.js'), 'utf8');
  assert.match(src, /prefers-reduced-motion: reduce/);
  assert.match(src, /visibilitychange/);
  assert.match(src, /Math\.min\(win\.devicePixelRatio \|\| 1, 1\.5\)/);
  assert.doesNotMatch(src, /\bfetch\(|XMLHttpRequest|localStorage|sessionStorage|document\.cookie|sendBeacon/);
  const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  assert.match(html, /<canvas id="pb-ocean" class="ocean" aria-hidden="true">/);
  assert.match(html, /src="\.\/prompt-builder\/ocean\.js/);
  // The builder lives inside one screen-high block; the guide and ad come after it.
  const screen = html.indexOf('class="screen"'), nav = html.indexOf('id="pb-nav"'), below = html.indexOf('class="page-wrap below"');
  assert(screen >= 0 && screen < nav && nav < below);
  const css = fs.readFileSync(path.join(__dirname, 'prompt-builder/builder.css'), 'utf8');
  assert.match(css, /\.screen \{ height: 100vh; height: 100dvh;[^}]*overflow: hidden/);
});

function fakeOcean(width, height) {
  const noop = () => {};
  const ctx = new Proxy({ measureText: (t) => ({ width: t.length * 7 }), createLinearGradient: () => ({ addColorStop: noop }), createRadialGradient: () => ({ addColorStop: noop }) },
    { get: (o, k) => (k in o ? o[k] : noop), set: (o, k, v) => { o[k] = v; return true; } });
  const listeners = {};
  const doc = { documentElement: { style: {} }, hidden: false, addEventListener: (n, f) => { listeners[n] = f; } };
  const win = { innerWidth: width, innerHeight: height, devicePixelRatio: 1, document: doc,
    matchMedia: () => ({ matches: false }), requestAnimationFrame: () => 1, cancelAnimationFrame: noop, addEventListener: noop };
  const canvas = { style: {}, getContext: () => ctx };
  return { canvas, win, listeners };
}

test('rising bubbles never pile on top of each other, on desktop or phone', () => {
  const OC = require('./prompt-builder/ocean.js');
  for (const [w, h] of [[1280, 720], [1920, 992], [500, 800], [390, 700]]) {
    const { canvas, win } = fakeOcean(w, h);
    const sea = OC.start(canvas, win, LIB);
    let worst = 0;
    for (let f = 1; f <= 3000; f++) { // about 100 seconds at 30 fps
      sea.frame(f * 33, 0.033);
      const r = sea.rects().filter((b) => b.a > 0.05);
      for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) {
        const ox = Math.min(r[i].x + r[i].w, r[j].x + r[j].w) - Math.max(r[i].x, r[j].x);
        const oy = Math.min(r[i].y + r[i].h, r[j].y + r[j].h) - Math.max(r[i].y, r[j].y);
        if (ox > 0 && oy > 0) worst = Math.max(worst, Math.min(ox, oy));
      }
    }
    assert.equal(worst, 0, `bubbles overlapped by ${worst}px at ${w}x${h}`);
  }
});

test('a bubble holds still under the pointer so it is easy to tap', () => {
  const OC = require('./prompt-builder/ocean.js');
  const { canvas, win, listeners } = fakeOcean(1280, 720);
  const sea = OC.start(canvas, win, LIB);
  for (let f = 1; f <= 60; f++) sea.frame(f * 33, 0.033);
  const i = sea.rects().findIndex((b) => b.a > 0.5);
  assert(i >= 0);
  const b = sea.rects()[i];
  const px = b.x + b.w / 2, py = b.y + b.h / 2;
  listeners.mousemove({ target: { closest: () => null }, clientX: px, clientY: py });
  for (let f = 61; f <= 150; f++) sea.frame(f * 33, 0.033);
  assert.equal(sea.rects()[i].y, b.y, 'the hovered bubble kept rising');
  assert(sea.hit(px, py) === i, 'the hovered bubble is still under the pointer');
});

test('Ad bubbles rise among the ideas, are few, and open the sponsored link only on a tap', () => {
  const OC = require('./prompt-builder/ocean.js');
  const AD = 'https://arwf.org/4/70e04dc8f1f4a2c34b86542c08fb2ef7';
  for (const [w, h, most] of [[1440, 900, 5], [390, 700, 2]]) {
    const { canvas, win, listeners } = fakeOcean(w, h);
    const opened = [];
    win.open = (...a) => { opened.push(a); return null; };
    const sea = OC.start(canvas, win, LIB, { adUrl: AD });
    assert(sea.count() >= (w > 640 ? 40 : 14), 'expected the screen full of bubbles, got ' + sea.count());
    let seen = 0;
    for (let f = 1; f <= 3000; f++) {
      sea.frame(f * 33, 0.033);
      const ads = sea.rects().filter((b) => b.ad).length;
      assert(ads <= most, `${ads} ad bubbles at once at ${w}x${h}`);
      seen = Math.max(seen, ads);
    }
    assert(seen >= 1, 'no ad bubble appeared at ' + w + 'x' + h);
    assert.equal(opened.length, 0, 'an ad opened without a tap');
    const r = sea.rects();
    // Tool names and seaweed signs sit in front of the bubbles and take a tap first.
    const clear = (b) => !sea.hitFloat(b.x + b.w / 2, b.y + b.h / 2) && !sea.hitWeed(b.x + b.w / 2, b.y + b.h / 2, true) && !sea.hitCritter(b.x + b.w / 2, b.y + b.h / 2);
    const i = r.findIndex((b) => b.ad && b.a > 0.5 && clear(b));
    if (i >= 0) {
      listeners.click({ target: { closest: () => null }, clientX: r[i].x + r[i].w / 2, clientY: r[i].y + r[i].h / 2 });
      assert.deepEqual(opened, [[AD, '_blank', 'noopener']]);
    }
  }
  // With no sponsored link on the page there are no ad bubbles at all.
  const { canvas, win } = fakeOcean(1440, 900);
  const sea = OC.start(canvas, win, LIB, { adUrl: '' });
  for (let f = 1; f <= 600; f++) sea.frame(f * 33, 0.033);
  assert.equal(sea.rects().filter((b) => b.ad).length, 0);
  const src = fs.readFileSync(path.join(__dirname, 'prompt-builder/ocean.js'), 'utf8');
  assert.doesNotMatch(src, /arwf\.org|bicea\.org/, 'the ad link comes from the page, not the script');
});

test('media prompts suit their tool and the main button opens that tool', () => {
  const media = LIB.tasks.filter((t) => t.media);
  assert.deepEqual(media.map((t) => t.id).sort(), ['image', 'music', 'photoedit', 'video', 'voice']);
  const ids = LIB.tasks.map((t) => t.id);
  assert(ids.indexOf('image') < 5, 'image is near the top');
  for (const task of media) {
    const tq = task.questions.find((q) => q.tool);
    assert(tq, task.id + ' asks which tool');
    assert.equal(tq.options.length, task.apps.length, task.id + ' tool options match its apps');
    for (const a of task.apps) assert.match(a.url, /^https:\/\/[a-z.]+\/(app)?$/, task.id + ' app url ' + a.url);
    const list = PB.questionsFor(task, LIB);
    const chatOnly = new Set(LIB.general.concat(LIB.tradeoffs, LIB.details).map((q) => q.id));
    assert(!list.some((q) => chatOnly.has(q.id) && !task.questions.includes(q)), task.id + ' skips chat-only questions');
    tq.options.forEach((o, i) => {
      const answers = { fill: { pick: [0] }, [tq.id]: { pick: [i] } };
      const text = PB.buildPrompt(task, LIB, answers, 3);
      const target = PB.openTarget(task, answers, text);
      assert.equal(target.name, task.apps[i].name);
      assert(!/You are |Give me now:|Rules:/.test(text), task.id + ' reads like a chat prompt: ' + text);
      if (/Gemini|ChatGPT/.test(target.name)) assert.match(text, /Do not ask me any questions/);
      else assert.doesNotMatch(text, /Do not ask me any questions/);
    });
    const more = PB.questionAt(task, LIB, list.length);
    assert(more.options && more.options.length > 1, task.id + ' keeps asking after its list');
  }
});

test('the image prompt for Midjourney is one line with its ratio and exclusions', () => {
  const task = LIB.tasks.find((t) => t.id === 'image');
  const mj = task.apps.findIndex((a) => a.name === 'Midjourney');
  const aspect = task.questions.find((q) => q.id === 'aspect');
  const wide = aspect.options.findIndex((o) => /16:9/.test(o.l));
  const text = PB.buildPrompt(task, LIB, { fill: { text: 'a red fox in snow' }, tool: { pick: [mj] }, aspect: { pick: [wide] } }, 4);
  assert(!/\n/.test(text), 'one line');
  assert.match(text, /a red fox in snow/);
  assert.match(text, / --ar 16:9/);
  assert.match(text, / --no text, watermark/);
});

test('a media prompt for Nano Banana names the shape and what to avoid', () => {
  const task = LIB.tasks.find((t) => t.id === 'image');
  assert.equal(task.apps[0].name, 'Gemini');
  const text = PB.buildPrompt(task, LIB, { fill: { text: 'a lighthouse at dawn' }, aspect: { pick: [1] }, light: { unsure: true } }, 6);
  assert.match(text, /^Create an image: a lighthouse at dawn\./);
  assert.match(text, /Shape: A wide 16:9 frame\./);
  assert.match(text, /Your choice: light\./);
  assert.match(text, /Avoid: /);
  assert.equal(PB.openTarget(task, {}, text).url, 'https://gemini.google.com/app');
});

test('every kind of prompt has its own small picture, drawn here with no outside images', () => {
  const OC = require('./prompt-builder/ocean.js');
  for (const t of LIB.tasks) assert(OC.icons[t.id], 'no picture for ' + t.id);
  assert(OC.icons.ad, 'no picture for Ad bubbles');
  for (const [k, v] of Object.entries(OC.icons)) {
    assert(v.length < 700, 'picture too big: ' + k);
    assert.doesNotMatch(v, /https?:|href|<script|url\(|<image/i, 'picture reaches outside: ' + k);
  }
  const src = fs.readFileSync(path.join(__dirname, 'prompt-builder/ocean.js'), 'utf8');
  assert.match(src, /data:image\/svg\+xml/);
});

test('the bubbles fill the screen and stay apart, with pictures drawn inside them', () => {
  const OC = require('./prompt-builder/ocean.js');
  for (const [w, h, want] of [[1440, 900, 18], [390, 700, 4]]) {
    const { canvas, win } = fakeOcean(w, h);
    let drawn = 0;
    win.Image = function () { this.complete = true; this.naturalWidth = 24; };
    const sea = OC.start(canvas, win, LIB);
    const ctx = canvas.getContext();
    ctx.drawImage = () => { drawn++; };
    let least = Infinity;
    for (let f = 1; f <= 1500; f++) {
      sea.frame(f * 33, 0.033);
      if (f > 600) least = Math.min(least, sea.rects().filter((b) => b.a > 0.3 && b.y > 0 && b.y < h).length);
    }
    assert(least >= want, `only ${least} bubbles on screen at ${w}x${h}`);
    assert(drawn > 0, 'no pictures were drawn in the bubbles');
  }
});

test('every bubble is ocean glass and writes its idea inside the circle', () => {
  const OC = require('./prompt-builder/ocean.js');
  const src = fs.readFileSync(path.join(__dirname, 'prompt-builder/ocean.js'), 'utf8');
  assert.doesNotMatch(src, /bare/, 'no picture-only bubbles');
  for (const [w, h] of [[1440, 900], [390, 700]]) {
    const { canvas, win } = fakeOcean(w, h);
    const ctx = canvas.getContext();
    const texts = [];
    let align = 'left';
    Object.defineProperty(ctx, 'textAlign', { set: (v) => { align = v; }, get: () => align });
    ctx.fillText = (t, x, y) => { texts.push({ t, x, y, align }); };
    const sea = OC.start(canvas, win, LIB, { adUrl: 'https://arwf.org/4/70e04dc8f1f4a2c34b86542c08fb2ef7' });
    for (let f = 1; f <= 300; f++) { texts.length = 0; sea.frame(f * 33, 0.033); }
    const rects = sea.rects().filter((b) => b.a > 0);
    const labels = sea.labels();
    assert(labels.filter((l) => l.kind === 'prompt').length >= 2, 'each strand of seaweed names its prompt');
    assert(labels.filter((l) => l.kind === 'tool').length >= 2, 'tools float at the surface with their names');
    for (const l of labels) {
      if (l.kind === 'prompt') assert(l.y > h * 0.9, 'seaweed prompts sit on the sand');
      else if (l.kind === 'tool') assert(l.y < 80, 'tool names float at the surface');
      else assert.equal(l.kind, 'critter', 'only sea creatures carry other banners');
    }
    const onSand = (tx) => labels.some((l) => tx.x >= l.x && tx.x <= l.x + l.w && tx.y >= l.y - 2 && tx.y <= l.y + l.h + 2);
    const inBubbles = texts.filter((tx) => !onSand(tx));
    assert(inBubbles.length >= rects.length, 'every bubble has text');
    for (const tx of inBubbles) {
      assert.equal(tx.align, 'center', 'text is centred in its bubble');
      const width = tx.t.length * 7; // the fake measureText
      const box = rects.find((b) => tx.x >= b.x && tx.x <= b.x + b.w && tx.y >= b.y && tx.y <= b.y + b.h);
      assert(box, 'text "' + tx.t + '" sits inside a bubble');
      const r = box.w / 2, dx = width / 2, dy = Math.abs(tx.y - (box.y + box.h / 2)) + 8;
      assert(dx * dx + dy * dy <= r * r + 1, 'text "' + tx.t + '" fits inside its circle');
    }
  }
  const css = fs.readFileSync(path.join(__dirname, 'prompt-builder/builder.css'), 'utf8');
  assert.match(css, /\.glass\s*\{[^}]*backdrop-filter/, 'the panel is frosted glass');
  assert.match(css, /@supports not/, 'browsers without blur get a solid panel');
});

test('popular AI tools float at the surface and start the builder for that tool', () => {
  const OC = require('./prompt-builder/ocean.js');
  const src = fs.readFileSync(path.join(__dirname, 'prompt-builder/ocean.js'), 'utf8');
  assert.doesNotMatch(src, /\.(png|svg|jpg|webp)['"]/i, 'no copied logo files: every float is drawn here');
  const seen = new Map();
  for (const [w, h] of [[1440, 900], [390, 700]]) {
    const { canvas, win, listeners } = fakeOcean(w, h);
    const calls = [];
    win.PromptBuilderApp = { startTool: (task, tool) => { calls.push({ task, tool }); return true; }, startIdea: () => true };
    const sea = OC.start(canvas, win, LIB, {});
    for (let f = 1; f <= 2400; f += 30) {
      sea.frame(f * 33, 0.033);
      for (const fl of sea.floats()) {
        assert(fl.y + fl.h <= 80, fl.name + ' floats at the surface');
        if (seen.has(fl.name + w)) continue;
        seen.set(fl.name + w, fl);
        const x = Math.min(w - 2, Math.max(2, fl.x + fl.w / 2)), y = fl.y + fl.h / 2;
        const before = calls.length;
        listeners.click({ target: null, clientX: x, clientY: y });
        assert.equal(calls.length, before + 1, 'tapping ' + fl.name + ' starts the builder');
        assert.equal(calls[calls.length - 1].tool, fl.tool);
      }
    }
  }
  const names = new Set([...seen.values()].map((f) => f.name));
  for (const n of ['Nano Banana', 'Claude', 'ChatGPT', 'Gemini', 'Veo', 'Suno', 'Midjourney', 'ElevenLabs']) assert(names.has(n), n + ' floats by');
  const banana = [...seen.values()].find((f) => f.name === 'Nano Banana');
  assert.equal(banana.task, 'image');
  assert.equal([...seen.values()].find((f) => f.name === 'Claude').task, null, 'Claude opens as the chat app');
});

test('each strand of seaweed is a popular prompt that starts with a tap', () => {
  const OC = require('./prompt-builder/ocean.js');
  for (const [w, h] of [[1440, 900], [390, 700]]) {
    const { canvas, win, listeners } = fakeOcean(w, h);
    const started = [];
    win.PromptBuilderApp = { startIdea: (task, opt) => { started.push({ task, opt }); return true; }, startTool: () => true };
    const sea = OC.start(canvas, win, LIB, {});
    sea.frame(33, 0.033);
    const weeds = sea.weeds();
    assert(weeds.length >= (w > 640 ? 6 : 3), weeds.length + ' strands at ' + w);
    const ids = new Set(LIB.tasks.map((t) => t.id));
    for (const k of weeds) {
      assert(ids.has(k.task), k.text + ' is a real prompt');
      const x = k.sign.x + k.sign.w / 2, y = k.sign.y + k.sign.h / 2;
      listeners.click({ target: null, clientX: x, clientY: y });
      assert.deepEqual(started[started.length - 1], { task: k.task, opt: null });
    }
    assert(started.length >= 2, 'tapping signs starts prompts');
  }
});

test('bubbles drift through the whole sea in many tints and sizes, not out of the seaweed', () => {
  const OC = require('./prompt-builder/ocean.js');
  const { canvas, win } = fakeOcean(1440, 900);
  const sea = OC.start(canvas, win, LIB, {});
  for (let f = 1; f <= 200; f++) sea.frame(f * 33, 0.033);
  const rs = sea.rects().filter((b) => b.a > 0.05 && !b.ad && !b.aiIdea);
  const tints = new Set(rs.map((b) => b.tint));
  assert(tints.size >= 4, 'only ' + tints.size + ' tints');
  const sizes = rs.map((b) => b.w).sort((a, b) => a - b);
  assert(sizes[sizes.length - 1] >= sizes[0] * 1.6, 'sizes range from ' + sizes[0] + ' to ' + sizes[sizes.length - 1]);
  const thirds = [0, 0, 0];
  for (const b of rs) thirds[Math.min(2, Math.floor((b.x + b.w / 2) / (1440 / 3)))]++;
  for (const n of thirds) assert(n >= 3, 'bubbles across the whole width: ' + thirds.join(','));
});

test('an AI idea bubble trails each Ad bubble, starts a prompt and never opens the ad', () => {
  const OC = require('./prompt-builder/ocean.js');
  const { canvas, win, listeners } = fakeOcean(1440, 900);
  let opened = 0;
  win.open = () => { opened++; };
  const started = [];
  win.PromptBuilderApp = { startIdea: (task, opt, text) => { started.push({ task, opt, text }); return true; } };
  const sea = OC.start(canvas, win, LIB, { adUrl: 'https://arwf.org/4/70e04dc8f1f4a2c34b86542c08fb2ef7' });
  let rs = [];
  let idx = -1;
  for (let f = 1; f <= 1500 && idx < 0; f++) {
    sea.frame(f * 33, 0.033);
    rs = sea.rects();
    idx = rs.findIndex((b) => b.aiIdea && b.a > 0.6 && !sea.hitFloat(b.x + b.w / 2, b.y + b.h / 2) && !sea.hitWeed(b.x + b.w / 2, b.y + b.h / 2, true) && !sea.hitCritter(b.x + b.w / 2, b.y + b.h / 2));
  }
  const ads = rs.filter((b) => b.ad), ideas = rs.filter((b) => b.aiIdea);
  assert(ads.length >= 1, 'ads are present');
  assert(idx >= 0, 'an AI idea bubble shows on screen');
  for (const i of ideas) assert.equal(i.ad, false, 'the AI idea is our own content, not an ad');
  const src = fs.readFileSync(path.join(__dirname, 'prompt-builder/ocean.js'), 'utf8');
  assert.doesNotMatch(src, /click (the|this|our) ad|support us/i, 'no wording that asks for ad clicks');
  const i = rs[idx];
  assert.equal(sea.hit(i.x + i.w / 2, i.y + i.h / 2), idx, 'the tap lands on the AI idea');
  listeners.click({ target: null, clientX: i.x + i.w / 2, clientY: i.y + i.h / 2 });
  assert.equal(started.length, 1, 'tapping the AI idea starts a prompt');
  assert(started[0].text && started[0].task, 'the prompt starts with an idea about the offer');
  assert.equal(opened, 0, 'tapping the AI idea never opens the ad');
});


test('a tapped surface tool starts the builder for that tool', () => {
  const { doc, ids } = fakePage();
  const app = PB.mount(doc, LIB, { navigator: {} });
  // A chat app becomes where the prompt opens, and the builder asks what to do.
  assert.equal(app.startTool(null, 'Claude'), true);
  assert.equal(app.state.prefer, 'Claude');
  assert.equal(app.state.task, null);
  assert.match(ids['pb-q'].textContent, /What do you want Claude to do\?/);
  app.pickTask(LIB.tasks.find((t) => t.id === 'email'));
  assert.match(ids['pb-gemini'].textContent, /Copy and open Claude/);
  assert.match(ids['pb-gemini'].href, /^https:\/\/claude\.ai\//);
  assert.equal(app.startTool(null, 'ChatGPT'), true);
  assert.equal(app.state.prefer, 'ChatGPT');
  assert.equal(app.startTool(null, 'Some other app'), false);
  // Start over goes back to the default.
  app.restart();
  assert.equal(app.state.prefer, null);
  // A media tool starts its task with the tool already chosen.
  for (const [task, tool, label] of [['image', 'Nano Banana', 'Nano Banana in Gemini'], ['image', 'Midjourney', 'Midjourney'], ['video', 'Veo', 'Veo in Gemini'], ['music', 'Suno', 'Suno'], ['voice', 'ElevenLabs', 'ElevenLabs']]) {
    assert.equal(app.startTool(task, tool), true);
    assert.equal(app.state.task.id, task);
    const tq = app.state.task.questions.find((q) => q.tool);
    const picked = app.state.answers[tq.id].pick[0];
    assert.equal(app.state.task.apps[picked].label, label, tool + ' is chosen');
    assert.match(ids['pb-gemini'].textContent, new RegExp('Copy and open ' + app.state.task.apps[picked].name));
  }
  assert.equal(app.startTool('no-such-task', 'Suno'), false);
});

test('the open button can point at Claude or ChatGPT for chat prompts', () => {
  assert.equal(PB.openTarget(null, {}, 'hi', 'Claude').name, 'Claude');
  assert.match(PB.openTarget(null, {}, 'hi', 'Claude').url, /^https:\/\/claude\.ai\/new\?q=hi/);
  assert.equal(PB.openTarget(null, {}, 'hi', 'ChatGPT').name, 'ChatGPT');
  assert.equal(PB.openTarget(null, {}, 'hi').name, 'Gemini');
});

test('a surface tool fades behind the logo and Login link and cannot be tapped there', () => {
  const OC = require('./prompt-builder/ocean.js');
  const { canvas, win } = fakeOcean(1440, 900);
  const logo = { left: 292, top: 18, width: 118, height: 30 }, login = { left: 1010, top: 18, width: 73, height: 30 };
  win.document.querySelectorAll = () => [logo, login].map((r) => ({ getBoundingClientRect: () => r }));
  const sea = OC.start(canvas, win, LIB, {});
  let seen = 0;
  for (let f = 1; f <= 3000; f += 10) {
    sea.frame(f * 33, 0.033);
    for (const fl of sea.floats()) {
      seen++;
      for (const r of [logo, login]) {
        const clear = fl.x + fl.w <= r.left - 12 || fl.x >= r.left + r.width + 12;
        assert(clear, fl.name + ' is tappable behind the header at x ' + Math.round(fl.x));
      }
    }
  }
  assert(seen > 100);
});

test('sea creatures tow specific popular prompts, and a tapped one is reeled into the ship', () => {
  const OC = require('./prompt-builder/ocean.js');
  for (const [w, h] of [[1440, 900], [390, 700]]) {
    const { canvas, win, listeners } = fakeOcean(w, h);
    const started = [];
    win.PromptBuilderApp = { startIdea: (task, opt, text) => { started.push({ task, opt, text }); return true; }, startTool: () => true };
    const sea = OC.start(canvas, win, LIB, {});
    const seen = new Map();
    for (let f = 1; f <= 2400; f++) {
      sea.frame(f * 33, 0.033);
      const cs = sea.critters();
      for (const c of cs) seen.set(c.say, c);
      assert(cs.filter((c) => c.kind === 'crab').length <= 1, 'one crab at a time');
    }
    const now = sea.critters();
    assert(now.length >= (w > 640 ? 6 : 4), now.length + ' creatures at ' + w);
    assert(new Set(now.map((c) => c.kind)).size >= 3, 'different kinds of creature swim at once');
    for (const c of seen.values()) {
      const task = LIB.tasks.find((t) => t.id === c.task);
      assert(task && task.fill, c.say + ' starts a real prompt');
      assert(c.text && c.text.length > 8, c.say + ' fills in the topic');
    }
    const labels = sea.labels().filter((l) => l.kind === 'critter');
    assert(labels.length >= now.length, 'each creature carries its banner');
    // Tap one that nothing else is drawn over.
    const c = now.find((x) => x.box && !sea.hitFloat(x.x, x.y) && !sea.hitWeed(x.x, x.y, true) && x.x > 0 && x.x < w);
    assert(c, 'a creature is on screen');
    listeners.click({ target: null, clientX: c.x, clientY: c.y });
    assert.deepEqual(started[started.length - 1], { task: c.task, opt: null, text: c.text });
    assert.equal(sea.catches(), 1, 'the creature is reeled up on a line');
    assert.equal(sea.critters().length, now.length, 'a new creature takes its place');
    for (let f = 1; f <= 40; f++) sea.frame(2400 * 33 + f * 33, 0.033);
    assert.equal(sea.catches(), 0, 'the catch lands in the ship');
  }
  const src = fs.readFileSync(path.join(__dirname, 'prompt-builder/ocean.js'), 'utf8');
  for (const [kind, say] of [['whale', 'Bitcoin'], ['shark', 'Tinder'], ['penguin', 'taxes'], ['octopus', 'Google Calendar']]) {
    assert(new RegExp("say: '[^']*" + say + "[^']*', kind: '" + kind + "'").test(src), 'the ' + kind + ' carries ' + say);
  }
});

test('the creatures\u2019 prompts start the builder with the topic written in', () => {
  const { doc, ids } = fakePage();
  const app = PB.mount(doc, LIB, { navigator: {} });
  assert.equal(app.startIdea('trip', null, 'Tokyo for 3 days'), true);
  assert.equal(app.state.task.id, 'trip');
  assert.equal(app.state.n, 1, 'the topic is answered, so the builder moves on');
  assert.match(ids['pb-text'].textContent, /Tokyo for 3 days/);
});

test('bubbles carry general ideas, each with a big picture of its own', () => {
  const OC = require('./prompt-builder/ocean.js');
  const ideas = OC.generalIdeas(LIB);
  assert(ideas.length >= 30, ideas.length + ' general ideas');
  for (const i of ideas) {
    assert(OC.icons[i.icon], 'no picture for ' + i.text);
    assert(i.text.split(' ').length <= 6, i.text + ' is a general idea');
    assert(LIB.tasks.find((t) => t.id === i.task), i.text + ' starts a real task');
  }
  for (const n of ['Money', 'Health', 'Love', 'Travel']) assert(ideas.find((i) => i.text === n), n + ' floats by');
  const { canvas, win, listeners } = fakeOcean(1440, 900);
  const sizes = [];
  win.Image = function () { this.complete = true; this.naturalWidth = 24; };
  const started = [];
  win.PromptBuilderApp = { startIdea: (task, opt, text) => { started.push({ task, opt, text }); return true; } };
  const sea = OC.start(canvas, win, LIB, {});
  canvas.getContext().drawImage = (im, x, y, w2) => { sizes.push(w2); };
  for (let f = 1; f <= 100; f++) sea.frame(f * 33, 0.033);
  assert(Math.max(...sizes) >= 30, 'pictures are big enough to see');
  const rs = sea.rects();
  const i = rs.findIndex((b) => !b.ad && !b.aiIdea && b.a > 0.6 && !sea.hitFloat(b.x + b.w / 2, b.y + b.h / 2) && !sea.hitWeed(b.x + b.w / 2, b.y + b.h / 2, true) && !sea.hitCritter(b.x + b.w / 2, b.y + b.h / 2));
  assert(i >= 0);
  const b = rs[i];
  listeners.click({ target: null, clientX: b.x + b.w / 2, clientY: b.y + b.h / 2 });
  assert.equal(started.length, 1, 'tapping a bubble starts a prompt');
  assert.equal(sea.catches(), 1, 'the bubble is reeled up into the ship');
});

test('the builder is a ship: its heading names the AI and every answer turns the wheel', () => {
  const { doc, ids } = fakePage();
  const app = PB.mount(doc, LIB, { navigator: {} });
  assert.equal(ids['pb-heading'].textContent, 'Steering to Gemini');
  doc.getElementById('pb-wheel').style = {};
  assert.equal(app.startTool(null, 'Claude'), true);
  assert.equal(ids['pb-heading'].textContent, 'Steering to Claude');
  app.startIdea('trip', null, 'Tokyo for 3 days');
  assert.match(ids['pb-wheel'].style.transform, /rotate\(-?\d+deg\)/, 'the wheel turned');
  const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  assert.match(html, /class="ship-hull"[^>]*>.*SchafferAI.*the ship for AI/);
  assert.match(html, /id="pb-wheel"/);
});

test('the banner ad floats whole inside its own glass bubble, with an AI idea of ours beside it', () => {
  const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, 'prompt-builder/builder.css'), 'utf8');
  assert.match(html, /class="ad-banner ad-orb"[\s\S]*'height' : 300,[\s\S]*'width' : 160/);
  const orb = css.match(/\.ad-orb \{[^}]*\}/)[0];
  const w = +orb.match(/width: (\d+)px/)[1], h = +orb.match(/height: (\d+)px/)[1];
  // The 160x300 ad plus its label (320 tall) fits inside the oval, corners included.
  assert((80 / (w / 2)) ** 2 + (160 / (h / 2)) ** 2 <= 1, 'the whole ad fits inside the oval');
  assert.doesNotMatch(css, /\.ad-frame[^{]*\{[^}]*(border-radius|clip|mask|opacity)/, 'nothing crops or fades the ad');
  assert.match(css, /\.ad-banner\.ad-orb \{ position: fixed;/, 'on wide screens the ad bubble floats in the side water');
  assert.match(html, /<button class="ad-ai-idea"[^>]*>.*AI idea/);
  assert.doesNotMatch(html, /ad-ai-idea"[^>]*href/, 'the AI idea is not a link to the ad');
});
