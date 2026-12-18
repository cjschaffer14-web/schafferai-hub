'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = __dirname;
const PUB_ID = 'ca-pub-3186388156350962';
const ADSENSE_SCRIPT_URL = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${PUB_ID}`;

const PUBLIC_PAGES = [
  'index.html',
  'me/index.html',
  'tools/index.html',
  'tools/repair-triage/index.html',
  'about/index.html',
  'contact/index.html',
  'privacy/index.html',
  'terms/index.html'
];

function read(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function wordCount(html) {
  const noScript = html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ');
  const text = noScript.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  return text ? text.split(' ').length : 0;
}

test('root ads.txt authorizes Google AdSense publisher pub-3186388156350962', () => {
  const content = read('ads.txt').trim();
  assert.equal(content, 'google.com, pub-3186388156350962, DIRECT, f08c47fec0942fa0');
});

test('robots.txt allows crawling including Mediapartners-Google and declares sitemap', () => {
  const robots = read('robots.txt');
  assert(robots.includes('User-agent: Mediapartners-Google'));
  assert(robots.includes('Allow: /'));
  assert(robots.includes('Sitemap: https://schafferai.com/sitemap.xml'));
});

test('sitemap.xml lists root, tools hub, both pilot microsites, and trust pages', () => {
  const xml = read('sitemap.xml');
  for (const url of [
    'https://schafferai.com/',
    'https://schafferai.com/tools/',
    'https://schafferai.com/tools/repair-triage/',
    'https://schafferai.com/about/',
    'https://schafferai.com/contact/',
    'https://schafferai.com/privacy/'
  ]) {
    assert(xml.includes(`<loc>${url}</loc>`), `missing ${url} in sitemap.xml`);
  }
});

test('every public page includes AdSense head script and account meta tag', () => {
  for (const rel of PUBLIC_PAGES) {
    const html = read(rel);
    const head = html.match(/<head>([\s\S]*?)<\/head>/i);
    assert(head, `${rel} missing <head>`);
    assert(head[1].includes(ADSENSE_SCRIPT_URL), `${rel} missing AdSense async script in <head>`);
    assert(head[1].includes(`content="${PUB_ID}"`), `${rel} missing google-adsense-account meta tag`);
  }
});

test('pilot microsite meets content-plus-tool, ad container hygiene, and policy-link standards', () => {
  for (const rel of ['tools/repair-triage/index.html']) {
    const html = read(rel);
    assert(wordCount(html) >= 500, `${rel} should have substantive original content (>= 500 words)`);
    assert(html.includes('class="ad-section"'), `${rel} missing reserved ad container`);
    assert(html.includes('href="../../about/"'), `${rel} missing About link`);
    assert(html.includes('href="../../contact/"'), `${rel} missing Contact link`);
    assert(html.includes('href="../../privacy/"'), `${rel} missing Privacy Policy link`);
    assert(html.includes('Frequently Asked Questions') || html.includes('FAQ'), `${rel} missing FAQ section`);
  }
});

test('homepage prompt builder meets content, ad container, policy-link and login standards', () => {
  const html = read('index.html');
  assert(wordCount(html) >= 500, 'homepage should have substantive original content (>= 500 words)');
  assert(html.includes('class="ad-section"'), 'homepage missing reserved ad container');
  for (const href of ['./about/', './contact/', './privacy/', './tools/']) {
    assert(html.includes(`href="${href}"`), `homepage missing ${href} link`);
  }
  assert(/Questions people ask|FAQ/.test(html), 'homepage missing FAQ section');
  assert(/<a class="login-btn" href="\.\/me\/"[^>]*>Login<\/a>/.test(html), 'homepage missing top-right Login link to /me/');
  assert(html.includes('src="./prompt-builder/library.js'), 'homepage missing prompt library');
  assert(html.includes('src="./prompt-builder/builder.js'), 'homepage missing prompt builder');
  assert(!/work-auth\.js|web-phone\.js|google-sip-client\.js/.test(html), 'private dashboard scripts must stay off the public homepage');
});

test('private dashboard at /me/ is kept out of search results and the sitemap', () => {
  const html = read('me/index.html');
  assert(/<meta name="robots" content="noindex, nofollow"/.test(html), 'me/index.html should be noindex');
  assert(!read('sitemap.xml').includes('https://schafferai.com/me/'), '/me/ must not be in sitemap.xml');
  assert(read('robots.txt').includes('Allow: /'), 'robots.txt still allows crawling');
});

test('privacy policy discloses Google AdSense cookies and user opt-out options', () => {
  const html = read('privacy/index.html');
  assert(html.includes(PUB_ID));
  assert(html.includes('https://adssettings.google.com'));
  assert(html.includes('https://www.aboutads.info/choices/'));
  assert(/third-party/i.test(html) && /cookies/i.test(html));
});

test('repair-triage calculator math matches both benchmark models accurately', () => {
  const html = read('tools/repair-triage/index.html');
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const ctx = { window: {}, document: { getElementById: () => null, querySelectorAll: () => [] } };
  vm.createContext(ctx);
  vm.runInContext(script, ctx);

  // Community Lamp Workshop benchmark: 24 lamps, Option A (2x8=16/hr => 90m) vs Option B (3x5=15/hr => 96m)
  const lamp = ctx.window.computeRepairTriage({
    queueSize: 24, targetSla: 2, efficiencyPct: 100, volA: 2, rateA: 8, volB: 3, rateB: 5, supervisorNonInspecting: true
  });
  assert.equal(lamp.throughputA, 16);
  assert.equal(lamp.throughputB, 15);
  assert.equal(Math.round(lamp.minsA), 90);
  assert.equal(Math.round(lamp.minsB), 96);
  assert.equal(Math.round(lamp.diffMins), 6);
  assert.equal(lamp.slaA, true);
  assert.equal(lamp.slaB, true);

  // Mobile Repair Shop benchmark: 45 units, 3 FTE x 4.5 = 13.5/hr => 3.33 hrs (200m)
  const mobile = ctx.window.computeRepairTriage({
    queueSize: 45, targetSla: 4, efficiencyPct: 100, volA: 3, rateA: 4.5, volB: 4, rateB: 3.25, supervisorNonInspecting: true
  });
  assert.equal(mobile.throughputA, 13.5);
  assert.equal(Math.round(mobile.minsA), 200);
  assert.equal(mobile.slaA, true);
});

