/**
 * AXION Platform v2.0 — games/space.js
 * Space Exploration — Three.js 3D spaceship with planets and galaxy
 */
'use strict';

var SpaceGame = (function () {

  var renderer = null;
  var scene    = null;
  var camera   = null;
  var ready    = false;
  var active   = false;  // game is running (past start screen)
  var started  = false;  // has been initialized

  /* ── Ship state ──────────────────────────────────── */
  var ship = {
    obj:   null,   // THREE.Object3D
    vel:   null,   // THREE.Vector3
    rot:   null,   // THREE.Euler
    yaw:   0,
    pitch: 0,
    roll:  0,
    speed: 0,
    fuel:  100,
    boosting: false
  };

  /* ── Mouse look ──────────────────────────────────── */
  var look = { yaw: 0, pitch: 0 };
  var mouseDrag = { active: false, lastX: 0, lastY: 0 };

  /* ── Scene objects ──────────────────────────────── */
  var planets = [];
  var asteroids = [];
  var particleSystem = null;

  /* ══════════════════════════════════════════════════
     INIT
  ══════════════════════════════════════════════════ */
  function init() {
    var canvas = document.getElementById('game-canvas');
    var container = document.getElementById('game-container');
    if (!canvas || !container) return;

    // (Re)create renderer
    if (!renderer) {
      try {
        renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        renderer.shadowMap.enabled = true;
      } catch (e) {
        console.error('[SpaceGame] Renderer error:', e.message);
        return;
      }
    }

    if (!started) {
      buildScene();
      buildShip();
      buildPlanets();
      buildAsteroids();
      buildStarfield();
      buildLighting();
      wireInput();
      started = true;
    }

    forceResize();
    showOverlay(true);
    console.log('[SpaceGame] Initialized');
  }

  /* ══════════════════════════════════════════════════
     SCENE BUILD
  ══════════════════════════════════════════════════ */
  function buildScene() {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x010208);
    scene.fog = new THREE.FogExp2(0x010208, 0.003);

    camera = new THREE.PerspectiveCamera(70, 1, 0.1, 3000);
    camera.position.set(0, 0, 0);
    scene.add(camera);
  }

  function buildLighting() {
    scene.add(new THREE.AmbientLight(0x111122, 0.5));
    var sun = new THREE.DirectionalLight(0xfff5e0, 1.2);
    sun.position.set(200, 100, -300);
    scene.add(sun);
    // Colorful fill lights
    var fill1 = new THREE.PointLight(0x1030ff, 0.3, 1000);
    fill1.position.set(-200, 50, 100);
    scene.add(fill1);
    var fill2 = new THREE.PointLight(0xff3010, 0.2, 800);
    fill2.position.set(300, -80, -200);
    scene.add(fill2);
  }

  function buildStarfield() {
    var geo  = new THREE.BufferGeometry();
    var count = 8000;
    var pos = new Float32Array(count * 3);
    var col = new Float32Array(count * 3);
    for (var i = 0; i < count; i++) {
      var r    = 800 + Math.random() * 2000;
      var theta = Math.random() * Math.PI * 2;
      var phi   = Math.acos(2 * Math.random() - 1);
      pos[i*3]   = r * Math.sin(phi) * Math.cos(theta);
      pos[i*3+1] = r * Math.sin(phi) * Math.sin(theta);
      pos[i*3+2] = r * Math.cos(phi);
      var bright = 0.6 + Math.random() * 0.4;
      var tint   = Math.random();
      col[i*3]   = tint > 0.7 ? bright : bright * 0.7;
      col[i*3+1] = tint > 0.3 && tint < 0.8 ? bright * 0.8 : bright * 0.6;
      col[i*3+2] = tint < 0.5 ? bright : bright * 0.8;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color',    new THREE.BufferAttribute(col, 3));
    var mat = new THREE.PointsMaterial({ size: 1.5, vertexColors: true, sizeAttenuation: true });
    scene.add(new THREE.Points(geo, mat));
  }

  function buildShip() {
    ship.obj = new THREE.Object3D();
    ship.obj.position.set(0, 0, 0);
    ship.vel   = new THREE.Vector3(0, 0, 0);
    ship.speed = 0;
    ship.fuel  = 100;
    ship.yaw   = 0;
    ship.pitch = 0;
    ship.roll  = 0;
    scene.add(ship.obj);

    // Ship body — composite mesh
    var bodyMat  = new THREE.MeshPhongMaterial({ color: 0xccddee, shininess: 80 });
    var accentMat = new THREE.MeshPhongMaterial({ color: 0xc0392b, shininess: 120 });
    var glassMat  = new THREE.MeshPhongMaterial({ color: 0x88aacc, transparent: true, opacity: 0.6, shininess: 200 });

    // Fuselage
    var body = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.6, 3.5, 8), bodyMat);
    body.rotation.x = Math.PI / 2;
    ship.obj.add(body);

    // Cockpit
    var cockpit = new THREE.Mesh(new THREE.SphereGeometry(0.5, 8, 8, 0, Math.PI), glassMat);
    cockpit.position.z = -0.8;
    cockpit.rotation.x = -Math.PI / 2;
    ship.obj.add(cockpit);

    // Wings
    var wingGeo = new THREE.BoxGeometry(3.5, 0.08, 1.2);
    var wingL = new THREE.Mesh(wingGeo, accentMat);
    wingL.position.set(0, 0, 0.5);
    ship.obj.add(wingL);

    // Engine glow
    var engineGeo = new THREE.CylinderGeometry(0.2, 0.3, 0.5, 8);
    var engineMat = new THREE.MeshBasicMaterial({ color: 0xff6030 });
    var engine = new THREE.Mesh(engineGeo, engineMat);
    engine.rotation.x = Math.PI / 2;
    engine.position.z = 1.8;
    ship.obj.add(engine);

    // Ship point light (engine glow)
    var engLight = new THREE.PointLight(0xff4010, 1.5, 8);
    engLight.position.z = 2;
    ship.obj.add(engLight);
  }

  function buildPlanets() {
    planets = [];
    var planetData = [
      { r: 30,  pos: [150, -20, -200],  col: 0x5588cc, rings: false, name: 'Aquarius' },
      { r: 18,  pos: [-120, 40, -180],  col: 0xcc5522, rings: false, name: 'Pyros' },
      { r: 50,  pos: [80,  -60, -350],  col: 0x88cc55, rings: true,  name: 'Verdania' },
      { r: 12,  pos: [-60, 20,  -90],   col: 0xddaa33, rings: false, name: 'Solaris' },
      { r: 70,  pos: [-200, 10, -500],  col: 0xcc8844, rings: true,  name: 'Titan' },
      { r: 25,  pos: [300, 80,  -400],  col: 0x4499bb, rings: false, name: 'Nereid' },
      { r: 8,   pos: [40,  80,  -120],  col: 0xeeaacc, rings: false, name: 'Rosea' }
    ];

    planetData.forEach(function (pd) {
      var geo = new THREE.SphereGeometry(pd.r, 32, 32);
      var mat = new THREE.MeshPhongMaterial({ color: pd.col, shininess: 20 });
      var mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(pd.pos[0], pd.pos[1], pd.pos[2]);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      scene.add(mesh);

      // Atmosphere glow
      var atmGeo = new THREE.SphereGeometry(pd.r * 1.06, 32, 32);
      var atmMat = new THREE.MeshBasicMaterial({
        color: pd.col,
        transparent: true,
        opacity: 0.08,
        side: THREE.BackSide
      });
      mesh.add(new THREE.Mesh(atmGeo, atmMat));

      // Rings
      if (pd.rings) {
        var ringGeo = new THREE.RingGeometry(pd.r * 1.4, pd.r * 2.2, 64);
        var ringMat = new THREE.MeshBasicMaterial({
          color: pd.col,
          transparent: true,
          opacity: 0.35,
          side: THREE.DoubleSide
        });
        var ring = new THREE.Mesh(ringGeo, ringMat);
        ring.rotation.x = Math.PI / 2.5;
        mesh.add(ring);
      }

      planets.push({ mesh: mesh, rot: Math.random() * 0.003 + 0.001, name: pd.name, radius: pd.r });
    });

    // Add a central star
    var starGeo = new THREE.SphereGeometry(60, 32, 32);
    var starMat = new THREE.MeshBasicMaterial({ color: 0xfff8e0 });
    var star = new THREE.Mesh(starGeo, starMat);
    star.position.set(200, 100, -800);
    scene.add(star);

    var starGlow = new THREE.PointLight(0xfff8e0, 2.5, 2000);
    starGlow.position.copy(star.position);
    scene.add(starGlow);
  }

  function buildAsteroids() {
    asteroids = [];
    var geo = new THREE.IcosahedronGeometry(1, 0);
    var mat = new THREE.MeshPhongMaterial({ color: 0x778899, shininess: 5 });

    for (var i = 0; i < 60; i++) {
      var mesh = new THREE.Mesh(geo, mat);
      var scale = 0.5 + Math.random() * 3;
      mesh.scale.set(scale, scale * 0.8, scale * 0.7);
      var ring = 80 + Math.random() * 120;
      var angle = Math.random() * Math.PI * 2;
      mesh.position.set(
        Math.cos(angle) * ring * 1.5,
        (Math.random() - 0.5) * 30,
        Math.cos(angle * 0.7) * ring - 300
      );
      mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      scene.add(mesh);
      asteroids.push({ mesh: mesh, rotSpeed: (Math.random() - 0.5) * 0.02 });
    }
  }

  /* ══════════════════════════════════════════════════
     INPUT WIRING
  ══════════════════════════════════════════════════ */
  function wireInput() {
    var overlay = document.getElementById('game-overlay');
    if (!overlay) return;

    // Mouse drag for look (desktop)
    overlay.addEventListener('mousedown', function (e) {
      if (e.target.closest('.space-start-overlay')) return;
      if (e.target.closest('#game-topbar')) return;
      mouseDrag.active = true;
      mouseDrag.lastX  = e.clientX;
      mouseDrag.lastY  = e.clientY;
    });
    overlay.addEventListener('mousemove', function (e) {
      if (!mouseDrag.active || !active) return;
      var dx = e.clientX - mouseDrag.lastX;
      var dy = e.clientY - mouseDrag.lastY;
      look.yaw   -= dx * 0.002;
      look.pitch -= dy * 0.002;
      look.pitch  = Math.max(-Math.PI / 3, Math.min(Math.PI / 3, look.pitch));
      mouseDrag.lastX = e.clientX;
      mouseDrag.lastY = e.clientY;
    });
    overlay.addEventListener('mouseup', function () { mouseDrag.active = false; });

    // Touch controls (mobile)
    if (typeof TOUCH !== 'undefined') {
      TOUCH.initSpaceJoystick();
    }

    // Start button
    var startBtn = document.getElementById('sp-start-btn');
    if (startBtn) {
      startBtn.addEventListener('click', function () {
        showOverlay(false);
        active = true;
        // Show touch controls on mobile after game starts
        if (typeof TOUCH !== 'undefined' && TOUCH.isTouchDevice()) {
          TOUCH.showSpaceControls(true);
        }
      });
    }
  }

  function showOverlay(show) {
    var ov = document.getElementById('sp-overlay');
    if (ov) ov.style.display = show ? 'flex' : 'none';
  }

  /* ══════════════════════════════════════════════════
     UPDATE
  ══════════════════════════════════════════════════ */
  function update(dt) {
    if (!scene || !renderer || !camera) return;

    // Rotate planets
    planets.forEach(function (p) { p.mesh.rotation.y += p.rot; });
    // Tumble asteroids
    asteroids.forEach(function (a) { a.mesh.rotation.y += a.rotSpeed; a.mesh.rotation.x += a.rotSpeed * 0.5; });

    if (!active || !ship.obj || !ship.vel) {
      // Idle camera drift
      camera.position.set(
        Math.sin(Date.now() * 0.0002) * 5,
        Math.cos(Date.now() * 0.00015) * 2,
        0
      );
      camera.lookAt(Math.sin(Date.now() * 0.0001) * 50, 0, -100);
      render();
      return;
    }

    // ── Controls ──
    var kb = INPUT.getKeyboard();
    var esp = INPUT.getESP();

    var fwd     = kb.isDown('KeyW') || kb.isDown('ArrowUp');
    var back    = kb.isDown('KeyS') || kb.isDown('ArrowDown');
    var left    = kb.isDown('KeyA') || kb.isDown('ArrowLeft');
    var right   = kb.isDown('KeyD') || kb.isDown('ArrowRight');
    var rollL   = kb.isDown('KeyQ');
    var rollR   = kb.isDown('KeyE');
    var boost   = kb.isDown('ShiftLeft') || kb.isDown('ShiftRight');

    // Touch joystick overrides (mobile)
    if (typeof TOUCH !== 'undefined') {
      var joy = TOUCH.getJoy();
      if (joy.active) {
        if (joy.y < -0.25) fwd   = true;
        if (joy.y >  0.25) back  = true;
        if (joy.x < -0.25) left  = true;
        if (joy.x >  0.25) right = true;
      }
      if (TOUCH.getBoost()) boost = true;
      // Touch look (right zone drag)
      var lookDelta = TOUCH.consumeLookDelta();
      if (lookDelta.dx !== 0 || lookDelta.dy !== 0) {
        look.yaw   -= lookDelta.dx;
        look.pitch -= lookDelta.dy;
        look.pitch  = Math.max(-Math.PI / 3, Math.min(Math.PI / 3, look.pitch));
      }
    }

    // ESP gestures override
    if (esp.gesture === 'point')  fwd   = true;
    if (esp.gesture === 'fist')   back  = true;
    if (esp.gesture === 'thumb')  left  = true;
    if (esp.gesture === 'peace')  right = true;
    if (esp.gesture === 'open')   boost = true;

    // Gyroscope steering
    var gyroData = GYRO.get();
    if (gyroData.active) {
      look.yaw   += gyroData.x * dt * 1.2;
      look.pitch -= gyroData.y * dt * 0.8;
    }

    // Thrust
    var thrust  = fwd ? (boost ? 80 : 30) : (back ? -15 : 0);
    var strafeX = left ? -20 : (right ? 20 : 0);
    var rollDelta = rollL ? -1.5 : (rollR ? 1.5 : 0);

    // Dampen velocity
    ship.vel.multiplyScalar(0.92);
    ship.speed = ship.vel.length();

    // Apply thrust in camera forward direction
    var forward = new THREE.Vector3(0, 0, -1).applyEuler(camera.rotation);
    var sideVec = new THREE.Vector3(1, 0, 0).applyEuler(camera.rotation);
    ship.vel.addScaledVector(forward, thrust * dt);
    ship.vel.addScaledVector(sideVec, strafeX * dt);

    // Move ship object
    ship.obj.position.addScaledVector(ship.vel, dt);

    // Roll ship model
    ship.roll = THREE.MathUtils.lerp(ship.roll, rollDelta * 0.4, dt * 4);
    ship.obj.rotation.z = ship.roll;

    // Camera follows ship with slight lag
    var camTarget = ship.obj.position.clone().add(
      new THREE.Vector3(0, 2, 5).applyEuler(new THREE.Euler(look.pitch, look.yaw, 0, 'YXZ'))
    );
    camera.position.lerp(camTarget, dt * 5);
    camera.rotation.order = 'YXZ';
    camera.rotation.y = THREE.MathUtils.lerp(camera.rotation.y, look.yaw,   dt * 6);
    camera.rotation.x = THREE.MathUtils.lerp(camera.rotation.x, look.pitch, dt * 6);

    // Fuel (boost drains it)
    if (boost && fwd) ship.fuel = Math.max(0, ship.fuel - dt * 15);
    else              ship.fuel = Math.min(100, ship.fuel + dt * 5);

    // Find nearest planet
    var nearest = null;
    var nearDist = Infinity;
    planets.forEach(function (p) {
      var d = ship.obj.position.distanceTo(p.mesh.position);
      if (d < nearDist) { nearDist = d; nearest = p; }
    });

    // Update HUD
    updateHUD(nearest, nearDist);
    render();
  }

  function updateHUD(nearest, dist) {
    var fuelEl  = document.getElementById('sp-fuel');
    var speedEl = document.getElementById('sp-speed');
    var coordEl = document.getElementById('sp-coords');
    var nearEl  = document.getElementById('sp-nearest');

    if (fuelEl)  fuelEl.style.width  = ship.fuel + '%';
    if (speedEl) speedEl.textContent = Math.round(ship.speed * 60);
    if (coordEl) {
      var p = ship.obj ? ship.obj.position : { x: 0, y: 0, z: 0 };
      coordEl.textContent = 'X:' + Math.round(p.x) + ' Y:' + Math.round(p.y) + ' Z:' + Math.round(p.z);
    }
    if (nearEl && nearest) {
      nearEl.textContent = dist < nearest.radius + 100
        ? '📡 ' + nearest.name + ' — ' + Math.round(dist - nearest.radius) + ' km'
        : '→ ' + nearest.name;
    }
  }

  function render() {
    if (!renderer || !scene || !camera) return;
    try {
      if (typeof APP !== 'undefined' && APP.vrMode) {
        var container = document.getElementById('game-container');
        var w = container ? container.clientWidth : window.innerWidth;
        var h = container ? container.clientHeight : window.innerHeight;
        var hw = Math.floor(w / 2);

        renderer.setSize(w, h, false);
        renderer.setScissorTest(true);

        // ── Left eye ──
        renderer.setViewport(0, 0, hw, h);
        renderer.setScissor(0, 0, hw, h);
        camera.aspect = hw / h;
        camera.updateProjectionMatrix();
        renderer.render(scene, camera);

        // ── Right eye ──
        renderer.setViewport(hw, 0, hw, h);
        renderer.setScissor(hw, 0, hw, h);
        camera.aspect = hw / h;
        camera.updateProjectionMatrix();
        renderer.render(scene, camera);

        renderer.setScissorTest(false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      } else {
        renderer.render(scene, camera);
      }
    } catch (e) {
      console.error('[SpaceGame] render error:', e.message);
    }
  }

  function forceResize() {
    if (!renderer) return;
    var container = document.getElementById('game-container');
    if (!container) return;
    var w = container.clientWidth  || window.innerWidth;
    var h = container.clientHeight || (window.innerHeight - 44);
    if (w === 0 || h === 0) return;
    renderer.setSize(w, h);
    var aspect = (typeof APP !== 'undefined' && APP.vrMode) ? (Math.floor(w / 2) / h) : (w / h);
    if (camera) { camera.aspect = aspect; camera.updateProjectionMatrix(); }
  }

  function stop() {
    active  = false;
    started = false;
    renderer = null;
    scene    = null;
    camera   = null;
    planets  = [];
    asteroids = [];
    ship.obj  = null;
    ship.vel  = null;
    if (typeof TOUCH !== 'undefined') TOUCH.showSpaceControls(false);
    console.log('[SpaceGame] Stopped');
  }

  return {
    init:        init,
    update:      update,
    forceResize: forceResize,
    stop:        stop
  };
}());
