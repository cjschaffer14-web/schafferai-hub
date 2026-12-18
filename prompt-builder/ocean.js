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

  // The bubbles carry general ideas, one or two words or a task's name,
  // each with a big picture inside. The creatures carry the specific ones.
  var THEMES = [
    { text: 'Money', task: 'decide', icon: 'money', answer: 'how to spend or save money: [amount and purpose]' },
    { text: 'Health', task: 'plan', icon: 'health', answer: 'get fit or healthier' },
    { text: 'Work', task: 'decide', icon: 'work', answer: 'how to fix a problem at work: [the problem]' },
    { text: 'Career', task: 'decide', icon: 'work', answer: 'what to do next in my career: [where I am now and what I want]' },
    { text: 'Love', task: 'ideas', icon: 'love', answer: 'a romantic surprise for [who]' },
    { text: 'Home', task: 'ideas', icon: 'home', answer: 'ways to make my home nicer on a budget: [the room]' },
    { text: 'Family', task: 'ideas', icon: 'family', answer: 'things to do with my family this weekend' },
    { text: 'Learning', task: 'plan', icon: 'learn', answer: 'learn a new skill: [which skill]' },
    { text: 'Fun', task: 'ideas', icon: 'fun', answer: 'things to do this weekend' },
    { text: 'Friends', task: 'email', icon: 'friends', answer: 'a message to a friend I have not talked to in a while: [who]' },
    { text: 'School', task: 'other', icon: 'school', answer: 'make a study guide for [subject]' },
    { text: 'Side hustle', task: 'business', icon: 'money', answer: 'a side hustle alongside my job' },
    { text: 'Travel', task: 'trip', icon: 'trip' },
    { text: 'Food', task: 'meals', icon: 'meals' },
    { text: 'Art', task: 'image', icon: 'image' },
    { text: 'Music', task: 'music', icon: 'music' },
    { text: 'Video', task: 'video', icon: 'video' },
    { text: 'Coding', task: 'code', icon: 'code' },
    { text: 'Writing', task: 'edit', icon: 'edit' },
    { text: 'Big decisions', task: 'decide', icon: 'decide' }
  ];
  function generalIdeas(lib) {
    var out = [], known = {};
    if (lib && lib.tasks) lib.tasks.forEach(function (t) {
      known[t.id] = 1;
      if (!t.custom && t.id !== 'other') out.push({ text: t.title.split(' ').length <= 5 ? t.title : (t.short || t.title), task: t.id, opt: null, icon: t.id });
    });
    THEMES.forEach(function (th) { if (known[th.task]) out.push({ text: th.text, task: th.task, opt: null, icon: th.icon, answer: th.answer }); });
    var seen = {};
    out = out.filter(function (i) { var k = i.text.toLowerCase(); if (seen[k]) return false; seen[k] = 1; return true; });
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
    money: '<circle cx="12" cy="12" r="9" fill="#facc15"/><circle cx="12" cy="12" r="6.5" fill="none" stroke="#ca8a04" stroke-width="1.2"/><path d="M14.5 9.2c-.6-.8-1.5-1.2-2.5-1.2-1.4 0-2.4.7-2.4 1.8 0 2.6 5 1.4 5 4 0 1.1-1.1 1.9-2.6 1.9-1.1 0-2.1-.5-2.7-1.3M12 6.5v11" fill="none" stroke="#854d0e" stroke-width="1.4"/>',
    health: '<path d="M12 20s-8-4.8-8-10.2A4.3 4.3 0 0 1 12 7a4.3 4.3 0 0 1 8 2.8C20 15.2 12 20 12 20z" fill="#ef4444"/><path d="M5 12h3.5l1.5-3 2.5 6 1.5-3H19" fill="none" stroke="#fff" stroke-width="1.5"/>',
    work: '<rect x="3" y="8" width="18" height="12" rx="2" fill="#92400e"/><path d="M9 8V6a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" fill="none" stroke="#78350f" stroke-width="1.6"/><rect x="3" y="12" width="18" height="2" fill="#b45309"/><rect x="11" y="11.5" width="2" height="3" fill="#fde68a"/>',
    love: '<path d="M10 18s-6.5-3.8-6.5-8.3A3.5 3.5 0 0 1 10 7.5a3.5 3.5 0 0 1 6.5 2.2C16.5 14.2 10 18 10 18z" fill="#f43f5e"/><path d="M16 13s-3.5-2-3.5-4.5A2 2 0 0 1 16 7.3a2 2 0 0 1 3.5 1.2C19.5 11 16 13 16 13z" fill="#fb7185"/>',
    home: '<path d="M3 11l9-7 9 7" fill="none" stroke="#7c2d12" stroke-width="1.8"/><rect x="5.5" y="10" width="13" height="10" fill="#fdba74"/><rect x="10" y="14" width="4" height="6" fill="#7c2d12"/><rect x="6.8" y="12" width="2.6" height="2.6" fill="#38bdf8"/><rect x="14.6" y="12" width="2.6" height="2.6" fill="#38bdf8"/>',
    family: '<circle cx="7" cy="7" r="2.6" fill="#f59e0b"/><circle cx="17" cy="7" r="2.6" fill="#a16207"/><circle cx="12" cy="11" r="2" fill="#fb923c"/><path d="M3 20c0-4 2-7 4-7s4 3 4 7z" fill="#2563eb"/><path d="M13 20c0-4 2-7 4-7s4 3 4 7z" fill="#16a34a"/><path d="M9.5 20c0-3 1-5 2.5-5s2.5 2 2.5 5z" fill="#ec4899"/>',
    learn: '<path d="M2 9l10-5 10 5-10 5z" fill="#1e3a8a"/><path d="M6 11v5c0 1.5 3 3 6 3s6-1.5 6-3v-5l-6 3z" fill="#3b82f6"/><path d="M20 9.5v6" stroke="#facc15" stroke-width="1.4"/><circle cx="20" cy="16" r="1.2" fill="#facc15"/>',
    fun: '<ellipse cx="9" cy="8" rx="4.5" ry="5.5" fill="#f43f5e"/><ellipse cx="15.5" cy="9.5" rx="4" ry="5" fill="#a855f7"/><path d="M9 13.5c0 3 3 4 3 7M15.5 14.5c0 3-3 3-3.5 6" fill="none" stroke="#64748b" stroke-width="1"/><circle cx="7.5" cy="6.5" r="1" fill="#fff"/>',
    friends: '<path d="M3 5h11a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H8l-3 2.5V13H3a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z" fill="#22c55e"/><path d="M10 10h10a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-1v2.5L16 18h-6a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1z" fill="#3b82f6"/>',
    school: '<path d="M4 19l1.5-5L15 4.5l3.5 3.5L9 17.5z" fill="#facc15"/><path d="M15 4.5l1.5-1.5 3.5 3.5L18.5 8z" fill="#f472b6"/><path d="M4 19l1.5-5 3.5 3.5z" fill="#fde68a"/><path d="M4 19l.6-2 1.4 1.4z" fill="#334155"/>',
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
    var texts = generalIdeas(lib);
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
      var im = pics[b.ad ? 'ad' : (b.idea && (b.idea.icon || b.idea.task)) || 'other'];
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


    // Sea creatures tow small banners, each with one specific, popular
    // prompt. The creature suits its prompt: the whale carries the big money
    // questions, the shark the bold ones, the penguin (a bird in a tuxedo)
    // the formal paperwork, the octopus anything with eight things going on,
    // the crab a complaint, the pufferfish whatever makes you nervous, the
    // turtle slow and steady goals, the seahorse romance, the anglerfish
    // shines a light on hard topics, the dolphin coaches, the ray glides off
    // on trips. Tapping a creature or its banner starts that prompt; the
    // creature then darts off and another swims in with a new one.
    var CRITTER_PROMPTS = [
      { say: 'Explain Bitcoin and its risks', kind: 'whale', task: 'explain', text: 'how Bitcoin works and its risks, before I decide whether to buy any' },
      { say: 'Should I rent or buy a home?', kind: 'whale', task: 'decide', text: 'whether to rent or buy a home: [city, budget and how long I plan to stay]' },
      { say: 'Help me retire early', kind: 'whale', task: 'plan', text: 'retire early: [age now, savings and the age I want to stop working]' },
      { say: 'Write my Tinder bio', kind: 'shark', task: 'other', text: 'write a short, funny dating profile bio for Tinder: [three things about me]' },
      { say: 'Negotiate my salary', kind: 'shark', task: 'decide', text: 'how to negotiate a higher salary: [the offer and what I want]' },
      { say: 'Pitch my idea to investors', kind: 'shark', task: 'business', text: 'an app or software product: [the idea], pitched to investors in two minutes' },
      { say: 'Help me get my taxes done', kind: 'penguin', task: 'plan', text: 'get my taxes done before the deadline: [my kinds of income and anything new this year]' },
      { say: 'Write a wedding toast', kind: 'penguin', task: 'other', text: 'write a 2-minute wedding toast for [who], with one funny story: [the story]' },
      { say: 'Organize my week in Google Calendar', kind: 'octopus', task: 'plan', text: 'organize my week in Google Calendar: [work hours, errands, workouts and family time]' },
      { say: 'Turn my to-do list into a plan', kind: 'octopus', task: 'plan', text: 'turn my to-do list into a plan for this week: [the list]' },
      { say: 'Get my money back', kind: 'crab', task: 'email', text: 'asking for a refund from [company] for [what went wrong]' },
      { say: 'Cancel a subscription', kind: 'crab', task: 'email', text: 'cancelling my subscription to [service] and confirming there are no more charges' },
      { say: 'Calm my nerves before an interview', kind: 'puffer', task: 'other', text: 'help me prepare for and stay calm in a job interview tomorrow: [the role]' },
      { say: 'Reply to an angry message', kind: 'puffer', task: 'email', text: 'replying calmly to an angry message from [who]: [paste it]' },
      { say: 'Learn Spanish in 30 days', kind: 'turtle', task: 'plan', text: 'learn Spanish in 30 days with 20 minutes a day' },
      { say: 'Make a budget I can stick to', kind: 'turtle', task: 'plan', text: 'make a monthly budget I can stick to: [take-home pay and main bills]' },
      { say: 'Plan a perfect date night', kind: 'seahorse', task: 'ideas', text: 'a date night for [who] in [city], on a budget of [amount]' },
      { say: 'Write a love note', kind: 'seahorse', task: 'other', text: 'write a short love note to [who] for [occasion]' },
      { say: 'Explain it like I am five', kind: 'angler', task: 'explain', text: '[a hard topic], explained like I am five years old' },
      { say: 'Explain my phone bill', kind: 'angler', task: 'explain', text: 'every line of my phone bill and how to lower it: [paste the bill]' },
      { say: 'Prep me for a job interview', kind: 'dolphin', task: 'other', text: 'act as an interviewer and ask me practice questions for [the role], one at a time' },
      { say: 'Make me a study guide', kind: 'dolphin', task: 'other', text: 'make a study guide for my exam on [subject] on [date]' },
      { say: 'Plan 3 days in Tokyo', kind: 'ray', task: 'trip', text: 'Tokyo for 3 days' },
      { say: 'Find a cheap weekend getaway', kind: 'ray', task: 'trip', text: 'a cheap weekend getaway within [hours] of [my city]; suggest three places first' },
      { say: 'Dinner from what is in my fridge', kind: 'fish', task: 'meals', text: 'meals using what I have: [ingredients]' },
      { say: 'Make a 4-week workout plan', kind: 'fish', task: 'plan', text: 'get fit with a 4-week workout plan: [days a week and equipment]' },
      { say: 'Name my business', kind: 'fish', task: 'ideas', text: 'a name for my business: [what it does]' },
      { say: 'Turn my selfie into a cartoon', kind: 'fish', task: 'photoedit', text: 'turn it into a cartoon portrait that still looks like me' },
      { say: 'Write a song for my mom', kind: 'fish', task: 'music', text: 'a song for my mom about [one memory], for [occasion]' },
      { say: 'Fix my Excel formula', kind: 'fish', task: 'code', text: 'a spreadsheet formula that [what it should do]' },
      { say: 'Make a YouTube thumbnail', kind: 'fish', task: 'image', text: 'a YouTube thumbnail for a video about [topic], with the words "[title]"' },
      { say: 'Write a birthday message', kind: 'fish', task: 'email', text: 'a birthday message for [who], with one memory: [the memory]' }
    ];
    var hasFill = {};
    if (lib && lib.tasks) lib.tasks.forEach(function (t) { if (t.fill) hasFill[t.id] = 1; });
    var critterPrompts = CRITTER_PROMPTS.filter(function (p) { return hasFill[p.task]; });
    // Deal the prompts out one kind of creature at a time, so the sea always
    // has a mix of creatures and never a run of the same one.
    (function () {
      var byKind = {}, kinds = [];
      critterPrompts.forEach(function (p) { if (!byKind[p.kind]) { byKind[p.kind] = []; kinds.push(p.kind); } byKind[p.kind].splice(Math.floor(Math.random() * (byKind[p.kind].length + 1)), 0, p); });
      for (var a = kinds.length - 1; a > 0; a--) { var b = Math.floor(Math.random() * (a + 1)); var tk = kinds[a]; kinds[a] = kinds[b]; kinds[b] = tk; }
      var dealt = [], more = true;
      while (more) { more = false; kinds.forEach(function (k) { if (byKind[k].length) { dealt.push(byKind[k].shift()); more = true; } }); }
      critterPrompts = dealt;
    })();
    var nextCritter = 0;
    var CRITTER = {
      whale: { s: [46, 30], v: 12, tail: 1.9, col: '#3b5b86' },
      shark: { s: [30, 21], v: 34, tail: 1.65, col: '#7b8794' },
      penguin: { s: [18, 14], v: 40, tail: 1.3, col: '#1f2937' },
      octopus: { s: [18, 14], v: 16, tail: 1.9, col: '#a855f7' },
      crab: { s: [15, 12], v: 14, tail: 0, col: '#ef4444' },
      puffer: { s: [16, 13], v: 12, tail: 1.3, col: '#f59e0b' },
      turtle: { s: [20, 15], v: 14, tail: 1.2, col: '#4d7c0f' },
      seahorse: { s: [17, 13], v: 9, tail: 0, col: '#fb923c' },
      angler: { s: [18, 14], v: 11, tail: 1.5, col: '#4c4570' },
      dolphin: { s: [27, 19], v: 42, tail: 1.6, col: '#5b8fc9' },
      ray: { s: [24, 18], v: 22, tail: 2.2, col: '#334155' },
      fish: { s: [13, 10], v: 26, tail: 1.6, col: '#f97316' }
    };
    var FISH_PAL = [['#f97316', '#ffffff'], ['#facc15', '#0ea5e9'], ['#38bdf8', '#fde047'], ['#f472b6', '#ffffff'], ['#a3e635', '#166534']];
    var critters = [];
    function critterFont() { return '700 ' + (small ? 11 : 12) + 'px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif'; }
    // The open water below the builder card, where creatures can be tapped.
    function seaTop() {
      var d = win.document, m = d && d.getElementById && d.getElementById('pb-app');
      var r = m && m.getBoundingClientRect && m.getBoundingClientRect();
      return r && r.height ? r.bottom : surf() + 40;
    }
    function lanes() { return small ? 4 : 6; }
    function laneY(i) {
      var top = Math.max(surf() + 70, seaTop() + 44), bottom = H - (small ? 96 : 112);
      if (bottom - top < 80) top = surf() + 70;
      return top + (bottom - top) * (i + 0.5) / lanes() + (Math.random() - 0.5) * 16;
    }
    // Swimmers come from the deck in turn; the crab on the sand keeps to its
    // own prompts, so two crabs never show at once.
    var nextCrab = 0;
    function nextPrompt(onSand) {
      var pool = critterPrompts.filter(function (p) { return (p.kind === 'crab') === onSand; });
      if (!pool.length) return null;
      if (onSand) return pool[nextCrab++ % pool.length];
      return pool[nextCritter++ % pool.length];
    }
    function makeCritter(lane, anywhere) {
      var p = nextPrompt(lane < 0);
      if (!p) return null;
      var k = CRITTER[p.kind] || CRITTER.fish;
      var c = { p: p, kind: p.kind, lane: lane, s: k.s[small ? 1 : 0], v: k.v * (0.85 + Math.random() * 0.3), dir: Math.random() < 0.5 ? 1 : -1, ph: Math.random() * 6.28, dash: 0, pal: FISH_PAL[Math.floor(Math.random() * FISH_PAL.length)] };
      ctx.font = critterFont();
      c.pw = ctx.measureText(p.say).width + 26;
      c.y = p.kind === 'crab' ? H - (small ? 50 : 54) : laneY(lane);
      var reachOut = c.s * 2.4 + c.pw + 20;
      c.x = anywhere ? reachOut + Math.random() * Math.max(1, W - reachOut * 2) : (c.dir > 0 ? -reachOut : W + reachOut);
      return c;
    }
    function populateCritters() {
      critters = [];
      for (var i = 0; i < lanes(); i++) { var c = makeCritter(i, true); if (c) critters.push(c); }
      // One crab walks along the sand between the seaweed signs.
      var cr = makeCritter(-1, true);
      if (cr) critters.push(cr);
    }

    function drawCritterBody(c, t) {
      var s = c.s, k = c.kind, ph = c.ph, wag = Math.sin(t * 6 + ph);
      var col = (CRITTER[k] || CRITTER.fish).col;
      function ell(x, y, rx, ry, fill) { ctx.beginPath(); ctx.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), 0, 0, 6.283); ctx.fillStyle = fill; ctx.fill(); }
      function eye(x, y, r) { ell(x, y, r * 1.6, r * 1.6, '#ffffff'); ell(x + r * 0.3, y, r, r, '#0f172a'); }
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      if (k === 'whale') {
        var fl = Math.sin(t * 1.6 + ph) * s * 0.18;
        ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(-s * 1.1, -s * 0.05); ctx.quadraticCurveTo(-s * 1.5, -s * 0.1, -s * 1.9, -s * 0.45 + fl); ctx.lineTo(-s * 1.7, 0 + fl * 0.5); ctx.lineTo(-s * 1.9, s * 0.35 + fl); ctx.quadraticCurveTo(-s * 1.5, s * 0.15, -s * 1.1, s * 0.1); ctx.fill();
        ell(0, 0, s * 1.3, s * 0.55, col);
        ell(s * 0.05, s * 0.28, s * 1.05, s * 0.24, '#cfe3f3');
        ctx.strokeStyle = 'rgba(15,40,70,0.35)'; ctx.lineWidth = 1;
        for (var g = 0; g < 4; g++) { ctx.beginPath(); ctx.moveTo(s * (0.6 - g * 0.25), s * 0.18); ctx.lineTo(s * (0.4 - g * 0.25), s * 0.45); ctx.stroke(); }
        ell(s * 0.2, s * 0.42, s * 0.35, s * 0.1, '#2f4b70');
        eye(s * 0.85, -s * 0.02, s * 0.05);
        var cyc = (t + ph) % 6;
        if (cyc < 1.6) for (var sp = 0; sp < 3; sp++) ell(s * 0.55 + (sp - 1) * s * 0.12 * cyc, -s * 0.6 - cyc * s * 0.35 - sp * 4, 2.5, 2.5, 'rgba(255,255,255,' + (0.8 - cyc * 0.4) + ')');
      } else if (k === 'shark') {
        ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(-s * 1.05, 0); ctx.lineTo(-s * 1.65, -s * 0.62 + wag * 3); ctx.lineTo(-s * 1.38, 0); ctx.lineTo(-s * 1.6, s * 0.45 + wag * 3); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(-s * 0.05, -s * 0.32); ctx.lineTo(-s * 0.15, -s * 0.95); ctx.lineTo(-s * 0.55, -s * 0.28); ctx.fill();
        ctx.beginPath(); ctx.moveTo(s * 1.5, 0); ctx.quadraticCurveTo(s * 0.6, -s * 0.52, -s * 1.15, -s * 0.12); ctx.lineTo(-s * 1.15, s * 0.12); ctx.quadraticCurveTo(s * 0.6, s * 0.48, s * 1.5, 0); ctx.fill();
        ctx.fillStyle = '#eef2f6'; ctx.beginPath(); ctx.moveTo(s * 1.45, s * 0.04); ctx.quadraticCurveTo(s * 0.6, s * 0.46, -s * 0.9, s * 0.1); ctx.quadraticCurveTo(s * 0.4, s * 0.15, s * 1.45, s * 0.04); ctx.fill();
        ctx.fillStyle = '#5f6b78'; ctx.beginPath(); ctx.moveTo(s * 0.35, s * 0.2); ctx.lineTo(s * 0.05, s * 0.7); ctx.lineTo(-s * 0.05, s * 0.22); ctx.fill();
        ctx.strokeStyle = '#4b5563'; ctx.lineWidth = 1.2;
        for (var gi = 0; gi < 3; gi++) { ctx.beginPath(); ctx.moveTo(s * (0.62 - gi * 0.1), -s * 0.12); ctx.lineTo(s * (0.58 - gi * 0.1), s * 0.12); ctx.stroke(); }
        eye(s * 0.98, -s * 0.1, s * 0.05);
      } else if (k === 'penguin') {
        ell(-s * 1.2, -s * 0.12, s * 0.22, s * 0.1, '#f97316'); ell(-s * 1.2, s * 0.12, s * 0.22, s * 0.1, '#f97316');
        ell(0, 0, s * 1.25, s * 0.62, col);
        ell(s * 0.1, s * 0.2, s * 1.0, s * 0.38, '#f8fafc');
        ctx.fillStyle = '#f59e0b'; ctx.beginPath(); ctx.moveTo(s * 1.15, -s * 0.15); ctx.lineTo(s * 1.65, -s * 0.02); ctx.lineTo(s * 1.15, s * 0.1); ctx.fill();
        ctx.save(); ctx.translate(-s * 0.05, -s * 0.05); ctx.rotate(-0.4 + wag * 0.5); ell(-s * 0.45, 0, s * 0.55, s * 0.16, '#111827'); ctx.restore();
        ell(s * 0.8, -s * 0.22, s * 0.13, s * 0.13, '#ffffff'); ell(s * 0.84, -s * 0.22, s * 0.07, s * 0.07, '#0f172a');
      } else if (k === 'octopus') {
        ctx.strokeStyle = col; ctx.lineWidth = Math.max(2, s * 0.16);
        for (var tn = 0; tn < 8; tn++) {
          var y0 = (tn - 3.5) * s * 0.1, wv = Math.sin(t * 3 + ph + tn * 0.8) * s * 0.35;
          ctx.beginPath(); ctx.moveTo(-s * 0.2, y0); ctx.quadraticCurveTo(-s * 1.0, y0 * 2.2 + wv, -s * 1.85, y0 * 3 - wv * 0.6); ctx.stroke();
        }
        ell(s * 0.35, -s * 0.05, s * 0.8, s * 0.62, col);
        ell(s * 0.6, -s * 0.3, s * 0.18, s * 0.12, 'rgba(255,255,255,0.35)');
        eye(-s * 0.05, -s * 0.18, s * 0.08); eye(-s * 0.05, s * 0.12, s * 0.08);
      } else if (k === 'crab') {
        // Faces the viewer and holds its sign up in both claws.
        ctx.save(); ctx.scale(c.dir, 1);
        ctx.strokeStyle = '#b91c1c'; ctx.lineWidth = 2.2;
        for (var lg = 0; lg < 3; lg++) {
          var st = Math.sin(t * 8 + ph + lg) * 3;
          ctx.beginPath(); ctx.moveTo(-s * 0.8, s * 0.1 + lg * 4); ctx.lineTo(-s * 1.4, s * 0.45 + lg * 5 + st); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(s * 0.8, s * 0.1 + lg * 4); ctx.lineTo(s * 1.4, s * 0.45 + lg * 5 - st); ctx.stroke();
        }
        ctx.beginPath(); ctx.moveTo(-s * 0.7, -s * 0.2); ctx.lineTo(-s * 1.0, -s * 1.3); ctx.moveTo(s * 0.7, -s * 0.2); ctx.lineTo(s * 1.0, -s * 1.3); ctx.stroke();
        ell(-s * 1.0, -s * 1.45, s * 0.32, s * 0.26, col); ell(s * 1.0, -s * 1.45, s * 0.32, s * 0.26, col);
        ell(0, 0, s * 1.05, s * 0.62, col);
        ctx.beginPath(); ctx.moveTo(-s * 0.3, -s * 0.45); ctx.lineTo(-s * 0.35, -s * 0.85); ctx.moveTo(s * 0.3, -s * 0.45); ctx.lineTo(s * 0.35, -s * 0.85); ctx.stroke();
        eye(-s * 0.35, -s * 0.92, s * 0.09); eye(s * 0.35, -s * 0.92, s * 0.09);
        ctx.strokeStyle = '#7f1d1d'; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.arc(0, s * 0.05, s * 0.3, 0.2, Math.PI - 0.2); ctx.stroke();
        ctx.restore();
      } else if (k === 'puffer') {
        var r = s * (0.9 + 0.18 * Math.sin(t * 1.4 + ph));
        ctx.fillStyle = '#f59e0b'; ctx.beginPath(); ctx.moveTo(-r * 0.9, 0); ctx.lineTo(-r * 1.5, -r * 0.45 + wag * 2); ctx.lineTo(-r * 1.5, r * 0.45 + wag * 2); ctx.fill();
        ctx.fillStyle = '#d97706';
        for (var sk = 0; sk < 16; sk++) {
          var a = sk / 16 * 6.283;
          ctx.beginPath(); ctx.moveTo(Math.cos(a - 0.12) * r, Math.sin(a - 0.12) * r); ctx.lineTo(Math.cos(a) * r * 1.28, Math.sin(a) * r * 1.28); ctx.lineTo(Math.cos(a + 0.12) * r, Math.sin(a + 0.12) * r); ctx.fill();
        }
        ell(0, 0, r, r, '#fcd34d');
        ell(-r * 0.1, r * 0.35, r * 0.7, r * 0.45, '#fef3c7');
        for (var sd = 0; sd < 5; sd++) ell(-r * 0.4 + sd * r * 0.2, -r * 0.45 + (sd % 2) * r * 0.15, r * 0.06, r * 0.06, '#b45309');
        eye(r * 0.45, -r * 0.2, r * 0.11);
        ell(r * 0.9, r * 0.12, r * 0.1, r * 0.12, '#92400e');
      } else if (k === 'turtle') {
        var pd = Math.sin(t * 2 + ph) * 0.6;
        ctx.save(); ctx.translate(s * 0.55, -s * 0.55); ctx.rotate(-0.6 + pd); ell(s * 0.25, 0, s * 0.45, s * 0.16, '#86a34a'); ctx.restore();
        ctx.save(); ctx.translate(s * 0.55, s * 0.55); ctx.rotate(0.6 - pd); ell(s * 0.25, 0, s * 0.45, s * 0.16, '#86a34a'); ctx.restore();
        ell(-s * 0.75, -s * 0.5, s * 0.25, s * 0.12, '#86a34a'); ell(-s * 0.75, s * 0.5, s * 0.25, s * 0.12, '#86a34a');
        ell(s * 1.25, 0, s * 0.32, s * 0.26, '#86a34a');
        eye(s * 1.38, -s * 0.06, s * 0.06);
        ell(0, 0, s * 1.05, s * 0.72, col);
        ctx.strokeStyle = '#a3c45a'; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.ellipse(0, 0, s * 0.45, s * 0.32, 0, 0, 6.283); ctx.stroke();
        for (var hx = 0; hx < 6; hx++) { var ha = hx / 6 * 6.283; ctx.beginPath(); ctx.moveTo(Math.cos(ha) * s * 0.45, Math.sin(ha) * s * 0.32); ctx.lineTo(Math.cos(ha) * s * 0.95, Math.sin(ha) * s * 0.66); ctx.stroke(); }
      } else if (k === 'seahorse') {
        ctx.strokeStyle = col; ctx.lineWidth = s * 0.22;
        ctx.beginPath(); ctx.moveTo(0, s * 0.5); ctx.quadraticCurveTo(-s * 0.1, s * 1.1, s * 0.3, s * 1.15); ctx.arc(s * 0.3, s * 0.95, s * 0.2, Math.PI / 2, -Math.PI / 2, true); ctx.stroke();
        ell(s * 0.05, -s * 0.05, s * 0.42, s * 0.65, col);
        ell(s * 0.2, 0, s * 0.18, s * 0.45, '#fed7aa');
        ell(s * 0.05, -s * 0.78, s * 0.36, s * 0.3, col);
        ctx.fillStyle = col; ctx.fillRect(s * 0.3, -s * 0.84, s * 0.5, s * 0.14);
        ctx.fillStyle = '#fdba74'; ctx.beginPath(); ctx.moveTo(-s * 0.4, -s * 0.2); ctx.lineTo(-s * (0.75 + 0.1 * wag), -s * 0.05); ctx.lineTo(-s * 0.4, s * 0.2); ctx.fill();
        ctx.beginPath(); ctx.moveTo(-s * 0.1, -s * 1.05); ctx.lineTo(-s * 0.05, -s * 1.3); ctx.lineTo(s * 0.12, -s * 1.05); ctx.fill();
        eye(s * 0.12, -s * 0.85, s * 0.07);
      } else if (k === 'angler') {
        var glow = 0.6 + 0.4 * Math.sin(t * 2.5 + ph);
        ctx.strokeStyle = '#6b6490'; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(s * 0.2, -s * 0.8); ctx.quadraticCurveTo(s * 0.9, -s * 1.7, s * 1.35, -s * 1.1); ctx.stroke();
        var lg2 = ctx.createRadialGradient(s * 1.35, -s * 1.05, 0, s * 1.35, -s * 1.05, s * 0.7);
        lg2.addColorStop(0, 'rgba(254,249,195,' + glow + ')'); lg2.addColorStop(1, 'rgba(254,240,138,0)');
        ctx.fillStyle = lg2; ctx.beginPath(); ctx.arc(s * 1.35, -s * 1.05, s * 0.7, 0, 6.283); ctx.fill();
        ell(s * 1.35, -s * 1.05, s * 0.12, s * 0.12, '#fef08a');
        ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(-s * 0.9, 0); ctx.lineTo(-s * 1.5, -s * 0.5 + wag * 2); ctx.lineTo(-s * 1.5, s * 0.5 + wag * 2); ctx.fill();
        ell(0, 0, s * 1.05, s * 0.85, col);
        ctx.fillStyle = '#1e1b3a'; ctx.beginPath(); ctx.moveTo(s * 1.05, -s * 0.05); ctx.lineTo(s * 0.35, s * 0.2); ctx.lineTo(s * 0.95, s * 0.55); ctx.fill();
        ctx.fillStyle = '#ffffff';
        for (var th = 0; th < 3; th++) { ctx.beginPath(); ctx.moveTo(s * (0.55 + th * 0.15), s * 0.12); ctx.lineTo(s * (0.6 + th * 0.15), s * 0.3); ctx.lineTo(s * (0.65 + th * 0.15), s * 0.1); ctx.fill(); }
        eye(s * 0.45, -s * 0.35, s * 0.1);
      } else if (k === 'dolphin') {
        ctx.save(); ctx.rotate(Math.sin(t * 2 + ph) * 0.08);
        ctx.fillStyle = col;
        ctx.beginPath(); ctx.moveTo(-s * 1.15, 0); ctx.lineTo(-s * 1.6, -s * 0.4 + wag * 2); ctx.quadraticCurveTo(-s * 1.4, 0, -s * 1.6, s * 0.4 + wag * 2); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(s * 0.05, -s * 0.36); ctx.quadraticCurveTo(-s * 0.1, -s * 0.85, -s * 0.45, -s * 0.8); ctx.quadraticCurveTo(-s * 0.3, -s * 0.5, -s * 0.4, -s * 0.3); ctx.fill();
        ell(0, 0, s * 1.25, s * 0.42, col);
        ell(s * 1.35, s * 0.08, s * 0.38, s * 0.11, col);
        ell(s * 0.2, s * 0.2, s * 0.95, s * 0.17, '#dbeafe');
        ctx.strokeStyle = '#1e3a5f'; ctx.lineWidth = 1.1; ctx.beginPath(); ctx.moveTo(s * 1.05, s * 0.12); ctx.quadraticCurveTo(s * 1.3, s * 0.22, s * 1.6, s * 0.12); ctx.stroke();
        eye(s * 0.95, -s * 0.08, s * 0.05);
        ctx.restore();
      } else if (k === 'ray') {
        var fw = 0.55 + 0.45 * Math.sin(t * 2.2 + ph);
        ctx.strokeStyle = col; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(-s * 0.7, 0); ctx.quadraticCurveTo(-s * 1.5, Math.sin(t * 3 + ph) * s * 0.3, -s * 2.2, 0); ctx.stroke();
        ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(s * 0.8, 0); ctx.quadraticCurveTo(s * 0.4, -s * 1.1 * fw, -s * 0.2, -s * 1.15 * fw); ctx.quadraticCurveTo(-s * 0.3, -s * 0.3, -s * 0.75, 0); ctx.quadraticCurveTo(-s * 0.3, s * 0.3, -s * 0.2, s * 1.15 * fw); ctx.quadraticCurveTo(s * 0.4, s * 1.1 * fw, s * 0.8, 0); ctx.fill();
        ctx.strokeStyle = 'rgba(203,213,225,0.5)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(s * 0.7, 0); ctx.lineTo(-s * 0.6, 0); ctx.stroke();
        ell(s * 0.85, -s * 0.18, s * 0.12, s * 0.07, col); ell(s * 0.85, s * 0.18, s * 0.12, s * 0.07, col);
        eye(s * 0.55, -s * 0.22, s * 0.05); eye(s * 0.55, s * 0.22, s * 0.05);
      } else {
        var pal = c.pal || FISH_PAL[0], w2 = wag * 0.25;
        ctx.fillStyle = pal[0];
        ctx.beginPath(); ctx.moveTo(-s * 0.9, 0); ctx.lineTo(-s * 1.6, -s * (0.55 + w2)); ctx.lineTo(-s * 1.6, s * (0.55 - w2)); ctx.closePath(); ctx.fill();
        ell(0, 0, s, s * 0.6, pal[0]);
        ctx.fillStyle = pal[1]; ctx.fillRect(-s * 0.2, -s * 0.55, s * 0.22, s * 1.1);
        eye(s * 0.55, -s * 0.12, s * 0.1);
      }
    }

    // Where a creature's banner sits: towed behind it on a short line, or
    // held up overhead by the crab and the upright seahorse.
    function banner(c) {
      var k = CRITTER[c.kind] || CRITTER.fish, h = small ? 20 : 22;
      if (c.kind === 'crab' || c.kind === 'seahorse') return { x: c.x - c.pw / 2, y: c.y - c.s * (c.kind === 'crab' ? 1.75 : 1.5) - h - 4, w: c.pw, h: h, ax: c.x, ay: c.y - c.s * (c.kind === 'crab' ? 1.7 : 1.3) };
      var tail = c.x - c.dir * c.s * k.tail, gap = 16;
      var bx = c.dir > 0 ? tail - gap - c.pw : tail + gap;
      return { x: bx, y: c.y - h / 2, w: c.pw, h: h, ax: tail, ay: c.y };
    }
    function critterBox(c) {
      var b = banner(c), half = c.s * 1.9, x0 = Math.min(b.x, c.x - half), x1 = Math.max(b.x + b.w, c.x + half);
      var y0 = Math.min(b.y, c.y - c.s * 1.3), y1 = Math.max(b.y + b.h, c.y + c.s * 1.2);
      return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    }
    function drawCritters(t, dt) {
      ctx.font = critterFont();
      for (var i = 0; i < critters.length; i++) {
        var c = critters[i];
        var held = pointer && !c.dash && inBox(c.box, pointer.x, pointer.y);
        var v = held ? 0 : c.v * (c.dash ? 7 : 1);
        if (c.kind === 'crab' && !c.dash && (c.x < 40 || c.x > W - 40)) c.dir = c.x < 40 ? 1 : -1;
        c.x += c.dir * v * dt;
        var out = c.s * 2.4 + c.pw + 30;
        if (c.x < -out || c.x > W + out) {
          var n = makeCritter(c.lane, false);
          if (n) { if (c.kind === 'crab') { n.y = c.y; } critters[i] = n; c = n; }
        }
        // When the ship (the builder card) grows or shrinks, swimmers glide to
        // open water below it, so their banners stay in reach.
        if (c.lane >= 0) {
          if (!c.ty || (t - (c.checked || 0)) > 1) { c.checked = t; var top = seaTop() + 34; if (c.y < top || Math.abs((c.ty || c.y) - c.y) > 1) c.ty = c.y < top ? laneY(c.lane) : (c.ty || c.y); }
          if (c.ty) c.y += (c.ty - c.y) * Math.min(1, dt * 1.2);
        }
        var bob = c.kind === 'crab' ? 0 : Math.sin(t * 1.2 + c.ph) * (c.kind === 'seahorse' ? 6 : 3);
        var yy = c.y; c.y = yy + bob;
        var b = banner(c);
        // The line from the creature to its banner.
        ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 1.2;
        ctx.beginPath();
        if (c.kind === 'crab' || c.kind === 'seahorse') { ctx.moveTo(b.ax, b.ay); ctx.lineTo(b.ax, b.y + b.h); }
        else { var ex = c.dir > 0 ? b.x + b.w : b.x; ctx.moveTo(b.ax, b.ay); ctx.quadraticCurveTo((b.ax + ex) / 2, b.ay + 6 + Math.sin(t * 3 + c.ph) * 3, ex, b.y + b.h / 2); }
        ctx.stroke();
        ctx.save(); ctx.translate(c.x, c.y); if (c.kind !== 'crab') ctx.scale(c.dir, 1); ctx.globalAlpha = 0.97;
        drawCritterBody(c, t);
        ctx.restore(); ctx.globalAlpha = 1;
        roundRect(b.x, b.y, b.w, b.h, b.h / 2);
        ctx.fillStyle = 'rgba(255,255,255,0.95)'; ctx.fill();
        ctx.beginPath(); ctx.arc(b.x + 10, b.y + b.h / 2, 3.5, 0, 6.283); ctx.fillStyle = (CRITTER[c.kind] || CRITTER.fish).col; ctx.fill();
        ctx.fillStyle = '#0f3b55'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.fillText(c.p.say, b.x + 18, b.y + b.h / 2 + 1);
        labelBoxes.push({ x: b.x, y: b.y, w: b.w, h: b.h, text: c.p.say, kind: 'critter' });
        c.box = critterBox(c);
        c.y = yy;
      }
    }
    function hitCritter(x, y) {
      for (var i = critters.length - 1; i >= 0; i--) if (!critters[i].dash && inBox(critters[i].box, x, y)) return critters[i];
      return null;
    }

    // The builder card is the ship. Whatever you tap is caught: a fishing
    // line drops from the ship's hull and reels the bubble or creature up
    // into it while the builder starts that prompt.
    function shipPoint() {
      var d = win.document, m = d && d.getElementById && d.getElementById('pb-app');
      var r = m && m.getBoundingClientRect && m.getBoundingClientRect();
      return r && r.height ? { x: r.left + r.width / 2, y: r.bottom - 6 } : { x: W / 2, y: surf() };
    }
    function reel(what, x, y, extra) {
      var c = { what: what, x: x, y: y, t0: -1 };
      for (var k in extra) c[k] = extra[k];
      catches.push(c);
    }
    function drawCatches(t) {
      if (!catches.length) return;
      var sp = shipPoint(), keep = [];
      for (var i = 0; i < catches.length; i++) {
        var c = catches[i];
        if (c.t0 < 0) c.t0 = t;
        var f = Math.min(1, (t - c.t0) / 0.9), e = f * f * (3 - 2 * f);
        var x = c.x + (sp.x - c.x) * e, y = c.y + (sp.y - c.y) * e;
        ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(sp.x, sp.y); ctx.lineTo(x, y - (c.r || c.s || 10)); ctx.stroke();
        ctx.save(); ctx.translate(x, y); ctx.globalAlpha = 1 - f * 0.6;
        var sc = 1 - e * 0.5; ctx.scale(sc, sc);
        if (c.what === 'critter') { if (c.c.kind !== 'crab') ctx.scale(c.c.dir, 1); drawCritterBody(c.c, t); }
        else {
          ctx.beginPath(); ctx.arc(0, 0, c.r, 0, 6.283);
          ctx.fillStyle = 'rgba(' + (c.tint ? c.tint[0] : '190,240,255') + ',0.45)'; ctx.fill();
          ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 2; ctx.stroke();
        }
        ctx.restore(); ctx.globalAlpha = 1;
        if (f < 1) keep.push(c);
      }
      catches = keep;
    }

    var floats = [], weeds = [], decor = [], jellies = [], catches = [];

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
        c.ad = false; c.aiIdea = true; c.idea = { task: tip.task, opt: null, text: tip.text, answer: tip.answer }; c.tint = ['196,170,255', '44,30,96']; unit.push(c);
      } else {
        var it = nextIdea();
        ctx.font = font('big');
        // A big picture inside every bubble, with the idea under it.
        var b = shape('big', wrap(it.text, small ? 66 : 78, 3), null, small ? 26 : 34);
        // Some ideas float in bigger bubbles than they need, for variety.
        var grow = 1 + Math.pow(Math.random(), 2) * (small ? 0.4 : 0.7);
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
    function makeJelly() {
      return { x: Math.random() * W, y: H * (0.35 + Math.random() * 0.55), size: (small ? 14 : 18) + Math.random() * 10, ph: Math.random() * 6.28, c: Math.random() < 0.5 ? '236,72,153' : '167,139,250' };
    }

    function populate() {
      var ads = maxAds(), want = wanted();
      bubbles = []; dots = [];
      weeds = makeWeeds(); decor = makeDecor();
      populateCritters();
      jellies = []; for (var j = 0; j < (small ? 1 : 2); j++) jellies.push(makeJelly());
      var units = 0, tries = 0;
      while (bubbles.length < want && tries++ < want * 25) {
        // Spread the first Ad bubbles through the water instead of in a clump.
        var forceAd = ads > 0 && units % 6 === 3;
        var unit = makeUnit(forceAd);
        if (place(unit, surf() + 30 + Math.random() * 40, H + (small ? 600 : 300))) units++;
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
      drawCritters(t, dt);
      drawCatches(t);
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
        var cr = hitCritter(e.clientX, e.clientY);
        if (cr) {
          if (!app || !app.startIdea) return;
          // Caught: it is reeled up into the ship and another swims in.
          reel('critter', cr.x, cr.y, { c: cr, s: cr.s });
          var at = critters.indexOf(cr), nc = makeCritter(cr.lane, false);
          if (at >= 0) { if (nc) { if (cr.kind === 'crab') nc.y = cr.y; critters[at] = nc; } else critters.splice(at, 1); }
          started(app.startIdea(cr.p.task, null, cr.p.text));
          return;
        }
        var i = hit(e.clientX, e.clientY);
        if (i >= 0) {
          // An Ad bubble opens the page's sponsored link in a new tab, only on a tap.
          if (bubbles[i].ad) {
            if (win.open) win.open(adUrl, '_blank', 'noopener');
            return;
          }
          var idea = bubbles[i].idea;
          if (!app || !app.startIdea) return;
          // The tapped bubble is caught and reeled up into the ship.
          var bb = bubbles[i];
          if (bb.rx !== undefined) reel('bubble', bb.rx + bb.w / 2, bb.ry + bb.h / 2, { r: bb.r0, tint: bb.tint });
          bb.y = -bb.h - 20;
          started(app.startIdea(idea.task, idea.opt, idea.answer));
          return;
        }
        var p = hitWeed(e.clientX, e.clientY, false);
        if (p && app && app.startIdea) started(app.startIdea(p.task, null));
      });
      // The "AI idea" bubble beside the banner ad: our own content, which
      // starts a prompt about judging any offer and never opens the ad.
      var adIdea = doc.getElementById && doc.getElementById('pb-ad-idea');
      var adIdeaText = doc.getElementById && doc.getElementById('pb-ad-idea-text');
      var adIdeaAt = Math.floor(Math.random() * AD_IDEAS.length);
      function showAdIdea() { if (adIdeaText) adIdeaText.textContent = AD_IDEAS[adIdeaAt % AD_IDEAS.length].text; }
      if (adIdea && adIdea.addEventListener) {
        showAdIdea();
        adIdea.addEventListener('click', function () {
          var app = win.PromptBuilderApp, tip = AD_IDEAS[adIdeaAt % AD_IDEAS.length];
          adIdeaAt++; showAdIdea();
          if (app && app.startIdea) started(app.startIdea(tip.task, null, tip.answer));
        });
      }
      doc.addEventListener('mousemove', function (e) {
        var free = open(e.target);
        pointer = free ? { x: e.clientX, y: e.clientY } : null;
        var on = free && (hit(e.clientX, e.clientY) >= 0 || !!hitFloat(e.clientX, e.clientY) || !!hitWeed(e.clientX, e.clientY) || !!hitCritter(e.clientX, e.clientY));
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
      critters: function () { return critters.map(function (c) { return { x: c.x, y: c.y, kind: c.kind, say: c.p.say, task: c.p.task, text: c.p.text, box: c.box }; }); },
      hitCritter: hitCritter, catches: function () { return catches.length; },
      weeds: function () { return weeds.map(function (k) { return { x: k.x, h: k.h, text: k.prompt.text, task: k.prompt.task, sign: k.sign }; }); },
      rects: function () { return bubbles.map(function (b) { return { x: b.rx, y: b.ry, w: b.w, h: b.h, a: b.alpha, ad: b.ad, kind: b.kind, aiIdea: !!b.aiIdea, tint: b.tint && b.tint[0] }; }); }
    };
  }

  return { starters: starters, generalIdeas: generalIdeas, shorten: shorten, start: start, icons: ICONS };
});
