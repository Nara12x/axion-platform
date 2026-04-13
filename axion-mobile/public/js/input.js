/**
 * AXION Platform v2.0 — input.js
 * Unified Input Abstraction Layer
 * Supports: Keyboard · Mouse · ESP32 (real + simulated)
 */
'use strict';

/* ══════════════════════════════════════════════════════
   INPUT — unified abstraction
══════════════════════════════════════════════════════ */
var INPUT = (function () {

  // ── Keyboard state ──────────────────────────────────
  var keys = {};
  document.addEventListener('keydown', function (e) {
    keys[e.code] = true;
    keys[e.key]  = true;
  });
  document.addEventListener('keyup', function (e) {
    keys[e.code] = false;
    keys[e.key]  = false;
  });
  document.addEventListener('contextmenu', function (e) {
    if (e.target.tagName === 'CANVAS') e.preventDefault();
  });

  // ── Mouse state ──────────────────────────────────────
  var mouse = {
    x: 0, y: 0,
    dx: 0, dy: 0,
    buttons: [false, false, false],
    locked: false,
    wheelDelta: 0
  };

  document.addEventListener('mousemove', function (e) {
    mouse.x  = e.clientX;
    mouse.y  = e.clientY;
    mouse.dx = e.movementX || 0;
    mouse.dy = e.movementY || 0;
  });
  document.addEventListener('mousedown', function (e) {
    if (e.button >= 0 && e.button <= 2) mouse.buttons[e.button] = true;
  });
  document.addEventListener('mouseup', function (e) {
    if (e.button >= 0 && e.button <= 2) mouse.buttons[e.button] = false;
  });
  document.addEventListener('wheel', function (e) {
    mouse.wheelDelta += e.deltaY;
  }, { passive: true });

  document.addEventListener('pointerlockchange', function () {
    mouse.locked = !!document.pointerLockElement;
  });

  // ── Gyro (DeviceOrientation) ─────────────────────────
  var gyro = { x: 0, y: 0, active: false };

  // ── ESP32 state ──────────────────────────────────────
  var esp = {
    connected: false,
    simulating: false,
    fingers: [0, 0, 0, 0, 0],  // 0–100 flex values
    gesture: 'none',            // 'fist'|'point'|'open'|'peace'|'thumb'|'none'
    gyroX: 0,
    gyroY: 0
  };

  // ── Public API ───────────────────────────────────────
  function getKeyboard() {
    return {
      isDown: function (code) { return !!keys[code]; },
      state:  keys
    };
  }

  function getMouse() {
    var snap = {
      x: mouse.x, y: mouse.y,
      dx: mouse.dx, dy: mouse.dy,
      left:   mouse.buttons[0],
      middle: mouse.buttons[1],
      right:  mouse.buttons[2],
      wheel:  mouse.wheelDelta,
      locked: mouse.locked
    };
    mouse.dx = 0;
    mouse.dy = 0;
    mouse.wheelDelta = 0;
    return snap;
  }

  function getESP() {
    return {
      connected:  esp.connected,
      simulating: esp.simulating,
      fingers:    esp.fingers.slice(),
      gesture:    esp.gesture,
      gyroX:      esp.gyroX,
      gyroY:      esp.gyroY
    };
  }

  function setESPData(data) {
    if (!data) return;
    esp.fingers[0] = data.flex1 || 0;
    esp.fingers[1] = data.flex2 || 0;
    esp.fingers[2] = data.flex3 || 0;
    esp.fingers[3] = data.flex4 || 0;
    esp.fingers[4] = data.flex5 || 0;
    esp.gyroX      = data.x    || 0;
    esp.gyroY      = data.y    || 0;
    esp.gesture    = classifyGesture(esp.fingers);
  }

  function classifyGesture(f) {
    var t  = f[0], i = f[1], m = f[2], r = f[3], p = f[4];
    var allBent = (t > 58 && i > 58 && m > 58 && r > 58 && p > 58);
    var allOpen = (t < 42 && i < 42 && m < 42 && r < 42 && p < 42);
    var pointOnly = (i > 58 && m < 42 && r < 42 && p < 42);
    var peaceSign = (i > 58 && m > 58 && r < 42 && p < 42);
    var thumbOnly = (t > 58 && i < 42 && m < 42 && r < 42 && p < 42);
    if (allBent)   return 'fist';
    if (allOpen)   return 'open';
    if (thumbOnly) return 'thumb';
    if (pointOnly) return 'point';
    if (peaceSign) return 'peace';
    return 'none';
  }

  return {
    getKeyboard: getKeyboard,
    getMouse:    getMouse,
    getESP:      getESP,
    setESPData:  setESPData,
    _esp:        esp,
    _gyro:       gyro
  };
}());

/* ══════════════════════════════════════════════════════
   ESP32 MODULE
══════════════════════════════════════════════════════ */
var ESP = (function () {

  var ws       = null;
  var simTimer = null;
  var simStep  = 0;

  function init() {
    buildFingerBars();
    wireButtons();
    startPolling();
  }

  function buildFingerBars() {
    var wrap = document.getElementById('ep-fingers');
    if (!wrap) return;
    var labels = ['T', 'I', 'M', 'R', 'P'];
    wrap.innerHTML = '';
    labels.forEach(function (lbl, i) {
      wrap.innerHTML += [
        '<div class="ep-finger">',
        '<div class="ep-f-track"><div class="ep-f-fill" id="epf' + i + '"></div></div>',
        '<div class="ep-f-label">' + lbl + '</div>',
        '</div>'
      ].join('');
    });
  }

  function wireButtons() {
    var connectBtn = document.getElementById('ep-connect-btn');
    var simBtn     = document.getElementById('ep-sim-btn');
    if (connectBtn) connectBtn.addEventListener('click', connect);
    if (simBtn)     simBtn.addEventListener('click', toggleSim);
  }

  function connect() {
    var urlEl = document.getElementById('ws-url');
    if (!urlEl) return;
    var url = urlEl.value.trim();
    if (!url) return;

    try {
      if (ws) { ws.close(); ws = null; }
      ws = new WebSocket(url);
      ws.onopen    = function () { setStatus(true); };
      ws.onclose   = function () { setStatus(false); ws = null; };
      ws.onerror   = function () { setStatus(false); };
      ws.onmessage = function (e) {
        try {
          var d = JSON.parse(e.data);
          INPUT.setESPData(d);
          updateUI();
        } catch (_) {}
      };
    } catch (err) {
      console.warn('[AXION] ESP WebSocket error:', err.message);
    }
  }

  function toggleSim() {
    var btn = document.getElementById('ep-sim-btn');
    INPUT._esp.simulating = !INPUT._esp.simulating;
    if (INPUT._esp.simulating) {
      if (btn) { btn.textContent = '⏹ Stop Simulate'; btn.classList.add('active'); }
      runSimulation();
    } else {
      if (btn) { btn.textContent = '▶ SIMULATE INPUT'; btn.classList.remove('active'); }
      if (simTimer) { clearInterval(simTimer); simTimer = null; }
    }
  }

  function runSimulation() {
    simTimer = setInterval(function () {
      simStep += 0.04;
      // Cycle through gestures
      var phase = (simStep % (Math.PI * 2));
      var data = {
        flex1: 50 + 48 * Math.sin(simStep),
        flex2: 50 + 48 * Math.sin(simStep + 1.2),
        flex3: 50 + 48 * Math.sin(simStep + 2.4),
        flex4: 50 + 48 * Math.sin(simStep + 3.6),
        flex5: 50 + 48 * Math.sin(simStep + 4.8),
        x:  Math.sin(simStep * 0.5) * 30,
        y:  Math.cos(simStep * 0.5) * 20
      };
      INPUT.setESPData(data);
      updateUI();
    }, 50);
  }

  function startPolling() {
    setInterval(function () {
      if (INPUT._esp.simulating || (ws && ws.readyState === WebSocket.OPEN)) return;
      // Poll server for latest ESP data
      fetch('/gyro-data')
        .then(function (r) { return r.json(); })
        .then(function (d) {
          if (d.ts && d.ts > 0) {
            INPUT.setESPData(d);
            updateUI();
          }
        })
        .catch(function () {});
    }, 100);
  }

  function updateUI() {
    var esp = INPUT._esp;
    // Update finger bars
    for (var i = 0; i < 5; i++) {
      var bar = document.getElementById('epf' + i);
      if (bar) bar.style.height = Math.max(0, Math.min(100, esp.fingers[i])) + '%';
    }
    // Update gesture label
    var gestEl = document.getElementById('ep-gesture');
    var gestMap = {
      fist:  '✊ FIST — MELEE',
      point: '☝ POINT — SHOOT',
      open:  '🖐 OPEN — SHIELD',
      peace: '✌ PEACE — DASH',
      thumb: '👍 THUMB — JUMP',
      none:  '— NO GESTURE —'
    };
    if (gestEl) gestEl.textContent = gestMap[esp.gesture] || gestMap.none;
  }

  function setStatus(connected) {
    INPUT._esp.connected = connected;
    var dot    = document.getElementById('ep-conn-dot');
    var espDot = document.getElementById('esp-dot');
    var txt    = document.getElementById('ep-status-text');
    if (dot)    { dot.classList.toggle('connected', connected); }
    if (espDot) { espDot.classList.toggle('connected', connected); }
    if (txt)    { txt.textContent = connected ? 'CONNECTED' : 'DISCONNECTED'; }
  }

  return { init: init, connect: connect, toggleSim: toggleSim };
}());

/* ══════════════════════════════════════════════════════
   TOUCH INPUT MODULE
   Exposes virtual joystick + d-pad state consumed by
   space.js and racing.js just like keyboard input.
══════════════════════════════════════════════════════ */
var TOUCH = (function () {

  // Virtual joystick state (space game)
  var leftJoy  = { x: 0, y: 0, active: false };
  var rightLook = { dx: 0, dy: 0 };
  var boostHeld = false;

  // Virtual d-pad state (racing game)
  var dpad = { up: false, down: false, left: false, right: false };

  // ── Detect coarse pointer (touch device) ──
  function isTouchDevice() {
    return window.matchMedia('(pointer: coarse)').matches ||
           ('ontouchstart' in window) ||
           (navigator.maxTouchPoints > 0);
  }

  // ── Show/hide touch controls ──
  function showSpaceControls(show) {
    var el = document.getElementById('touch-space-controls');
    if (!el) return;
    el.style.display = show ? 'block' : 'none';
    if (show) el.classList.add('active');
    else      el.classList.remove('active');
  }
  function showRacingControls(show) {
    var el = document.getElementById('touch-racing-controls');
    if (!el) return;
    el.style.display = show ? 'flex' : 'none';
    if (show) el.classList.add('active');
    else      el.classList.remove('active');
  }

  // ══════════════════════════════
  //  JOYSTICK (Space game)
  // ══════════════════════════════
  function initSpaceJoystick() {
    if (!isTouchDevice()) return;

    var leftZone  = document.getElementById('joy-left-zone');
    var leftBase  = document.getElementById('joy-left-base');
    var leftKnob  = document.getElementById('joy-left-knob');
    var rightZone = document.getElementById('joy-right-zone');
    var boostBtn  = document.getElementById('touch-boost-btn');

    if (!leftZone || !rightZone) return;

    // ── Left joystick (move) ──
    var leftId = null, leftOrigin = { x: 0, y: 0 };
    var RADIUS = 55;

    leftZone.addEventListener('touchstart', function (e) {
      e.preventDefault();
      var t = e.changedTouches[0];
      leftId = t.identifier;
      var rect = leftZone.getBoundingClientRect();
      leftOrigin.x = rect.left + rect.width  / 2;
      leftOrigin.y = rect.top  + rect.height / 2;
      leftJoy.active = true;
    }, { passive: false });

    leftZone.addEventListener('touchmove', function (e) {
      e.preventDefault();
      for (var i = 0; i < e.changedTouches.length; i++) {
        var t = e.changedTouches[i];
        if (t.identifier !== leftId) continue;
        var dx = t.clientX - leftOrigin.x;
        var dy = t.clientY - leftOrigin.y;
        var dist = Math.sqrt(dx*dx + dy*dy);
        var clamp = Math.min(dist, RADIUS);
        var angle = Math.atan2(dy, dx);
        leftJoy.x = (clamp / RADIUS) * Math.cos(angle);
        leftJoy.y = (clamp / RADIUS) * Math.sin(angle);
        // Move knob visually
        if (leftKnob) {
          var kx = Math.cos(angle) * clamp;
          var ky = Math.sin(angle) * clamp;
          leftKnob.style.transform = 'translate(calc(-50% + ' + kx + 'px), calc(-50% + ' + ky + 'px))';
        }
      }
    }, { passive: false });

    function endLeftJoy(e) {
      for (var i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === leftId) {
          leftId = null;
          leftJoy.x = 0; leftJoy.y = 0; leftJoy.active = false;
          if (leftKnob) leftKnob.style.transform = 'translate(-50%,-50%)';
        }
      }
    }
    leftZone.addEventListener('touchend',    endLeftJoy, { passive: false });
    leftZone.addEventListener('touchcancel', endLeftJoy, { passive: false });

    // ── Right zone (look drag) ──
    var rightId = null, rightLast = { x: 0, y: 0 };
    rightZone.addEventListener('touchstart', function (e) {
      e.preventDefault();
      var t = e.changedTouches[0];
      rightId = t.identifier;
      rightLast.x = t.clientX;
      rightLast.y = t.clientY;
    }, { passive: false });

    rightZone.addEventListener('touchmove', function (e) {
      e.preventDefault();
      for (var i = 0; i < e.changedTouches.length; i++) {
        var t = e.changedTouches[i];
        if (t.identifier !== rightId) continue;
        rightLook.dx += (t.clientX - rightLast.x) * 0.006;
        rightLook.dy += (t.clientY - rightLast.y) * 0.006;
        rightLast.x = t.clientX;
        rightLast.y = t.clientY;
      }
    }, { passive: false });

    function endRightLook(e) {
      for (var i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === rightId) { rightId = null; }
      }
    }
    rightZone.addEventListener('touchend',    endRightLook, { passive: false });
    rightZone.addEventListener('touchcancel', endRightLook, { passive: false });

    // ── Boost button ──
    if (boostBtn) {
      boostBtn.addEventListener('touchstart', function (e) { e.preventDefault(); boostHeld = true;  }, { passive: false });
      boostBtn.addEventListener('touchend',   function (e) { e.preventDefault(); boostHeld = false; }, { passive: false });
      boostBtn.addEventListener('touchcancel',function (e) { e.preventDefault(); boostHeld = false; }, { passive: false });
    }
  }

  // ══════════════════════════════
  //  D-PAD (Racing game)
  // ══════════════════════════════
  function initRacingDpad() {
    if (!isTouchDevice()) return;

    var btnMap = {
      'dpad-up':    function (v) { dpad.up    = v; },
      'dpad-down':  function (v) { dpad.down  = v; },
      'dpad-left':  function (v) { dpad.left  = v; },
      'dpad-right': function (v) { dpad.right = v; }
    };

    Object.keys(btnMap).forEach(function (id) {
      var btn = document.getElementById(id);
      if (!btn) return;
      var set = btnMap[id];
      btn.addEventListener('touchstart',  function (e) { e.preventDefault(); set(true);  btn.classList.add('pressed');    }, { passive: false });
      btn.addEventListener('touchend',    function (e) { e.preventDefault(); set(false); btn.classList.remove('pressed'); }, { passive: false });
      btn.addEventListener('touchcancel', function (e) { e.preventDefault(); set(false); btn.classList.remove('pressed'); }, { passive: false });
    });

    // Swipe detection on game canvas as fallback
    var swipeStart = null;
    var gameContainer = document.getElementById('game-container');
    if (gameContainer) {
      gameContainer.addEventListener('touchstart', function (e) {
        if (e.touches.length === 1) {
          swipeStart = { x: e.touches[0].clientX, y: e.touches[0].clientY };
        }
      }, { passive: true });
      gameContainer.addEventListener('touchend', function (e) {
        if (!swipeStart || !e.changedTouches.length) return;
        var dx = e.changedTouches[0].clientX - swipeStart.x;
        var dy = e.changedTouches[0].clientY - swipeStart.y;
        swipeStart = null;
        // Only treat as swipe if significant movement
        if (Math.abs(dx) < 20 && Math.abs(dy) < 20) return;
        if (Math.abs(dx) > Math.abs(dy)) {
          // Horizontal swipe → lane change
          if (dx < 0) { dpad.left = true;  setTimeout(function(){ dpad.left  = false; }, 180); }
          else        { dpad.right = true; setTimeout(function(){ dpad.right = false; }, 180); }
        } else {
          if (dy < 0) { dpad.up   = true;  setTimeout(function(){ dpad.up   = false; }, 200); }
          else        { dpad.down = true;  setTimeout(function(){ dpad.down = false; }, 200); }
        }
      }, { passive: true });
    }
  }

  // ── Consume look delta (called per-frame by space.js) ──
  function consumeLookDelta() {
    var snap = { dx: rightLook.dx, dy: rightLook.dy };
    rightLook.dx = 0;
    rightLook.dy = 0;
    return snap;
  }

  function getJoy()   { return leftJoy; }
  function getDpad()  { return { up: dpad.up, down: dpad.down, left: dpad.left, right: dpad.right }; }
  function getBoost() { return boostHeld; }

  return {
    isTouchDevice:      isTouchDevice,
    showSpaceControls:  showSpaceControls,
    showRacingControls: showRacingControls,
    initSpaceJoystick:  initSpaceJoystick,
    initRacingDpad:     initRacingDpad,
    getJoy:             getJoy,
    getDpad:            getDpad,
    getBoost:           getBoost,
    consumeLookDelta:   consumeLookDelta
  };
}());
