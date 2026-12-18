/* SchafferAI live background: drifting light orbs and a slow constellation.
 * Plain canvas, no network calls. Holds still for prefers-reduced-motion
 * and pauses while the tab is hidden. */
(function () {
  'use strict';
  var canvas = document.getElementById('pb-bg');
  if (!canvas || !canvas.getContext) return;
  var ctx = canvas.getContext('2d');
  if (!ctx) return;

  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
  var W = 0, H = 0, DPR = 1, t = 0, raf = 0, last = 0;

  var ORBS = [
    { c: [56, 189, 248], r: 0.55, x: 0.18, y: 0.22, sx: 0.00011, sy: 0.00009, p: 0.0 },
    { c: [167, 139, 250], r: 0.50, x: 0.82, y: 0.30, sx: 0.00008, sy: 0.00012, p: 1.7 },
    { c: [45, 212, 191], r: 0.45, x: 0.50, y: 0.85, sx: 0.00010, sy: 0.00007, p: 3.1 },
    { c: [244, 114, 182], r: 0.32, x: 0.70, y: 0.70, sx: 0.00013, sy: 0.00010, p: 4.4 }
  ];
  var dots = [];

  function size() {
    DPR = Math.min(window.devicePixelRatio || 1, 1.5);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    var n = Math.round(Math.min(70, Math.max(28, W * H / 26000)));
    dots = [];
    for (var i = 0; i < n; i++) {
      dots.push({
        x: Math.random() * W, y: Math.random() * H,
        vx: (Math.random() - 0.5) * 0.18, vy: (Math.random() - 0.5) * 0.18,
        r: Math.random() * 1.4 + 0.6
      });
    }
  }

  function draw() {
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#060a14';
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'lighter';
    var m = Math.max(W, H);
    ORBS.forEach(function (o) {
      var x = (o.x + Math.sin(t * o.sx * 6 + o.p) * 0.16) * W;
      var y = (o.y + Math.cos(t * o.sy * 6 + o.p) * 0.14) * H;
      var r = o.r * m * (0.9 + Math.sin(t * 0.0004 + o.p) * 0.1);
      var g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(' + o.c.join(',') + ',0.34)');
      g.addColorStop(0.45, 'rgba(' + o.c.join(',') + ',0.10)');
      g.addColorStop(1, 'rgba(' + o.c.join(',') + ',0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    });
    ctx.globalCompositeOperation = 'source-over';
    var LINK = 130;
    for (var i = 0; i < dots.length; i++) {
      var a = dots[i];
      for (var j = i + 1; j < dots.length; j++) {
        var b = dots[j], dx = a.x - b.x, dy = a.y - b.y, d = dx * dx + dy * dy;
        if (d < LINK * LINK) {
          ctx.strokeStyle = 'rgba(186,230,253,' + (0.16 * (1 - Math.sqrt(d) / LINK)).toFixed(3) + ')';
          ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        }
      }
    }
    ctx.fillStyle = 'rgba(224,242,254,0.55)';
    dots.forEach(function (p) { ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill(); });
  }

  function step(now) {
    raf = requestAnimationFrame(step);
    if (now - last < 33) return; // about 30 frames a second is plenty
    var dt = last ? Math.min(now - last, 100) : 33;
    last = now; t += dt;
    dots.forEach(function (p) {
      p.x += p.vx * dt / 16; p.y += p.vy * dt / 16;
      if (p.x < -20) p.x = W + 20; else if (p.x > W + 20) p.x = -20;
      if (p.y < -20) p.y = H + 20; else if (p.y > H + 20) p.y = -20;
    });
    draw();
  }

  function play() {
    cancelAnimationFrame(raf); raf = 0; last = 0;
    if ((reduce && reduce.matches) || document.hidden) { draw(); return; }
    raf = requestAnimationFrame(step);
  }

  size(); draw(); play();
  var rt = 0;
  window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { size(); draw(); }, 150); });
  document.addEventListener('visibilitychange', play);
  if (reduce && reduce.addEventListener) reduce.addEventListener('change', play);
  document.documentElement.classList.add('has-live-bg');
})();
