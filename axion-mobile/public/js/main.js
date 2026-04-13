/**
 * AXION Platform v2.0 — main.js
 * App state · UI system · Bootstrap · Main loop
 */
'use strict';

/* ══════════════════════════════════════════════════════
   GLOBAL STATE
══════════════════════════════════════════════════════ */
var APP = {
  tab:         'builder',
  gyroEnabled: false,
  initialized: false,
  activeGame:  null,   // 'space' | 'racing' | null
  vrMode:      false   // VR split-screen active
};

var PALETTE = [
  '#f8f4f0','#d4c8bc','#9098b0','#e84040','#c02828',
  '#781818','#d09030','#28c870','#2878d0','#9060c8',
  '#181818','#101018','#d0d028','#e07028','#8890a8','#304040'
];

/* ══════════════════════════════════════════════════════
   UI SYSTEM
══════════════════════════════════════════════════════ */
var UI = (function () {

  function switchTab(name) {
    try {
      APP.tab = name;
      document.querySelectorAll('.view').forEach(function (v) { v.classList.remove('active'); });
      document.querySelectorAll('.tab-btn').forEach(function (b) { b.classList.remove('active'); });

      var viewEl = document.getElementById('view-' + name);
      var tabEl  = document.getElementById('tab-' + name);
      if (viewEl) viewEl.classList.add('active');
      if (tabEl)  tabEl.classList.add('active');

      // Give layout time to settle then resize
      requestAnimationFrame(function () {
        requestAnimationFrame(function () {
          try {
            if (name === 'builder' && typeof Builder !== 'undefined') {
              Builder.forceResize();
            } else if (name === 'store' && typeof Store !== 'undefined') {
              Store.forceResize();
            }
          } catch (e) { console.error('[AXION] switchTab resize:', e.message); }
        });
      });
    } catch (e) { console.error('[AXION] switchTab:', e.message); }
  }

  function toggleVR() {
    try {
      APP.vrMode = !APP.vrMode;

      // Update topbar VR button
      var btn = document.getElementById('btn-vr');
      if (btn) btn.classList.toggle('active', APP.vrMode);

      // Update game VR button
      var gameVrBtn = document.getElementById('game-vr-btn');
      if (gameVrBtn) gameVrBtn.classList.toggle('active', APP.vrMode);

      // Toggle VR visual class on builder viewport
      var bvp = document.getElementById('b-viewport');
      if (bvp) bvp.classList.toggle('vr-mode-active', APP.vrMode);

      // Toggle VR visual class on game container
      var gc = document.getElementById('game-container');
      if (gc) gc.classList.toggle('vr-mode-active', APP.vrMode);

      // Force resize so renderers adapt
      requestAnimationFrame(function () {
        try {
          if (APP.tab === 'builder' && typeof Builder !== 'undefined') Builder.forceResize();
          if (APP.activeGame === 'space'  && typeof SpaceGame  !== 'undefined') SpaceGame.forceResize();
          if (APP.activeGame === 'racing' && typeof RacingGame !== 'undefined') RacingGame.forceResize();
        } catch (e) { console.error('[AXION] VR resize:', e.message); }
      });

      console.log('[AXION] VR mode:', APP.vrMode);
    } catch (e) { console.error('[AXION] toggleVR:', e.message); }
  }

  function toggleESP() {
    var p = document.getElementById('esp-panel');
    if (p) p.classList.toggle('open');
  }

  function toggleGyro() {
    APP.gyroEnabled = !APP.gyroEnabled;
    var btn = document.getElementById('btn-gyro');
    if (btn) btn.classList.toggle('active', APP.gyroEnabled);
    if (APP.gyroEnabled) {
      GYRO.enable();
    } else {
      GYRO.disable();
    }
  }

  function toggleFullscreen() {
    try {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen();
      } else {
        document.exitFullscreen();
      }
    } catch (e) { console.error('[AXION] Fullscreen:', e.message); }
  }

  document.addEventListener('fullscreenchange', function () {
    var btn = document.getElementById('btn-fs');
    if (btn) btn.textContent = document.fullscreenElement ? '⛶ EXIT' : '⛶';
  });

  return {
    switchTab:        switchTab,
    toggleESP:        toggleESP,
    toggleGyro:       toggleGyro,
    toggleFullscreen: toggleFullscreen,
    toggleVR:         toggleVR
  };
}());

/* ══════════════════════════════════════════════════════
   GYROSCOPE (DeviceOrientation) — with iOS permission
══════════════════════════════════════════════════════ */
var GYRO = (function () {
  var data    = { x: 0, y: 0, active: false };
  var handler = null;
  var baseAlpha = null;  // calibration baseline

  function enable() {
    // iOS 13+ requires explicit permission from a user gesture
    if (typeof DeviceOrientationEvent !== 'undefined' &&
        typeof DeviceOrientationEvent.requestPermission === 'function') {
      // Show our custom prompt (must be triggered from a user tap)
      showIOSPrompt();
    } else if (typeof DeviceOrientationEvent !== 'undefined') {
      // Android / non-iOS — attach directly
      attach();
    } else {
      console.warn('[GYRO] DeviceOrientationEvent not supported on this device.');
      data.active = false;
      var btn = document.getElementById('btn-gyro');
      if (btn) btn.classList.remove('active');
      APP.gyroEnabled = false;
    }
  }

  function showIOSPrompt() {
    var prompt = document.getElementById('gyro-prompt');
    if (prompt) prompt.style.display = 'flex';
    var allowBtn  = document.getElementById('gyro-allow-btn');
    var cancelBtn = document.getElementById('gyro-cancel-btn');
    if (allowBtn) allowBtn.onclick = function () {
      if (prompt) prompt.style.display = 'none';
      DeviceOrientationEvent.requestPermission().then(function (perm) {
        if (perm === 'granted') {
          attach();
        } else {
          data.active = false;
          APP.gyroEnabled = false;
          var btn = document.getElementById('btn-gyro');
          if (btn) btn.classList.remove('active');
        }
      }).catch(function (err) {
        console.warn('[GYRO] Permission error:', err);
        data.active = false;
        APP.gyroEnabled = false;
        var btn = document.getElementById('btn-gyro');
        if (btn) btn.classList.remove('active');
      });
    };
    if (cancelBtn) cancelBtn.onclick = function () {
      if (prompt) prompt.style.display = 'none';
      data.active = false;
      APP.gyroEnabled = false;
      var btn = document.getElementById('btn-gyro');
      if (btn) btn.classList.remove('active');
    };
  }

  function attach() {
    baseAlpha = null;
    handler = function (e) {
      // gamma = left/right tilt (-90 to 90), beta = front/back tilt (-180 to 180)
      var gamma = e.gamma || 0;
      var beta  = e.beta  || 0;
      // Clamp beta to usable range (-45 to 45 for forward/back)
      beta = Math.max(-45, Math.min(45, beta));
      data.x = gamma / 45;   // -1 to 1 (left/right)
      data.y = beta  / 45;   // -1 to 1 (forward/back)
      data.active = true;
    };
    window.addEventListener('deviceorientation', handler, true);
    data.active = true;
    var badge = document.getElementById('sp-gyro-badge');
    if (badge) badge.classList.add('visible');
    console.log('[GYRO] Attached successfully');
  }

  function disable() {
    if (handler) window.removeEventListener('deviceorientation', handler, true);
    handler   = null;
    data.active = false;
    baseAlpha   = null;
    var badge = document.getElementById('sp-gyro-badge');
    if (badge) badge.classList.remove('visible');
  }

  function get() { return data; }

  return { enable: enable, disable: disable, get: get, attach: attach };
}());

/* ══════════════════════════════════════════════════════
   GAME OVERLAY CONTROLLER
══════════════════════════════════════════════════════ */
var GameOverlay = (function () {

  function open(gameId) {
    var overlay = document.getElementById('game-overlay');
    if (!overlay) return;

    // Hide all HUDs
    document.querySelectorAll('.game-hud').forEach(function (h) { h.style.display = 'none'; });

    var hud = document.getElementById('hud-' + gameId);
    if (hud) hud.style.display = 'block';

    var titleBar = document.getElementById('game-title-bar');
    if (titleBar) titleBar.textContent = gameId === 'space' ? '🪐 SPACE EXPLORATION' : '🏎️ ENDLESS RACING';

    var hint = document.getElementById('game-controls-hint');
    if (hint) {
      hint.textContent = gameId === 'space'
        ? 'WASD · Mouse · Q/E Roll · Shift Boost'
        : 'Arrow Keys · ← → Change Lane · ↑↓ Speed';
    }

    overlay.classList.add('open');
    APP.activeGame = gameId;

    // Wait for overlay to be visible, then init game
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        try {
          if (gameId === 'space' && typeof SpaceGame !== 'undefined') {
            SpaceGame.init();
          } else if (gameId === 'racing' && typeof RacingGame !== 'undefined') {
            RacingGame.init();
          }
        } catch (e) { console.error('[AXION] Game init error:', e.message); }
      });
    });
  }

  function close() {
    var overlay = document.getElementById('game-overlay');
    if (!overlay) return;
    overlay.classList.remove('open');

    // Stop active game
    try {
      if (APP.activeGame === 'space' && typeof SpaceGame !== 'undefined') SpaceGame.stop();
      if (APP.activeGame === 'racing' && typeof RacingGame !== 'undefined') RacingGame.stop();
    } catch (e) {}

    APP.activeGame = null;
  }

  return { open: open, close: close };
}());

/* ══════════════════════════════════════════════════════
   BOOTSTRAP
══════════════════════════════════════════════════════ */
window.addEventListener('load', function () {
  console.log('[AXION] Platform v2.0 booting…');

  // ── Wire tab buttons ──
  document.querySelectorAll('.tab-btn[data-tab]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      UI.switchTab(btn.getAttribute('data-tab'));
    });
  });

  // ── Wire toolbar buttons ──
  var btnGyro  = document.getElementById('btn-gyro');
  var btnEsp   = document.getElementById('btn-esp');
  var btnFs    = document.getElementById('btn-fs');
  var btnVr    = document.getElementById('btn-vr');
  var gameVrBtn = document.getElementById('game-vr-btn');
  var epClose  = document.getElementById('ep-close');
  var backBtn  = document.getElementById('game-back-btn');
  var btnSidebar = document.getElementById('btn-sidebar');
  var btnSidebarClose = document.getElementById('btn-sidebar-close');
  var sidebarOverlay = document.getElementById('b-sidebar-overlay');

  // Sidebar toggle for mobile
  function openSidebar() {
    var sb = document.getElementById('b-sidebar');
    if (sb) sb.classList.add('open');
    if (sidebarOverlay) sidebarOverlay.classList.add('active');
  }
  function closeSidebar() {
    var sb = document.getElementById('b-sidebar');
    if (sb) sb.classList.remove('open');
    if (sidebarOverlay) sidebarOverlay.classList.remove('active');
  }
  if (btnSidebar)      btnSidebar.addEventListener('click', openSidebar);
  if (btnSidebarClose) btnSidebarClose.addEventListener('click', closeSidebar);
  if (sidebarOverlay)  sidebarOverlay.addEventListener('click', closeSidebar);

  if (btnGyro)   btnGyro.addEventListener('click', UI.toggleGyro);
  if (btnEsp)    btnEsp.addEventListener('click', UI.toggleESP);
  if (btnFs)     btnFs.addEventListener('click', UI.toggleFullscreen);
  if (btnVr)     btnVr.addEventListener('click', UI.toggleVR);
  if (gameVrBtn) gameVrBtn.addEventListener('click', UI.toggleVR);
  if (epClose) epClose.addEventListener('click', function () {
    var p = document.getElementById('esp-panel');
    if (p) p.classList.remove('open');
  });
  if (backBtn) backBtn.addEventListener('click', GameOverlay.close);

  // ── Wire store cards ──
  document.querySelectorAll('.game-card').forEach(function (card) {
    var gameId = card.getAttribute('data-game');
    var launchBtn = card.querySelector('.card-launch');
    if (launchBtn) {
      launchBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        GameOverlay.open(gameId);
      });
    }
    card.addEventListener('click', function () { GameOverlay.open(gameId); });
  });

  // ── Builder sidebar buttons ──
  document.querySelectorAll('.tool-btn[data-tool]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      if (typeof Builder !== 'undefined') Builder.setTool(btn.getAttribute('data-tool'));
    });
  });
  document.querySelectorAll('.cam-btn[data-view]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      if (typeof Builder !== 'undefined') Builder.setView(btn.getAttribute('data-view'));
    });
  });

  var btnClear = document.getElementById('btn-clear');
  var btnDemo  = document.getElementById('btn-demo');
  var btnGltf  = document.getElementById('btn-export-gltf');
  var btnJson  = document.getElementById('btn-export-json');

  if (btnClear) btnClear.addEventListener('click', function () { if (typeof Builder !== 'undefined') Builder.clearScene(); });
  if (btnDemo)  btnDemo.addEventListener('click',  function () { if (typeof Builder !== 'undefined') Builder.loadDemo(); });
  if (btnGltf)  btnGltf.addEventListener('click',  function () { if (typeof Builder !== 'undefined') Builder.exportGLTF(); });
  if (btnJson)  btnJson.addEventListener('click',  function () { if (typeof Builder !== 'undefined') Builder.exportJSON(); });

  // ── Loading animation ──
  var bar = document.getElementById('ld-bar');
  var statusEl = document.getElementById('ld-status');
  var steps = [
    [0,   'Initializing renderer…'],
    [30,  'Loading Three.js scene…'],
    [55,  'Building voxel grid…'],
    [75,  'Configuring input system…'],
    [90,  'Starting game store…'],
    [100, 'Ready!']
  ];
  var si = 0;
  var loadInterval = setInterval(function () {
    if (si < steps.length) {
      if (bar) bar.style.width = steps[si][0] + '%';
      if (statusEl) statusEl.textContent = steps[si][1];
      si++;
    } else {
      clearInterval(loadInterval);
    }
  }, 220);

  // ── Initialize modules after DOM is ready ──
  requestAnimationFrame(function () {
    try {
      if (typeof Builder !== 'undefined') {
        Builder.init();
      }
    } catch (e) { console.error('[AXION] Builder init:', e.message); }
    try {
      if (typeof Store !== 'undefined') Store.init();
    } catch (e) { console.error('[AXION] Store init:', e.message); }
    try {
      if (typeof ESP !== 'undefined') ESP.init();
    } catch (e) { console.error('[AXION] ESP init:', e.message); }
  });

  // ── Hide loading screen ──
  setTimeout(function () {
    var ld = document.getElementById('loading');
    if (ld) {
      ld.style.transition = 'opacity 0.6s ease';
      ld.style.opacity    = '0';
      setTimeout(function () {
        if (ld) ld.style.display = 'none';
        APP.initialized = true;
        requestAnimationFrame(mainLoop);
        console.log('[AXION] Main loop started');
      }, 650);
    }
  }, 1400);
});

/* ══════════════════════════════════════════════════════
   MAIN LOOP
══════════════════════════════════════════════════════ */
var _lastTime = 0;

function mainLoop(ts) {
  requestAnimationFrame(mainLoop);
  try {
    var dt = Math.min((ts - _lastTime) / 1000, 0.05);
    _lastTime = ts;

    if (APP.tab === 'builder' && typeof Builder !== 'undefined') {
      Builder.render();
    } else if (APP.tab === 'store' && typeof Store !== 'undefined') {
      Store.render();
    }

    if (APP.activeGame === 'space' && typeof SpaceGame !== 'undefined') {
      SpaceGame.update(dt);
    } else if (APP.activeGame === 'racing' && typeof RacingGame !== 'undefined') {
      RacingGame.update(dt);
    }
  } catch (e) {
    console.error('[AXION] loop error:', e.message);
  }
}

// Window resize
window.addEventListener('resize', function () {
  try {
    if (APP.tab === 'builder' && typeof Builder !== 'undefined') Builder.forceResize();
    if (APP.tab === 'store'   && typeof Store   !== 'undefined') Store.forceResize();
    if (APP.activeGame === 'space'  && typeof SpaceGame   !== 'undefined') SpaceGame.forceResize();
    if (APP.activeGame === 'racing' && typeof RacingGame  !== 'undefined') RacingGame.forceResize();
  } catch (e) { console.error('[AXION] resize:', e.message); }
});
