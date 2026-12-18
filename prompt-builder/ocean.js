/*
 * SchafferAI Prompt Builder: live ocean background (v3.9), a front page of AI.
 *
 * One canvas draws a bright sea seen from just under the surface:
 *   - At the surface, popular AI tools float by on the waterline, each drawn
 *     here as a simple object with its name in plain text (a banana for Nano
 *     Banana, a little fishing boat for Claude, a buoy for ChatGPT, a film
 *     clapper for Veo and so on). They are not logos. Tapping one starts the
 *     builder for that tool: a media tool starts its kind of prompt with the
 *     tool already chosen, and a chat app becomes where the prompt opens.
 *   - On the sea floor, each strand of seaweed is a popular prompt, named on
 *     a sign in the sand ("Write an email", "Plan a trip"). Tapping the strand
 *     or its sign starts that prompt.
 *   - Glass bubbles drift up through the whole sea, in many sizes and tints
 *     (blue for writing, teal for learning and planning, green for building,
 *     pink for creating). Each holds an idea; tapping it starts the builder
 *     from that idea.
 *   - Up to 5 amber "Ad" bubbles (2 on phones) open the page's own sponsored
 *     link in a new tab, only on a tap. Each is trailed by a violet "AI idea"
 *     bubble of the site's own, which starts a prompt and never opens the ad.
 *   - A few fish, jellyfish, coral and a starfish add life. They are only
 *     decoration and never cover the words in a bubble.
 * All words come from the builder's own library. Nothing is fetched and
 * nothing a visitor types is ever shown here.
 *
 * Kept light on CPU and battery:
 *   - about 30 frames a second, at most 1.5x device pixels;
 *   - stops while the tab is hidden;
 *   - with "reduce motion" on, draws one still frame and never animates.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root && root.document) {
    root.PromptOcean = api;
    var go = function () {
      var c = root.document.getElementById('pb-ocean');
      if (c) api.start(c, root, root.PROMPT_LIBRARY);
    };
    if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', go); else go();
  }
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  var FALLBACK = ['Write a short email', 'Explain how mortgages work', 'Plan a 5-day trip', 'Help me decide', 'Summarize this report', 'Brainstorm ten names'];

  function shorten(s, n) {
    s = String(s || '').replace(/\s+/g, ' ').trim();
    if (s.length <= n) return s;
    var cut = s.slice(0, n - 1);
    var sp = cut.lastIndexOf(' ');
    return (sp > n * 0.5 ? cut.slice(0, sp) : cut) + '\u2026';
  }

  // Prompt openings for the bubbles, built only from the site's own library.
  // Each idea remembers its task, and its topic choice when it has one, so a
  // tap can start the builder from it.
  function starters(lib) {
    var out = [];
    if (lib && lib.tasks) {
      lib.tasks.forEach(function (t) {
        if (t.custom) return;
        var opts = (t.fill && t.fill.options) || [];
        opts.forEach(function (o, i) {
          var l = typeof o === 'string' ? o.split('=>')[0] : o.l;
          if (!l) return;
          l = l.trim();
          out.push({ text: shorten(t.short + ': ' + l.charAt(0).toLowerCase() + l.slice(1), 44), task: t.id, opt: i });
        });
        out.push({ text: t.title, task: t.id, opt: null });
      });
    }
    var seen = {};
    out = out.filter(function (s) { if (!s.text || seen[s.text]) return false; seen[s.text] = 1; return true; });
    return out.length ? out : FALLBACK.map(function (x) { return { text: x, task: null, opt: null }; });
  }

  // The sponsored link the page already shows (the "Ad" bubble in index.html).
  // Ad bubbles use only that link, so removing it from the page removes them.
  // A small picture for each kind of prompt, drawn by hand for this site as
  // plain shapes (no outside images, nothing to load from anywhere else).
  // Each one shows inside its bubble, as if seen through the water.
  var ICONS = {
    email: '<rect x="3" y="6" width="18" height="12" rx="2" fill="#2563eb"/><path d="M3.5 7l8.5 6 8.5-6" fill="none" stroke="#fff" stroke-width="1.6"/>',
    explain: '<circle cx="12" cy="10" r="6" fill="#facc15"/><rect x="9.5" y="15" width="5" height="4" rx="1" fill="#64748b"/><path d="M10 9.5l2 2 2-2" fill="none" stroke="#a16207" stroke-width="1.2"/>',
    decide: '<rect x="11" y="4" width="2" height="17" fill="#78716c"/><path d="M13 6h6l2 2-2 2h-6z" fill="#16a34a"/><path d="M11 11H5l-2 2 2 2h6z" fill="#ea580c"/>',
    image: '<rect x="3" y="5" width="18" height="14" rx="2" fill="#0ea5e9"/><circle cx="8" cy="9.5" r="2" fill="#fde047"/><path d="M3 17l5-5 4 4 3-3 6 5v1H3z" fill="#15803d"/>',
    plan: '<rect x="5" y="4" width="14" height="17" rx="2" fill="#f8fafc" stroke="#475569" stroke-width="1.2"/><rect x="9" y="2.5" width="6" height="3" rx="1" fill="#475569"/><path d="M8 10l1.5 1.5L12 9M8 15l1.5 1.5L12 14" fill="none" stroke="#16a34a" stroke-width="1.4"/><path d="M13.5 10.5h3M13.5 15.5h3" stroke="#94a3b8" stroke-width="1.4"/>',
    edit: '<path d="M4 20l1-4L16 5l3 3L8 19z" fill="#f59e0b"/><path d="M16 5l3 3 1.5-1.5-3-3z" fill="#ef4444"/><path d="M4 20l1-4 3 3z" fill="#1f2937"/>',
    trip: '<path d="M2 13l8-1 4-8h2l-2 8 6-1 2-2h1.5l-1 4 1 4H22l-2-2-6-1 2 8h-2l-4-8-8-1z" fill="#0284c7"/>',
    resume: '<rect x="5" y="3" width="14" height="18" rx="2" fill="#eef2ff" stroke="#6366f1" stroke-width="1.2"/><circle cx="12" cy="9" r="2.5" fill="#6366f1"/><path d="M8 15.5c1-2 7-2 8 0" fill="none" stroke="#6366f1" stroke-width="1.4"/><path d="M8 18.5h8" stroke="#a5b4fc" stroke-width="1.2"/>',
    meals: '<path d="M3 11h18a9 9 0 0 1-18 0z" fill="#f97316"/><path d="M8 8c0-2 2-2 2-4M12 8c0-2 2-2 2-4" fill="none" stroke="#94a3b8" stroke-width="1.3"/>',
    social: '<path d="M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H10l-4 3v-3H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z" fill="#ec4899"/><path d="M12 14.5l-3-3a1.6 1.6 0 0 1 3-1.5 1.6 1.6 0 0 1 3 1.5z" fill="#fff"/>',
    summarize: '<rect x="4" y="4" width="16" height="16" rx="3" fill="#0d9488"/><path d="M8 9h8M8 12h8M8 15h5" stroke="#fff" stroke-width="1.6"/>',
    ideas: '<path d="M12 2l2.2 6.8L21 11l-6.8 2.2L12 20l-2.2-6.8L3 11l6.8-2.2z" fill="#a855f7"/><circle cx="19" cy="4.5" r="1.5" fill="#d8b4fe"/>',
    website: '<rect x="3" y="4" width="18" height="16" rx="2" fill="#f8fafc" stroke="#334155" stroke-width="1.2"/><path d="M3 8h18" stroke="#334155" stroke-width="1.2"/><circle cx="5.5" cy="6" r=".8" fill="#ef4444"/><circle cx="7.8" cy="6" r=".8" fill="#f59e0b"/><rect x="6" y="11" width="12" height="3" rx="1" fill="#38bdf8"/><rect x="6" y="15.5" width="7" height="2" rx="1" fill="#cbd5e1"/>',
    code: '<rect x="3" y="4" width="18" height="16" rx="3" fill="#1e293b"/><path d="M9 9l-3 3 3 3M15 9l3 3-3 3" fill="none" stroke="#4ade80" stroke-width="1.7"/><path d="M13 8l-2 8" stroke="#4ade80" stroke-width="1.5"/>',
    business: '<path d="M4 20h17" stroke="#334155" stroke-width="1.4"/><rect x="5" y="13" width="3" height="6" fill="#38bdf8"/><rect x="10" y="9" width="3" height="10" fill="#0ea5e9"/><rect x="15" y="5" width="3" height="14" fill="#0369a1"/>',
    photoedit: '<rect x="3" y="7" width="18" height="12" rx="2" fill="#475569"/><rect x="8" y="5" width="6" height="3" rx="1" fill="#475569"/><circle cx="12" cy="13" r="4" fill="#e2e8f0"/><circle cx="12" cy="13" r="2.3" fill="#0ea5e9"/>',
    video: '<rect x="3" y="5" width="18" height="14" rx="4" fill="#ef4444"/><path d="M10 9l5 3-5 3z" fill="#fff"/>',
    music: '<path d="M9 17V6l10-2v11" fill="none" stroke="#7c3aed" stroke-width="1.8"/><circle cx="7" cy="17" r="2.5" fill="#7c3aed"/><circle cx="17" cy="15" r="2.5" fill="#7c3aed"/>',
    voice: '<rect x="9" y="3" width="6" height="11" rx="3" fill="#14b8a6"/><path d="M6 11a6 6 0 0 0 12 0M12 17v3M9 20h6" fill="none" stroke="#0f766e" stroke-width="1.6"/>',
    other: '<path d="M12 3l2.7 5.6 6.1.8-4.4 4.3 1 6.1L12 17l-5.4 2.8 1-6.1-4.4-4.3 6.1-.8z" fill="#fbbf24"/>',
    ad: '<path d="M4 10h3l8-4v12l-8-4H4z" fill="#f59e0b"/><path d="M7 14l1.5 5h2L9.5 14" fill="#b45309"/><path d="M18 9.5a3 3 0 0 1 0 5" fill="none" stroke="#b45309" stroke-width="1.5"/>'
  };
  function iconSvg(key) {
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">' + (ICONS[key] || ICONS.other) + '</svg>';
  }

  function pageAdUrl(win) {
    var d = win && win.document;
    var a = d && d.querySelector && d.querySelector('a.ad-bubble[href^="https://"]');
    return (a && a.href) || '';
  }

  function start(canvas, win, lib, opts) {
    opts = opts || {};
    var ctx = canvas.getContext && canvas.getContext('2d');
    if (!ctx) return null;
    var reduce = !!(win.matchMedia && win.matchMedia('(prefers-reduced-motion: reduce)').matches);
    var adUrl = opts.adUrl !== undefined ? opts.adUrl : pageAdUrl(win);
    var texts = starters(lib);
    var order = texts.map(function (_, i) { return i; });
    for (var i = order.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var tmp = order[i]; order[i] = order[j]; order[j] = tmp; }
    var nextText = 0;
    var W = 0, H = 0, dpr = 1, small = false;
    var bubbles = [], kelp = [], dots = [], labelBoxes = [], raf = 0, last = 0, t0 = 0, pointer = null;
    // The pictures are tiny SVGs made into images in the page itself, so
    // they cost no downloads. Where images are not available they are skipped.
    var pics = {};
    if (win.Image) Object.keys(ICONS).forEach(function (k) {
      var im = new win.Image();
      im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(iconSvg(k));
      pics[k] = im;
    });
    function pic(b) {
      var im = pics[b.ad ? 'ad' : (b.idea && b.idea.task) || 'other'];
      return im && im.complete && im.naturalWidth ? im : null;
    }

    function size() {
      dpr = Math.min(win.devicePixelRatio || 1, 1.5);
      W = win.innerWidth; H = win.innerHeight;
      small = W < 640;
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      keepOut = [];
      // The logo and Login link sit on the waterline too. A tool floating past
      // behind them fades out, so the two never read on top of each other.
      var d = win.document;
      if (d && d.querySelectorAll) {
        var els = d.querySelectorAll('.site-header a, .site-header button');
        for (var k = 0; k < els.length; k++) {
          var r = els[k].getBoundingClientRect && els[k].getBoundingClientRect();
          if (r && r.width) keepOut.push({ x: r.left - 12, y: r.top - 8, w: r.width + 24, h: r.height + 16 });
        }
      }
    }
    var keepOut = [];

    function font(kind) {
      var px = kind === 'big' ? (small ? 13 : 14) : kind === 'ad' ? (small ? 12 : 13) : (small ? 11 : 12);
      return (kind === 'big' ? '700 ' : '600 ') + px + 'px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
    }
    function maxAds() { return adUrl ? (small ? 2 : 5) : 0; }
    function adsNow() { var n = 0; for (var i = 0; i < bubbles.length; i++) if (bubbles[i].ad) n++; return n; }

    // Breaks an idea into a few short lines that fit inside its bubble.
    function wrap(text, maxW, maxLines) {
      var words = String(text).split(' '), lines = [], cur = '';
      for (var i = 0; i < words.length; i++) {
        var next = cur ? cur + ' ' + words[i] : words[i];
        if (!cur || ctx.measureText(next).width <= maxW) { cur = next; continue; }
        lines.push(cur); cur = words[i];
        if (lines.length === maxLines) break;
      }
      if (lines.length < maxLines) { if (cur) lines.push(cur); }
      else { var l = lines[maxLines - 1]; lines[maxLines - 1] = (l.length > 3 ? l.replace(/[\s,.:;]+$/, '') : l) + '\u2026'; }
      return lines;
    }

    // Lays out one bubble: an optional picture, an optional tag ("Ad" or
    // "AI idea") and its lines, then finds the smallest circle that holds
    // every corner of them with some room. Its box (w, h) holds it at its
    // largest, so it never grows into a neighbour.
    function shape(kind, lines, tag, icon) {
      ctx.font = font(kind);
      var lh = kind === 'big' ? (small ? 15 : 16.5) : (small ? 13 : 14);
      var widths = lines.map(function (l) { return ctx.measureText(l).width; });
      var tagH = tag ? lh + 2 : 0, gap = icon ? 4 : 0;
      var total = icon + gap + tagH + lines.length * lh;
      var top = -total / 2, parts = [];
      if (icon) parts.push({ hw: icon / 2, y0: top, y1: top + icon });
      var cur = top + icon + gap;
      if (tag) { parts.push({ hw: tag.length * 4 + 8, y0: cur, y1: cur + tagH }); cur += tagH; }
      var lineTop = cur;
      widths.forEach(function (wd) { parts.push({ hw: wd / 2, y0: cur, y1: cur + lh }); cur += lh; });
      var r = kind === 'big' ? (small ? 34 : 40) : (small ? 20 : 24);
      parts.forEach(function (p) {
        var far = Math.max(Math.abs(p.y0), Math.abs(p.y1));
        r = Math.max(r, Math.sqrt(p.hw * p.hw + far * far) + (small ? 5 : 7));
      });
      var rMax = r * 1.03;
      return { kind: kind, lines: lines, tag: tag, icon: icon, lh: lh, top: top, tagH: tagH, lineTop: lineTop, r0: r, rMax: rMax, w: rMax * 2, h: rMax * 2 };
    }

    // Where the sea meets the sky, near the top of the screen.
    function surf() { return small ? 40 : 44; }

    // Each kind of idea has its own tint of glass, in two shades, so the sea
    // has many colours while one kind still reads as one family.
    var KINDS = [
      { name: 'Write', tasks: ['email', 'social', 'resume', 'edit'], tints: [['147,197,253', '14,42,96'], ['165,180,252', '30,34,96']] },
      { name: 'Learn & plan', tasks: ['explain', 'summarize', 'plan', 'trip', 'meals', 'decide'], tints: [['153,246,228', '4,56,62'], ['125,211,252', '6,48,80']] },
      { name: 'Build', tasks: ['website', 'code', 'business', 'ideas'], tints: [['187,247,208', '8,58,34'], ['217,249,157', '40,60,8']] },
      { name: 'Create', tasks: ['image', 'video', 'music', 'photoedit', 'voice'], tints: [['249,168,212', '84,14,54'], ['253,186,116', '90,40,8']] }
    ];
    var CLEAR = ['190,240,255', '6,46,74'];
    var kindOf = {};
    KINDS.forEach(function (k) { k.tasks.forEach(function (id) { kindOf[id] = k; }); });
    function tintFor(idea) {
      var k = idea && kindOf[idea.task];
      if (!k || Math.random() < 0.15) return CLEAR;
      return k.tints[Math.random() < 0.5 ? 0 : 1];
    }

    // Popular prompts, one for each strand of seaweed.
    var PROMPTS = [
      { text: 'Write an email', task: 'email' },
      { text: 'Make an image', task: 'image' },
      { text: 'Plan a trip', task: 'trip' },
      { text: 'Explain anything', task: 'explain' },
      { text: 'Fix my resume', task: 'resume' },
      { text: 'Build a website', task: 'website' },
      { text: 'Make a song', task: 'music' },
      { text: 'Summarize this', task: 'summarize' },
      { text: 'Plan my meals', task: 'meals' },
      { text: 'Write some code', task: 'code' }
    ];
    var known = {};
    if (lib && lib.tasks) lib.tasks.forEach(function (t) { known[t.id] = 1; });
    var prompts = PROMPTS.filter(function (p) { return known[p.task]; });

    // Popular AI tools that float at the surface. Each is drawn here as a
    // plain object with its name written beside it; none is a logo.
    var TOOLS = [
      { name: 'Nano Banana', task: 'image', tool: 'Nano Banana', draw: 'banana' },
      { name: 'Claude', task: null, tool: 'Claude', draw: 'boat' },
      { name: 'Veo', task: 'video', tool: 'Veo', draw: 'clapper' },
      { name: 'ChatGPT', task: null, tool: 'ChatGPT', draw: 'buoy' },
      { name: 'Suno', task: 'music', tool: 'Suno', draw: 'lily' },
      { name: 'Midjourney', task: 'image', tool: 'Midjourney', draw: 'sail' },
      { name: 'ElevenLabs', task: 'voice', tool: 'ElevenLabs', draw: 'mic' },
      { name: 'Gemini', task: null, tool: 'Gemini', draw: 'ring' }
    ];
    var tools = TOOLS.filter(function (x) { return !x.task || known[x.task]; });

    // What an AI could do with an ad, shown in its own small "AI idea"
    // bubble that trails each Ad bubble. It is the site's own content, kept
    // apart from the ad: tapping it starts a prompt and never opens the ad.
    // None of it asks anyone to tap the ad.
    var AD_IDEAS = [
      { text: 'Ask AI if an offer is worth it', task: 'decide', answer: 'whether an offer I saw in an ad is worth it: [the offer and its price]' },
      { text: 'Ask AI for free options first', task: 'decide', answer: 'whether to pay for [the product] or use a free option instead' },
      { text: 'Ask AI what to check before buying', task: 'decide', answer: 'what to check before I buy [the product] I saw advertised' },
      { text: 'Ask AI to compare it with others', task: 'decide', answer: 'which of two options to pick: [the advertised product] or [another option]' }
    ];
    var nextAdIdea = Math.floor(Math.random() * AD_IDEAS.length);

    var floats = [], weeds = [], decor = [], fish = [], jellies = [];

    function nextIdea() {
      var s = texts[order[nextText++ % order.length]];
      return s;
    }

    // One rising unit: a single idea bubble, or an Ad bubble with its "AI
    // idea" bubble just under it. Sizes vary so the sea never looks uniform.
    function makeUnit(forceAd) {
      var unit = [], ad = !!adUrl && adsNow() < maxAds() && (forceAd || Math.random() < 0.1);
      var speed = (small ? 11 : 13) + Math.random() * 9, z = Math.random() * 0.5;
      var sway = small ? 2 + Math.random() * 4 : 3 + Math.random() * 6, phase = Math.random() * 6.28, freq = 0.3 + Math.random() * 0.35;
      if (ad) {
        var s = shape('ad', ['Sponsored'], 'Ad', small ? 16 : 20);
        s.ad = true; s.idea = null; s.tint = ['255,196,92', '92,52,6']; unit.push(s);
        var tip = AD_IDEAS[nextAdIdea++ % AD_IDEAS.length];
        ctx.font = font('small');
        var c = shape('small', wrap(tip.text, small ? 60 : 68, 3), 'AI idea', 0);
        c.ad = false; c.aiIdea = true; c.idea = { task: tip.task, opt: null, text: tip.answer }; c.tint = ['196,170,255', '44,30,96']; unit.push(c);
      } else {
        var it = nextIdea(), big = it.opt === null;
        var label = it.text;
        if (!big && label.indexOf(': ') > 0) { label = label.slice(label.indexOf(': ') + 2); label = label.charAt(0).toUpperCase() + label.slice(1); }
        ctx.font = font(big ? 'big' : 'small');
        var b = big ? shape('big', wrap(it.text, small ? 66 : 78, 3), null, small ? 16 : 20)
          : shape('small', wrap(shorten(label, 30), small ? 58 : 66, 3), null, Math.random() < 0.5 ? (small ? 14 : 16) : 0);
        // Some ideas float in bigger bubbles than they need, for variety.
        var grow = 1 + Math.pow(Math.random(), 2) * (big ? (small ? 0.35 : 0.6) : (small ? 0.15 : 0.3));
        b.r0 *= grow; b.rMax = b.r0 * 1.03; b.w = b.h = b.rMax * 2;
        b.ad = false; b.idea = it; b.tint = tintFor(it); unit.push(b);
      }
      unit.forEach(function (m) { m.z = z; m.speed = speed; m.sway = sway; m.phase = phase; m.freq = freq; });
      return unit;
    }

    // How low the lowest bubble reaches among those that could touch a unit
    // of this width at this x.
    function lowestNear(x, w, sway) {
      var s = reach(x, w, sway), low = -Infinity;
      for (var i = 0; i < bubbles.length; i++) {
        var o = bubbles[i];
        if (o.dead) continue;
        var so = span(o);
        if (so[1] < s[0] || so[0] > s[1]) continue;
        low = Math.max(low, o.y + o.h);
      }
      return low;
    }

    // Puts a unit in the water at a random x, under anything above it there.
    // It goes no higher than top and no lower than bottom; if there is no
    // room, it waits for another try.
    function place(unit, top, bottom) {
      var w = 0; unit.forEach(function (m) { w = Math.max(w, m.w); });
      var sway = unit[0].sway, margin = 6 + sway;
      // Of a few random spots, take the one with the most open water above
      // it, so the sea fills evenly from edge to edge.
      var x = 0, low = Infinity;
      for (var c = 0; c < 5; c++) {
        var cx = margin + w / 2 + Math.random() * Math.max(1, W - w - margin * 2), cl = lowestNear(cx, w, sway);
        if (cl < low) { low = cl; x = cx; }
      }
      var y = Math.max(top, low + (small ? 10 + Math.random() * 14 : 14 + Math.random() * 30));
      if (y > bottom) return false;
      var pairId = Math.random();
      unit.forEach(function (m, k) {
        m.x = x + (k === 0 ? 0 : (k % 2 ? 1 : -1) * 6);
        m.y = y; m.pair = unit.length > 1 ? pairId : 0;
        y += m.h + 6;
      });
      // The second bubble of a pair sways the same way, so it stays in reach.
      bubbles = bubbles.concat(unit);
      return true;
    }

    function live() { var n = 0; for (var i = 0; i < bubbles.length; i++) if (!bubbles[i].dead) n++; return n; }
    function wanted() { return Math.round(Math.max(18, Math.min(60, W * H / (small ? 15000 : 21000)))); }

    function makeDot(y) {
      var r = 1 + Math.pow(Math.random(), 2) * 3.5;
      return { x: Math.random() * W, y: y, r: r, speed: 18 + r * 12 + Math.random() * 20, phase: Math.random() * 6.28 };
    }

    var WEED_COLORS = ['#2f8f5b', '#c2577a', '#6b8f2f', '#1f8a8a', '#9b5a2a', '#3f9f6f', '#b5446e', '#5f8f2f', '#2a7a8f', '#7a8f2f'];
    function makeWeeds() {
      var gap = small ? 120 : 160, n = Math.max(2, Math.min(prompts.length, Math.floor(W / gap)));
      var start = (W - (n - 1) * gap) / 2, out = [], first = Math.floor(Math.random() * prompts.length);
      for (var i = 0; i < n; i++) {
        var p = prompts[(first + i) % prompts.length];
        out.push({ x: start + i * gap, prompt: p, type: ['kelp', 'grass', 'fan'][i % 3], color: WEED_COLORS[(first + i) % WEED_COLORS.length], h: H * (0.14 + Math.random() * 0.14), w: 5 + Math.random() * 3, ph: Math.random() * 6.28 });
      }
      return out;
    }
    function makeDecor() {
      var out = [];
      for (var i = 0; i < weeds.length - 1; i++) {
        var mid = (weeds[i].x + weeds[i + 1].x) / 2 + (Math.random() - 0.5) * 30;
        out.push({ x: mid, kind: ['coral', 'rock', 'star', 'coral', 'shell'][i % 5], s: 0.8 + Math.random() * 0.5, c: ['#f97362', '#f6a04d', '#e879a6'][i % 3] });
      }
      return out;
    }
    function makeFish(i) {
      var dir = Math.random() < 0.5 ? 1 : -1, size = (small ? 9 : 11) + Math.random() * 6;
      var palettes = [['#f97316', '#ffffff'], ['#facc15', '#0ea5e9'], ['#38bdf8', '#fde047'], ['#f472b6', '#ffffff'], ['#a3e635', '#166534']];
      return { x: Math.random() * W, y: surf() + 90 + Math.random() * (H * 0.75 - surf() - 90), dir: dir, size: size, speed: 18 + Math.random() * 22, ph: Math.random() * 6.28, pal: palettes[i % palettes.length] };
    }
    function makeJelly() {
      return { x: Math.random() * W, y: H * (0.35 + Math.random() * 0.55), size: (small ? 14 : 18) + Math.random() * 10, ph: Math.random() * 6.28, c: Math.random() < 0.5 ? '236,72,153' : '167,139,250' };
    }

    function populate() {
      var ads = maxAds(), want = wanted();
      bubbles = []; dots = [];
      weeds = makeWeeds(); decor = makeDecor();
      fish = []; for (var f = 0; f < (small ? 2 : 4); f++) fish.push(makeFish(f));
      jellies = []; for (var j = 0; j < (small ? 1 : 2); j++) jellies.push(makeJelly());
      var units = 0, tries = 0;
      while (bubbles.length < want && tries++ < want * 25) {
        // Spread the first Ad bubbles through the water instead of in a clump.
        var forceAd = ads > 0 && units % 6 === 3;
        var unit = makeUnit(forceAd);
        if (place(unit, surf() + 30 + Math.random() * 40, H + 300)) units++;
      }
      for (var k = 0; k < (small ? 24 : 44); k++) dots.push(makeDot(Math.random() * H));
      floats = tools.map(function (tl, i) { return { tool: tl, slot: i, ph: Math.random() * 6.28 }; });
    }

    // The left and right edges a bubble can sway to, as drawn on screen.
    function reach(x, w, sway) {
      var lo = Math.max(4, Math.min(W - w - 4, x - w / 2 - sway));
      var hi = Math.max(4, Math.min(W - w - 4, x - w / 2 + sway)) + w;
      return [lo - 6, hi + 6];
    }
    function span(b) { return reach(b.x, b.w, b.sway); }
    function roundRect(x, y, w, h, r) {
      ctx.beginPath();
      ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.arc(x + w - r, y + r, r, -Math.PI / 2, 0);
      ctx.lineTo(x + w, y + h - r); ctx.arc(x + w - r, y + h - r, r, 0, Math.PI / 2);
      ctx.lineTo(x + r, y + h); ctx.arc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
      ctx.lineTo(x, y + r); ctx.arc(x + r, y + r, r, Math.PI, Math.PI * 1.5);
      ctx.closePath();
    }

    // Sunlit water under a pale sky: bright near the surface, deeper blue
    // below, with soft slanting rays and drifting caustic light near the top.
    var caustics = [];
    for (var ci = 0; ci < 9; ci++) caustics.push({ x: Math.random(), y: Math.random() * 0.35, r: 0.08 + Math.random() * 0.1, sp: 0.03 + Math.random() * 0.05, ph: Math.random() * 6.28 });
    function ray(i, t) {
      return { cx: W * (0.12 + i * 0.26) + Math.sin(t * 0.12 + i * 1.7) * W * 0.03, spread: W * 0.05 + i * 6 };
    }
    // How much sunbeam light reaches a point, 0 to 1, so bubbles brighten as
    // they pass through a ray.
    function lightAt(x, y, t) {
      var depth = (y - surf()) / (H * 0.8);
      if (depth >= 1 || depth < 0) return 0;
      var best = 0;
      for (var i = 0; i < 4; i++) {
        var r = ray(i, t);
        var c = r.cx + (r.spread * 1.4 + W * 0.07) * depth;
        var half = r.spread * (0.4 + 0.4 * depth);
        var v = 1 - Math.abs(x - c) / half;
        if (v > best) best = v;
      }
      return Math.max(0, best) * (1 - depth);
    }
    function waveY(x, t) { return surf() + Math.sin(x * 0.02 + t * 0.9) * 3 + Math.sin(x * 0.007 - t * 0.5) * 2; }

    function drawWater(t) {
      var top = surf();
      var sky = ctx.createLinearGradient(0, 0, 0, top);
      sky.addColorStop(0, '#f2fbff'); sky.addColorStop(1, '#d4effa');
      ctx.fillStyle = sky; ctx.fillRect(0, 0, W, top + 6);
      var g = ctx.createLinearGradient(0, top, 0, H);
      g.addColorStop(0, '#9fdcf0'); g.addColorStop(0.25, '#73c3e3'); g.addColorStop(0.65, '#3a8fc0'); g.addColorStop(1, '#1b5a86');
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(0, H);
      for (var wx = 0; wx <= W + 20; wx += 20) ctx.lineTo(wx, waveY(wx, t));
      ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (var i = 0; i < 4; i++) {
        var rr = ray(i, t), cx = rr.cx, spread = rr.spread;
        var rg = ctx.createLinearGradient(0, top, 0, H * 0.8);
        rg.addColorStop(0, 'rgba(255,255,255,0.14)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = rg;
        ctx.beginPath(); ctx.moveTo(cx - spread * 0.4, top); ctx.lineTo(cx + spread * 0.4, top);
        ctx.lineTo(cx + spread * 2.2 + W * 0.07, H * 0.8); ctx.lineTo(cx + spread * 0.6 + W * 0.07, H * 0.8); ctx.closePath(); ctx.fill();
      }
      var m = Math.min(W, H);
      for (var c = 0; c < caustics.length; c++) {
        var k = caustics[c];
        var kx = ((k.x + Math.sin(t * k.sp + k.ph) * 0.06) % 1) * W, ky = top + (k.y + Math.cos(t * k.sp * 1.3 + k.ph) * 0.03) * H;
        var kr = k.r * m * (0.85 + 0.15 * Math.sin(t * 0.7 + k.ph));
        var cg = ctx.createRadialGradient(kx, ky, 0, kx, ky, kr);
        cg.addColorStop(0, 'rgba(255,255,255,0.10)'); cg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = cg; ctx.beginPath(); ctx.ellipse(kx, ky, kr * 1.6, kr, 0, 0, 6.283); ctx.fill();
      }
      ctx.restore();
      // The bright line where the water meets the air.
      ctx.beginPath();
      for (var sx = 0; sx <= W + 20; sx += 20) { var yy = waveY(sx, t); if (sx) ctx.lineTo(sx, yy); else ctx.moveTo(sx, yy); }
      ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 2; ctx.stroke();
      var sg = ctx.createLinearGradient(0, top, 0, top + 40);
      sg.addColorStop(0, 'rgba(255,255,255,0.35)'); sg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = sg; ctx.fillRect(0, top, W, 40);
    }

    function floorY(x) { return H * 0.94 + Math.sin(x * 0.011) * 10 + Math.sin(x * 0.004 + 1) * 14; }

    // The sea floor: seaweed of three kinds (tall kelp, sea grass and a red
    // sea fan), coral, rocks, a shell and a starfish, then the sand.
    function drawFloor(t) {
      for (var q = 0; q < weeds.length; q++) {
        var kp = weeds[q], base = H - 6, bend = Math.sin(t * 0.5 + kp.ph) * kp.h * 0.12;
        ctx.globalAlpha = 0.85; ctx.strokeStyle = kp.color; ctx.fillStyle = kp.color; ctx.lineCap = 'round';
        if (kp.type === 'grass') {
          for (var b = -2; b <= 2; b++) {
            var hh = kp.h * (0.75 + 0.1 * Math.abs(b) * -1 + 0.25), bx = kp.x + b * 5, bb = bend * (1 + b * 0.15);
            ctx.beginPath(); ctx.moveTo(bx, base); ctx.quadraticCurveTo(bx - bb * 0.6, base - hh * 0.5, bx + bb * 1.3 + b * 6, base - hh);
            ctx.lineWidth = 3; ctx.stroke();
          }
        } else if (kp.type === 'fan') {
          var arms = [[-0.7, 0.8], [-0.35, 1], [0, 1.05], [0.35, 0.95], [0.7, 0.75]];
          arms.forEach(function (a) {
            var ex = kp.x + a[0] * kp.h * 0.45 + bend * 0.6, ey = base - kp.h * a[1] * 0.85;
            ctx.beginPath(); ctx.moveTo(kp.x, base); ctx.quadraticCurveTo(kp.x + a[0] * kp.h * 0.15, base - kp.h * 0.45, ex, ey);
            ctx.lineWidth = 3.2; ctx.stroke();
            ctx.beginPath(); ctx.arc(ex, ey, 3.2, 0, 6.283); ctx.fill();
          });
        } else {
          ctx.beginPath(); ctx.moveTo(kp.x, base);
          ctx.quadraticCurveTo(kp.x - bend, base - kp.h * 0.55, kp.x + bend * 1.4, base - kp.h);
          ctx.lineWidth = kp.w; ctx.stroke();
          for (var lf = 1; lf <= 4; lf++) {
            var f = lf / 5, lx = kp.x + (bend * 1.4) * f * f - bend * 2 * f * (1 - f), ly = base - kp.h * f;
            var side = lf % 2 ? 1 : -1, sw = Math.sin(t * 0.8 + kp.ph + lf) * 0.25;
            ctx.beginPath(); ctx.ellipse(lx + side * kp.h * 0.07, ly, kp.h * 0.08, kp.w * 0.9, side * (0.6 + sw), 0, 6.283); ctx.fill();
          }
        }
        ctx.globalAlpha = 1;
      }
      var fy = H * 0.94, fg = ctx.createLinearGradient(0, fy - 20, 0, H);
      fg.addColorStop(0, '#d9c9a0'); fg.addColorStop(1, '#b9a377');
      ctx.fillStyle = fg; ctx.beginPath(); ctx.moveTo(0, H);
      for (var fx = 0; fx <= W + 30; fx += 30) ctx.lineTo(fx, floorY(fx));
      ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
      for (var d = 0; d < decor.length; d++) drawDecor(decor[d], t);
    }

    function drawDecor(o, t) {
      var y = floorY(o.x) + 4, s = o.s * (small ? 0.8 : 1);
      ctx.save(); ctx.translate(o.x, y); ctx.scale(s, s);
      if (o.kind === 'coral') {
        ctx.strokeStyle = o.c; ctx.lineCap = 'round'; ctx.lineWidth = 5;
        [[0, -26, -10, -38], [0, -22, 12, -34], [0, -14, -18, -22], [0, -12, 18, -18]].forEach(function (a) {
          ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(a[0], a[1] * 0.5, a[2], a[3]); ctx.stroke();
        });
      } else if (o.kind === 'rock') {
        ctx.fillStyle = '#7b8794'; ctx.beginPath(); ctx.ellipse(0, -6, 18, 10, 0, 0, 6.283); ctx.fill();
        ctx.fillStyle = '#9aa5b1'; ctx.beginPath(); ctx.ellipse(-4, -9, 8, 4, -0.3, 0, 6.283); ctx.fill();
      } else if (o.kind === 'star') {
        ctx.rotate(Math.sin(t * 0.2 + o.x) * 0.05);
        ctx.fillStyle = '#f97316'; ctx.beginPath();
        for (var i = 0; i < 10; i++) { var a2 = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 5 : 13; ctx.lineTo(Math.cos(a2) * r, -8 + Math.sin(a2) * r); }
        ctx.closePath(); ctx.fill();
      } else {
        ctx.fillStyle = '#fbcfe8'; ctx.beginPath(); ctx.moveTo(-12, 0); ctx.quadraticCurveTo(0, -24, 12, 0); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = '#f9a8d4'; ctx.lineWidth = 1.2;
        for (var k = -2; k <= 2; k++) { ctx.beginPath(); ctx.moveTo(0, -1); ctx.lineTo(k * 5, -12 + Math.abs(k) * 2); ctx.stroke(); }
      }
      ctx.restore();
    }

    // A few fish swim across, behind the bubbles.
    function drawFish(f, t, dt) {
      f.x += f.dir * f.speed * dt;
      if (f.dir > 0 && f.x > W + 40) { f.x = -40; f.y = surf() + 90 + Math.random() * (H * 0.75 - surf() - 90); }
      if (f.dir < 0 && f.x < -40) { f.x = W + 40; f.y = surf() + 90 + Math.random() * (H * 0.75 - surf() - 90); }
      var y = f.y + Math.sin(t * 1.5 + f.ph) * 4, s = f.size, wag = Math.sin(t * 8 + f.ph) * 0.25;
      ctx.save(); ctx.translate(f.x, y); ctx.scale(f.dir, 1); ctx.globalAlpha = 0.9;
      ctx.fillStyle = f.pal[0];
      ctx.beginPath(); ctx.moveTo(-s * 0.9, 0); ctx.lineTo(-s * 1.6, -s * (0.55 + wag)); ctx.lineTo(-s * 1.6, s * (0.55 - wag)); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.ellipse(0, 0, s, s * 0.6, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = f.pal[1]; ctx.fillRect(-s * 0.2, -s * 0.55, s * 0.22, s * 1.1);
      ctx.fillStyle = '#0f172a'; ctx.beginPath(); ctx.arc(s * 0.55, -s * 0.12, s * 0.12, 0, 6.283); ctx.fill();
      ctx.restore(); ctx.globalAlpha = 1;
    }

    // Jellyfish pulse slowly upward, then come back from the deep.
    function drawJelly(j, t, dt) {
      var pulse = (Math.sin(t * 1.6 + j.ph) + 1) / 2;
      j.y -= (4 + pulse * 10) * dt; j.x += Math.sin(t * 0.3 + j.ph) * 0.15;
      if (j.y < surf() + 60) { j.y = H + 40; j.x = Math.random() * W; }
      var s = j.size, w = s * (1 + 0.12 * pulse), h = s * (0.8 - 0.1 * pulse);
      ctx.save(); ctx.translate(j.x, j.y); ctx.globalAlpha = 0.6;
      var bg = ctx.createRadialGradient(0, -h * 0.3, 0, 0, 0, w);
      bg.addColorStop(0, 'rgba(255,255,255,0.9)'); bg.addColorStop(1, 'rgba(' + j.c + ',0.8)');
      ctx.fillStyle = bg; ctx.beginPath(); ctx.ellipse(0, 0, w, h, 0, Math.PI, 0); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(' + j.c + ',0.8)'; ctx.lineWidth = 1.5;
      for (var k = -2; k <= 2; k++) {
        ctx.beginPath(); ctx.moveTo(k * w * 0.32, 0);
        for (var seg = 1; seg <= 4; seg++) ctx.lineTo(k * w * 0.32 + Math.sin(t * 2 + j.ph + seg + k) * 3, seg * s * 0.35);
        ctx.stroke();
      }
      ctx.restore(); ctx.globalAlpha = 1;
    }

    // Each strand's prompt, on a sign in the sand at its foot.
    function drawSigns() {
      ctx.font = '700 ' + (small ? 10.5 : 12) + 'px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (var i = 0; i < weeds.length; i++) {
        var kp = weeds[i], name = kp.prompt.text, wd = ctx.measureText(name).width + 24, y = H - 15;
        roundRect(kp.x - wd / 2, y - 10, wd, 20, 10);
        ctx.fillStyle = 'rgba(255,255,255,0.92)'; ctx.fill();
        ctx.beginPath(); ctx.arc(kp.x - wd / 2 + 10, y, 3.5, 0, 6.283); ctx.fillStyle = kp.color; ctx.fill();
        ctx.fillStyle = '#0f3b55'; ctx.fillText(name, kp.x + 5, y + 1);
        kp.sign = { x: kp.x - wd / 2, y: y - 10, w: wd, h: 20 };
        labelBoxes.push({ x: kp.sign.x, y: kp.sign.y, w: wd, h: 20, text: name, kind: 'prompt' });
      }
      ctx.textAlign = 'left';
    }

    // The tools float on the waterline and drift slowly sideways, so on a
    // narrow phone each one comes past in turn.
    function floatSpacing() { return small ? 150 : Math.max(170, W / Math.max(1, floats.length)); }
    function drawFloats(t) {
      var gap = floatSpacing(), loopW = Math.max(W + gap, floats.length * gap), drift = t * (small ? 14 : 7);
      ctx.font = '700 ' + (small ? 11 : 12) + 'px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
      ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
      for (var i = 0; i < floats.length; i++) {
        var fl = floats[i], x = ((fl.slot * gap + drift) % loopW) - gap * 0.5 + gap * 0.2;
        var y = waveY(x, t) + Math.sin(t * 1.4 + fl.ph) * 1.5, tilt = Math.sin(t * 1.1 + fl.ph) * 0.07;
        var tw = ctx.measureText(fl.tool.name).width, ow = 30, pillW = tw + 16;
        fl.box = null;
        if (x + ow + pillW < -10 || x > W + 10) continue;
        var area = { x: x - 2, y: y - 24, w: ow + pillW + 6, h: 42 }, hidden = false;
        for (var k = 0; k < keepOut.length; k++) {
          var r = keepOut[k];
          if (area.x < r.x + r.w && area.x + area.w > r.x && area.y < r.y + r.h && area.y + area.h > r.y) hidden = true;
        }
        ctx.globalAlpha = hidden ? 0.12 : 1;
        ctx.save(); ctx.translate(x + ow / 2, y); ctx.rotate(tilt); drawTool(fl.tool.draw, t, fl.ph); ctx.restore();
        roundRect(x + ow + 2, y - 2, pillW, 18, 9);
        ctx.fillStyle = 'rgba(255,255,255,0.95)'; ctx.fill();
        ctx.strokeStyle = 'rgba(14,59,85,0.18)'; ctx.lineWidth = 1; ctx.stroke();
        ctx.fillStyle = '#0f3b55'; ctx.fillText(fl.tool.name, x + ow + 10, y + 7.5);
        ctx.globalAlpha = 1;
        labelBoxes.push({ x: x + ow + 2, y: y - 2, w: pillW, h: 18, text: fl.tool.name, kind: 'tool' });
        if (!hidden) fl.box = area;
      }
    }

    // The objects that float at the surface, about 30 pixels across, drawn
    // with plain shapes around the waterline (0, 0).
    function drawTool(kind, t, ph) {
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      if (kind === 'banana') {
        ctx.fillStyle = '#facc15'; ctx.beginPath();
        ctx.moveTo(-14, -6); ctx.quadraticCurveTo(0, 10, 14, -10); ctx.quadraticCurveTo(2, 2, -14, -6); ctx.fill();
        ctx.strokeStyle = '#ca8a04'; ctx.lineWidth = 1.2; ctx.stroke();
        ctx.fillStyle = '#713f12'; ctx.beginPath(); ctx.arc(14, -10, 1.8, 0, 6.283); ctx.fill(); ctx.beginPath(); ctx.arc(-14, -6, 1.5, 0, 6.283); ctx.fill();
      } else if (kind === 'boat') {
        ctx.strokeStyle = '#78350f'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(2, -6); ctx.lineTo(2, -24); ctx.stroke();
        ctx.strokeStyle = '#334155'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(4, -22); ctx.lineTo(22, -14);
        ctx.quadraticCurveTo(24, 0, 23, 10 + Math.sin(t * 1.8 + ph) * 2); ctx.stroke();
        ctx.fillStyle = '#ef4444'; ctx.beginPath(); ctx.arc(23, 11 + Math.sin(t * 1.8 + ph) * 2, 2.2, 0, 6.283); ctx.fill();
        ctx.fillStyle = '#f8fafc'; ctx.fillRect(-9, -14, 9, 8);
        ctx.fillStyle = '#d97706'; ctx.beginPath(); ctx.moveTo(-16, -6); ctx.lineTo(16, -6); ctx.lineTo(11, 3); ctx.lineTo(-12, 3); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#92400e'; ctx.fillRect(-14, -3, 27, 2);
      } else if (kind === 'clapper') {
        ctx.fillStyle = '#1f2937'; ctx.fillRect(-12, -12, 24, 15);
        ctx.save(); ctx.translate(-12, -12); ctx.rotate(-0.25 - Math.max(0, Math.sin(t * 2 + ph)) * 0.2);
        ctx.fillStyle = '#f8fafc'; ctx.fillRect(0, -6, 24, 6);
        ctx.fillStyle = '#1f2937'; for (var s = 0; s < 4; s++) ctx.fillRect(2 + s * 6, -6, 3, 6);
        ctx.restore();
      } else if (kind === 'buoy') {
        ctx.fillStyle = '#f8fafc'; ctx.beginPath(); ctx.arc(0, -4, 11, 0, 6.283); ctx.fill();
        ctx.fillStyle = '#ef4444';
        for (var q = 0; q < 4; q++) { ctx.beginPath(); ctx.moveTo(0, -4); ctx.arc(0, -4, 11, q * Math.PI / 2, q * Math.PI / 2 + Math.PI / 4); ctx.closePath(); ctx.fill(); }
        ctx.fillStyle = '#d4effa'; ctx.beginPath(); ctx.arc(0, -4, 5, 0, 6.283); ctx.fill();
      } else if (kind === 'lily') {
        ctx.fillStyle = '#22c55e'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.ellipse(0, 0, 14, 5, 0, 0.3, 6.0); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = '#7c3aed'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(3, -2); ctx.lineTo(3, -20); ctx.lineTo(10, -17); ctx.stroke();
        ctx.fillStyle = '#7c3aed'; ctx.beginPath(); ctx.ellipse(0, -2, 3.5, 2.6, -0.4, 0, 6.283); ctx.fill();
      } else if (kind === 'sail') {
        ctx.fillStyle = '#e2e8f0'; ctx.beginPath(); ctx.moveTo(-14, -4); ctx.lineTo(14, -4); ctx.lineTo(9, 3); ctx.lineTo(-9, 3); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.moveTo(1, -6); ctx.lineTo(1, -26); ctx.lineTo(13, -6); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#cbd5e1'; ctx.beginPath(); ctx.moveTo(-1, -6); ctx.lineTo(-1, -20); ctx.lineTo(-10, -6); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 0.8; ctx.stroke();
      } else if (kind === 'mic') {
        ctx.fillStyle = '#14b8a6'; ctx.beginPath(); ctx.ellipse(0, 0, 13, 4.5, 0, 0, 6.283); ctx.fill();
        ctx.strokeStyle = '#475569'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, -2); ctx.lineTo(0, -9); ctx.stroke();
        ctx.fillStyle = '#334155'; roundRect(-4.5, -24, 9, 15, 4.5); ctx.fill();
        ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 1; for (var m = 0; m < 3; m++) { ctx.beginPath(); ctx.moveTo(-4, -21 + m * 3.5); ctx.lineTo(4, -21 + m * 3.5); ctx.stroke(); }
      } else {
        ctx.lineWidth = 6; ctx.strokeStyle = '#fb7185'; ctx.beginPath(); ctx.ellipse(0, -2, 12, 6, 0, 0, 6.283); ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        for (var r2 = 0; r2 < 4; r2++) { ctx.beginPath(); ctx.ellipse(0, -2, 12, 6, 0, r2 * Math.PI / 2, r2 * Math.PI / 2 + 0.5); ctx.stroke(); }
      }
    }

    // Tiny air bubbles: clear, with a thin rim and a point of light.
    function drawDot(d) {
      var g = ctx.createRadialGradient(d.x - d.r * 0.3, d.y - d.r * 0.3, d.r * 0.1, d.x, d.y, d.r);
      g.addColorStop(0, 'rgba(255,255,255,0.05)'); g.addColorStop(0.8, 'rgba(255,255,255,0.12)'); g.addColorStop(1, 'rgba(255,255,255,0.55)');
      ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, 6.283); ctx.fillStyle = g; ctx.fill();
      if (d.r > 2) { ctx.beginPath(); ctx.arc(d.x - d.r * 0.35, d.y - d.r * 0.35, d.r * 0.22, 0, 6.283); ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fill(); }
    }

    // A tinted glass bubble: nearly clear in the middle, its tint gathering at
    // the edge, a bright rim, a curved highlight and a soft deep core behind
    // the words so the white text reads over any water. Ad bubbles are amber
    // and "AI idea" bubbles violet, so neither passes for the other.
    function drawGlass(cx, cy, r, squash, light, z, b) {
      var rim = b.tint[0], core = b.tint[1];
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1 + squash, 1 - squash);
      var body = ctx.createRadialGradient(0, 0, r * 0.15, 0, 0, r);
      body.addColorStop(0, 'rgba(255,255,255,0.04)');
      body.addColorStop(0.7, 'rgba(' + rim + ',0.14)');
      body.addColorStop(0.92, 'rgba(' + rim + ',0.42)');
      body.addColorStop(1, 'rgba(255,255,255,0.7)');
      ctx.beginPath(); ctx.arc(0, 0, r, 0, 6.283); ctx.fillStyle = body; ctx.fill();
      var cg = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.86);
      var deep = 0.52 + z * 0.15;
      cg.addColorStop(0, 'rgba(' + core + ',' + deep.toFixed(2) + ')');
      cg.addColorStop(0.75, 'rgba(' + core + ',' + (deep * 0.85).toFixed(2) + ')');
      cg.addColorStop(1, 'rgba(' + core + ',0)');
      ctx.fillStyle = cg; ctx.beginPath(); ctx.arc(0, 0, r * 0.86, 0, 6.283); ctx.fill();
      if (light > 0.05) { ctx.fillStyle = 'rgba(255,255,255,' + (0.10 * light).toFixed(3) + ')'; ctx.beginPath(); ctx.arc(0, 0, r, 0, 6.283); ctx.fill(); }
      ctx.beginPath(); ctx.arc(0, 0, r, 0, 6.283);
      ctx.lineWidth = 1.2; ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, r * 0.9, 0.4, 2.7);
      ctx.strokeStyle = 'rgba(' + rim + ',0.7)'; ctx.lineWidth = Math.max(1.2, r * 0.06); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, r * 0.82, 3.6, 4.6);
      ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = Math.max(1.2, r * 0.06); ctx.lineCap = 'round'; ctx.stroke();
      ctx.beginPath(); ctx.ellipse(-r * 0.5, -r * 0.52, r * 0.1, r * 0.06, -0.7, 0, 6.283);
      ctx.fillStyle = 'rgba(255,255,255,0.95)'; ctx.fill();
      ctx.restore();
    }

    // A bubble: the glass, its picture, its tag, then its idea in white text
    // inside the circle. Bubbles rise from below the screen, zig-zag gently,
    // wobble, catch sunbeams and pop when they reach the surface.
    function drawBubble(b, t) {
      var x = b.x + Math.sin(t * b.freq + b.phase) * b.sway - b.w / 2;
      var y = b.y;
      var a = Math.max(0, Math.min(1, (H - y) / 80, (y - surf()) / 90));
      x = Math.max(4, Math.min(W - b.w - 4, x));
      b.rx = x; b.ry = y; b.alpha = a;
      if (a <= 0) return;
      ctx.globalAlpha = a;
      var rise = Math.max(0, Math.min(1, 1 - y / H));
      var r = b.r0 * (1 + 0.03 * rise);
      var cx = x + b.w / 2, cy = y + b.h / 2;
      drawGlass(cx, cy, r, Math.sin(t * 3.4 + b.phase) * 0.025, lightAt(cx, cy, t), b.z, b);
      var im = b.icon ? pic(b) : null;
      if (im) ctx.drawImage(im, cx - b.icon / 2, cy + b.top, b.icon, b.icon);
      ctx.textAlign = 'center';
      ctx.font = font(b.kind);
      if (b.tag) {
        var ty = cy + b.top + b.icon + (b.icon ? 4 : 0), tw = b.tag.length * 6 + 12;
        roundRect(cx - tw / 2, ty, tw, b.tagH - 2, (b.tagH - 2) / 2);
        ctx.fillStyle = b.ad ? '#f5b23d' : '#8b6cf0'; ctx.fill();
        ctx.fillStyle = b.ad ? '#3a2200' : '#ffffff'; ctx.fillText(b.tag, cx, ty + (b.tagH - 2) / 2 + 1);
        ctx.font = font(b.kind);
      }
      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = 'rgba(2,24,40,0.85)'; ctx.shadowBlur = 3;
      for (var i = 0; i < b.lines.length; i++) ctx.fillText(b.lines[i], cx, cy + b.lineTop + i * b.lh + b.lh / 2 + 1);
      ctx.shadowBlur = 0; ctx.shadowColor = 'rgba(0,0,0,0)';
      ctx.textAlign = 'left';
      ctx.globalAlpha = 1;
    }

    // A thin thread of tiny bubbles joins an Ad bubble to its AI idea.
    function drawTrail(a, b) {
      if (!a.alpha || !b.alpha || a.rx === undefined) return;
      var x1 = a.rx + a.w / 2, y1 = a.ry + a.h / 2 + a.r0, x2 = b.rx + b.w / 2, y2 = b.ry + b.h / 2 - b.r0;
      ctx.globalAlpha = Math.min(a.alpha, b.alpha) * 0.7;
      for (var s = 1; s <= 2; s++) {
        var f = s / 3; ctx.beginPath(); ctx.arc(x1 + (x2 - x1) * f, y1 + (y2 - y1) * f, 1.6, 0, 6.283);
        ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    function frame(now, dt) {
      var t = now / 1000;
      labelBoxes = [];
      drawWater(t);
      drawFloor(t);
      for (var j = 0; j < jellies.length; j++) drawJelly(jellies[j], t, dt);
      for (var f = 0; f < fish.length; f++) drawFish(fish[f], t, dt);
      for (var i = 0; i < dots.length; i++) {
        var d = dots[i];
        d.y -= d.speed * dt; d.x += Math.sin(t * 2 + d.phase) * 0.25;
        if (d.y < surf()) { dots[i] = makeDot(H + 10); continue; }
        drawDot(d);
      }
      ctx.textBaseline = 'middle';
      for (var k = 0; k < bubbles.length; k++) if (!bubbles[k].dead) bubbles[k].y -= climb(bubbles[k], dt);
      // Bubbles pop at the surface; new ones come up from the deep wherever
      // there is room below the screen.
      // A popped bubble keeps its place in the list (so a bubble under the
      // pointer keeps its place too) until enough have popped to tidy up.
      var dead = 0;
      for (var q = 0; q < bubbles.length; q++) {
        var pb = bubbles[q];
        if (!pb.dead && pb.y < surf() - 2) { pb.dead = true; pb.ad = false; pb.alpha = 0; }
        if (pb.dead) dead++;
      }
      if (dead > 40) bubbles = bubbles.filter(function (b) { return !b.dead; });
      var want = wanted();
      for (var n = 0; n < 6 && live() < want; n++) place(makeUnit(false), H + 10, H + 10 + 160);
      for (var m = 0; m < bubbles.length; m++) {
        if (bubbles[m].dead) continue;
        drawBubble(bubbles[m], t);
        var nb = bubbles[m + 1];
        if (nb && nb.pair && nb.pair === bubbles[m].pair) drawTrail(bubbles[m], nb);
      }
      drawSigns();
      drawFloats(t);
    }

    // How far a bubble rises this frame. A bubble under the pointer holds
    // still so it is easy to tap, and a bubble never rises into the one
    // above it, so ideas never pile on top of each other.
    function climb(b, dt) {
      if (pointer && b.rx !== undefined && pointer.x >= b.rx && pointer.x <= b.rx + b.w && pointer.y >= b.ry && pointer.y <= b.ry + b.h) return 0;
      var step = b.speed * dt, s = span(b);
      for (var i = 0; i < bubbles.length; i++) {
        var o = bubbles[i];
        if (o === b || o.dead || o.y >= b.y) continue;
        var so = span(o);
        if (so[1] < s[0] || so[0] > s[1]) continue;
        var room = b.y - (o.y + o.h) - 10;
        if (room < step) step = Math.max(0, room);
      }
      return step;
    }

    function loop(now) {
      raf = win.requestAnimationFrame(loop);
      if (now - last < 33) return;
      var dt = last ? Math.min((now - last) / 1000, 0.1) : 0;
      last = now;
      frame(now - t0, dt);
    }

    function play() { if (!raf && !reduce) { last = 0; raf = win.requestAnimationFrame(loop); } }
    function pause() { if (raf) { win.cancelAnimationFrame(raf); raf = 0; } }

    // What is under a point: a bubble first (it is in front), then a tool
    // at the surface, then a strand of seaweed or its sign.
    function hit(cx, cy) {
      for (var i = bubbles.length - 1; i >= 0; i--) {
        var b = bubbles[i];
        if (!b.dead && b.alpha > 0.3 && (b.ad || (b.idea && b.idea.task)) && cx >= b.rx && cx <= b.rx + b.w && cy >= b.ry && cy <= b.ry + b.h) return i;
      }
      return -1;
    }
    function inBox(r, x, y) { return r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h; }
    function hitFloat(x, y) {
      for (var i = 0; i < floats.length; i++) if (inBox(floats[i].box, x, y)) return floats[i].tool;
      return null;
    }
    function hitWeed(x, y, signOnly) {
      for (var i = 0; i < weeds.length; i++) {
        var kp = weeds[i];
        if (inBox(kp.sign, x, y)) return kp.prompt;
        if (!signOnly && Math.abs(x - kp.x) <= 22 && y >= H - 6 - kp.h && y <= H) return kp.prompt;
      }
      return null;
    }
    function open(target) {
      return !(target && target.closest && target.closest('.glass, a, button, input, textarea, select, label, .ad-section, .site-footer'));
    }
    function started(ok) {
      if (!ok) return;
      if (win.scrollTo) win.scrollTo(0, 0);
      if (reduce) frame(0, 0);
    }
    var doc = win.document;
    if (doc) {
      doc.addEventListener('click', function (e) {
        if (!open(e.target)) return;
        var app = win.PromptBuilderApp;
        // Tool names and seaweed signs are drawn in front of the bubbles, so
        // they take the tap first.
        var tl = hitFloat(e.clientX, e.clientY);
        if (tl) { if (app && app.startTool) started(app.startTool(tl.task, tl.tool)); return; }
        var sg = hitWeed(e.clientX, e.clientY, true);
        if (sg) { if (app && app.startIdea) started(app.startIdea(sg.task, null)); return; }
        var i = hit(e.clientX, e.clientY);
        if (i >= 0) {
          // An Ad bubble opens the page's sponsored link in a new tab, only on a tap.
          if (bubbles[i].ad) {
            if (win.open) win.open(adUrl, '_blank', 'noopener');
            return;
          }
          var idea = bubbles[i].idea;
          if (!app || !app.startIdea) return;
          // The tapped bubble pops: it leaves the water at once.
          bubbles[i].y = -bubbles[i].h - 20;
          started(app.startIdea(idea.task, idea.opt, idea.text));
          return;
        }
        var p = hitWeed(e.clientX, e.clientY, false);
        if (p && app && app.startIdea) started(app.startIdea(p.task, null));
      });
      doc.addEventListener('mousemove', function (e) {
        var free = open(e.target);
        pointer = free ? { x: e.clientX, y: e.clientY } : null;
        var on = free && (hit(e.clientX, e.clientY) >= 0 || !!hitFloat(e.clientX, e.clientY) || !!hitWeed(e.clientX, e.clientY));
        doc.documentElement.style.cursor = on ? 'pointer' : '';
      });
      doc.addEventListener('mouseleave', function () { pointer = null; });
    }

    size(); populate();
    t0 = (win.performance && win.performance.now()) || 0;
    frame(0, 0);
    if (!reduce) play();
    win.addEventListener('resize', function () {
      var oldW = W, oldH = H;
      size();
      // Phones resize the height as the address bar moves; keep the bubbles then.
      if (Math.abs(W - oldW) > 40 || H > oldH * 1.4) populate();
      if (reduce) frame(0, 0);
    });
    if (win.document) win.document.addEventListener('visibilitychange', function () { if (win.document.hidden) pause(); else play(); });
    return {
      pause: pause, play: play, hit: hit, hitFloat: hitFloat, hitWeed: hitWeed, frame: frame,
      count: live,
      labels: function () { return labelBoxes.slice(); },
      floats: function () { return floats.filter(function (f) { return f.box; }).map(function (f) { return { x: f.box.x, y: f.box.y, w: f.box.w, h: f.box.h, name: f.tool.name, task: f.tool.task, tool: f.tool.tool }; }); },
      weeds: function () { return weeds.map(function (k) { return { x: k.x, h: k.h, text: k.prompt.text, task: k.prompt.task, sign: k.sign }; }); },
      rects: function () { return bubbles.map(function (b) { return { x: b.rx, y: b.ry, w: b.w, h: b.h, a: b.alpha, ad: b.ad, kind: b.kind, aiIdea: !!b.aiIdea, tint: b.tint && b.tint[0] }; }); }
    };
  }

  return { starters: starters, shorten: shorten, start: start, icons: ICONS };
});
