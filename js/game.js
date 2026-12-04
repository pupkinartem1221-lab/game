/* =========================================================================
   NEON STRIKE — 3D FPS (procedural models, sounds, locations)
   Built with Three.js. No external assets — everything is generated in code.
   ========================================================================= */
(function () {
"use strict";

/* ---------------- DOM helpers ---------------- */
const $ = (id) => document.getElementById(id);
const loadEl = $("load");
const startEl = $("start");
const howEl = $("how");
const goEl = $("gameover");
const pauseEl = $("pause");

/* ---------------- Global state ---------------- */
const G = {
  state: "menu",          // menu | play | pause | over
  score: 0,
  kills: 0,
  wave: 1,
  paused: false,
  running: false,
};

/* ============================ AUDIO (Web Audio) ============================ */
const Audio = (() => {
  let ctx = null;
  let master = null;
  const enabled = { on: true };

  function ensure() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
    }
    if (ctx && ctx.state === "suspended") ctx.resume();
    return ctx;
  }
  // resume on first user gesture
  function unlock() { ensure(); }

  // A short synthesized noise/tone burst
  function burst({ type = "sawtooth", freq = 220, dur = 0.2, vol = 0.3,
                    decay = 0.2, sweep = 0, noise = 0, filter = 1200 } = {}) {
    const c = ensure(); if (!c || !enabled.on) return;
    const t = c.currentTime;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + decay);
    g.connect(master);

    // tone
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (sweep) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + sweep), t + dur);
    o.connect(g);

    // optional noise layer (impact/crunch)
    let nGain = null;
    if (noise > 0) {
      const buf = c.createBuffer(1, c.sampleRate * (dur + decay), c.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
      const ns = c.createBufferSource();
      ns.buffer = buf;
      const nf = c.createBiquadFilter();
      nf.type = "lowpass"; nf.frequency.value = filter;
      nGain = c.createGain(); nGain.gain.value = noise;
      ns.connect(nf); nf.connect(nGain); nGain.connect(master);
      ns.start(t); ns.stop(t + dur + decay + 0.05);
    }

    o.start(t); o.stop(t + dur + decay + 0.05);
  }

  // noise-only (gunshot / impact)
  function noise({ dur = 0.15, vol = 0.3, filter = 1500, sweep = 0, type = "lowpass" } = {}) {
    const c = ensure(); if (!c || !enabled.on) return;
    const t = c.currentTime;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const f = c.createBiquadFilter();
    f.type = type; f.frequency.setValueAtTime(filter, t);
    if (sweep) f.frequency.exponentialRampToValueAtTime(Math.max(60, filter + sweep), t + dur);
    const len = Math.floor(c.sampleRate * dur);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = c.createBufferSource(); src.buffer = buf;
    src.connect(f); f.connect(g); g.connect(master);
    src.start(t);
  }

  return {
    unlock,
    shoot() { noise({ dur: 0.18, vol: 0.4, filter: 2600, sweep: -2200, type: "lowpass" });
              burst({ type: "square", freq: 150, dur: 0.06, vol: 0.18, decay: 0.08, sweep: -100 }); },
    hit() { burst({ type: "triangle", freq: 900, dur: 0.05, vol: 0.15, decay: 0.05, sweep: -600 }); },
    kill() { burst({ type: "sawtooth", freq: 500, dur: 0.12, vol: 0.25, decay: 0.18, sweep: -400, noise: 0.3, filter: 1800 });
             noise({ dur: 0.2, vol: 0.25, filter: 1400, sweep: -1000 }); },
    reload() { burst({ type: "square", freq: 320, dur: 0.05, vol: 0.15, decay: 0.05 });
               setTimeout(() => burst({ type: "square", freq: 480, dur: 0.05, vol: 0.15, decay: 0.05 }), 220); },
    hurt() { noise({ dur: 0.25, vol: 0.35, filter: 900, sweep: -600, type: "bandpass" }); },
    jump() { burst({ type: "sine", freq: 500, dur: 0.12, vol: 0.12, decay: 0.1, sweep: 300 }); },
    empty() { burst({ type: "square", freq: 180, dur: 0.04, vol: 0.12, decay: 0.04 }); },
    wave() { burst({ type: "sawtooth", freq: 180, dur: 0.4, vol: 0.25, decay: 0.4, sweep: 220 }); },
    over() { burst({ type: "sawtooth", freq: 300, dur: 0.9, vol: 0.3, decay: 0.9, sweep: -260 }); },
    ambient() { /* reserved */ },
  };
})();
window.GameAudio = Audio;

/* ============================ INPUT ============================ */
const Input = {
  keys: {},
  mouseDown: false,
  rmb: false,
  move: { x: 0, y: 0 },   // -1..1 from move joystick
  aim: { x: 0, y: 0, active: false },
  jumpReq: false,
  reloadReq: false,
  touchMode: false,
  init() {
    // Keyboard
    window.addEventListener("keydown", (e) => {
      if (e.repeat) return;
      this.keys[e.code] = true;
      if (e.code === "KeyR") this.reloadReq = true;
      if (e.code === "Space") this.jumpReq = true;
      if (e.code === "Digit1") Game.switchWeapon(0);
      if (e.code === "Digit2") Game.switchWeapon(1);
      if (e.code === "Digit3") Game.switchWeapon(2);
      if (e.code === "Escape") Game.togglePause();
    });
    window.addEventListener("keyup", (e) => { this.keys[e.code] = false; });
    window.addEventListener("mousedown", (e) => {
      Audio.unlock();
      if (e.button === 0) this.mouseDown = true;
      if (e.button === 2) this.rmb = true;
    });
    window.addEventListener("mouseup", (e) => {
      if (e.button === 0) this.mouseDown = false;
      if (e.button === 2) this.rmb = false;
    });
    window.addEventListener("contextmenu", (e) => e.preventDefault());
    window.addEventListener("mousemove", (e) => {
      if (this.touchMode) return;
      // Pointer lock movement handled by PointerLockController
    });
    // Pointer lock
    document.addEventListener("pointerlockchange", () => {
      // stays active
    });
    document.addEventListener("mousemove", (e) => {
      if (!document.pointerLockElement || this.touchMode) return;
      const sens = 0.0022;
      Player.yaw -= e.movementX * sens;
      Player.pitch -= e.movementY * sens;
      Player.pitch = Math.max(-1.55, Math.min(1.55, Player.pitch));
    });
    this.initTouch();
  },
  initTouch() {
    // Detect touch device
    const isTouch = ("ontouchstart" in window) || navigator.maxTouchPoints > 0;
    const small = window.matchMedia("(pointer:coarse)").matches;
    this.touchMode = isTouch && small;
    if (this.touchMode) $("touch").classList.add("on");

    // Move joystick
    const bindJoy = (el, knob, target) => {
      let active = false, id = -1, cx = 0, cy = 0, R = el.offsetWidth / 2;
      const set = (dx, dy) => {
        const l = Math.min(1, Math.hypot(dx, dy) / R);
        target.x = dx / R; target.y = dy / R;
        knob.style.transform = `translate(-50%,-50%) translate(${dx * 0.5}px,${dy * 0.5}px)`;
      };
      el.addEventListener("touchstart", (e) => {
        e.preventDefault();
        active = true;
        const t = e.changedTouches[0]; id = t.identifier;
        const r = el.getBoundingClientRect();
        cx = r.left + r.width / 2; cy = r.top + r.height / 2;
        set(t.clientX - cx, t.clientY - cy);
      }, { passive: false });
      el.addEventListener("touchmove", (e) => {
        e.preventDefault();
        if (!active) return;
        for (const t of e.changedTouches) if (t.identifier === id) set(t.clientX - cx, t.clientY - cy);
      }, { passive: false });
      el.addEventListener("touchend", (e) => {
        active = false;
        knob.style.transform = "translate(-50%,-50%)";
        target.x = 0; target.y = 0;
      });
    };
    bindJoy($("joyMove"), $("knobMove"), this.move);
    bindJoy($("joyAim"), $("knobAim"), this.aim);

    const tap = (el, cb) => {
      el.addEventListener("touchstart", (e) => { e.preventDefault(); cb(); }, { passive: false });
    };
    tap($("btnShoot"), () => { this.mouseDown = true; });
    $("btnShoot").addEventListener("touchend", () => { this.mouseDown = false; });
    tap($("btnReload"), () => { this.reloadReq = true; });
    tap($("btnJump"), () => { this.jumpReq = true; });

    // Aim joystick also rotates the player
    window.addEventListener("touchmove", (e) => {
      // aim knob already updates this.aim; rotation applied in Game.update
    });
  },
};
window.Input = Input;

/* ============================ THREE.JS SCENE ============================ */
let scene, camera, renderer;
const clock = { last: performance.now(), dt: 0 };

function initThree() {
  scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x0a0f1e, 0.018);

  camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.05, 600);

  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  $("game").appendChild(renderer.domElement);

  // Lighting
  const hemi = new THREE.HemisphereLight(0x88bbff, 0x101828, 0.7);
  scene.add(hemi);
  const amb = new THREE.AmbientLight(0x223344, 0.5);
  scene.add(amb);
  const sun = new THREE.DirectionalLight(0xffd9a0, 0.9);
  sun.position.set(40, 60, 20);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 200;
  sun.shadow.camera.left = -80;
  sun.shadow.camera.right = 80;
  sun.shadow.camera.top = 80;
  sun.shadow.camera.bottom = -80;
  scene.add(sun);

  // Neon accent lights
  const neon1 = new THREE.PointLight(0x00e5ff, 1.2, 60); neon1.position.set(-20, 12, -10); scene.add(neon1);
  const neon2 = new THREE.PointLight(0xff2bd6, 1.2, 60); neon2.position.set(25, 12, 15); scene.add(neon2);
  const neon3 = new THREE.PointLight(0xff9f1c, 1.0, 50); neon3.position.set(0, 10, -30); scene.add(neon3);

  window.addEventListener("resize", onResize);
  onResize();
}
function onResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}

/* ============================ PROCEDURAL TEXTURES ============================ */
function makeTexture(draw, w = 256, h = 256, repeat = null) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const ctx = c.getContext("2d");
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.encoding = THREE.sRGBEncoding;
  if (repeat) { tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(repeat, repeat); }
  return tex;
}
// Dark metallic grid floor
const texFloor = makeTexture((ctx, w, h) => {
  ctx.fillStyle = "#0b1220"; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = "rgba(0,229,255,0.28)"; ctx.lineWidth = 2;
  for (let i = 0; i <= 8; i++) {
    const p = i / 8 * w;
    ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, h); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(w, p); ctx.stroke();
  }
  ctx.fillStyle = "rgba(255,255,255,0.03)";
  for (let i = 0; i < 200; i++) {
    ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
  }
}, 256, 256, 40);

// Neon panel (walls / buildings)
const texNeon = makeTexture((ctx, w, h) => {
  ctx.fillStyle = "#101a33"; ctx.fillRect(0, 0, w, h);
  // window grid
  const cols = 5, rows = 8;
  for (let x = 0; x < cols; x++) for (let y = 0; y < rows; y++) {
    const lit = Math.random() > 0.35;
    ctx.fillStyle = lit ? "rgba(0,229,255,0.85)" : "rgba(40,60,90,0.5)";
    const mx = 8 + x * (w / cols), my = 8 + y * (h / rows);
    ctx.fillRect(mx + 2, my + 2, w / cols - 6, h / rows - 8);
  }
}, 256, 256);

// Concrete / crate
const texCrate = makeTexture((ctx, w, h) => {
  ctx.fillStyle = "#3a3326"; ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 600; i++) {
    ctx.fillStyle = `rgba(0,0,0,${Math.random() * 0.25})`;
    ctx.fillRect(Math.random() * w, Math.random() * h, 3, 3);
  }
  ctx.strokeStyle = "#1a1610"; ctx.lineWidth = 6; ctx.strokeRect(3, 3, w - 6, h - 6);
  ctx.strokeStyle = "#5a4d33"; ctx.lineWidth = 3; ctx.strokeRect(10, 10, w - 20, h - 20);
}, 256, 256);

// Enemy body (organic dark metal with glow)
const texEnemy = makeTexture((ctx, w, h) => {
  ctx.fillStyle = "#1b1030"; ctx.fillRect(0, 0, w, h);
  const grd = ctx.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w / 2);
  grd.addColorStop(0, "rgba(255,43,214,0.6)");
  grd.addColorStop(1, "rgba(20,10,40,0.2)");
  ctx.fillStyle = grd; ctx.fillRect(0, 0, w, h);
}, 128, 128);

/* ============================ 3D MODELS (procedural) ============================ */
const Models = {
  // First-person weapon. Returns a group attached to the camera.
  weapon(type) {
    const g = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x1a1f2e, metalness: 0.8, roughness: 0.35 });
    const accentMat = new THREE.MeshStandardMaterial({ color: 0x00e5ff, emissive: 0x00e5ff, emissiveIntensity: 0.8 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x0a0d16, metalness: 0.6, roughness: 0.5 });

    // receiver
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.2, 0.9), bodyMat);
    receiver.position.set(0, 0, -0.35);
    g.add(receiver);

    // barrel
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.7, 16), darkMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.02, -0.95);
    g.add(barrel);

    // glowing ring
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.02, 8, 16), accentMat);
    ring.position.set(0, 0.02, -1.2);
    g.add(ring);

    // magazine
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 0.14), darkMat);
    mag.position.set(0, -0.18, -0.15);
    g.add(mag);

    // scope / sight
    const sight = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.12), bodyMat);
    sight.position.set(0, 0.13, -0.3);
    g.add(sight);

    // type-specific tweaks
    if (type === 1) { // SMG: compact
      receiver.scale.set(1, 1, 0.7);
      barrel.scale.z = 0.7;
    } else if (type === 2) { // shotgun: wide
      const b2 = barrel.clone();
      b2.position.x = 0.09;
      g.add(b2);
    }

    // muzzle flash light (hidden)
    const flash = new THREE.PointLight(0xffddaa, 0, 6);
    flash.position.set(0, 0.02, -1.25);
    g.add(flash);
    g.userData.flash = flash;

    // slight downward tilt + offset to bottom-right of view
    g.position.set(0.18, -0.16, -0.5);
    g.rotation.y = -0.05;
    return g;
  },

  // Enemy: a menacing procedural bot. Returns group with userData.meta
  enemy(kind) {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ map: texEnemy, metalness: 0.5, roughness: 0.4,
      emissive: 0x220033, emissiveIntensity: 0.4 });
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xff2bd6, emissiveIntensity: 1.4 });

    // torso
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.6, 1.2, 8), mat);
    torso.position.y = 1.0;
    torso.castShadow = true;
    g.add(torso);

    // head
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.5, 0.5), mat);
    head.position.y = 1.95;
    head.castShadow = true;
    g.add(head);

    // eyes (glow)
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), eyeMat);
    eyeL.position.set(-0.14, 1.98, 0.26);
    const eyeR = eyeL.clone(); eyeR.position.x = 0.14;
    g.add(eyeL); g.add(eyeR);

    // legs
    const legMat = mat;
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.9, 0.22), legMat);
    legL.position.set(-0.22, 0.35, 0);
    const legR = legL.clone(); legR.position.x = 0.22;
    g.add(legL); g.add(legR);

    // arms
    const armMat = mat;
    const armL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.8, 0.18), armMat);
    armL.position.set(-0.62, 1.1, 0);
    const armR = armL.clone(); armR.position.x = 0.62;
    g.add(armL); g.add(armR);

    // type scaling
    let hp = 100, speed = 3.2, scale = 1, dmg = 12;
    if (kind === "fast") { hp = 60; speed = 5.5; scale = 0.8; dmg = 8; g.scale.setScalar(scale); }
    else if (kind === "tank") { hp = 260; speed = 2.0; scale = 1.5; dmg = 22; g.scale.setScalar(scale); }
    else { hp = 100; speed = 3.2; scale = 1; dmg = 12; }

    g.userData = {
      meta: { kind, hp, maxHp: hp, speed, dmg, scale,
              legL, legR, armL, armR, eyeL, eyeR,
              alive: true, atkCd: 0, wobble: Math.random() * 10 },
      material: mat,
    };
    return g;
  },

  // Obstacle crate
  crate() {
    const m = new THREE.MeshStandardMaterial({ map: texCrate, roughness: 0.9, metalness: 0.1 });
    const c = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), m);
    c.castShadow = true; c.receiveShadow = true;
    return c;
  },
  // Pillar with neon band
  pillar(h = 10) {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: 0x22304a, roughness: 0.6, metalness: 0.4 });
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, h, 12), mat);
    p.position.y = h / 2; p.castShadow = true;
    g.add(p);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.4, 12),
      new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0x00e5ff, emissiveIntensity: 1.2 }));
    band.position.y = h * 0.6;
    g.add(band);
    return g;
  },
};
window.Models = Models;

/* ============================ LOCATION / WORLD ============================ */
const colliders = [];          // {x,z,r} circles for simple collision
const world = { radius: 62 };  // playable arena radius
const enemies = [];
const projectiles = [];         // visual tracers (short-lived)
const particles = [];          // impact / explosion bursts

function addBoxCollider(mesh, half = 1) {
  const p = mesh.position;
  colliders.push({ x: p.x, z: p.z, r: half });
}

function buildEnvironment() {
  // ---- Ground: large neon grid ----
  const groundMat = new THREE.MeshStandardMaterial({ map: texFloor, roughness: 0.9, metalness: 0.2 });
  const ground = new THREE.Mesh(new THREE.CircleGeometry(world.radius, 64), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // subtle secondary floor ring (glow)
  const ring = new THREE.Mesh(new THREE.RingGeometry(world.radius - 2, world.radius, 64),
    new THREE.MeshBasicMaterial({ color: 0x00e5ff, side: THREE.DoubleSide, transparent: true, opacity: 0.5 }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.02;
  scene.add(ring);

  // ---- Boundary ring wall (low, glowing) ----
  const fence = new THREE.Mesh(new THREE.CylinderGeometry(world.radius, world.radius, 4, 64, 1, true),
    new THREE.MeshStandardMaterial({ color: 0x112244, emissive: 0x0a2a44, side: THREE.BackSide,
      transparent: true, opacity: 0.6 }));
  fence.position.y = 2;
  scene.add(fence);

  // ---- Buildings (procedural neon towers) ----
  const towerPos = [
    [-38, -30], [30, -34], [44, 18], [-46, 24], [10, -50], [-20, 44], [40, 40], [-50, -10],
  ];
  towerPos.forEach(([x, z], i) => {
    const h = 14 + Math.random() * 20;
    const w = 8 + Math.random() * 6;
    const d = 8 + Math.random() * 6;
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d),
      new THREE.MeshStandardMaterial({ map: texNeon, roughness: 0.7, metalness: 0.3,
        emissive: 0x0a1830, emissiveIntensity: 0.6 }));
    b.position.set(x, h / 2, z);
    b.castShadow = true; b.receiveShadow = true;
    scene.add(b);
    // neon roof line
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, 0.4, d + 0.3),
      new THREE.MeshStandardMaterial({ color: 0x000000,
        emissive: i % 2 ? 0xff2bd6 : 0x00e5ff, emissiveIntensity: 1.3 }));
    roof.position.set(x, h, z);
    scene.add(roof);
    addBoxCollider(b, Math.max(w, d) / 2);
  });

  // ---- Crates / obstacles (scattered) ----
  for (let i = 0; i < 26; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 8 + Math.random() * (world.radius - 12);
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    // avoid center spawn
    if (Math.hypot(x, z) < 6) continue;
    const c = Models.crate();
    const s = 0.8 + Math.random() * 1.4;
    c.scale.setScalar(s);
    c.position.set(x, s, z);
    scene.add(c);
    colliders.push({ x, z, r: 1.1 * s });
  }

  // ---- Pillars (neon) ----
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const r = 18 + (i % 2) * 14;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const p = Models.pillar(9 + Math.random() * 6);
    p.position.x = x; p.position.z = z;
    scene.add(p);
    colliders.push({ x, z, r: 1.0 });
  }

  // ---- Floating neon platforms (visual) ----
  for (let i = 0; i < 6; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 10 + Math.random() * 40;
    const plat = new THREE.Mesh(new THREE.BoxGeometry(6, 0.4, 6),
      new THREE.MeshStandardMaterial({ color: 0x0a1830, emissive: 0x0066aa,
        emissiveIntensity: 0.4, metalness: 0.6, roughness: 0.4 }));
    plat.position.set(Math.cos(a) * r, 2.2, Math.sin(a) * r);
    scene.add(plat);
  }

  // ---- Sky dome (gradient) ----
  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: { top: { value: new THREE.Color(0x0a1633) }, bottom: { value: new THREE.Color(0x000008) } },
      vertexShader: `varying float h; void main(){ h = normalize(position).y; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
      fragmentShader: `varying float h; uniform vec3 top; uniform vec3 bottom;
        void main(){ float f = clamp(h*0.5+0.5,0.0,1.0); gl_FragColor = vec4(mix(bottom, top, f), 1.0);} `,
    }));
  scene.add(sky);

  // distant stars
  const starGeo = new THREE.BufferGeometry();
  const starN = 400;
  const pos = new Float32Array(starN * 3);
  for (let i = 0; i < starN; i++) {
    const a = Math.random() * Math.PI * 2, b = Math.random() * Math.PI;
    const rr = 360;
    pos[i * 3] = Math.cos(a) * Math.sin(b) * rr;
    pos[i * 3 + 1] = Math.abs(Math.cos(b)) * rr * 0.6 + 10;
    pos[i * 3 + 2] = Math.sin(a) * Math.sin(b) * rr;
  }
  starGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0x88bbff, size: 1.6,
    transparent: true, opacity: 0.7 }));
  scene.add(stars);
}

/* ============================ PLAYER ============================ */
const Player = {
  pos: new THREE.Vector3(0, 1.6, 0),
  vel: new THREE.Vector3(0, 0, 0),
  yaw: 0, pitch: 0,
  health: 100, maxHealth: 100,
  onGround: true,
  radius: 0.6,
  height: 1.6,
  speed: 7.5,
  aimSpeed: 1.4,      // multiplier while aiming
  weaponIndex: 0,
  // recoil smoothing
  kick: 0,
};

// Weapons config
const Weapons = [
  { name: "PLASMA RIFLE", type: 0, damage: 34, rate: 0.12, mag: 30, reserve: Infinity,
    reload: 1.8, spread: 0.012, auto: true, pellets: 1, kick: 0.02, color: 0x00e5ff },
  { name: "ION SMG", type: 1, damage: 22, rate: 0.07, mag: 45, reserve: Infinity,
    reload: 1.4, spread: 0.03, auto: true, pellets: 1, kick: 0.012, color: 0x39ff8b },
  { name: "PULSE SHOTGUN", type: 2, damage: 26, rate: 0.8, mag: 8, reserve: Infinity,
    reload: 2.4, spread: 0.11, auto: false, pellets: 8, kick: 0.14, color: 0xff9f1c },
];
let weaponState; // { cur, reserve, reloading, reloadT, lastShot, flashT }

function setWeaponState() {
  weaponState = {
    cur: Weapons[G.weaponIndex || 0].mag,
    reloading: false,
    reloadT: 0,
    lastShot: 0,
    flashT: 0,
  };
}

/* ============================ WEAPON / FIRING ============================ */
let weaponMesh = null;
function buildWeapon() {
  if (weaponMesh) camera.remove(weaponMesh);
  weaponMesh = Models.weapon(Weapons[Player.weaponIndex].type);
  weaponMesh.traverse((o) => { o.castShadow = false; });
  camera.add(weaponMesh);
  // attach to scene via camera parent (camera must be added to scene)
  if (!camera.parent) scene.add(camera);
}

function fireWeapon(now) {
  if (G.state !== "play" || G.paused) return;
  if (weaponState.reloading) return;
  const w = Weapons[Player.weaponIndex];
  if (now - weaponState.lastShot < w.rate) return;

  if (weaponState.cur <= 0) {
    Audio.empty();
    weaponState.lastShot = now;
    return;
  }

  weaponState.lastShot = now;
  weaponState.cur--;
  Audio.shoot();

  // muzzle flash
  if (weaponMesh && weaponMesh.userData.flash) {
    weaponMesh.userData.flash.intensity = 3.0;
    weaponState.flashT = 0.06;
  }
  // recoil kick
  Player.kick = Math.min(0.12, Player.kick + w.kick);
  // spread applied via random offset on ray
  const spread = w.spread * (Input.rmb ? 0.4 : 1.0);

  for (let p = 0; p < w.pellets; p++) {
    shootRay(spread, w.damage);
  }
  updateAmmoHUD();
}

// Hitscan ray from camera center, with spread + enemy hit detection
const _ray = new THREE.Raycaster();
const _dir = new THREE.Vector3();
function shootRay(spread, dmg) {
  _dir.set(0, 0, -1).applyEuler(new THREE.Euler(Player.pitch, Player.yaw, 0, "YXZ"));
  _dir.x += (Math.random() - 0.5) * spread * 2;
  _dir.y += (Math.random() - 0.5) * spread * 2;
  _dir.z += (Math.random() - 0.5) * spread;
  _dir.normalize();
  _ray.set(Player.pos, _dir);
  _ray.far = 300;

  // enemy hit test
  let best = null, bestDist = Infinity;
  for (const e of enemies) {
    if (!e.group.userData.meta.alive) continue;
    // distance from enemy center to the ray; radius ~0.9
    const dist = raySphereHit(_ray, e.group.position, 0.9);
    if (dist !== null && dist < bestDist) { bestDist = dist; best = e; }
  }
  // tracer visual
  spawnTracer(_dir, best ? best.group.position : Player.pos.clone().add(_dir.clone().multiplyScalar(60)));

  if (best) {
    // check headshot (upper hit)
    const head = raySphereHit(_ray, best.group.position.clone().add(new THREE.Vector3(0, 1.9, 0)), 0.45);
    let d = dmg;
    if (head !== null && head < bestDist + 1.5) d = Math.round(dmg * 1.6);
    damageEnemy(best, d);
  }
}

// distance from ray origin along ray to sphere, or null if miss
function raySphereHit(ray, center, radius) {
  const o = ray.ray.origin;
  const d = ray.ray.direction;
  const oc = center.clone().sub(o);
  const t = oc.dot(d);
  if (t < 0) return null;
  const closest = o.clone().add(d.clone().multiplyScalar(t));
  if (closest.distanceTo(center) <= radius) return t;
  // check sphere intersection properly
  const b = oc.dot(d);
  const c = oc.dot(oc) - radius * radius;
  const disc = b * b - c;
  if (disc < 0) return null;
  const dist = -b - Math.sqrt(disc);
  return dist > 0 ? dist : null;
}

function damageEnemy(e, dmg) {
  const meta = e.group.userData.meta;
  meta.hp -= dmg;
  Audio.hit();
  showHitMarker();
  // hit flash
  if (meta.material) meta.material.emissive.setHex(0x663399);
  setTimeout(() => { if (meta.material) meta.material.emissive.setHex(0x220033); }, 60);
  if (meta.hp <= 0) killEnemy(e);
}

function killEnemy(e) {
  const meta = e.group.userData.meta;
  if (!meta.alive) return;
  meta.alive = false;
  Audio.kill();
  G.kills++;
  G.score += meta.kind === "tank" ? 300 : meta.kind === "fast" ? 150 : 100;
  spawnExplosion(e.group.position, 0x66ffcc, meta.kind === "tank" ? 18 : 10);
  // remove group
  scene.remove(e.group);
  e.dead = true;
  addKillFeed(meta.kind.toUpperCase() + " DOWN");
  updateScoreHUD();
}

/* ============================ TRACERS & PARTICLES ============================ */
function spawnTracer(dir, end) {
  const start = Player.pos.clone().add(dir.clone().multiplyScalar(1.5));
  const endPt = end || start.clone().add(dir.clone().multiplyScalar(60));
  const geo = new THREE.BufferGeometry().setFromPoints([start, endPt]);
  const mat = new THREE.LineBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.9 });
  const line = new THREE.Line(geo, mat);
  scene.add(line);
  projectiles.push({ obj: line, life: 0.12, t: 0 });
}

function spawnExplosion(pos, color, n = 12) {
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.12 + Math.random() * 0.12, 6, 6),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1 }));
    m.position.copy(pos); m.position.y += 0.5;
    const v = new THREE.Vector3((Math.random() - 0.5), Math.random() * 0.6 + 0.2, (Math.random() - 0.5)).multiplyScalar(8);
    scene.add(m);
    particles.push({ obj: m, vel: v, life: 0.8, t: 0 });
  }
  // flash
  const f = new THREE.PointLight(color, 4, 12);
  f.position.copy(pos); scene.add(f);
  particles.push({ obj: f, light: true, vel: new THREE.Vector3(), life: 0.25, t: 0 });
}

/* ============================ ENEMIES & WAVES ============================ */
function spawnEnemy(kind) {
  let k = kind;
  if (!k) {
    const r = Math.random();
    k = r < 0.15 ? "tank" : r < 0.5 ? "fast" : "grunt";
  }
  const g = Models.enemy(k);
  // spawn at ring edge, away from player
  let a = Math.random() * Math.PI * 2;
  const r = world.radius - 3;
  g.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
  scene.add(g);
  enemies.push({ group: g, dead: false, hitCd: 0 });
}

function updateEnemies(dt) {
  for (const e of enemies) {
    if (e.dead) continue;
    const meta = e.group.userData.meta;
    if (!meta.alive) continue;

    const toP = Player.pos.clone().sub(e.group.position);
    toP.y = 0;
    const dist = toP.length();
    toP.normalize();

    // face + move toward player
    const speed = meta.speed * (G.paused ? 0 : 1);
    if (dist > 2.4) {
      e.group.position.x += toP.x * speed * dt;
      e.group.position.z += toP.z * speed * dt;
    }
    // face player
    e.group.rotation.y = Math.atan2(toP.x, toP.z);

    // attack when close
    meta.atkCd -= dt;
    if (dist < 2.6 && meta.atkCd <= 0) {
      meta.atkCd = 1.0;
      damagePlayer(meta.dmg);
    }

    // simple attack lunge (arms)
    meta.wobble += dt * 6;
    const s = Math.sin(meta.wobble) * 0.2;
    if (meta.armL) meta.armL.rotation.x = -0.3 - s;
    if (meta.armR) meta.armR.rotation.x = -0.3 + s;
    // leg walk
    meta.legL.rotation.x = Math.sin(meta.wobble) * 0.5;
    meta.legR.rotation.x = -Math.sin(meta.wobble) * 0.5;
    // bob
    meta.eyeL && (meta.eyeL.material.emissiveIntensity = 1.2 + Math.sin(meta.wobble * 2) * 0.4);
  }
  // cleanup dead groups
  for (let i = enemies.length - 1; i >= 0; i--) {
    if (enemies[i].dead) enemies.splice(i, 1);
  }
}

function startWave(n) {
  G.wave = n;
  $("wave").textContent = n;
  Audio.wave();
  announce("ВОЛНА " + n);
  // count scales with wave
  const count = 4 + Math.floor(n * 1.5);
  let spawned = 0;
  const iv = setInterval(() => {
    if (G.state !== "play") { clearInterval(iv); return; }
    spawnEnemy();
    spawned++;
    if (spawned >= count) clearInterval(iv);
  }, 700);
  // wave clears when no enemies remain -> after a short delay start next
}

function checkWaveClear() {
  if (enemies.length === 0 && G.state === "play") {
    // brief break then next wave
    setTimeout(() => {
      if (G.state === "play") startWave(G.wave + 1);
    }, 2500);
  }
}

/* ============================ PLAYER PHYSICS ============================ */
function updatePlayer(dt) {
  // desired movement from keys / joystick
  let mx = 0, mz = 0;
  if (Input.keys["KeyW"]) mz += 1;
  if (Input.keys["KeyS"]) mz -= 1;
  if (Input.keys["KeyA"]) mx -= 1;
  if (Input.keys["KeyD"]) mx += 1;
  mx += Input.move.x;
  mz += -Input.move.y;     // joystick up = forward
  const mag = Math.hypot(mx, mz);
  if (mag > 1) { mx /= mag; mz /= mag; }

  // forward vector from yaw
  const fwd = new THREE.Vector3(Math.sin(Player.yaw), 0, Math.cos(Player.yaw));
  const right = new THREE.Vector3(fwd.z, 0, -fwd.x);
  const move = new THREE.Vector3()
    .addScaledVector(fwd, mz)
    .addScaledVector(right, mx);
  const aimMul = Input.rmb ? Player.aimSpeed : 1.0;
  const spd = Player.speed * (mag > 0 ? 1 : 0) * aimMul;

  // horizontal velocity (simple, no momentum for arcade feel)
  const desired = move.clone().multiplyScalar(spd);
  // collision resolve (circle vs circle)
  const nx = Player.pos.x + desired.x * dt;
  const nz = Player.pos.z + desired.z * dt;
  let ox = nx, oz = nz;
  for (const c of colliders) {
    const dx = ox - c.x, dz = oz - c.z;
    const d = Math.hypot(dx, dz);
    const minD = c.r + Player.radius;
    if (d < minD && d > 0.0001) {
      ox = c.x + (dx / d) * minD;
      oz = c.z + (dz / d) * minD;
    }
  }
  // keep within arena
  const rr = Math.hypot(ox, oz);
  if (rr > world.radius - 1) {
    ox = (ox / rr) * (world.radius - 1);
    oz = (oz / rr) * (world.radius - 1);
  }
  Player.pos.x = ox;
  Player.pos.z = oz;

  // gravity / jump
  if (Input.jumpReq) {
    if (Player.onGround) { Player.vel.y = 6.5; Player.onGround = false; Audio.jump(); }
    Input.jumpReq = false;
  }
  Player.vel.y -= 16 * dt;
  Player.pos.y += Player.vel.y * dt;
  if (Player.pos.y <= Player.height) {
    Player.pos.y = Player.height;
    Player.vel.y = 0;
    Player.onGround = true;
  }

  // aim rotation from aim joystick (touch)
  if (Input.aim.active) {
    Player.yaw += Input.aim.x * 2.2 * dt;
    Player.pitch += -Input.aim.y * 2.2 * dt;
    Player.pitch = Math.max(-1.55, Math.min(1.55, Player.pitch));
  }

  // reload trigger
  if (Input.reloadReq) { startReload(); Input.reloadReq = false; }

  // shoot trigger (auto or single)
  if (Input.mouseDown && (Weapons[Player.weaponIndex].auto || !weaponState._trigger)) {
    fireWeapon(performance.now() / 1000);
    weaponState._trigger = true;
  }
  if (!Input.mouseDown) weaponState._trigger = false;

  // camera transform
  camera.position.copy(Player.pos);
  camera.rotation.set(Player.pitch, Player.yaw, 0, "YXZ");
}

function startReload() {
  const w = Weapons[Player.weaponIndex];
  if (weaponState.reloading) return;
  if (weaponState.cur >= w.mag) return;
  weaponState.reloading = true;
  weaponState.reloadT = 0;
  Audio.reload();
  // drop weapon down a bit for reload animation
  if (weaponMesh) weaponMesh.position.y -= 0.15;
}

function updateWeapon(dt) {
  const w = Weapons[Player.weaponIndex];
  // muzzle flash fade
  if (weaponState.flashT > 0) {
    weaponState.flashT -= dt;
    if (weaponMesh && weaponMesh.userData.flash)
      weaponMesh.userData.flash.intensity = Math.max(0, weaponState.flashT / 0.06) * 3.0;
  }
  // recoil recovery
  Player.kick *= Math.pow(0.02, dt);
  if (weaponMesh) {
    weaponMesh.rotation.x = Player.kick * 1.5;
  }
  // reload progress
  if (weaponState.reloading) {
    weaponState.reloadT += dt;
    if (weaponState.reloadT >= w.reload) {
      weaponState.reloading = false;
      weaponState.cur = w.mag;
      updateAmmoHUD();
      if (weaponMesh) weaponMesh.position.y += 0.15; // restore
    }
  }
}

/* ============================ DAMAGE TO PLAYER ============================ */
let damageFlashT = 0;
function damagePlayer(dmg) {
  if (G.state !== "play") return;
  Player.health = Math.max(0, Player.health - dmg);
  Audio.hurt();
  flashDamage();
  updateHealthHUD();
  if (Player.health <= 0) gameOver();
}
function flashDamage() {
  const el = $("damage");
  el.style.opacity = "0.9";
  setTimeout(() => { el.style.opacity = "0"; }, 120);
  // low health vignette
  const low = 1 - Player.health / Player.maxHealth;
  $("lowHealth").style.opacity = low > 0.5 ? (low - 0.5) * 2 : 0;
  $("lowHealth").style.boxShadow = `inset 0 0 160px 30px rgba(255,0,0,${Math.min(1, low)})`;
}

/* ============================ HUD ============================ */
function updateAmmoHUD() {
  $("ammo").textContent = weaponState.cur;
  $("ammoMax").textContent = "/" + Weapons[Player.weaponIndex].mag;
  $("weaponName").textContent = Weapons[Player.weaponIndex].name;
}
function updateHealthHUD() {
  const pct = Player.health / Player.maxHealth * 100;
  $("healthFill").style.width = pct + "%";
}
function updateScoreHUD() { $("score").textContent = G.score; }
let hitTimer = null;
function showHitMarker() {
  const el = $("hitmarker");
  el.style.opacity = "1";
  clearTimeout(hitTimer);
  hitTimer = setTimeout(() => { el.style.opacity = "0"; }, 120);
}
function announce(text) {
  const el = $("waveAnnounce");
  el.textContent = text;
  el.style.opacity = "1";
  el.style.transition = "none";
  setTimeout(() => {
    el.style.transition = "opacity 1.5s";
    el.style.opacity = "0";
  }, 100);
}
function addKillFeed(text) {
  const el = $("killFeed");
  el.textContent = text;
  el.style.opacity = "1";
  setTimeout(() => { el.style.opacity = "0.0"; }, 1500);
}

/* ============================ GAME LOOP ============================ */
let last = 0;
function loop(t) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (t - last) / 1000 || 0);
  last = t;

  if (G.state === "play" && !G.paused) {
    updatePlayer(dt);
    updateEnemies(dt);
    updateWeapon(dt);
    // tracers & particles
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const p = projectiles[i];
      p.t += dt;
      p.obj.material.opacity = Math.max(0, 1 - p.t / p.life);
      if (p.t >= p.life) { scene.remove(p.obj); projectiles.splice(i, 1); }
    }
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.t += dt;
      p.obj.position.addScaledVector(p.vel, dt);
      if (!p.light) p.obj.position.y -= 9.8 * dt * dt * 6;
      if (p.light) p.obj.intensity = Math.max(0, (1 - p.t / p.life) * 4);
      if (p.obj.material && !p.light) p.obj.material.opacity = Math.max(0, 1 - p.t / p.life);
      if (p.t >= p.life) { scene.remove(p.obj); particles.splice(i, 1); }
    }
    checkWaveClear();
  }

  renderer.render(scene, camera);
}

/* ============================ GAME CONTROL FLOW ============================ */
const Game = {
  switchWeapon(i) {
    if (i === Player.weaponIndex) return;
    if (G.state !== "play") return;
    Player.weaponIndex = i;
    setWeaponState();
    buildWeapon();
    updateAmmoHUD();
  },
  togglePause() {
    if (G.state === "play") {
      G.paused = true;
      pauseEl.classList.remove("hidden");
      if (document.pointerLockElement) document.exitPointerLock();
    } else if (G.paused && G.state === "play") {
      G.paused = false;
      pauseEl.classList.add("hidden");
      if (!Input.touchMode) this.requestLock();
    }
  },
  requestLock() {
    const el = renderer.domElement;
    const req = el.requestPointerLock || el.mozRequestPointerLock;
    if (req) req.call(el);
  },
  startGame() {
    // fresh run
    G.state = "play";
    G.paused = false;
    G.score = 0; G.kills = 0;
    Player.weaponIndex = 0;
    setWeaponState();
    Player.pos.set(0, Player.height, 0);
    Player.vel.set(0, 0, 0);
    Player.yaw = 0; Player.pitch = 0;
    Player.health = Player.maxHealth;
    buildWeapon();
    updateAmmoHUD(); updateHealthHUD(); updateScoreHUD();
    startEl.classList.add("hidden");
    howEl.classList.add("hidden");
    goEl.classList.add("hidden");
    pauseEl.classList.add("hidden");
    Audio.unlock();
    startWave(1);
    if (!Input.touchMode) this.requestLock();
  },
  restart() {
    // clear world
    enemies.forEach((e) => scene.remove(e.group));
    enemies.length = 0;
    projectiles.forEach((p) => scene.remove(p.obj)); projectiles.length = 0;
    particles.forEach((p) => scene.remove(p.obj)); particles.length = 0;
    goEl.classList.add("hidden");
    pauseEl.classList.add("hidden");
    this.startGame();
  },
  gameOver() {
    G.state = "over";
    Audio.over();
    $("goWave").textContent = G.wave;
    $("goKills").textContent = G.kills;
    $("goScore").textContent = G.score;
    goEl.classList.remove("hidden");
    if (document.pointerLockElement) document.exitPointerLock();
  },
};
window.Game = Game;

/* ============================ BOOTSTRAP ============================ */
function init() {
  initThree();
  buildEnvironment();
  Input.init();
  setWeaponState();
  // camera needs to be in scene to hold the weapon
  scene.add(camera);

  // Buttons
  $("playBtn").addEventListener("click", () => { Audio.unlock(); Game.startGame(); });
  $("howBtn").addEventListener("click", () => {
    startEl.classList.add("hidden"); howEl.classList.remove("hidden");
  });
  $("howBack").addEventListener("click", () => {
    howEl.classList.add("hidden"); startEl.classList.remove("hidden");
  });
  $("restartBtn").addEventListener("click", () => Game.restart());
  $("restart2").addEventListener("click", () => { pauseEl.classList.add("hidden"); Game.restart(); });
  $("resumeBtn").addEventListener("click", () => Game.togglePause());
  $("btnPause").classList.add("on");
  $("btnPause").addEventListener("click", () => Game.togglePause());

  // start the render loop immediately (menu shows behind)
  last = performance.now();
  requestAnimationFrame(loop);

  // hide loader
  setTimeout(() => {
    if (loadEl) loadEl.style.display = "none";
  }, 600);
}

// Kick off
if (document.readyState === "complete" || document.readyState === "interactive") {
  init();
} else {
  window.addEventListener("DOMContentLoaded", init);
}

// Fallback if Three.js failed to load
window.addEventListener("error", (e) => {
  if (/three/i.test(e.message)) {
    const l = $("loadTxt"); if (l) l.textContent = "Не удалось загрузить движок. Проверьте интернет.";
  }
});
console.log("[NEON STRIKE] ready");
})();
