/**
 * AXION Platform v2.0 — store.js
 * Animated star-field canvas background for Game Store
 */
'use strict';

var Store = (function () {

  var canvas  = null;
  var ctx     = null;
  var stars   = [];
  var nebulas = [];
  var ready   = false;

  function init() {
    canvas = document.getElementById('store-canvas');
    if (!canvas) return;
    ctx = canvas.getContext('2d');
    forceResize();
    generateStars();
    ready = true;
    console.log('[Store] Initialized');
  }

  function generateStars() {
    stars = [];
    var count = Math.floor((canvas.width * canvas.height) / 1800);
    for (var i = 0; i < count; i++) {
      stars.push({
        x:    Math.random() * canvas.width,
        y:    Math.random() * canvas.height,
        r:    Math.random() * 1.5 + 0.3,
        speed: Math.random() * 0.3 + 0.05,
        blink: Math.random() * Math.PI * 2,
        blinkSpeed: Math.random() * 0.03 + 0.01,
        opacity: Math.random() * 0.6 + 0.2
      });
    }

    // Nebula blobs
    nebulas = [];
    for (var j = 0; j < 4; j++) {
      nebulas.push({
        x:  Math.random() * canvas.width,
        y:  Math.random() * canvas.height,
        rx: 150 + Math.random() * 200,
        ry: 80  + Math.random() * 120,
        rot: Math.random() * Math.PI,
        hue: [220, 280, 350, 10][j]
      });
    }
  }

  function forceResize() {
    if (!canvas) { init(); return; }
    var parent = canvas.parentElement;
    if (!parent) return;
    var w = parent.clientWidth  || window.innerWidth;
    var h = parent.clientHeight || window.innerHeight;
    if (w === 0 || h === 0) return;
    canvas.width  = w;
    canvas.height = h;
    generateStars();
  }

  var _t = 0;
  function render() {
    if (!ctx || !canvas || !ready) return;
    _t += 0.005;

    // Background
    ctx.fillStyle = '#080710';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Nebulas
    nebulas.forEach(function (n) {
      ctx.save();
      ctx.translate(n.x + Math.sin(_t * 0.2) * 20, n.y + Math.cos(_t * 0.15) * 15);
      ctx.rotate(n.rot);
      var grad = ctx.createRadialGradient(0, 0, 0, 0, 0, n.rx);
      grad.addColorStop(0, 'hsla(' + n.hue + ',60%,30%,0.08)');
      grad.addColorStop(1, 'transparent');
      ctx.scale(1, n.ry / n.rx);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, n.rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });

    // Stars
    stars.forEach(function (s) {
      s.blink += s.blinkSpeed;
      var alpha = s.opacity * (0.5 + 0.5 * Math.sin(s.blink));
      // Slowly scroll stars
      s.y -= s.speed * 0.3;
      if (s.y < 0) { s.y = canvas.height; s.x = Math.random() * canvas.width; }

      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,' + alpha + ')';
      ctx.fill();

      // Occasional twinkle cross
      if (s.r > 1.2) {
        ctx.strokeStyle = 'rgba(255,255,255,' + (alpha * 0.4) + ')';
        ctx.lineWidth = 0.5;
        var len = s.r * 3;
        ctx.beginPath();
        ctx.moveTo(s.x - len, s.y); ctx.lineTo(s.x + len, s.y);
        ctx.moveTo(s.x, s.y - len); ctx.lineTo(s.x, s.y + len);
        ctx.stroke();
      }
    });

    // Orbital ring decorations (background)
    drawOrbitalRings();
  }

  function drawOrbitalRings() {
    var cx = canvas.width  * 0.5;
    var cy = canvas.height * 0.5;

    for (var i = 0; i < 3; i++) {
      var r = 120 + i * 100;
      var angle = _t * (0.1 + i * 0.04);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle);
      ctx.scale(2.5, 0.5);
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(192,57,43,0.04)';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Satellite dot on ring
      var sx = Math.cos(_t * (0.2 + i * 0.05)) * r;
      var sy = Math.sin(_t * (0.2 + i * 0.05)) * r;
      ctx.restore();

      ctx.save();
      ctx.translate(cx + sx * 2.5, cy + sy * 0.5);
      ctx.beginPath();
      ctx.arc(0, 0, 2, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(231,76,60,0.5)';
      ctx.fill();
      ctx.restore();
    }
  }

  return {
    init:        init,
    render:      render,
    forceResize: forceResize
  };
}());
