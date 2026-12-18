/*
 * SchafferAI Prompt Builder: live ocean background.
 *
 * A bright underwater scene drawn on one canvas: light rays from the surface,
 * a shimmering surface band, and air bubbles at three depths. The nearest
 * bubbles are round spheres with a small label beside them that carries a
 * prompt opening taken from the builder's own question library; tapping one
 * starts the builder from that idea. A few labeled "Ad" bubbles rise among
 * them and open the page's own sponsored link in a new tab, only on a tap.
 * Nothing is fetched and nothing a visitor types is ever shown here.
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
        if (t.role) out.push({ text: shorten('You are ' + t.role, 40), task: t.id, opt: null });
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
    var bubbles = [], deep = [], dots = [], raf = 0, last = 0, t0 = 0, pointer = null;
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

    function font() { return (small ? 12 : 13) + 'px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif'; }
    function maxAds() { return adUrl ? (small ? 1 : 3) : 0; }
    function adsNow() { var n = 0; for (var i = 0; i < bubbles.length; i++) if (bubbles[i].ad) n++; return n; }

    // A near bubble: a round air bubble with a label beside it. Its box (w, h)
    // holds the sphere at its largest and the label, so it never changes size
    // as the bubble grows on the way up.
    function makeBubble(y, forceAd) {
      var ad = !!adUrl && (forceAd || (adsNow() < maxAds() && Math.random() < 0.18));
      var idea = ad ? null : texts[order[nextText++ % order.length]];
      // Some idea bubbles carry only their picture, so more of them fit and
      // they fill the gaps between the labelled ones. They still start their idea.
      var bare = !ad && !!(idea && idea.task) && Math.random() < (small ? 0.5 : 0.45);
      var text = ad ? 'Sponsored' : bare ? '' : shorten(idea.text, small ? 26 : 36);
      ctx.font = font();
      var tagW = ad ? (small ? 26 : 28) : 0;
      var z = Math.random() * 0.6;                       // 0 = nearest, 0.6 = mid water
      var r0 = bare ? (small ? 13 : 16) + (1 - z) * (small ? 9 : 14)
                    : (small ? 12 : 14) + (1 - z) * (small ? 6 : 9);
      var rMax = r0 * 1.18;
      var lh = small ? 24 : 26, padX = small ? 9 : 11, gap = bare ? 0 : 6;
      var lw = bare ? 0 : ctx.measureText(text).width + padX * 2 + tagW;
      var w = rMax * 2 + gap + lw, h = Math.max(rMax * 2, lh);
      var sway = (bare ? 5 : 8) + Math.random() * (bare ? 10 : 16), x = spawnX();
      // Look for open water; when the row is full, wait further down.
      for (var tries = 0; crowded(x, w, sway, y, h) && tries < 400; tries++) {
        x = spawnX();
        if (tries % 8 === 7) y += h + 20;
      }
      return {
        text: text, idea: idea, ad: ad, bare: bare, w: w, h: h, z: z, r0: r0, rMax: rMax,
        lw: lw, lh: lh, padX: padX, gap: gap, tagW: tagW, left: x > W / 2,
        x: x, y: y, speed: (small ? 12 : 15) + (1 - z) * 12 + Math.random() * 6,
        sway: sway, phase: Math.random() * 6.28, freq: 0.5 + Math.random() * 0.5
      };
    }

    // On wide screens most bubbles rise in the open water beside the cards,
    // where they can be seen and tapped.
    function spawnX() {
      var side = (W - 860) / 2;
      if (side > 140 && Math.random() < 0.55) {
        var x = 30 + Math.random() * (side - 60);
        return Math.random() < 0.5 ? x : W - x;
      }
      return Math.random() * W;
    }

    // The left and right edges a bubble can sway to, as drawn on screen.
    function reach(x, w, sway) {
      var lo = Math.max(4, Math.min(W - w - 4, x - w / 2 - sway));
      var hi = Math.max(4, Math.min(W - w - 4, x - w / 2 + sway)) + w;
      return [lo - 6, hi + 6];
    }
    function crowded(x, w, sway, y, h) {
      var s = reach(x, w, sway);
      for (var i = 0; i < bubbles.length; i++) {
        var o = bubbles[i];
        if (Math.abs(o.y - y) > Math.max(o.h, h || 0) + 30) continue;
        var so = reach(o.x, o.w, o.sway);
        if (so[0] < s[1] && so[1] > s[0]) return true;
      }
      return false;
    }

    // Far bubbles: small, faint and blue-tinted, rising slowly behind the rest.
    function makeDeep(y) {
      return { x: Math.random() * W, y: y, r: 3 + Math.random() * 6, speed: 7 + Math.random() * 7, phase: Math.random() * 6.28, sway: 4 + Math.random() * 8 };
    }

    function makeDot(y) {
      var r = 1 + Math.pow(Math.random(), 2) * 4;
      return { x: Math.random() * W, y: y, r: r, speed: 18 + r * 12 + Math.random() * 20, phase: Math.random() * 6.28 };
    }

    function populate() {
      // Enough bubbles to fill the screen: about one for every 20,000 square
      // pixels on a computer and every 15,000 on a phone.
      var nb = Math.max(small ? 18 : 30, Math.round(W * H / (small ? 15000 : 20000)));
      var nd = small ? 20 : 36, nf = small ? 6 : 12, ads = maxAds();
      bubbles = []; dots = []; deep = [];
      for (var i = 0; i < nb; i++) {
        // Spread the first ad bubbles through the water instead of in a clump.
        var forceAd = ads > 0 && i % Math.max(1, Math.floor(nb / ads)) === 2 && adsNow() < ads;
        bubbles.push(makeBubble(H * (i + Math.random()) / nb + 20, forceAd));
      }
      for (var k = 0; k < nd; k++) dots.push(makeDot(Math.random() * H));
      for (var f = 0; f < nf; f++) deep.push(makeDeep(Math.random() * H));
    }

    function roundRect(x, y, w, h, r) {
      ctx.beginPath();
      ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.arc(x + w - r, y + r, r, -Math.PI / 2, 0);
      ctx.lineTo(x + w, y + h - r); ctx.arc(x + w - r, y + h - r, r, 0, Math.PI / 2);
      ctx.lineTo(x + r, y + h); ctx.arc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
      ctx.lineTo(x, y + r); ctx.arc(x + r, y + r, r, Math.PI, Math.PI * 1.5);
      ctx.closePath();
    }

    // Sunlit water: bright near the surface, deeper blue below, with soft
    // slanting rays and drifting caustic light near the top.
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
      g.addColorStop(0, '#d9f4fb'); g.addColorStop(0.3, '#a3dcee'); g.addColorStop(0.7, '#4fa6cf'); g.addColorStop(1, '#25719c');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (var i = 0; i < 4; i++) {
        var rr = ray(i, t), cx = rr.cx, spread = rr.spread;
        var rg = ctx.createLinearGradient(0, 0, 0, H * 0.8);
        rg.addColorStop(0, 'rgba(255,255,255,0.13)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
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
      // The bright underside of the surface.
      var sg = ctx.createLinearGradient(0, 0, 0, 70);
      sg.addColorStop(0, 'rgba(255,255,255,0.45)'); sg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = sg; ctx.fillRect(0, 0, W, 70);
    }

    // Tiny air bubbles: clear, with a thin rim and a point of light.
    function drawDot(d) {
      var g = ctx.createRadialGradient(d.x - d.r * 0.3, d.y - d.r * 0.3, d.r * 0.1, d.x, d.y, d.r);
      g.addColorStop(0, 'rgba(255,255,255,0.05)'); g.addColorStop(0.8, 'rgba(255,255,255,0.12)'); g.addColorStop(1, 'rgba(255,255,255,0.55)');
      ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, 6.283); ctx.fillStyle = g; ctx.fill();
      if (d.r > 2) { ctx.beginPath(); ctx.arc(d.x - d.r * 0.35, d.y - d.r * 0.35, d.r * 0.22, 0, 6.283); ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fill(); }
    }

    // A round air bubble seen underwater: almost clear in the middle, a bright
    // rim where light bends at the edge, darker along the bottom since the
    // light comes from above, a faint rainbow film, the sun's reflection at
    // the top left and a small glint at the bottom right. It squashes a little
    // as it wobbles, and glows when it passes through a sunbeam. Bubbles
    // further back (z near 1) are fainter and take on the water's blue.
    function drawSphere(cx, cy, r, squash, light, z, img) {
      ctx.save();
      ctx.translate(cx, cy); ctx.scale(1 + squash, 1 - squash);
      if (light > 0.05) {
        var glow = ctx.createRadialGradient(0, 0, r * 0.8, 0, 0, r * 1.9);
        glow.addColorStop(0, 'rgba(255,255,255,' + (0.22 * light).toFixed(3) + ')'); glow.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(0, 0, r * 1.9, 0, 6.283); ctx.fill();
      }
      var body = ctx.createRadialGradient(-r * 0.25, -r * 0.3, r * 0.05, 0, 0, r);
      body.addColorStop(0, 'rgba(255,255,255,' + (0.10 + 0.18 * light).toFixed(3) + ')');
      body.addColorStop(0.6, 'rgba(255,255,255,0.04)');
      body.addColorStop(0.86, 'rgba(205,238,255,0.24)');
      body.addColorStop(1, 'rgba(255,255,255,0.78)');
      ctx.beginPath(); ctx.arc(0, 0, r, 0, 6.283); ctx.fillStyle = body; ctx.fill();
      if (img) {
        // The picture sits inside the bubble, under its rim and shine.
        ctx.save();
        ctx.beginPath(); ctx.arc(0, 0, r * 0.9, 0, 6.283); ctx.clip();
        ctx.globalAlpha = ctx.globalAlpha * 0.92;
        ctx.drawImage(img, -r * 0.6, -r * 0.6, r * 1.2, r * 1.2);
        ctx.restore();
        ctx.beginPath(); ctx.arc(0, 0, r, 0, 6.283);
      }
      var edge = ctx.createLinearGradient(0, -r, 0, r);
      edge.addColorStop(0, 'rgba(255,255,255,0.95)'); edge.addColorStop(0.55, 'rgba(130,195,228,0.55)'); edge.addColorStop(1, 'rgba(18,78,118,0.5)');
      ctx.lineWidth = Math.max(0.8, r * 0.06); ctx.strokeStyle = edge; ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, r * 0.88, 0.25, 1.65);
      ctx.strokeStyle = 'rgba(255,190,232,0.32)'; ctx.lineWidth = Math.max(0.6, r * 0.08); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, r * 0.88, 1.65, 2.6);
      ctx.strokeStyle = 'rgba(170,240,215,0.25)'; ctx.stroke();
      ctx.beginPath(); ctx.ellipse(-r * 0.38, -r * 0.42, r * 0.28, r * 0.15, -0.6, 0, 6.283);
      ctx.fillStyle = 'rgba(255,255,255,' + Math.min(1, 0.75 + 0.25 * light).toFixed(3) + ')'; ctx.fill();
      ctx.beginPath(); ctx.arc(r * 0.42, r * 0.45, Math.max(0.7, r * 0.07), 0, 6.283);
      ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.fill();
      if (z > 0.02) { ctx.beginPath(); ctx.arc(0, 0, r, 0, 6.283); ctx.fillStyle = 'rgba(52,132,182,' + (0.22 * z).toFixed(3) + ')'; ctx.fill(); }
      ctx.restore();
    }

    function drawDeep(d, t) {
      var x = d.x + Math.sin(t * 0.6 + d.phase) * d.sway;
      ctx.globalAlpha = Math.max(0, Math.min(0.55, (H - d.y) / 200, (d.y - 20) / 200));
      if (ctx.globalAlpha > 0) drawSphere(x, d.y, d.r, Math.sin(t * 3 + d.phase) * 0.04, 0, 1);
      ctx.globalAlpha = 1;
    }

    // A near bubble and its label. The bubble zig-zags gently, wobbles, grows
    // a little as it rises (less water pressing on it), and catches sunbeams.
    function drawBubble(b, t) {
      var x = b.x + Math.sin(t * b.freq + b.phase) * b.sway - b.w / 2;
      var y = b.y;
      var a = Math.max(0, Math.min(1, (H - y) / 120, (y - 30) / 160)) * (1 - 0.35 * b.z);
      x = Math.max(4, Math.min(W - b.w - 4, x));
      b.rx = x; b.ry = y; b.alpha = a;
      if (a <= 0) return;
      ctx.globalAlpha = a;
      var rise = Math.max(0, Math.min(1, 1 - y / H));
      var r = b.r0 * (1 + 0.18 * rise);
      var sx = b.left ? x + b.lw + b.gap + b.rMax : x + b.rMax, sy = y + b.h / 2;
      drawSphere(sx, sy, r, Math.sin(t * 4.2 + b.phase) * 0.05, lightAt(sx, sy, t), b.z, pic(b));
      if (b.bare) { ctx.globalAlpha = 1; return; }
      var lx = b.left ? x : x + b.rMax * 2 + b.gap, ly = y + (b.h - b.lh) / 2;
      roundRect(lx, ly, b.lw, b.lh, b.lh / 2);
      ctx.fillStyle = 'rgba(255,255,255,' + (0.62 - 0.2 * b.z).toFixed(3) + ')'; ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 1; ctx.stroke();
      var tx = lx + b.padX;
      if (b.ad) {
        roundRect(tx - 3, ly + 5, b.tagW - 6, b.lh - 10, (b.lh - 10) / 2);
        ctx.fillStyle = 'rgba(255,196,84,0.95)'; ctx.fill();
        ctx.fillStyle = '#4a2c00'; ctx.fillText('Ad', tx + 1, ly + b.lh / 2 + 1);
        tx += b.tagW;
      }
      ctx.fillStyle = 'rgba(16,52,82,' + (0.9 - 0.3 * b.z).toFixed(3) + ')';
      ctx.fillText(b.text, tx, ly + b.lh / 2 + 1);
      ctx.globalAlpha = 1;
    }

    function frame(now, dt) {
      var t = now / 1000;
      drawWater(t);
      for (var f = 0; f < deep.length; f++) {
        var e = deep[f];
        e.y -= e.speed * dt;
        if (e.y < -20) { deep[f] = makeDeep(H + 20); continue; }
        drawDeep(e, t);
      }
      for (var i = 0; i < dots.length; i++) {
        var d = dots[i];
        d.y -= d.speed * dt; d.x += Math.sin(t * 2 + d.phase) * 0.25;
        if (d.y < -10) { dots[i] = makeDot(H + 10); continue; }
        drawDot(d);
      }
      ctx.font = font(); ctx.textBaseline = 'middle';
      for (var k = 0; k < bubbles.length; k++) {
        var b = bubbles[k];
        b.y -= climb(b, dt);
        if (b.y < -b.h - 10) { bubbles[k] = makeBubble(H + 10 + Math.random() * 60); continue; }
        drawBubble(b, t);
      }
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
        bubbles[i] = makeBubble(H + 10 + Math.random() * 60);
        if (app.startIdea(idea.task, idea.opt)) {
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
    return { pause: pause, play: play, hit: hit, frame: frame, count: function () { return bubbles.length; }, rects: function () { return bubbles.map(function (b) { return { x: b.rx, y: b.ry, w: b.w, h: b.h, a: b.alpha, ad: b.ad }; }); } };
  }

  return { starters: starters, shorten: shorten, start: start, icons: ICONS };
});
