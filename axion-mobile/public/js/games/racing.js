/**
 * AXION Platform v2.0 — games/racing.js
 * Endless Car Racing — Three.js 3D infinite road, 3 lanes, obstacles
 */
'use strict';

var RacingGame = (function () {

  var renderer  = null;
  var scene     = null;
  var camera    = null;
  var ready     = false;
  var active    = false;
  var started   = false;
  var gameOver  = false;

  /* ── Road & motion ────────────────────────────────── */
  var ROAD_W      = 9;
  var LANE_W      = 3;
  var LANE_X      = [-LANE_W, 0, LANE_W];
  var SEGMENT_LEN = 30;
  var SEGMENT_CNT = 14;
  var segments    = [];
  var obstacles   = [];

  /* ── Player car ─────────────────────────────────── */
  var car = {
    obj:       null,
    lane:      1,      // 0, 1, 2
    targetX:   0,
    x:         0,
    speed:     60,     // km/h equivalent
    maxSpeed:  220,
    alive:     true,
    score:     0,
    level:     1
  };

  /* ── Road scroll ────────────────────────────────── */
  var scrollZ     = 0;
  var baseSpeed   = 0.18;
  var scrollSpeed = baseSpeed;
  var lastLane    = -1;
  var laneTimer   = 0;

  /* ── Obstacle pool ──────────────────────────────── */
  var OBS_POOL_SIZE = 12;
  var obsMeshPool   = [];

  /* ── Score / timing ─────────────────────────────── */
  var scoreAccum  = 0;
  var levelTimer  = 0;
  var displayScore = 0;

  /* ══════════════════════════════════════════════════
     INIT
  ══════════════════════════════════════════════════ */
  function init() {
    var canvas    = document.getElementById('game-canvas');
    var container = document.getElementById('game-container');
    if (!canvas || !container) return;

    if (!renderer) {
      try {
        renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        renderer.shadowMap.enabled = true;
      } catch (e) {
        console.error('[RacingGame] Renderer error:', e.message);
        return;
      }
    }

    if (!started) {
      buildScene();
      buildRoad();
      buildCar();
      buildObstaclePool();
      buildEnvironment();
      buildLighting();
      wireInput();
      started = true;
    }

    forceResize();
    resetGame();
    showOverlay(true);
    showGameOver(false);
    console.log('[RacingGame] Initialized');
  }

  /* ══════════════════════════════════════════════════
     SCENE
  ══════════════════════════════════════════════════ */
  function buildScene() {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0a0816);
    scene.fog        = new THREE.Fog(0x0a0816, 60, 200);

    camera = new THREE.PerspectiveCamera(60, 1, 0.1, 300);
    camera.position.set(0, 5, 14);
    camera.lookAt(0, 0, -10);
    scene.add(camera);
  }

  function buildLighting() {
    scene.add(new THREE.AmbientLight(0x112233, 0.8));
    var head = new THREE.DirectionalLight(0xffffff, 0.5);
    head.position.set(0, 10, 5);
    scene.add(head);
    // Road edge neon lights
    var neonL = new THREE.PointLight(0xff2200, 2, 40);
    neonL.position.set(-ROAD_W / 2 - 1, 0.5, 0);
    scene.add(neonL);
    var neonR = new THREE.PointLight(0x2200ff, 2, 40);
    neonR.position.set(ROAD_W / 2 + 1, 0.5, 0);
    scene.add(neonR);
  }

  function buildRoad() {
    segments = [];
    var roadMat = new THREE.MeshLambertMaterial({ color: 0x1a1828 });
    var lineMat = new THREE.MeshLambertMaterial({ color: 0xf0f0f0 });
    var edgeMat = new THREE.MeshLambertMaterial({ color: 0xc0392b });

    for (var i = 0; i < SEGMENT_CNT; i++) {
      var group = new THREE.Group();
      group.position.z = -i * SEGMENT_LEN;

      // Road surface
      var road = new THREE.Mesh(
        new THREE.PlaneGeometry(ROAD_W, SEGMENT_LEN),
        roadMat
      );
      road.rotation.x = -Math.PI / 2;
      road.receiveShadow = true;
      group.add(road);

      // Lane dividers (dashes)
      for (var l = 0; l < 2; l++) {
        var lx = LANE_W * (l - 0.5);
        for (var d = 0; d < 4; d++) {
          var dash = new THREE.Mesh(
            new THREE.PlaneGeometry(0.12, 4),
            lineMat
          );
          dash.rotation.x = -Math.PI / 2;
          dash.position.set(lx, 0.01, (d - 1.5) * 7 - 1.5);
          group.add(dash);
        }
      }

      // Edge lines
      var edgeL = new THREE.Mesh(new THREE.PlaneGeometry(0.25, SEGMENT_LEN), edgeMat);
      edgeL.rotation.x = -Math.PI / 2;
      edgeL.position.set(-ROAD_W / 2, 0.01, 0);
      group.add(edgeL);

      var edgeR = new THREE.Mesh(new THREE.PlaneGeometry(0.25, SEGMENT_LEN), edgeMat);
      edgeR.rotation.x = -Math.PI / 2;
      edgeR.position.set(ROAD_W / 2, 0.01, 0);
      group.add(edgeR);

      // Road barriers
      var barrMat = new THREE.MeshPhongMaterial({ color: 0x2a2838, shininess: 40 });
      var barrL = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.8, SEGMENT_LEN), barrMat);
      barrL.position.set(-ROAD_W / 2 - 0.25, 0.4, 0);
      group.add(barrL);
      var barrR = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.8, SEGMENT_LEN), barrMat);
      barrR.position.set(ROAD_W / 2 + 0.25, 0.4, 0);
      group.add(barrR);

      scene.add(group);
      segments.push(group);
    }
  }

  function buildCar() {
    car.obj = new THREE.Group();

    var bodyMat   = new THREE.MeshPhongMaterial({ color: 0xc0392b, shininess: 120 });
    var accentMat = new THREE.MeshPhongMaterial({ color: 0x222222, shininess: 80 });
    var glassMat  = new THREE.MeshPhongMaterial({ color: 0x88aacc, transparent: true, opacity: 0.6 });
    var wheelMat  = new THREE.MeshPhongMaterial({ color: 0x111111, shininess: 40 });
    var rimMat    = new THREE.MeshPhongMaterial({ color: 0x888888, shininess: 160 });

    // Body
    var body = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.6, 3.8), bodyMat);
    body.position.y = 0.45;
    body.castShadow = true;
    car.obj.add(body);

    // Cabin
    var cabin = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.5, 2.0), bodyMat);
    cabin.position.set(0, 0.95, -0.2);
    car.obj.add(cabin);

    // Windshields
    var windF = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.45, 0.08), glassMat);
    windF.position.set(0, 0.96, 0.78);
    windF.rotation.x = 0.3;
    car.obj.add(windF);

    // Hood details
    var hood = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.08, 0.8), accentMat);
    hood.position.set(0, 0.78, 1.3);
    car.obj.add(hood);

    // Wheels (4)
    var wheelPositions = [
      [-0.95, 0, 1.3], [0.95, 0, 1.3],
      [-0.95, 0, -1.3], [0.95, 0, -1.3]
    ];
    wheelPositions.forEach(function (wp) {
      var wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.22, 12), wheelMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(wp[0], wp[1] + 0.32, wp[2]);
      car.obj.add(wheel);

      var rim = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.24, 6), rimMat);
      rim.rotation.z = Math.PI / 2;
      rim.position.set(wp[0], wp[1] + 0.32, wp[2]);
      car.obj.add(rim);
    });

    // Headlights
    var headL = new THREE.PointLight(0xfff8d0, 3, 25);
    headL.position.set(-0.6, 0.55, 2.1);
    car.obj.add(headL);
    var headR = new THREE.PointLight(0xfff8d0, 3, 25);
    headR.position.set(0.6, 0.55, 2.1);
    car.obj.add(headR);

    // Taillights
    var tailL = new THREE.PointLight(0xff1100, 1.5, 8);
    tailL.position.set(-0.6, 0.55, -2.1);
    car.obj.add(tailL);
    var tailR = new THREE.PointLight(0xff1100, 1.5, 8);
    tailR.position.set(0.6, 0.55, -2.1);
    car.obj.add(tailR);

    car.obj.position.set(0, 0, 4);
    scene.add(car.obj);
    car.x       = 0;
    car.lane    = 1;
    car.targetX = LANE_X[1];
  }

  function buildObstaclePool() {
    obsMeshPool = [];
    var colors  = [0x2244aa, 0x228833, 0x885522, 0x224488, 0x448822];
    for (var i = 0; i < OBS_POOL_SIZE; i++) {
      var mat  = new THREE.MeshPhongMaterial({ color: colors[i % colors.length], shininess: 60 });
      var mesh = new THREE.Group();

      // Obstacle body
      var bod  = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.55, 3.6), mat);
      bod.position.y = 0.42;
      mesh.add(bod);
      var cab  = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.45, 1.8), mat);
      cab.position.set(0, 0.9, -0.3);
      mesh.add(cab);

      mesh.visible = false;
      scene.add(mesh);
      obsMeshPool.push({ mesh: mesh, active: false, z: 0, lane: 1 });
    }
  }

  function buildEnvironment() {
    // Side terrain
    var terrMat = new THREE.MeshLambertMaterial({ color: 0x0e0c18 });
    var terr = new THREE.Mesh(new THREE.PlaneGeometry(300, 800), terrMat);
    terr.rotation.x = -Math.PI / 2;
    terr.position.z = -200;
    scene.add(terr);

    // Buildings silhouettes
    var bMat = new THREE.MeshLambertMaterial({ color: 0x080610 });
    for (var i = 0; i < 16; i++) {
      var side = i % 2 === 0 ? 1 : -1;
      var h    = 15 + Math.random() * 40;
      var bld  = new THREE.Mesh(
        new THREE.BoxGeometry(5 + Math.random() * 8, h, 8 + Math.random() * 12),
        bMat
      );
      bld.position.set(
        side * (ROAD_W / 2 + 8 + Math.random() * 20),
        h / 2,
        -100 - i * 25
      );
      scene.add(bld);

      // Windows
      var winMat = new THREE.MeshBasicMaterial({ color: 0xfff8c0 });
      for (var w = 0; w < 8; w++) {
        if (Math.random() > 0.4) {
          var win = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), winMat);
          win.position.set(
            bld.position.x + side * 2.5,
            3 + Math.random() * (h - 3),
            bld.position.z + (Math.random() - 0.5) * 6
          );
          win.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
          scene.add(win);
        }
      }
    }
  }

  /* ══════════════════════════════════════════════════
     INPUT WIRING
  ══════════════════════════════════════════════════ */
  function wireInput() {
    var startBtn   = document.getElementById('rc-start-btn');
    var restartBtn = document.getElementById('rc-restart-btn');
    if (startBtn)   startBtn.addEventListener('click', startGame);
    if (restartBtn) restartBtn.addEventListener('click', restartGame);

    // Touch controls (mobile)
    if (typeof TOUCH !== 'undefined') {
      TOUCH.initRacingDpad();
    }
  }

  function showOverlay(show) {
    var ov = document.getElementById('rc-overlay');
    if (ov) ov.style.display = show ? 'flex' : 'none';
  }
  function showGameOver(show) {
    var ov = document.getElementById('rc-gameover');
    if (ov) ov.style.display = show ? 'flex' : 'none';
  }

  function startGame() {
    showOverlay(false);
    showGameOver(false);
    active   = true;
    gameOver = false;
    car.alive = true;
    // Show touch D-pad on mobile
    if (typeof TOUCH !== 'undefined' && TOUCH.isTouchDevice()) {
      TOUCH.showRacingControls(true);
    }
  }

  function restartGame() {
    resetGame();
    startGame();
  }

  function resetGame() {
    scrollZ     = 0;
    scrollSpeed = baseSpeed;
    scoreAccum  = 0;
    displayScore = 0;
    levelTimer  = 0;
    car.score   = 0;
    car.speed   = 60;
    car.level   = 1;
    car.lane    = 1;
    car.targetX = LANE_X[1];
    car.x       = LANE_X[1];
    car.alive   = true;
    if (car.obj) car.obj.position.x = 0;

    // Deactivate all obstacles
    obsMeshPool.forEach(function (o) {
      o.active = false;
      o.mesh.visible = false;
    });
    obstacles = [];

    // Spawn initial obstacles
    spawnObstacle(-50);
    spawnObstacle(-85);
    spawnObstacle(-120);
  }

  /* ══════════════════════════════════════════════════
     OBSTACLE MANAGEMENT
  ══════════════════════════════════════════════════ */
  function spawnObstacle(z) {
    var pool = obsMeshPool.find(function (o) { return !o.active; });
    if (!pool) return;

    var lane = Math.floor(Math.random() * 3);
    pool.active       = true;
    pool.lane         = lane;
    pool.z            = z;   // world Z (positive = in front of camera)
    pool.mesh.position.set(LANE_X[lane], 0, z);
    pool.mesh.visible = true;
    obstacles.push(pool);
  }

  function spawnObstacleAhead() {
    // Find the obstacle furthest ahead (most negative Z)
    var farthestZ = -40;
    obstacles.forEach(function (o) { if (o.z < farthestZ) farthestZ = o.z; });
    var gap = 28 + Math.random() * 20;
    spawnObstacle(farthestZ - gap);
  }

  /* ══════════════════════════════════════════════════
     UPDATE
  ══════════════════════════════════════════════════ */
  var _laneChangeTimer = 0;
  var _prevLaneLeft    = false;
  var _prevLaneRight   = false;

  function update(dt) {
    if (!scene || !renderer || !camera) return;

    if (!active) {
      render();
      return;
    }

    if (!car.alive) {
      if (!gameOver) {
        gameOver = true;
        var finalEl = document.getElementById('rc-final-score');
        if (finalEl) finalEl.textContent = Math.round(displayScore);
        showGameOver(true);
      }
      render();
      return;
    }

    /* ── Input ── */
    var kb  = INPUT.getKeyboard();
    var esp = INPUT.getESP();

    var accel     = kb.isDown('ArrowUp')   || kb.isDown('KeyW');
    var brake     = kb.isDown('ArrowDown') || kb.isDown('KeyS');
    var laneLeft  = kb.isDown('ArrowLeft') || kb.isDown('KeyA');
    var laneRight = kb.isDown('ArrowRight')|| kb.isDown('KeyD');

    // Touch D-pad overrides (mobile)
    if (typeof TOUCH !== 'undefined') {
      var dp = TOUCH.getDpad();
      if (dp.up)    accel     = true;
      if (dp.down)  brake     = true;
      if (dp.left)  laneLeft  = true;
      if (dp.right) laneRight = true;
    }

    // ESP gesture overrides
    if (esp.gesture === 'point') accel     = true;
    if (esp.gesture === 'fist')  brake     = true;
    if (esp.gesture === 'thumb') laneLeft  = true;
    if (esp.gesture === 'peace') laneRight = true;

    /* ── Speed control ── */
    if (accel) scrollSpeed = Math.min(scrollSpeed + dt * 0.05, 0.8);
    else if (brake) scrollSpeed = Math.max(scrollSpeed - dt * 0.08, 0.05);
    else scrollSpeed = THREE.MathUtils.lerp(scrollSpeed, baseSpeed + (car.level - 1) * 0.03, dt * 0.5);

    car.speed = Math.round(scrollSpeed / 0.8 * 220);

    /* ── Lane changes (debounced) ── */
    _laneChangeTimer -= dt;
    if (_laneChangeTimer <= 0) {
      if (laneLeft && !_prevLaneLeft && car.lane > 0) {
        car.lane--; car.targetX = LANE_X[car.lane]; _laneChangeTimer = 0.22;
      } else if (laneRight && !_prevLaneRight && car.lane < 2) {
        car.lane++; car.targetX = LANE_X[car.lane]; _laneChangeTimer = 0.22;
      }
    }
    _prevLaneLeft  = laneLeft;
    _prevLaneRight = laneRight;

    /* ── Car lateral movement ── */
    car.x = THREE.MathUtils.lerp(car.x, car.targetX, dt * 10);
    if (car.obj) {
      car.obj.position.x = car.x;
      // Lean on lane change
      var targetLean = (car.targetX - car.x) * 0.12;
      car.obj.rotation.z = THREE.MathUtils.lerp(car.obj.rotation.z, -targetLean, dt * 8);
    }

    /* ── Scroll road ── */
    scrollZ += scrollSpeed;

    var totalLen = SEGMENT_LEN * SEGMENT_CNT;
    segments.forEach(function (seg, i) {
      // Each segment starts at its index offset from the origin, scroll forward
      var baseZ = -i * SEGMENT_LEN;
      var z = ((baseZ + scrollZ) % totalLen + totalLen) % totalLen;
      // Map into range [-(totalLen-SEGMENT_LEN), SEGMENT_LEN]
      if (z > SEGMENT_LEN * (SEGMENT_CNT - 1)) z -= totalLen;
      seg.position.z = z;
    });

    /* ── Scroll obstacles ── */
    obstacles = obstacles.filter(function (o) {
      o.z += scrollSpeed * 60 * dt;
      o.mesh.position.z = o.z;

      // Remove if passed camera
      if (o.z > 20) {
        o.active = false;
        o.mesh.visible = false;
        return false;
      }

      // Collision: obstacle is near the car's Z (car sits at z≈4)
      if (car.alive && o.z > 2 && o.z < 8) {
        var carX = car.obj ? car.obj.position.x : car.x;
        if (Math.abs(carX - LANE_X[o.lane]) < 1.6) {
          car.alive = false;
        }
      }
      return true;
    });

    /* ── Spawn new obstacles ── */
    if (obstacles.length < 6) spawnObstacleAhead();

    /* ── Score & level ── */
    scoreAccum += scrollSpeed * dt * 80;
    displayScore = Math.round(scoreAccum);
    car.score    = displayScore;

    levelTimer += dt;
    if (levelTimer > 20) {
      car.level++;
      levelTimer = 0;
      baseSpeed  = Math.min(0.5, baseSpeed + 0.025);
    }

    /* ── Camera follow ── */
    if (car.obj) {
      camera.position.x = THREE.MathUtils.lerp(camera.position.x, car.obj.position.x * 0.3, dt * 6);
      camera.position.y = 5 + scrollSpeed * 3;
    }

    updateHUD();
    render();
  }

  function updateHUD() {
    var scoreEl = document.getElementById('rc-score');
    var speedEl = document.getElementById('rc-speed');
    var levelEl = document.getElementById('rc-level');
    if (scoreEl) scoreEl.textContent = displayScore;
    if (speedEl) speedEl.textContent = car.speed;
    if (levelEl) levelEl.textContent = car.level;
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
      console.error('[RacingGame] render error:', e.message);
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
    gameOver = false;
    renderer = null;
    scene    = null;
    camera   = null;
    segments = [];
    obstacles = [];
    obsMeshPool = [];
    car.obj = null;
    if (typeof TOUCH !== 'undefined') TOUCH.showRacingControls(false);
    console.log('[RacingGame] Stopped');
  }

  return {
    init:        init,
    update:      update,
    forceResize: forceResize,
    stop:        stop
  };
}());
