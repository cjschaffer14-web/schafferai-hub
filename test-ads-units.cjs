'use strict';
// Offline checks for manual ad boxes and the shared /ads.js loader.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = __dirname;
const PUB = 'ca-pub-3186388156350962';

function htmlFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...htmlFiles(full));
    else if (entry.name.endsWith('.html')) out.push(full);
  }
  return out;
}

const pagesWithUnits = htmlFiles(ROOT)
  .map((file) => ({ rel: path.relative(ROOT, file), html: fs.readFileSync(file, 'utf8') }))
  .filter((page) => /<ins\b[^>]*class="adsbygoogle"/.test(page.html));

test('there are manual ad boxes to check', () => {
  assert(pagesWithUnits.length >= 3, `found only ${pagesWithUnits.length} pages with ad boxes`);
});

test('every manual ad box uses the real publisher ID', () => {
  for (const { rel, html } of pagesWithUnits) {
    for (const ins of html.match(/<ins\b[^>]*class="adsbygoogle"[^>]*>/g)) {
      assert(ins.includes(`data-ad-client="${PUB}"`), `${rel}: ${ins}`);
    }
  }
});

test('ad unit IDs are either absent or real 10-digit AdSense IDs', () => {
  for (const { rel, html } of pagesWithUnits) {
    for (const m of html.matchAll(/data-ad-slot="([^"]*)"/g)) {
      assert.match(m[1], /^\d{10}$/, `${rel}: data-ad-slot="${m[1]}" is not a real ad unit ID`);
    }
  }
});

test('no page shows placeholder advertising text', () => {
  for (const { rel, html } of pagesWithUnits) {
    assert(!/\[Advertisement:/i.test(html), `${rel} has placeholder ad text`);
  }
});

test('every page with ad boxes loads /ads.js', () => {
  for (const { rel, html } of pagesWithUnits) {
    assert(html.includes('<script defer src="/ads.js"></script>'), `${rel} does not load /ads.js`);
  }
});

// Minimal DOM stand-ins for ads.js.
function fakeIns(attrs) {
  const box = { hidden: false, style: {}, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } };
  const ins = {
    attrs: { class: 'adsbygoogle', ...attrs },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
    closest() { return box; },
    parentElement: box
  };
  return { ins, box };
}

function loadAds() {
  delete require.cache[require.resolve('./ads.js')];
  return require('./ads.js');
}

test('ads.js loads real units and hides boxes that have no ad unit yet', () => {
  global.window = { adsbygoogle: [] };
  const ads = loadAds();
  const ready = fakeIns({ 'data-ad-client': PUB, 'data-ad-slot': '1234567890' });
  const noSlot = fakeIns({ 'data-ad-client': PUB });
  const fakeSlot = fakeIns({ 'data-ad-client': PUB, 'data-ad-slot': '732901' });
  const otherPub = fakeIns({ 'data-ad-client': 'ca-pub-schafferai-demo', 'data-ad-slot': '1234567890' });
  const root = { querySelectorAll: () => [ready.ins, noSlot.ins, fakeSlot.ins, otherPub.ins] };

  assert.equal(ads.run(root), 1);
  assert.equal(global.window.adsbygoogle.length, 1);
  assert.equal(ready.box.hidden, false);
  for (const hiddenBox of [noSlot.box, fakeSlot.box, otherPub.box]) {
    assert.equal(hiddenBox.hidden, true);
    assert.equal(hiddenBox.style.display, 'none');
    assert.equal(hiddenBox.attrs['data-ad-state'], 'awaiting-ad-unit');
  }
  delete global.window;
});

test('ads.js skips units AdSense has already processed', () => {
  global.window = { adsbygoogle: [] };
  const ads = loadAds();
  const done = fakeIns({ 'data-ad-client': PUB, 'data-ad-slot': '1234567890', 'data-adsbygoogle-status': 'done' });
  assert.equal(ads.run({ querySelectorAll: () => [done.ins] }), 0);
  assert.equal(global.window.adsbygoogle.length, 0);
  delete global.window;
});
