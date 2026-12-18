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
      return { x: Math.random() * W, y: y, r: 1.5 + Math.random() * 4, speed: 20 + Math.random() * 40, phase: Math.random() * 6.28 };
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

    function drawWater(t) {
      var g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#eaf8ff'); g.addColorStop(0.35, '#bfe8f7'); g.addColorStop(0.75, '#86cbe6'); g.addColorStop(1, '#5fb2d6');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      // Light rays slanting down from the surface.
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (var i = 0; i < 5; i++) {
        var cx = W * (0.1 + i * 0.2) + Math.sin(t * 0.15 + i * 1.7) * W * 0.04;
        var spread = W * 0.05 + i * 8;
        var rg = ctx.createLinearGradient(0, 0, 0, H * 0.85);
        rg.addColorStop(0, 'rgba(255,255,255,0.20)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = rg;
        ctx.beginPath(); ctx.moveTo(cx - spread * 0.4, 0); ctx.lineTo(cx + spread * 0.4, 0);
        ctx.lineTo(cx + spread * 2.4 + W * 0.08, H * 0.85); ctx.lineTo(cx + spread * 0.6 + W * 0.08, H * 0.85); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
      // Shimmering surface band.
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      for (var b = 0; b < 2; b++) {
        ctx.beginPath(); ctx.moveTo(0, 0);
        for (var x = 0; x <= W + 20; x += 20) ctx.lineTo(x, 14 + b * 10 + Math.sin(x * 0.012 + t * (0.6 + b * 0.3) + b) * 6);
        ctx.lineTo(W, 0); ctx.closePath(); ctx.fill();
      }
    }

    function drawDot(d) {
      ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, 6.283);
      ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 1; ctx.stroke();
    }

    function drawBubble(b, t) {
      var x = b.x + Math.sin(t * b.freq + b.phase) * b.sway - b.w / 2;
      var y = b.y;
      var a = Math.max(0, Math.min(1, (H - y) / 120, (y - 30) / 160));
      x = Math.max(4, Math.min(W - b.w - 4, x));
      b.rx = x; b.ry = y; b.alpha = a;
      if (a <= 0) return;
      ctx.globalAlpha = a;
      roundRect(x, y, b.w, b.h, b.h / 2);
      var g = ctx.createLinearGradient(0, y, 0, y + b.h);
      g.addColorStop(0, 'rgba(255,255,255,0.62)'); g.addColorStop(1, 'rgba(255,255,255,0.28)');
      ctx.fillStyle = g; ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 1.2; ctx.stroke();
      // Small highlight, like light on a bubble.
      ctx.beginPath(); ctx.ellipse(x + b.h * 0.55, y + b.h * 0.3, b.h * 0.22, b.h * 0.1, -0.3, 0, 6.283);
      ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fill();
      ctx.fillStyle = 'rgba(20,60,90,0.78)';
      ctx.fillText(b.text, x + (b.w - ctx.measureText(b.text).width) / 2, y + b.h / 2 + 1);
      ctx.globalAlpha = 1;
    }

    function frame(now, dt) {
      var t = now / 1000;
      drawWater(t);
      for (var i = 0; i < dots.length; i++) {
        var d = dots[i];
        d.y -= d.speed * dt; d.x += Math.sin(t + d.phase) * 0.2;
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
