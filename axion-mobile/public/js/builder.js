/**
 * AXION Platform v2.0 — builder.js
 * Voxel Block Editor: Place / Remove / Paint blocks
 * Orbit camera · Grid · GLTF/GLB export for Blender
 */
'use strict';

var Builder = (function () {

  /* ── DOM refs (accessed after load) ───────────────── */
  var canvasEl = null;
  var vpEl     = null;
  var gizmoEl  = null;
  var gizmoCtx = null;
  var renderer = null;
  var scene    = null;
  var camP     = null;
  var camO     = null;
  var useOrtho = false;
  var orbit    = { theta: 0.72, phi: 0.88, r: 20, tx: 0, ty: 0.5, tz: 0 };
  var ready    = false;

  /* ── Block data ────────────────────────────────────── */
  var blocks   = {};   // key = "x,y,z" → { mesh, color }
  var BLOCK_SZ = 1;

  /* ── Tool state ────────────────────────────────────── */
  var currentTool  = 'place';
  var currentColor = PALETTE[3];  // default red

  /* ── Mouse drag state ──────────────────────────────── */
  var drag = {
    active: false,
    mmb:    false,  // middle mouse orbit
    shift:  false,  // pan
    startX: 0,
    startY: 0,
    lastOrbit: { theta: 0.72, phi: 0.88 }
  };

  /* ── Materials cache ───────────────────────────────── */
  var matCache = {};
  function getMaterial(hex) {
    if (!matCache[hex]) {
      matCache[hex] = new THREE.MeshLambertMaterial({ color: new THREE.Color(hex) });
    }
    return matCache[hex];
  }

  /* ── Geometry (shared) ─────────────────────────────── */
  var blockGeo = null;

  /* ── Preview mesh ──────────────────────────────────── */
  var previewMesh = null;

  /* ── Raycaster ─────────────────────────────────────── */
  var raycaster    = null;
  var mouseVec     = null;
  var groundMesh   = null;
  var allBlockMeshes = [];

  /* ══════════════════════════════════════════════════
     INIT — called after DOM is ready
  ══════════════════════════════════════════════════ */
  function init() {
    canvasEl = document.getElementById('b-canvas');
    vpEl     = document.getElementById('b-viewport');
    gizmoEl  = document.getElementById('b-gizmo');
    if (!canvasEl || !vpEl) {
      console.error('[Builder] Canvas or viewport element not found');
      return;
    }
    gizmoCtx = gizmoEl ? gizmoEl.getContext('2d') : null;

    /* Three.js renderer */
    try {
      renderer = new THREE.WebGLRenderer({ canvas: canvasEl, antialias: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type    = THREE.PCFSoftShadowMap;
    } catch (err) {
      console.error('[Builder] WebGL renderer error:', err.message);
      return;
    }

    /* Scene */
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0d0c14);
    scene.fog        = new THREE.Fog(0x0d0c14, 30, 80);

    /* Cameras */
    camP = new THREE.PerspectiveCamera(55, 1, 0.1, 200);
    camO = new THREE.OrthographicCamera(-12, 12, 8, -8, 0.1, 200);

    /* Lighting */
    scene.add(new THREE.AmbientLight(0x1a1828, 2.4));
    scene.add(new THREE.HemisphereLight(0x203050, 0x080810, 0.9));
    var sun = new THREE.DirectionalLight(0xdde8ff, 1.5);
    sun.position.set(10, 20, 12);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -28; sun.shadow.camera.right  = 28;
    sun.shadow.camera.top  =  28; sun.shadow.camera.bottom = -28;
    sun.shadow.camera.far  = 80;
    scene.add(sun);
    var fill = new THREE.DirectionalLight(0x201018, 0.5);
    fill.position.set(-8, 6, -10);
    scene.add(fill);

    /* Grid */
    scene.add(new THREE.GridHelper(60, 60, 0x16182a, 0x0e1018));
    scene.add(new THREE.GridHelper(60, 6,  0x202236, 0x202236));

    /* Axis lines */
    function axLine(dx, dy, dz, col) {
      return new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(0, 0.01, 0),
          new THREE.Vector3(dx * 5, dy * 5 + 0.01, dz * 5)
        ]),
        new THREE.LineBasicMaterial({ color: col })
      );
    }
    scene.add(axLine(1, 0, 0, 0xaa2222));
    scene.add(axLine(0, 1, 0, 0x22aa22));
    scene.add(axLine(0, 0, 1, 0x2233bb));

    /* Ground plane (invisible, for raycasting) */
    groundMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(60, 60),
      new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide })
    );
    groundMesh.rotation.x = -Math.PI / 2;
    groundMesh.name = 'ground';
    scene.add(groundMesh);

    /* Shared block geometry */
    blockGeo = new THREE.BoxGeometry(BLOCK_SZ, BLOCK_SZ, BLOCK_SZ);

    /* Preview mesh */
    previewMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.02, 1.02, 1.02),
      new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, opacity: 0.4, transparent: true })
    );
    previewMesh.visible = false;
    scene.add(previewMesh);

    /* Raycaster */
    raycaster = new THREE.Raycaster();
    mouseVec  = new THREE.Vector2();

    /* Color palette */
    buildPalette();

    /* Mouse events */
    canvasEl.addEventListener('mousedown',  onMouseDown);
    canvasEl.addEventListener('mousemove',  onMouseMove);
    canvasEl.addEventListener('mouseup',    onMouseUp);
    canvasEl.addEventListener('wheel',      onWheel, { passive: false });
    canvasEl.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    /* Touch events (mobile) */
    canvasEl.addEventListener('touchstart',  onTouchStart,  { passive: false });
    canvasEl.addEventListener('touchmove',   onTouchMove,   { passive: false });
    canvasEl.addEventListener('touchend',    onTouchEnd,    { passive: false });
    canvasEl.addEventListener('touchcancel', onTouchEnd,    { passive: false });

    /* Keyboard shortcuts */
    document.addEventListener('keydown', function (e) {
      if (APP.tab !== 'builder') return;
      if (e.code === 'Numpad1') setView('front');
      if (e.code === 'Numpad3') setView('right');
      if (e.code === 'Numpad7') setView('top');
      if (e.code === 'Numpad5') { useOrtho = !useOrtho; }
    });

    ready = true;
    forceResize();
    loadDemo();
    console.log('[Builder] Initialized');
  }

  /* ══════════════════════════════════════════════════
     PALETTE
  ══════════════════════════════════════════════════ */
  function buildPalette() {
    var wrap = document.getElementById('pal-wrap');
    if (!wrap) return;
    wrap.innerHTML = '';
    PALETTE.forEach(function (hex) {
      var sw = document.createElement('div');
      sw.className = 'pal-swatch';
      sw.style.background = hex;
      if (hex === currentColor) sw.classList.add('active');
      sw.addEventListener('click', function () {
        currentColor = hex;
        document.querySelectorAll('.pal-swatch').forEach(function (s) { s.classList.remove('active'); });
        sw.classList.add('active');
        updatePreviewColor();
      });
      wrap.appendChild(sw);
    });
  }

  function updatePreviewColor() {
    if (previewMesh) {
      previewMesh.material.color.set(currentColor);
    }
  }

  /* ══════════════════════════════════════════════════
     RESIZE
  ══════════════════════════════════════════════════ */
  function forceResize() {
    if (!renderer || !vpEl || !canvasEl) return;
    var w = vpEl.clientWidth  || window.innerWidth;
    var h = vpEl.clientHeight || (window.innerHeight - 52);
    if (w === 0 || h === 0) return;

    renderer.setSize(w, h);

    var aspect = (typeof APP !== 'undefined' && APP.vrMode) ? (Math.floor(w / 2) / h) : (w / h);
    if (camP) { camP.aspect = aspect; camP.updateProjectionMatrix(); }
    if (camO) {
      var a = aspect;
      camO.left = -12 * a; camO.right = 12 * a;
      camO.top  =  8;      camO.bottom = -8;
      camO.updateProjectionMatrix();
    }
    syncCameras();
  }

  /* ══════════════════════════════════════════════════
     CAMERA
  ══════════════════════════════════════════════════ */
  function syncCameras() {
    var sp = Math.sin(orbit.phi), cp = Math.cos(orbit.phi);
    var st = Math.sin(orbit.theta), ct = Math.cos(orbit.theta);
    var x  = orbit.tx + orbit.r * sp * st;
    var y  = orbit.ty + orbit.r * cp;
    var z  = orbit.tz + orbit.r * sp * ct;
    if (camP) { camP.position.set(x, y, z); camP.lookAt(orbit.tx, orbit.ty, orbit.tz); }
    if (camO) { camO.position.set(x, y, z); camO.lookAt(orbit.tx, orbit.ty, orbit.tz); }
    var lbl = document.getElementById('b-view-label');
    if (lbl) lbl.textContent = useOrtho ? 'ORTHOGRAPHIC' : 'PERSPECTIVE';
  }

  function setView(v) {
    if      (v === 'front') { orbit.theta = 0;         orbit.phi = Math.PI / 2; }
    else if (v === 'right') { orbit.theta = Math.PI / 2; orbit.phi = Math.PI / 2; }
    else if (v === 'top')   { orbit.theta = 0;         orbit.phi = 0.01; }
    else if (v === 'left')  { orbit.theta = -Math.PI / 2; orbit.phi = Math.PI / 2; }
    else if (v === 'iso')   { orbit.theta = 0.72;      orbit.phi = 0.96; orbit.r = 22; }
    else if (v === 'persp') { orbit.theta = 0.72;      orbit.phi = 0.88; orbit.r = 20; }
    syncCameras();
  }

  /* ══════════════════════════════════════════════════
     MOUSE EVENTS
  ══════════════════════════════════════════════════ */
  function getCanvasPos(e) {
    var rect = canvasEl.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width)  * 2 - 1,
      y: -((e.clientY - rect.top) / rect.height) * 2 + 1,
      px: e.clientX - rect.left,
      py: e.clientY - rect.top
    };
  }

  function onMouseDown(e) {
    var pos = getCanvasPos(e);
    if (e.button === 1) {
      // Middle mouse → orbit or pan
      drag.active  = true;
      drag.mmb     = true;
      drag.shift   = e.shiftKey;
      drag.startX  = e.clientX;
      drag.startY  = e.clientY;
      drag.lastOrbit.theta = orbit.theta;
      drag.lastOrbit.phi   = orbit.phi;
      drag.lastTx  = orbit.tx;
      drag.lastTy  = orbit.ty;
      drag.lastTz  = orbit.tz;
      e.preventDefault();
    } else if (e.button === 0) {
      // Left click → place or paint
      doAction(pos, e.shiftKey);
    } else if (e.button === 2) {
      // Right click → remove
      doRemove(pos);
    }
  }

  function onMouseMove(e) {
    var pos = getCanvasPos(e);
    mouseVec.set(pos.x, pos.y);

    if (drag.active && drag.mmb) {
      var dx = e.clientX - drag.startX;
      var dy = e.clientY - drag.startY;

      if (drag.shift) {
        // Pan
        var right = new THREE.Vector3();
        var up    = new THREE.Vector3();
        var cam   = useOrtho ? camO : camP;
        if (cam) {
          cam.getWorldDirection(new THREE.Vector3());
          right.crossVectors(cam.getWorldDirection(new THREE.Vector3()), cam.up).normalize();
          up.copy(cam.up).normalize();
          var speed = orbit.r * 0.002;
          orbit.tx = drag.lastTx - right.x * dx * speed - up.x * dy * speed;
          orbit.ty = drag.lastTy                        - up.y * dy * speed;
          orbit.tz = drag.lastTz - right.z * dx * speed - up.z * dy * speed;
        }
      } else {
        // Orbit
        orbit.theta = drag.lastOrbit.theta - dx * 0.008;
        orbit.phi   = Math.max(0.05, Math.min(Math.PI - 0.05, drag.lastOrbit.phi + dy * 0.008));
      }
      syncCameras();
    }

    // Update preview
    updatePreview(pos);
  }

  function onMouseUp(e) {
    if (e.button === 1) { drag.active = false; drag.mmb = false; }
  }

  function onWheel(e) {
    e.preventDefault();
    orbit.r = Math.max(2, Math.min(80, orbit.r + e.deltaY * 0.02));
    syncCameras();
  }

  /* ══════════════════════════════════════════════════
     TOUCH EVENTS (mobile orbit / pinch / tap)
  ══════════════════════════════════════════════════ */
  var touch = {
    lastDist:    0,   // pinch distance
    lastMidX:    0,
    lastMidY:    0,
    orbitStart:  { theta: 0, phi: 0 },
    panStart:    { tx: 0, ty: 0, tz: 0 },
    startX:      0,
    startY:      0,
    tapTimer:    null,
    moved:       false
  };

  function getTouchDist(t1, t2) {
    var dx = t1.clientX - t2.clientX;
    var dy = t1.clientY - t2.clientY;
    return Math.sqrt(dx*dx + dy*dy);
  }
  function getTouchMid(t1, t2) {
    return { x: (t1.clientX + t2.clientX) / 2, y: (t1.clientY + t2.clientY) / 2 };
  }

  function onTouchStart(e) {
    e.preventDefault();
    var touches = e.touches;
    touch.moved = false;

    if (touches.length === 1) {
      // Single finger: prepare for orbit or tap-place
      touch.startX = touches[0].clientX;
      touch.startY = touches[0].clientY;
      drag.active  = true;
      drag.mmb     = true;
      drag.shift   = false;
      drag.startX  = touches[0].clientX;
      drag.startY  = touches[0].clientY;
      drag.lastOrbit.theta = orbit.theta;
      drag.lastOrbit.phi   = orbit.phi;
      drag.lastTx  = orbit.tx;
      drag.lastTy  = orbit.ty;
      drag.lastTz  = orbit.tz;
    } else if (touches.length === 2) {
      // Two fingers: pinch + pan
      drag.active = false;
      touch.lastDist = getTouchDist(touches[0], touches[1]);
      var mid = getTouchMid(touches[0], touches[1]);
      touch.lastMidX = mid.x;
      touch.lastMidY = mid.y;
      touch.panStart.tx = orbit.tx;
      touch.panStart.ty = orbit.ty;
      touch.panStart.tz = orbit.tz;
    }
  }

  function onTouchMove(e) {
    e.preventDefault();
    var touches = e.touches;
    touch.moved = true;

    if (touches.length === 1 && drag.active && drag.mmb) {
      // Single finger orbit
      var dx = touches[0].clientX - drag.startX;
      var dy = touches[0].clientY - drag.startY;
      orbit.theta = drag.lastOrbit.theta - dx * 0.008;
      orbit.phi   = Math.max(0.05, Math.min(Math.PI - 0.05, drag.lastOrbit.phi + dy * 0.008));
      syncCameras();
    } else if (touches.length === 2) {
      // Pinch to zoom
      var newDist = getTouchDist(touches[0], touches[1]);
      var delta   = touch.lastDist - newDist;
      orbit.r = Math.max(2, Math.min(80, orbit.r + delta * 0.06));
      touch.lastDist = newDist;

      // Two-finger pan
      var mid = getTouchMid(touches[0], touches[1]);
      var mdx = mid.x - touch.lastMidX;
      var mdy = mid.y - touch.lastMidY;
      touch.lastMidX = mid.x;
      touch.lastMidY = mid.y;
      var cam = useOrtho ? camO : camP;
      if (cam) {
        var right = new THREE.Vector3();
        var up    = new THREE.Vector3();
        right.crossVectors(cam.getWorldDirection(new THREE.Vector3()), cam.up).normalize();
        up.copy(cam.up).normalize();
        var speed = orbit.r * 0.003;
        orbit.tx -= right.x * mdx * speed + up.x * mdy * speed;
        orbit.ty -= up.y * mdy * speed;
        orbit.tz -= right.z * mdx * speed + up.z * mdy * speed;
      }
      syncCameras();
    }
  }

  function onTouchEnd(e) {
    e.preventDefault();
    var wasSingleFinger = (e.touches.length === 0 && !touch.moved);
    drag.active = false;
    drag.mmb    = false;

    // Short tap with no movement = place/remove block
    if (wasSingleFinger && e.changedTouches.length === 1) {
      var ct  = e.changedTouches[0];
      var ddx = ct.clientX - touch.startX;
      var ddy = ct.clientY - touch.startY;
      if (Math.abs(ddx) < 8 && Math.abs(ddy) < 8) {
        var pos = getCanvasPos({ clientX: ct.clientX, clientY: ct.clientY });
        if (currentTool === 'remove') {
          doRemove(pos);
        } else {
          doAction(pos, false);
        }
      }
    }
  }

  /* ══════════════════════════════════════════════════
     RAYCASTING
  ══════════════════════════════════════════════════ */
  function castRay(pos) {
    if (!raycaster) return null;
    var cam = useOrtho ? camO : camP;
    if (!cam) return null;
    mouseVec.set(pos.x, pos.y);
    raycaster.setFromCamera(mouseVec, cam);
    var targets = [groundMesh].concat(allBlockMeshes);
    var hits = raycaster.intersectObjects(targets);
    return hits.length > 0 ? hits[0] : null;
  }

  function snapToGrid(pos) {
    return {
      x: Math.floor(pos.x / BLOCK_SZ + 0.5),
      y: Math.floor(pos.y / BLOCK_SZ + 0.5),
      z: Math.floor(pos.z / BLOCK_SZ + 0.5)
    };
  }

  function blockKey(x, y, z) { return x + ',' + y + ',' + z; }

  /* ══════════════════════════════════════════════════
     PREVIEW
  ══════════════════════════════════════════════════ */
  function updatePreview(pos) {
    if (!previewMesh || currentTool === 'select') {
      if (previewMesh) previewMesh.visible = false;
      return;
    }
    var hit = castRay(pos);
    if (!hit) { previewMesh.visible = false; return; }

    var point = hit.point.clone();
    if (hit.object !== groundMesh && hit.face) {
      point.addScaledVector(hit.face.normal, 0.5);
    }
    if (point.y < 0.5) point.y = 0.5;

    var gp = snapToGrid(point);
    if (currentTool === 'place') {
      previewMesh.position.set(gp.x, gp.y, gp.z);
      previewMesh.visible = !blocks[blockKey(gp.x, gp.y, gp.z)];
    } else {
      previewMesh.visible = false;
    }
  }

  /* ══════════════════════════════════════════════════
     ACTIONS
  ══════════════════════════════════════════════════ */
  function doAction(pos, _shiftKey) {
    var hit = castRay(pos);
    if (!hit) return;

    if (currentTool === 'place') {
      var point = hit.point.clone();
      if (hit.object !== groundMesh && hit.face) {
        point.addScaledVector(hit.face.normal, 0.5);
      }
      if (point.y < 0.5) point.y = 0.5;
      var gp = snapToGrid(point);
      placeBlock(gp.x, gp.y, gp.z, currentColor);

    } else if (currentTool === 'remove') {
      if (hit.object !== groundMesh && hit.object.userData.isBlock) {
        var udata = hit.object.userData;
        removeBlock(udata.gx, udata.gy, udata.gz);
      }
    } else if (currentTool === 'paint') {
      if (hit.object.userData.isBlock) {
        hit.object.material = getMaterial(currentColor);
        var key = blockKey(hit.object.userData.gx, hit.object.userData.gy, hit.object.userData.gz);
        if (blocks[key]) blocks[key].color = currentColor;
      }
    }
    updateStatus();
  }

  function doRemove(pos) {
    var hit = castRay(pos);
    if (!hit) return;
    if (hit.object.userData.isBlock) {
      removeBlock(hit.object.userData.gx, hit.object.userData.gy, hit.object.userData.gz);
      updateStatus();
    }
  }

  /* ══════════════════════════════════════════════════
     BLOCK MANAGEMENT
  ══════════════════════════════════════════════════ */
  function placeBlock(x, y, z, color) {
    var key = blockKey(x, y, z);
    if (blocks[key]) return;

    var mesh = new THREE.Mesh(blockGeo, getMaterial(color).clone());
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData = { isBlock: true, gx: x, gy: y, gz: z };
    scene.add(mesh);
    allBlockMeshes.push(mesh);
    blocks[key] = { mesh: mesh, color: color };
  }

  function removeBlock(x, y, z) {
    var key = blockKey(x, y, z);
    if (!blocks[key]) return;
    scene.remove(blocks[key].mesh);
    allBlockMeshes = allBlockMeshes.filter(function (m) { return m !== blocks[key].mesh; });
    delete blocks[key];
  }

  /* ══════════════════════════════════════════════════
     STATUS
  ══════════════════════════════════════════════════ */
  function updateStatus() {
    var count = Object.keys(blocks).length;
    var verts = count * 24;
    var bEl = document.getElementById('b-s-blocks');
    var vEl = document.getElementById('b-s-verts');
    if (bEl) bEl.textContent = count;
    if (vEl) vEl.textContent = verts;
  }

  /* ══════════════════════════════════════════════════
     TOOLS
  ══════════════════════════════════════════════════ */
  function setTool(name) {
    currentTool = name;
    document.querySelectorAll('.tool-btn[data-tool]').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-tool') === name);
    });
    if (previewMesh) previewMesh.visible = false;
  }

  /* ══════════════════════════════════════════════════
     SCENE OPERATIONS
  ══════════════════════════════════════════════════ */
  function clearScene() {
    Object.keys(blocks).forEach(function (key) {
      scene.remove(blocks[key].mesh);
    });
    blocks = {};
    allBlockMeshes = [];
    updateStatus();
  }

  function loadDemo() {
    clearScene();
    // Build a small demo structure
    var demo = [
      // Ground platform
      [0,0,0,'#5888cc'], [1,0,0,'#5888cc'], [-1,0,0,'#5888cc'],
      [0,0,1,'#5888cc'], [1,0,1,'#5888cc'], [-1,0,1,'#5888cc'],
      [0,0,-1,'#5888cc'], [1,0,-1,'#5888cc'], [-1,0,-1,'#5888cc'],
      [2,0,0,'#a0b4cc'], [-2,0,0,'#a0b4cc'],
      [0,0,2,'#a0b4cc'], [0,0,-2,'#a0b4cc'],
      // Walls
      [2,1,0,'#c02828'], [-2,1,0,'#c02828'],
      [2,2,0,'#e84040'], [-2,2,0,'#e84040'],
      [2,3,0,'#c02828'], [-2,3,0,'#c02828'],
      // Top
      [0,4,0,'#d0d020'], [1,4,0,'#d0d020'], [-1,4,0,'#d0d020'],
      // Pillars
      [0,1,2,'#303040'], [0,2,2,'#303040'], [0,3,2,'#303040'],
      [0,1,-2,'#303040'], [0,2,-2,'#303040'], [0,3,-2,'#303040'],
    ];
    demo.forEach(function (d) { placeBlock(d[0], d[1]+1, d[2], d[3]); });
    updateStatus();
  }

  /* ══════════════════════════════════════════════════
     EXPORT
  ══════════════════════════════════════════════════ */
  function exportGLTF() {
    if (!scene) { alert('Builder not ready.'); return; }

    // Check if GLTFExporter is available
    if (!THREE.GLTFExporter) {
      alert('GLTFExporter not loaded. Check network connection.');
      return;
    }

    // Build export group with only block meshes
    var exportGroup = new THREE.Group();
    Object.keys(blocks).forEach(function (key) {
      var b = blocks[key];
      var m = new THREE.Mesh(
        new THREE.BoxGeometry(BLOCK_SZ, BLOCK_SZ, BLOCK_SZ),
        new THREE.MeshStandardMaterial({ color: new THREE.Color(b.color) })
      );
      m.position.copy(b.mesh.position);
      exportGroup.add(m);
    });

    if (exportGroup.children.length === 0) {
      alert('No blocks to export. Place some blocks first!');
      return;
    }

    var exporter = new THREE.GLTFExporter();
    exporter.parse(exportGroup, function (result) {
      var blob;
      if (result instanceof ArrayBuffer) {
        blob = new Blob([result], { type: 'model/gltf-binary' });
        download(blob, 'axion-build.glb');
      } else {
        var str = JSON.stringify(result, null, 2);
        blob = new Blob([str], { type: 'model/gltf+json' });
        download(blob, 'axion-build.gltf');
      }
      console.log('[Builder] Export complete:', exportGroup.children.length, 'blocks');
    }, { binary: true });
  }

  function exportJSON() {
    var data = {};
    Object.keys(blocks).forEach(function (key) {
      var parts = key.split(',');
      data[key] = {
        x: parseInt(parts[0]), y: parseInt(parts[1]), z: parseInt(parts[2]),
        color: blocks[key].color
      };
    });
    var blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    download(blob, 'axion-build.json');
  }

  function download(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a   = document.createElement('a');
    a.href  = url;
    a.download = filename;
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  /* ══════════════════════════════════════════════════
     RENDER
  ══════════════════════════════════════════════════ */
  function render() {
    if (!renderer || !scene || !ready) return;
    var cam = useOrtho ? camO : camP;
    if (!cam) return;
    try {
      if (APP.vrMode) {
        var vpEl2 = document.getElementById('b-viewport');
        var w = vpEl2 ? vpEl2.clientWidth : window.innerWidth;
        var h = vpEl2 ? vpEl2.clientHeight : window.innerHeight;
        var hw = Math.floor(w / 2);

        renderer.setSize(w, h, false);
        renderer.setScissorTest(true);

        // ── Left eye ──
        renderer.setViewport(0, 0, hw, h);
        renderer.setScissor(0, 0, hw, h);
        cam.aspect = hw / h;
        cam.updateProjectionMatrix();
        renderer.render(scene, cam);

        // ── Right eye (slight offset for stereo effect) ──
        renderer.setViewport(hw, 0, hw, h);
        renderer.setScissor(hw, 0, hw, h);
        cam.aspect = hw / h;
        cam.updateProjectionMatrix();
        renderer.render(scene, cam);

        renderer.setScissorTest(false);
        // Restore full aspect
        cam.aspect = w / h;
        cam.updateProjectionMatrix();
      } else {
        renderer.render(scene, cam);
      }
      drawGizmo();
    } catch (e) {
      console.error('[Builder] render error:', e.message);
    }
  }

  /* ══════════════════════════════════════════════════
     GIZMO (axis indicator)
  ══════════════════════════════════════════════════ */
  function drawGizmo() {
    if (!gizmoCtx || !camP) return;
    var ctx = gizmoCtx;
    var sz  = 80;
    ctx.clearRect(0, 0, sz, sz);
    ctx.fillStyle = 'rgba(13,12,20,0.5)';
    ctx.beginPath(); ctx.arc(sz/2, sz/2, sz/2, 0, Math.PI * 2); ctx.fill();

    var mat = camP.matrixWorldInverse;
    var axes = [
      { dir: new THREE.Vector3(1, 0, 0), col: '#c04040', lbl: 'X' },
      { dir: new THREE.Vector3(0, 1, 0), col: '#40c040', lbl: 'Y' },
      { dir: new THREE.Vector3(0, 0, 1), col: '#4060d0', lbl: 'Z' }
    ];
    var cx = sz / 2, cy = sz / 2, len = 26;

    axes.forEach(function (ax) {
      var d = ax.dir.clone().applyMatrix4(mat);
      var ex = cx + d.x * len;
      var ey = cy - d.y * len;
      ctx.strokeStyle = ax.col; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(ex, ey); ctx.stroke();
      ctx.fillStyle = ax.col; ctx.font = 'bold 9px monospace';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(ax.lbl, ex + (ex - cx) * 0.3, ey + (ey - cy) * 0.3);
    });
  }

  /* ══════════════════════════════════════════════════
     PUBLIC API
  ══════════════════════════════════════════════════ */
  return {
    init:        init,
    setTool:     setTool,
    setView:     setView,
    clearScene:  clearScene,
    loadDemo:    loadDemo,
    exportGLTF:  exportGLTF,
    exportJSON:  exportJSON,
    render:      render,
    forceResize: forceResize
  };
}());
