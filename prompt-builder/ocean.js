/*
 * SchafferAI Prompt Builder: live ocean background.
 *
 * A bright underwater scene drawn on one canvas: light rays from the surface,
 * a shimmering surface band, small plain bubbles, and larger bubbles that each
 * carry a prompt opening taken from the builder's own question library.
 * Tapping a bubble starts the builder from that idea.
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

  function start(canvas, win, lib) {
    var ctx = canvas.getContext && canvas.getContext('2d');
    if (!ctx) return null;
    var reduce = !!(win.matchMedia && win.matchMedia('(prefers-reduced-motion: reduce)').matches);
    var texts = starters(lib);
    var order = texts.map(function (_, i) { return i; });
    for (var i = order.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var tmp = order[i]; order[i] = order[j]; order[j] = tmp; }
    var nextText = 0;
    var W = 0, H = 0, dpr = 1, small = false;
    var bubbles = [], dots = [], raf = 0, last = 0, t0 = 0, pointer = null;

    function size() {
      dpr = Math.min(win.devicePixelRatio || 1, 1.5);
      W = win.innerWidth; H = win.innerHeight;
      small = W < 640;
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function font() { return (small ? 12 : 14) + 'px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif'; }

    function makeBubble(y) {
      var idea = texts[order[nextText++ % order.length]];
      var text = idea.text;
      ctx.font = font();
      var tw = ctx.measureText(text).width;
      var padX = small ? 12 : 16, h = small ? 30 : 36;
      var w = tw + padX * 2, sway = 10 + Math.random() * 22, x = spawnX();
      // Start in clear water: try other spots, then wait further down.
      for (var tries = 0; crowded(x, w, sway, y) && tries < 40; tries++) {
        x = spawnX();
        if (tries % 8 === 7) y += h + 20;
      }
      return {
        text: text, idea: idea, w: w, h: h,
        x: x, y: y, speed: (small ? 14 : 18) + Math.random() * 16,
        sway: sway, phase: Math.random() * 6.28, freq: 0.25 + Math.random() * 0.35
      };
    }

    // On wide screens most bubbles rise in the open water beside the cards,
    // where they can be seen and tapped.
    function spawnX() {
      var side = (W - 860) / 2;
      if (side > 140 && Math.random() < 0.75) {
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
    function crowded(x, w, sway, y) {
      var s = reach(x, w, sway);
      for (var i = 0; i < bubbles.length; i++) {
        var o = bubbles[i];
        if (Math.abs(o.y - y) > o.h + 50) continue;
        var so = reach(o.x, o.w, o.sway);
        if (so[0] < s[1] && so[1] > s[0]) return true;
      }
      return false;
    }

    function makeDot(y) {
      var r = 1 + Math.pow(Math.random(), 2) * 4;
      return { x: Math.random() * W, y: y, r: r, speed: 18 + r * 12 + Math.random() * 20, phase: Math.random() * 6.28 };
    }

    function populate() {
      var nb = small ? 7 : 12, nd = small ? 22 : 40;
      bubbles = []; dots = [];
      for (var i = 0; i < nb; i++) bubbles.push(makeBubble(H * (i + Math.random()) / nb + 20));
      for (var k = 0; k < nd; k++) dots.push(makeDot(Math.random() * H));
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
    function drawWater(t) {
      var g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#d9f4fb'); g.addColorStop(0.3, '#a3dcee'); g.addColorStop(0.7, '#4fa6cf'); g.addColorStop(1, '#25719c');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (var i = 0; i < 4; i++) {
        var cx = W * (0.12 + i * 0.26) + Math.sin(t * 0.12 + i * 1.7) * W * 0.03;
        var spread = W * 0.05 + i * 6;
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

    // An idea bubble: a clear air bubble stretched around its words, bright
    // at the rim, with a curved highlight and a faint rainbow sheen.
    function drawBubble(b, t) {
      var wob = Math.sin(t * 1.6 + b.phase) * 0.6;
      var x = b.x + Math.sin(t * b.freq + b.phase) * b.sway - b.w / 2;
      var y = b.y;
      var a = Math.max(0, Math.min(1, (H - y) / 120, (y - 30) / 160));
      x = Math.max(4, Math.min(W - b.w - 4, x));
      b.rx = x; b.ry = y; b.alpha = a;
      if (a <= 0) return;
      ctx.globalAlpha = a;
      var r = b.h / 2, cx = x + b.w / 2, cy = y + r;
      roundRect(x - wob, y + wob * 0.5, b.w + wob * 2, b.h - wob, r);
      var g = ctx.createRadialGradient(cx - b.w * 0.15, cy - r * 0.4, r * 0.2, cx, cy, Math.max(b.w / 2, r));
      g.addColorStop(0, 'rgba(255,255,255,0.40)'); g.addColorStop(0.75, 'rgba(255,255,255,0.30)'); g.addColorStop(1, 'rgba(225,245,255,0.55)');
      ctx.fillStyle = g; ctx.fill();
      var rim = ctx.createLinearGradient(x, y, x + b.w, y + b.h);
      rim.addColorStop(0, 'rgba(255,255,255,0.95)'); rim.addColorStop(0.45, 'rgba(190,225,255,0.55)'); rim.addColorStop(0.7, 'rgba(255,205,240,0.45)'); rim.addColorStop(1, 'rgba(255,255,255,0.85)');
      ctx.strokeStyle = rim; ctx.lineWidth = 1.4; ctx.stroke();
      // Curved highlight along the top left, and a small glint at the bottom right.
      ctx.beginPath(); ctx.ellipse(x + r * 1.1, y + r * 0.45, r * 0.55, r * 0.16, -0.25, 0, 6.283);
      ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fill();
      ctx.beginPath(); ctx.arc(x + b.w - r * 0.7, y + b.h - r * 0.45, r * 0.09, 0, 6.283);
      ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.fill();
      ctx.fillStyle = 'rgba(16,52,82,0.86)';
      ctx.fillText(b.text, x + (b.w - ctx.measureText(b.text).width) / 2, y + b.h / 2 + 1);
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
        if (b.alpha > 0.3 && b.idea && b.idea.task && cx >= b.rx && cx <= b.rx + b.w && cy >= b.ry && cy <= b.ry + b.h) return i;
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
    return { pause: pause, play: play, hit: hit, frame: frame, count: function () { return bubbles.length; }, rects: function () { return bubbles.map(function (b) { return { x: b.rx, y: b.ry, w: b.w, h: b.h, a: b.alpha }; }); } };
  }

  return { starters: starters, shorten: shorten, start: start };
});
