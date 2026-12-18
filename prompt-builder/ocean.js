/*
 * SchafferAI Prompt Builder: live ocean background (v3.8).
 *
 * A bright underwater scene drawn on one canvas: light rays from the surface,
 * a rippling surface band, tiny air bubbles, kelp and a sandy floor.
 *
 * The visual language:
 *   - Each strand of kelp is one kind of prompt (Write, Learn & plan, Build,
 *     Create), named on the sand at its foot. Its ideas bud from it.
 *   - A big glass bubble is a big idea (a task, such as "Plan a trip"). A short
 *     trail of smaller bubbles follows it with specific ideas within it (its
 *     topic choices). Tapping any of them starts the builder from that idea.
 *   - The bubbles are clear ocean glass with a soft deep-water core behind the
 *     words, so the white text reads over any water.
 *   - Up to 5 amber "Ad" bubbles (2 on phones) open the page's own sponsored
 *     link in a new tab, only on a tap. Each is trailed by a violet "AI idea"
 *     bubble of the site's own, such as "Ask AI if an offer is worth it",
 *     which starts a prompt and never opens the ad.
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
    }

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

    // Kinds of prompt, one for each strand of kelp on the sea floor. Each
    // strand grows ideas of its kind: a big bubble for the big idea (the task
    // itself), then a short trail of smaller bubbles for specific ideas within
    // it (the task's topic choices). The strand's name sits on the sand.
    var KINDS = [
      { name: 'Write', tasks: ['email', 'social', 'resume', 'edit'], leaf: '#2f8f5b' },
      { name: 'Learn & plan', tasks: ['explain', 'summarize', 'plan', 'trip', 'meals', 'decide'], leaf: '#1f8a8a' },
      { name: 'Build', tasks: ['website', 'code', 'business', 'ideas'], leaf: '#6b8f2f' },
      { name: 'Create', tasks: ['image', 'video', 'music', 'photoedit', 'voice'], leaf: '#c2577a' }
    ];
    var byTask = {};
    texts.forEach(function (s) { if (s.task) (byTask[s.task] = byTask[s.task] || []).push(s); });
    KINDS.forEach(function (k) { k.tasks = k.tasks.filter(function (id) { return byTask[id]; }); k.next = Math.floor(Math.random() * 6); });
    var kinds = KINDS.filter(function (k) { return k.tasks.length; });
    if (!kinds.length) kinds = [{ name: 'Ideas', tasks: [], leaf: '#2f8f5b', next: 0 }];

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

    // The strands stand in evenly spaced lanes, far enough apart that the
    // bubbles of two lanes never touch, even at their widest sway.
    function makeLanes() {
      var gapX = small ? 125 : 165, n = Math.max(2, Math.floor(W / gapX)), out = [];
      var start = (W - (n - 1) * gapX) / 2;
      for (var i = 0; i < n; i++) {
        out.push({ x: start + i * gapX, kind: kinds[i % kinds.length], h: H * (0.12 + Math.random() * 0.12), w: 5 + Math.random() * 3, ph: Math.random() * 6.28, label: null });
      }
      return out;
    }

    function pickTask(kind) {
      if (!kind.tasks.length) return null;
      var id = kind.tasks[kind.next++ % kind.tasks.length];
      return id;
    }

    // One family: a big bubble and its trail, or an Ad bubble and its "AI
    // idea" bubble. They rise together at one speed, one under the other.
    function makeFamily(lane, li, y, forceAd) {
      var fam = [], ad = !!adUrl && adsNow() < maxAds() && (forceAd || Math.random() < 0.16);
      var speed = (small ? 12 : 14) + Math.random() * 7, z = Math.random() * 0.5;
      var sway = small ? 2 + Math.random() * 3 : 3 + Math.random() * 4, phase = Math.random() * 6.28, freq = 0.35 + Math.random() * 0.3;
      if (ad) {
        var s = shape('ad', ['Sponsored'], 'Ad', small ? 16 : 20);
        s.ad = true; s.idea = null; fam.push(s);
        var tip = AD_IDEAS[nextAdIdea++ % AD_IDEAS.length];
        ctx.font = font('small');
        var c = shape('small', wrap(tip.text, small ? 60 : 68, 3), 'AI idea', 0);
        c.ad = false; c.aiIdea = true; c.idea = { task: tip.task, opt: null, text: tip.answer }; fam.push(c);
      } else {
        var id = pickTask(lane.kind), list = id ? byTask[id] : texts;
        var lead = null, rest = [];
        list.forEach(function (it) { if (it.opt === null) lead = it; else rest.push(it); });
        if (!lead) lead = list[0];
        ctx.font = font('big');
        var b = shape('big', wrap(lead.text, small ? 66 : 78, 3), null, small ? 16 : 20);
        b.ad = false; b.idea = lead; fam.push(b);
        for (var i = rest.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = rest[i]; rest[i] = rest[j]; rest[j] = t; }
        var nSmall = small ? 2 : 3;
        rest.slice(0, nSmall).forEach(function (it) {
          var label = it.text.indexOf(': ') > 0 ? it.text.slice(it.text.indexOf(': ') + 2) : it.text;
          label = label.charAt(0).toUpperCase() + label.slice(1);
          ctx.font = font('small');
          var sb = shape('small', wrap(shorten(label, 30), small ? 58 : 66, 3), null, 0);
          sb.ad = false; sb.idea = it; fam.push(sb);
        });
        // The big idea always reads as the biggest bubble of its family.
        var most = 0;
        for (var f = 1; f < fam.length; f++) most = Math.max(most, fam[f].r0);
        if (b.r0 < most * 1.12) { b.r0 = most * 1.12; b.rMax = b.r0 * 1.03; b.w = b.h = b.rMax * 2; }
      }
      // Stack the family from the top down, each one a little smaller than
      // the one before and nudged left or right, like a trail of bubbles.
      var cy = y;
      fam.forEach(function (m, k) {
        m.lane = li; m.x = lane.x + (k === 0 ? 0 : (k % 2 ? 1 : -1) * Math.min(10, 4 + k * 2));
        m.y = cy; m.z = z; m.speed = speed; m.sway = sway * (1 - k * 0.15); m.phase = phase - k * 0.6; m.freq = freq;
        m.born = y;
        cy += m.h + (k === 0 ? 8 : 6);
      });
      return fam;
    }

    // How low the lowest bubble of a lane reaches.
    function laneBottom(li) {
      var low = -Infinity;
      for (var i = 0; i < bubbles.length; i++) if (bubbles[i].lane === li) low = Math.max(low, bubbles[i].y + bubbles[i].h);
      return low;
    }

    function makeDot(y) {
      var r = 1 + Math.pow(Math.random(), 2) * 3.5;
      return { x: Math.random() * W, y: y, r: r, speed: 18 + r * 12 + Math.random() * 20, phase: Math.random() * 6.28 };
    }

    function populate() {
      var nd = small ? 24 : 44, ads = maxAds();
      bubbles = []; dots = []; kelp = makeLanes();
      var fams = 0;
      kelp.forEach(function (lane, li) {
        var y = 20 + Math.random() * 90;
        while (y < H + 10) {
          // Spread the first Ad bubbles through the water instead of in a clump.
          var forceAd = ads > 0 && fams % 4 === 2;
          fams++;
          var fam = makeFamily(lane, li, y, forceAd);
          bubbles = bubbles.concat(fam);
          var last = fam[fam.length - 1];
          y = last.y + last.h + 30 + Math.random() * 50;
        }
      });
      for (var k = 0; k < nd; k++) dots.push(makeDot(Math.random() * H));
    }

    // The left and right edges a bubble can sway to, as drawn on screen.
    function reach(x, w, sway) {
      var lo = Math.max(4, Math.min(W - w - 4, x - w / 2 - sway));
      var hi = Math.max(4, Math.min(W - w - 4, x - w / 2 + sway)) + w;
      return [lo - 6, hi + 6];
    }
    function roundRect(x, y, w, h, r) {
      ctx.beginPath();
      ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.arc(x + w - r, y + r, r, -Math.PI / 2, 0);
      ctx.lineTo(x + w, y + h - r); ctx.arc(x + w - r, y + h - r, r, 0, Math.PI / 2);
      ctx.lineTo(x + r, y + h); ctx.arc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
      ctx.lineTo(x, y + r); ctx.arc(x + r, y + r, r, Math.PI, Math.PI * 1.5);
      ctx.closePath();
    }

    // Mixes two #rrggbb colours; t = 0 gives a, t = 1 gives b.
    function mix(a, b, t) {
      var pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16), out = '#';
      for (var s = 16; s >= 0; s -= 8) {
        var c = Math.round(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t);
        out += (c < 16 ? '0' : '') + c.toString(16);
      }
      return out;
    }

    // Sunlit water: bright near the surface, deeper blue below, with soft
    // slanting rays, drifting caustic light near the top and a sandy floor.
    var caustics = [];
    for (var ci = 0; ci < 9; ci++) caustics.push({ x: Math.random(), y: Math.random() * 0.35, r: 0.08 + Math.random() * 0.1, sp: 0.03 + Math.random() * 0.05, ph: Math.random() * 6.28 });
    function ray(i, t) {
      return { cx: W * (0.12 + i * 0.26) + Math.sin(t * 0.12 + i * 1.7) * W * 0.03, spread: W * 0.05 + i * 6 };
    }
    // How much sunbeam light reaches a point, 0 to 1, so bubbles brighten as
    // they pass through a ray.
    function lightAt(x, y, t) {
      var depth = y / (H * 0.8);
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
    function drawWater(t) {
      var g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#cdeef8'); g.addColorStop(0.28, '#8fd0e8'); g.addColorStop(0.68, '#3f94c2'); g.addColorStop(1, '#1d5f88');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (var i = 0; i < 4; i++) {
        var rr = ray(i, t), cx = rr.cx, spread = rr.spread;
        var rg = ctx.createLinearGradient(0, 0, 0, H * 0.8);
        rg.addColorStop(0, 'rgba(255,255,255,0.14)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = rg;
        ctx.beginPath(); ctx.moveTo(cx - spread * 0.4, 0); ctx.lineTo(cx + spread * 0.4, 0);
        ctx.lineTo(cx + spread * 2.2 + W * 0.07, H * 0.8); ctx.lineTo(cx + spread * 0.6 + W * 0.07, H * 0.8); ctx.closePath(); ctx.fill();
      }
      var m = Math.min(W, H);
      for (var c = 0; c < caustics.length; c++) {
        var k = caustics[c];
        var kx = ((k.x + Math.sin(t * k.sp + k.ph) * 0.06) % 1) * W, ky = (k.y + Math.cos(t * k.sp * 1.3 + k.ph) * 0.03) * H;
        var kr = k.r * m * (0.85 + 0.15 * Math.sin(t * 0.7 + k.ph));
        var cg = ctx.createRadialGradient(kx, ky, 0, kx, ky, kr);
        cg.addColorStop(0, 'rgba(255,255,255,0.10)'); cg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = cg; ctx.beginPath(); ctx.ellipse(kx, ky, kr * 1.6, kr, 0, 0, 6.283); ctx.fill();
      }
      ctx.restore();
      // The bright, rippling underside of the surface.
      var sg = ctx.createLinearGradient(0, 0, 0, 70);
      sg.addColorStop(0, 'rgba(255,255,255,0.5)'); sg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = sg; ctx.beginPath(); ctx.moveTo(0, 0);
      for (var sx = 0; sx <= W; sx += 40) ctx.lineTo(sx, 18 + Math.sin(sx * 0.02 + t * 0.9) * 6);
      ctx.lineTo(W, 70); ctx.lineTo(0, 70); ctx.closePath(); ctx.fill();
      // Kelp: one strand for each kind of prompt, with leaves that sway in the
      // current. Its ideas bud from its tip, and its name sits on the sand.
      for (var q = 0; q < kelp.length; q++) {
        var kp = kelp[q], base = H - 6, bend = Math.sin(t * 0.5 + kp.ph) * kp.h * 0.12;
        var leaf = (kp.kind && kp.kind.leaf) || '#2f8f5b';
        ctx.globalAlpha = 0.75;
        ctx.beginPath(); ctx.moveTo(kp.x, base);
        ctx.quadraticCurveTo(kp.x - bend, base - kp.h * 0.55, kp.x + bend * 1.4, base - kp.h);
        ctx.strokeStyle = leaf; ctx.lineWidth = kp.w; ctx.lineCap = 'round'; ctx.stroke();
        for (var lf = 1; lf <= 4; lf++) {
          var f = lf / 5, lx = kp.x + (bend * 1.4) * f * f - bend * 2 * f * (1 - f), ly = base - kp.h * f;
          var side = lf % 2 ? 1 : -1, sw = Math.sin(t * 0.8 + kp.ph + lf) * 0.25;
          ctx.beginPath(); ctx.ellipse(lx + side * kp.h * 0.07, ly, kp.h * 0.08, kp.w * 0.9, side * (0.6 + sw), 0, 6.283);
          ctx.fillStyle = leaf; ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      // The sandy floor in front of it.
      var fy = H * 0.94, fg = ctx.createLinearGradient(0, fy - 20, 0, H);
      fg.addColorStop(0, '#5f9aa6'); fg.addColorStop(1, '#8e9f86');
      ctx.fillStyle = fg; ctx.beginPath(); ctx.moveTo(0, H);
      for (var fx = 0; fx <= W; fx += 30) ctx.lineTo(fx, fy + Math.sin(fx * 0.011) * 10 + Math.sin(fx * 0.004 + 1) * 14);
      ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
    }

    // The name of each kelp strand's kind, on a small sign on the sand.
    function drawLabels() {
      ctx.font = '700 ' + (small ? 10 : 11) + 'px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      labelBoxes = [];
      for (var i = 0; i < kelp.length; i++) {
        var kp = kelp[i]; if (!kp.kind) continue;
        var name = kp.kind.name, wd = ctx.measureText(name).width + 14, y = H - 14;
        roundRect(kp.x - wd / 2, y - 9, wd, 18, 9);
        ctx.fillStyle = 'rgba(255,255,255,0.78)'; ctx.fill();
        ctx.fillStyle = '#0f3b55'; ctx.fillText(name, kp.x, y + 1);
        labelBoxes.push({ x: kp.x - wd / 2, y: y - 9, w: wd, h: 18, text: name });
      }
      ctx.textAlign = 'left';
    }

    // Tiny air bubbles: clear, with a thin rim and a point of light.
    function drawDot(d) {
      var g = ctx.createRadialGradient(d.x - d.r * 0.3, d.y - d.r * 0.3, d.r * 0.1, d.x, d.y, d.r);
      g.addColorStop(0, 'rgba(255,255,255,0.05)'); g.addColorStop(0.8, 'rgba(255,255,255,0.12)'); g.addColorStop(1, 'rgba(255,255,255,0.55)');
      ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, 6.283); ctx.fillStyle = g; ctx.fill();
      if (d.r > 2) { ctx.beginPath(); ctx.arc(d.x - d.r * 0.35, d.y - d.r * 0.35, d.r * 0.22, 0, 6.283); ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fill(); }
    }

    // A glass bubble in the sea: clear in the middle with the water showing
    // through, a bright rim, a sea-green tint at the edge, a curved highlight
    // at the top left and light gathered at the bottom, as real bubbles do.
    // Behind the words sits a soft deep-water core, so the white text reads
    // clearly over any water. Ad bubbles have a warm amber rim and core so they
    // never pass for an idea; "AI idea" bubbles have a violet rim.
    function drawGlass(cx, cy, r, squash, light, z, b) {
      var rim = b.ad ? '255,196,92' : b.aiIdea ? '196,170,255' : '190,240,255';
      var core = b.ad ? '92,52,6' : b.aiIdea ? '44,30,96' : '6,46,74';
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1 + squash, 1 - squash);
      // The body: nearly clear in the middle, tinted toward the edge.
      var body = ctx.createRadialGradient(0, 0, r * 0.15, 0, 0, r);
      body.addColorStop(0, 'rgba(255,255,255,0.04)');
      body.addColorStop(0.7, 'rgba(' + rim + ',0.10)');
      body.addColorStop(0.92, 'rgba(' + rim + ',0.32)');
      body.addColorStop(1, 'rgba(255,255,255,0.65)');
      ctx.beginPath(); ctx.arc(0, 0, r, 0, 6.283); ctx.fillStyle = body; ctx.fill();
      // The soft dark core that keeps the words readable.
      var cg = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.86);
      var deep = 0.5 + z * 0.15;
      cg.addColorStop(0, 'rgba(' + core + ',' + deep.toFixed(2) + ')');
      cg.addColorStop(0.75, 'rgba(' + core + ',' + (deep * 0.85).toFixed(2) + ')');
      cg.addColorStop(1, 'rgba(' + core + ',0)');
      ctx.fillStyle = cg; ctx.beginPath(); ctx.arc(0, 0, r * 0.86, 0, 6.283); ctx.fill();
      if (light > 0.05) { ctx.fillStyle = 'rgba(255,255,255,' + (0.10 * light).toFixed(3) + ')'; ctx.beginPath(); ctx.arc(0, 0, r, 0, 6.283); ctx.fill(); }
      // The rim and the light on it.
      ctx.beginPath(); ctx.arc(0, 0, r, 0, 6.283);
      ctx.lineWidth = 1.2; ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, r * 0.9, 0.4, 2.7);
      ctx.strokeStyle = 'rgba(' + rim + ',0.55)'; ctx.lineWidth = Math.max(1, r * 0.05); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, r * 0.82, 3.6, 4.6);
      ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = Math.max(1.2, r * 0.06); ctx.lineCap = 'round'; ctx.stroke();
      ctx.beginPath(); ctx.ellipse(-r * 0.5, -r * 0.52, r * 0.1, r * 0.06, -0.7, 0, 6.283);
      ctx.fillStyle = 'rgba(255,255,255,0.95)'; ctx.fill();
      ctx.restore();
    }

    // A bubble: the glass, its picture, its tag, then its idea in white text
    // inside the circle. Bubbles bud small from their kelp and grow as they
    // rise, zig-zag gently, wobble and catch sunbeams.
    function drawBubble(b, t) {
      var x = b.x + Math.sin(t * b.freq + b.phase) * b.sway - b.w / 2;
      var y = b.y;
      var a = Math.max(0, Math.min(1, (H - y) / 80, (y - 20) / 120));
      x = Math.max(4, Math.min(W - b.w - 4, x));
      b.rx = x; b.ry = y; b.alpha = a;
      if (a <= 0) return;
      ctx.globalAlpha = a;
      var rise = Math.max(0, Math.min(1, 1 - y / H));
      var bud = Math.max(0.55, Math.min(1, 0.55 + (H - y) / (H * 0.5)));
      var r = b.r0 * (1 + 0.03 * rise) * bud;
      var cx = x + b.w / 2, cy = y + b.h / 2;
      drawGlass(cx, cy, r, Math.sin(t * 3.4 + b.phase) * 0.025, lightAt(cx, cy, t), b.z, b);
      // The words fade in once the bubble has grown to its full size.
      ctx.globalAlpha = a * Math.max(0, Math.min(1, (bud - 0.8) / 0.2));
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

    // A thin thread of tiny bubbles joins each idea to the one it trails.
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
      drawWater(t);
      for (var i = 0; i < dots.length; i++) {
        var d = dots[i];
        d.y -= d.speed * dt; d.x += Math.sin(t * 2 + d.phase) * 0.25;
        if (d.y < -10) { dots[i] = makeDot(H + 10); continue; }
        drawDot(d);
      }
      ctx.textBaseline = 'middle';
      for (var k = 0; k < bubbles.length; k++) bubbles[k].y -= climb(bubbles[k], dt);
      // Bubbles that have left the surface are gone; each lane then grows a
      // new family from its kelp once there is room at the bottom.
      bubbles = bubbles.filter(function (b) { return b.y >= -b.h - 10; });
      for (var li = 0; li < kelp.length; li++) {
        var low = laneBottom(li);
        if (low < H - 10) bubbles = bubbles.concat(makeFamily(kelp[li], li, Math.max(H + 10, low + 30 + Math.random() * 40), false));
      }
      for (var m = 0; m < bubbles.length; m++) {
        drawBubble(bubbles[m], t);
        var nb = bubbles[m + 1];
        if (nb && nb.lane === bubbles[m].lane && nb.born === bubbles[m].born) drawTrail(bubbles[m], nb);
      }
      drawLabels();
    }

    // How far a bubble rises this frame. A bubble under the pointer holds
    // still so it is easy to tap, and a bubble never rises into the one
    // above it, so ideas never pile on top of each other.
    function span(b) { return reach(b.x, b.w, b.sway); }
    function climb(b, dt) {
      if (pointer && b.rx !== undefined && pointer.x >= b.rx && pointer.x <= b.rx + b.w && pointer.y >= b.ry && pointer.y <= b.ry + b.h) return 0;
      var step = b.speed * dt, s = span(b);
      for (var i = 0; i < bubbles.length; i++) {
        var o = bubbles[i];
        if (o === b || o.y >= b.y) continue;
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

    // Tapping a bubble starts the builder from its idea. The canvas sits
    // behind the page, so taps are read from the document and only count
    // where no card, link or button is on top.
    function hit(cx, cy) {
      for (var i = bubbles.length - 1; i >= 0; i--) {
        var b = bubbles[i];
        if (b.alpha > 0.3 && (b.ad || (b.idea && b.idea.task)) && cx >= b.rx && cx <= b.rx + b.w && cy >= b.ry && cy <= b.ry + b.h) return i;
      }
      return -1;
    }
    function open(target) {
      return !(target && target.closest && target.closest('.glass, a, button, input, textarea, select, label, .ad-section, .site-footer'));
    }
    var doc = win.document;
    if (doc) {
      doc.addEventListener('click', function (e) {
        if (!open(e.target)) return;
        var i = hit(e.clientX, e.clientY);
        if (i < 0) return;
        // An Ad bubble opens the page's sponsored link in a new tab, only on a tap.
        if (bubbles[i].ad) {
          if (win.open) win.open(adUrl, '_blank', 'noopener');
          return;
        }
        var idea = bubbles[i].idea;
        var app = win.PromptBuilderApp;
        if (!app || !app.startIdea) return;
        // The tapped bubble pops: it leaves the water at once.
        bubbles[i].y = -bubbles[i].h - 20;
        if (app.startIdea(idea.task, idea.opt, idea.text)) {
          if (win.scrollTo) win.scrollTo(0, 0);
          if (reduce) frame(0, 0);
        }
      });
      doc.addEventListener('mousemove', function (e) {
        var free = open(e.target);
        pointer = free ? { x: e.clientX, y: e.clientY } : null;
        var on = free && hit(e.clientX, e.clientY) >= 0;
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
    return { pause: pause, play: play, hit: hit, frame: frame, count: function () { return bubbles.length; }, labels: function () { return labelBoxes.slice(); }, rects: function () { return bubbles.map(function (b) { return { x: b.rx, y: b.ry, w: b.w, h: b.h, a: b.alpha, ad: b.ad, kind: b.kind, aiIdea: !!b.aiIdea, lane: b.lane }; }); } };
  }

  return { starters: starters, shorten: shorten, start: start, icons: ICONS };
});
