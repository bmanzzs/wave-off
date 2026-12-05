/* ============================================================
   WAVE FPS — Qwen4D edition
   Neon-arena wave shooter. Three.js, all assets procedural.
   ============================================================ */
import * as THREE from './three.module.js';

/* ---------------- utils ---------------- */
const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
const $ = (id) => document.getElementById(id);

function lerpAngle(a, b, t) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return a + d * t;
}

/* ---------------- config ---------------- */
const CFG = {
  arenaHalf: 28,
  eye: 1.62,
  playerRadius: 0.45,
  playerSpeed: 5.4,
  maxHp: 100,
  regenDelay: 4.5,
  regenRate: 2.4,
  magSize: 30,
  fireRate: 0.095,
  reloadTime: 1.25,
  dmg: 30,
  headMult: 2.2,
  aimSensTouch: 0.0036,
  aimSensMouse: 0.003,
  aimSensLocked: 0.0022,
  pitchClamp: 1.45,
  maxAliveBase: 5,
  maxAliveCap: 13,
};

const ENEMY_TYPES = {
  grunt: {
    hp: 90, speed: 2.7, dmg: 9, score: 100, scale: 1.0, wide: 1.0,
    color: 0x3d4258, dark: 0x23263a, accent: 0x565d7a, eye: 0xff3344,
    attackRange: 2.35, windup: 0.38, cooldown: 1.05, walkFreq: 3.1,
  },
  runner: {
    hp: 55, speed: 4.7, dmg: 6, score: 150, scale: 0.85, wide: 0.82,
    color: 0x4a3d55, dark: 0x2a2135, accent: 0x6e5a80, eye: 0xffaa00,
    attackRange: 2.15, windup: 0.26, cooldown: 0.8, walkFreq: 4.4,
  },
  brute: {
    hp: 330, speed: 1.85, dmg: 20, score: 400, scale: 1.5, wide: 1.35,
    color: 0x37304a, dark: 0x1f1a2e, accent: 0x5c4a78, eye: 0xcc44ff,
    attackRange: 2.95, windup: 0.55, cooldown: 1.35, walkFreq: 2.2,
  },
};

/* ---------------- DOM ---------------- */
const canvas = $('scene');
const UI = {
  hud: $('hud'), waveNum: $('waveNum'), enemyCount: $('enemyCount'), scoreVal: $('scoreVal'),
  scoreBox: $('scoreBox'), pauseBtn: $('pauseBtn'),
  banner: $('banner'), bannerTitle: $('bannerTitle'), bannerSub: $('bannerSub'),
  crosshair: $('crosshair'), hitmarker: $('hitmarker'),
  healthFill: $('healthFill'), healthText: $('healthText'),
  ammoBox: $('ammoBox'), ammoNow: $('ammoNow'), ammoMag: $('ammoMag'), reloadMsg: $('reloadMsg'),
  fireBtn: $('fireBtn'), reloadBtn: $('reloadBtn'),
  joyBase: $('joyBase'), joyKnob: $('joyKnob'), vignette: $('vignette'),
  menu: $('menu'), startBtn: $('startBtn'), menuBest: $('menuBest'), menuBestVal: $('menuBestVal'),
  gameover: $('gameover'), goScore: $('goScore'), goWave: $('goWave'), goBest: $('goBest'),
  newBest: $('newBest'), retryBtn: $('retryBtn'), pauseScreen: $('pauseScreen'),
};
UI.ammoMag.textContent = CFG.magSize;

const isTouchDevice = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;

/* ---------------- audio (procedural, WebAudio) ---------------- */
const Sound = {
  ctx: null, master: null, noiseBuf: null, ambientOn: false,
  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.ratio.value = 6;
    comp.connect(this.ctx.destination);
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.55;
    this.master.connect(comp);
    const len = this.ctx.sampleRate;
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.startAmbient();
  },
  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); },
  tone({ freq = 440, to = 0, dur = 0.1, type = 'sine', vol = 0.2, when = 0, attack = 0.004 }) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(freq, 1), t0);
    if (to) osc.frequency.exponentialRampToValueAtTime(Math.max(to, 1), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g); g.connect(this.master);
    osc.start(t0); osc.stop(t0 + dur + 0.03);
  },
  noise({ dur = 0.1, vol = 0.3, freq = 1200, to = 0, type = 'lowpass', q = 0.8, when = 0 }) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + when;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(freq, t0);
    if (to) f.frequency.exponentialRampToValueAtTime(Math.max(to, 20), t0 + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t0); src.stop(t0 + dur + 0.03);
  },
  shoot() {
    const r = rand(0.92, 1.08);
    this.noise({ dur: 0.09, vol: 0.42, freq: 2600 * r, to: 380 });
    this.tone({ freq: 165 * r, to: 58, dur: 0.08, type: 'square', vol: 0.22 });
    this.tone({ freq: 2700 * r, to: 900, dur: 0.03, type: 'sawtooth', vol: 0.1 });
  },
  hit() { this.tone({ freq: 1250, to: 700, dur: 0.05, type: 'triangle', vol: 0.2 }); },
  headshot() { this.tone({ freq: 1900, to: 1150, dur: 0.07, type: 'square', vol: 0.16 }); },
  kill() {
    this.tone({ freq: 330, to: 52, dur: 0.3, type: 'sawtooth', vol: 0.26 });
    this.noise({ dur: 0.2, vol: 0.26, freq: 1000, to: 180 });
  },
  hurt() {
    this.tone({ freq: 135, to: 52, dur: 0.32, type: 'sine', vol: 0.5 });
    this.noise({ dur: 0.13, vol: 0.22, freq: 480 });
  },
  empty() { this.tone({ freq: 950, to: 620, dur: 0.045, type: 'square', vol: 0.1 }); },
  reloadStart() { this.noise({ dur: 0.04, vol: 0.26, freq: 2800, type: 'highpass' }); },
  reloadEnd() {
    this.noise({ dur: 0.035, vol: 0.3, freq: 3200, type: 'highpass' });
    this.tone({ freq: 240, to: 180, dur: 0.05, type: 'square', vol: 0.14, when: 0.09 });
    this.noise({ dur: 0.03, vol: 0.22, freq: 2400, type: 'highpass', when: 0.09 });
  },
  waveStart() { [220, 330, 440].forEach((f, i) => this.tone({ freq: f, dur: 0.1, type: 'square', vol: 0.11, when: i * 0.1 })); },
  waveClear() { [440, 554, 659, 880].forEach((f, i) => this.tone({ freq: f, dur: 0.12, type: 'triangle', vol: 0.14, when: i * 0.09 })); },
  death() {
    [330, 247, 165, 110].forEach((f, i) => this.tone({ freq: f, to: f * 0.7, dur: 0.24, type: 'sawtooth', vol: 0.2, when: i * 0.17 }));
    this.noise({ dur: 0.5, vol: 0.2, freq: 700, to: 90, when: 0.1 });
  },
  ui() { this.tone({ freq: 620, to: 920, dur: 0.06, type: 'triangle', vol: 0.14 }); },
  startAmbient() {
    if (!this.ctx || this.ambientOn) return;
    this.ambientOn = true;
    const g = this.ctx.createGain(); g.gain.value = 0.05; g.connect(this.master);
    const o1 = this.ctx.createOscillator(); o1.type = 'sine'; o1.frequency.value = 46;
    const o2 = this.ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = 46.7;
    const og = this.ctx.createGain(); og.gain.value = 0.5;
    o1.connect(og); o2.connect(og); og.connect(g);
    const nsrc = this.ctx.createBufferSource(); nsrc.buffer = this.noiseBuf; nsrc.loop = true;
    const nf = this.ctx.createBiquadFilter(); nf.type = 'lowpass'; nf.frequency.value = 150;
    const ng = this.ctx.createGain(); ng.gain.value = 0.35;
    nsrc.connect(nf); nf.connect(ng); ng.connect(g);
    const lfo = this.ctx.createOscillator(); lfo.frequency.value = 0.06;
    const lfoG = this.ctx.createGain(); lfoG.gain.value = 0.02;
    lfo.connect(lfoG); lfoG.connect(g.gain);
    o1.start(); o2.start(); nsrc.start(); lfo.start();
  },
};

/* ---------------- renderer / scene ---------------- */
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
let pixelCap = Math.min(window.devicePixelRatio || 1, 2);
renderer.setPixelRatio(pixelCap);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.setClearColor(0x0b0620);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x160a30, 0.021);

const camera = new THREE.PerspectiveCamera(78, window.innerWidth / window.innerHeight, 0.05, 500);
const pitchRig = new THREE.Group();
const yawRig = new THREE.Group();
pitchRig.position.y = CFG.eye;
yawRig.add(pitchRig);
pitchRig.add(camera);
scene.add(yawRig);

/* lights */
scene.add(new THREE.HemisphereLight(0x9aa7ff, 0x2a1548, 1.15));
const dirLight = new THREE.DirectionalLight(0xbfd4ff, 2.1);
dirLight.position.set(14, 26, 10);
scene.add(dirLight);
const accentA = new THREE.PointLight(0x00e5ff, 26, 34, 2);
accentA.position.set(-20, 4.5, -20);
scene.add(accentA);
const accentB = new THREE.PointLight(0xff2d78, 26, 34, 2);
accentB.position.set(20, 4.5, 20);
scene.add(accentB);

/* ---------------- canvas texture helpers ---------------- */
function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

function gridTexture() {
  const [c, x] = makeCanvas(512, 512);
  x.fillStyle = '#0d0a1e';
  x.fillRect(0, 0, 512, 512);
  // speckle
  for (let i = 0; i < 900; i++) {
    x.fillStyle = `rgba(${120 + Math.random() * 60 | 0},${140 + Math.random() * 60 | 0},255,${Math.random() * 0.05})`;
    x.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }
  // minor grid (32px cells)
  x.strokeStyle = 'rgba(0,229,255,0.10)';
  x.lineWidth = 1;
  x.beginPath();
  for (let i = 0; i <= 512; i += 32) { x.moveTo(i, 0); x.lineTo(i, 512); x.moveTo(0, i); x.lineTo(512, i); }
  x.stroke();
  // major grid (128px)
  x.strokeStyle = 'rgba(0,229,255,0.24)';
  x.lineWidth = 2;
  x.beginPath();
  for (let i = 0; i <= 512; i += 128) { x.moveTo(i, 0); x.lineTo(i, 512); x.moveTo(0, i); x.lineTo(512, i); }
  x.stroke();
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return t;
}

function skyTexture() {
  const [c, x] = makeCanvas(4, 256);
  const g = x.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0.0, '#030109');
  g.addColorStop(0.45, '#0c0522');
  g.addColorStop(0.68, '#221046');
  g.addColorStop(0.78, '#47206e');
  g.addColorStop(0.86, '#1c0c36');
  g.addColorStop(1.0, '#0a0518');
  x.fillStyle = g;
  x.fillRect(0, 0, 4, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function radialTexture(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)') {
  const [c, x] = makeCanvas(64, 64);
  const g = x.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, inner);
  g.addColorStop(1, outer);
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  return t;
}

function flashTexture() {
  const [c, x] = makeCanvas(128, 128);
  const g = x.createRadialGradient(64, 64, 2, 64, 64, 60);
  g.addColorStop(0, 'rgba(255,255,240,1)');
  g.addColorStop(0.25, 'rgba(255,210,120,0.9)');
  g.addColorStop(0.6, 'rgba(255,120,40,0.35)');
  g.addColorStop(1, 'rgba(255,80,20,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  // spikes
  x.strokeStyle = 'rgba(255,230,170,0.85)';
  x.lineWidth = 3;
  x.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + 0.3;
    x.moveTo(64 + Math.cos(a) * 8, 64 + Math.sin(a) * 8);
    x.lineTo(64 + Math.cos(a) * (34 + Math.random() * 22), 64 + Math.sin(a) * (34 + Math.random() * 22));
  }
  x.stroke();
  return new THREE.CanvasTexture(c);
}

function blobShadowTexture() {
  const [c, x] = makeCanvas(64, 64);
  const g = x.createRadialGradient(32, 32, 3, 32, 32, 30);
  g.addColorStop(0, 'rgba(0,0,0,0.55)');
  g.addColorStop(0.7, 'rgba(0,0,0,0.28)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

/* ---------------- shared geometry ---------------- */
const GEO = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 12),
  cone: new THREE.ConeGeometry(0.5, 1, 10),
  sphere: new THREE.SphereGeometry(0.5, 12, 10),
  plane: new THREE.PlaneGeometry(1, 1),
  ring: new THREE.RingGeometry(0.62, 0.8, 44),
  tetra: new THREE.TetrahedronGeometry(0.055),
  tracer: (() => { const g = new THREE.CylinderGeometry(0.014, 0.014, 1, 5, 1, true); g.translate(0, 0.5, 0); return g; })(),
  casing: new THREE.BoxGeometry(0.022, 0.022, 0.05),
  hpFill: (() => { const g = new THREE.PlaneGeometry(1, 0.075); g.translate(0.5, 0, 0); return g; })(),
};

/* ---------------- environment ---------------- */
const colliders = [];   // {minX,maxX,minZ,maxZ}
const solidMeshes = []; // raycast targets (walls/obstacles)

function buildEnvironment() {
  // floor
  const ft = gridTexture();
  ft.repeat.set(3.2, 3.2);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(150, 150),
    new THREE.MeshLambertMaterial({ map: ft })
  );
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);
  solidMeshes.push(floor);

  // sky dome
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(240, 32, 20),
    new THREE.MeshBasicMaterial({ map: skyTexture(), side: THREE.BackSide, fog: false, toneMapped: false, depthWrite: false })
  );
  sky.renderOrder = -10;
  scene.add(sky);

  // stars
  const starGeo = new THREE.BufferGeometry();
  const sp = new Float32Array(360 * 3);
  for (let i = 0; i < 360; i++) {
    const a = rand(0, TAU), ph = rand(0.08, 1.35), r = rand(160, 210);
    sp[i * 3] = Math.cos(a) * Math.sin(ph) * r;
    sp[i * 3 + 1] = Math.cos(ph) * r;
    sp[i * 3 + 2] = Math.sin(a) * Math.sin(ph) * r;
  }
  starGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({
    color: 0xcfe9ff, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0.85, fog: false, toneMapped: false, depthWrite: false,
  }));
  scene.add(stars);

  // dust motes
  const dustGeo = new THREE.BufferGeometry();
  const dp = new Float32Array(160 * 3);
  for (let i = 0; i < 160; i++) {
    dp[i * 3] = rand(-27, 27);
    dp[i * 3 + 1] = rand(0.2, 7.5);
    dp[i * 3 + 2] = rand(-27, 27);
  }
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dp, 3));
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({
    color: 0x8fd8ff, size: 0.07, transparent: true, opacity: 0.5,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false,
  }));
  scene.add(dust);
  envRefs.dust = dust;
  envRefs.stars = stars;

  // walls
  const H = CFG.arenaHalf;
  const wallMat = new THREE.MeshLambertMaterial({ color: 0x191430 });
  const wallDefs = [
    [0, -H - 0.6, 2 * H + 2.4, 1.2], [0, H + 0.6, 2 * H + 2.4, 1.2],
    [-H - 0.6, 0, 1.2, 2 * H + 2.4], [H + 0.6, 0, 1.2, 2 * H + 2.4],
  ];
  const neonMatC = new THREE.MeshBasicMaterial({ color: 0x00e5ff, toneMapped: false });
  const neonMatM = new THREE.MeshBasicMaterial({ color: 0xff2d78, toneMapped: false });
  wallDefs.forEach(([wx, wz, sx, sz], i) => {
    const w = new THREE.Mesh(GEO.box, wallMat);
    w.scale.set(sx, 5.5, sz);
    w.position.set(wx, 2.75, wz);
    scene.add(w);
    solidMeshes.push(w);
    const strip = new THREE.Mesh(GEO.box, i % 2 ? neonMatM : neonMatC);
    const horiz = sx > sz;
    strip.scale.set(horiz ? sx : 0.16, 0.14, horiz ? 0.16 : sz);
    strip.position.set(wx + (horiz ? 0 : (wx < 0 ? 0.62 : -0.62)), 5.52, wz + (horiz ? (wz < 0 ? 0.62 : -0.62) : 0));
    scene.add(strip);
  });

  // corner pillars
  const pillarMat = new THREE.MeshLambertMaterial({ color: 0x141026 });
  [[-H, -H], [H, -H], [-H, H], [H, H]].forEach(([px, pz], i) => {
    const p = new THREE.Mesh(GEO.box, pillarMat);
    p.scale.set(1.8, 7, 1.8);
    p.position.set(px, 3.5, pz);
    scene.add(p);
    solidMeshes.push(p);
    colliders.push({ minX: px - 0.9, maxX: px + 0.9, minZ: pz - 0.9, maxZ: pz + 0.9 });
    const s = new THREE.Mesh(GEO.box, i % 2 ? neonMatC : neonMatM);
    s.scale.set(0.1, 6.6, 0.1);
    s.position.set(px + (px < 0 ? 0.95 : -0.95), 3.5, pz + (pz < 0 ? 0.95 : -0.95));
    scene.add(s);
  });

  // obstacles: crates / pillars / low walls
  const crateMat = new THREE.MeshLambertMaterial({ color: 0x262147 });
  const crateMat2 = new THREE.MeshLambertMaterial({ color: 0x2d2752 });
  const pillarObsMat = new THREE.MeshLambertMaterial({ color: 0x1e1936 });
  const lowWallMat = new THREE.MeshLambertMaterial({ color: 0x2a2450 });
  const trimC = new THREE.MeshBasicMaterial({ color: 0x00e5ff, toneMapped: false, transparent: true, opacity: 0.85 });
  const trimM = new THREE.MeshBasicMaterial({ color: 0xff2d78, toneMapped: false, transparent: true, opacity: 0.85 });

  const obstacles = [
    { x: -10, z: -8, w: 2.4, d: 2.4, h: 2.4, kind: 'crate' },
    { x: -8.0, z: -9.8, w: 1.5, d: 1.5, h: 1.4, kind: 'crate' },
    { x: 12, z: -12, w: 1.9, d: 1.9, h: 4.4, kind: 'pillar' },
    { x: 0, z: 14.5, w: 7.5, d: 1.1, h: 1.5, kind: 'low' },
    { x: -14.5, z: 9, w: 1.9, d: 1.9, h: 4.4, kind: 'pillar' },
    { x: 13.5, z: 8.5, w: 2.2, d: 2.2, h: 2.2, kind: 'crate' },
    { x: -4, z: -16.5, w: 5.5, d: 1.1, h: 1.4, kind: 'low' },
    { x: 17.5, z: -1.5, w: 1.1, d: 6, h: 1.4, kind: 'low' },
    { x: -18, z: -2.5, w: 1.1, d: 5, h: 1.4, kind: 'low' },
    { x: 6.5, z: 17, w: 2, d: 2, h: 2, kind: 'crate' },
  ];
  obstacles.forEach((o, i) => {
    let mesh;
    if (o.kind === 'pillar') {
      mesh = new THREE.Mesh(GEO.cyl, pillarObsMat);
      mesh.scale.set(o.w, o.h, o.d);
      mesh.position.set(o.x, o.h / 2, o.z);
    } else {
      mesh = new THREE.Mesh(GEO.box, o.kind === 'low' ? lowWallMat : (i % 2 ? crateMat : crateMat2));
      mesh.scale.set(o.w, o.h, o.d);
      mesh.position.set(o.x, o.h / 2, o.z);
    }
    scene.add(mesh);
    solidMeshes.push(mesh);
    colliders.push({ minX: o.x - o.w / 2, maxX: o.x + o.w / 2, minZ: o.z - o.d / 2, maxZ: o.z + o.d / 2 });
    const trim = new THREE.Mesh(GEO.box, i % 2 ? trimC : trimM);
    trim.scale.set(o.w * 0.96, 0.05, o.d * 0.96);
    trim.position.set(o.x, o.h + 0.028, o.z);
    scene.add(trim);
  });
}
const envRefs = {};

/* ---------------- effects ---------------- */
const effects = {
  particles: [], tracers: [], casings: [], rings: [], flashes: [],
  shakeAmp: 0, dmgFlash: 0,
};

function initEffects() {
  const shadowTex = blobShadowTexture();
  const flashTex = flashTexture();
  const glowTex = radialTexture();

  // particle pool
  for (let i = 0; i < 240; i++) {
    const m = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, toneMapped: false, depthWrite: false });
    const mesh = new THREE.Mesh(GEO.tetra, m);
    mesh.visible = false;
    scene.add(mesh);
    effects.particles.push({ mesh, mat: m, vel: new THREE.Vector3(), ang: new THREE.Vector3(), life: 0, maxLife: 1, grav: 8, base: 1, active: false });
  }
  // tracer pool
  for (let i = 0; i < 12; i++) {
    const m = new THREE.MeshBasicMaterial({ color: 0xc9fbff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, toneMapped: false, depthWrite: false });
    const mesh = new THREE.Mesh(GEO.tracer, m);
    mesh.visible = false;
    scene.add(mesh);
    effects.tracers.push({ mesh, mat: m, life: 0, active: false });
  }
  // casing pool
  for (let i = 0; i < 26; i++) {
    const m = new THREE.MeshBasicMaterial({ color: 0xffc36b, transparent: true, toneMapped: false });
    const mesh = new THREE.Mesh(GEO.casing, m);
    mesh.visible = false;
    scene.add(mesh);
    effects.casings.push({ mesh, mat: m, vel: new THREE.Vector3(), spin: new THREE.Vector3(), life: 0, active: false, bounced: false });
  }
  // ring pool
  for (let i = 0; i < 8; i++) {
    const m = new THREE.MeshBasicMaterial({ color: 0xff2d78, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false, depthWrite: false });
    const mesh = new THREE.Mesh(GEO.ring, m);
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    scene.add(mesh);
    effects.rings.push({ mesh, mat: m, life: 0, maxLife: 0.55, from: 0.4, to: 3.4, active: false });
  }
  // impact flash sprites
  for (let i = 0; i < 10; i++) {
    const m = new THREE.SpriteMaterial({ map: glowTex, color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, toneMapped: false, depthWrite: false });
    const s = new THREE.Sprite(m);
    s.visible = false;
    scene.add(s);
    effects.flashes.push({ sprite: s, mat: m, life: 0, active: false });
  }
  effects.flashTex = flashTex;
  effects.glowTex = glowTex;
}

function spawnBurst(pos, count, colors, opts = {}) {
  const speed = opts.speed ?? 4.5, life = opts.life ?? 0.5, grav = opts.grav ?? 9, size = opts.size ?? 1, up = opts.up ?? 0.6;
  let spawned = 0;
  for (const p of effects.particles) {
    if (spawned >= count) break;
    if (p.active) continue;
    spawned++;
    p.active = true;
    p.mesh.visible = true;
    p.mesh.position.copy(pos);
    p.mesh.rotation.set(rand(0, TAU), rand(0, TAU), rand(0, TAU));
    const dir = new THREE.Vector3(rand(-1, 1), rand(-0.2, 1), rand(-1, 1)).normalize();
    p.vel.copy(dir).multiplyScalar(speed * rand(0.35, 1.15));
    p.vel.y += up * speed * 0.4;
    p.ang.set(rand(-9, 9), rand(-9, 9), rand(-9, 9));
    p.maxLife = p.life = life * rand(0.6, 1.2);
    p.grav = grav;
    p.base = size * rand(0.65, 1.5);
    p.mat.color.set(colors[(Math.random() * colors.length) | 0]);
    p.mat.opacity = 1;
  }
}

function spawnTracer(from, to) {
  for (const t of effects.tracers) {
    if (t.active) continue;
    t.active = true;
    t.mesh.visible = true;
    const dir = new THREE.Vector3().subVectors(to, from);
    const len = dir.length();
    if (len < 0.01) { t.active = false; t.mesh.visible = false; continue; }
    t.mesh.position.copy(from);
    t.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    t.mesh.scale.set(1, len, 1);
    t.mat.opacity = 0.95;
    t.life = 0.075;
    return;
  }
}

function spawnCasing(pos, rightDir) {
  for (const c of effects.casings) {
    if (c.active) continue;
    c.active = true;
    c.bounced = false;
    c.mesh.visible = true;
    c.mesh.position.copy(pos);
    c.mesh.rotation.set(rand(0, TAU), rand(0, TAU), rand(0, TAU));
    c.vel.set(rightDir.x * rand(1.6, 2.6) + rand(-0.3, 0.3), rand(1.6, 2.6), rightDir.z * rand(1.6, 2.6) + rand(-0.3, 0.3));
    c.spin.set(rand(-14, 14), rand(-14, 14), rand(-14, 14));
    c.life = 1.05;
    c.mat.opacity = 1;
    return;
  }
}

function spawnRing(pos, color, to = 3.4, life = 0.55) {
  for (const r of effects.rings) {
    if (r.active) continue;
    r.active = true;
    r.mesh.visible = true;
    r.mesh.position.set(pos.x, 0.04, pos.z);
    r.mat.color.set(color);
    r.mat.opacity = 0.9;
    r.life = r.maxLife = life;
    r.from = 0.4; r.to = to;
    r.mesh.scale.setScalar(r.from);
    return;
  }
}

function spawnFlash(pos, color, scale = 0.5) {
  for (const f of effects.flashes) {
    if (f.active) continue;
    f.active = true;
    f.sprite.visible = true;
    f.sprite.position.copy(pos);
    f.mat.color.set(color);
    f.mat.opacity = 0.95;
    f.life = 0.13;
    f.base = scale;
    f.sprite.scale.setScalar(scale * 0.4);
    return;
  }
}

function addShake(a) { effects.shakeAmp = Math.max(effects.shakeAmp, a); }

const _up = new THREE.Vector3(0, 1, 0);
function updateEffects(dt) {
  // particles
  for (const p of effects.particles) {
    if (!p.active) continue;
    p.life -= dt;
    if (p.life <= 0) { p.active = false; p.mesh.visible = false; continue; }
    p.vel.y -= p.grav * dt;
    p.vel.multiplyScalar(1 - 1.6 * dt);
    p.mesh.position.addScaledVector(p.vel, dt);
    if (p.mesh.position.y < 0.03) { p.mesh.position.y = 0.03; p.vel.y *= -0.35; p.vel.x *= 0.7; p.vel.z *= 0.7; }
    p.mesh.rotation.x += p.ang.x * dt;
    p.mesh.rotation.y += p.ang.y * dt;
    p.mesh.rotation.z += p.ang.z * dt;
    const k = p.life / p.maxLife;
    p.mesh.scale.setScalar(p.base * (0.4 + k * 0.6));
    p.mat.opacity = k;
  }
  // tracers
  for (const t of effects.tracers) {
    if (!t.active) continue;
    t.life -= dt;
    if (t.life <= 0) { t.active = false; t.mesh.visible = false; continue; }
    t.mat.opacity = 0.95 * (t.life / 0.075);
  }
  // casings
  for (const c of effects.casings) {
    if (!c.active) continue;
    c.life -= dt;
    if (c.life <= 0) { c.active = false; c.mesh.visible = false; continue; }
    c.vel.y -= 14 * dt;
    c.mesh.position.addScaledVector(c.vel, dt);
    c.mesh.rotation.x += c.spin.x * dt;
    c.mesh.rotation.y += c.spin.y * dt;
    c.mesh.rotation.z += c.spin.z * dt;
    if (c.mesh.position.y < 0.025) {
      c.mesh.position.y = 0.025;
      if (!c.bounced) { c.vel.y *= -0.38; c.vel.x *= 0.6; c.vel.z *= 0.6; c.bounced = true; }
      else { c.vel.y = 0; c.vel.x *= 0.9; c.vel.z *= 0.9; }
    }
    if (c.life < 0.3) c.mat.opacity = c.life / 0.3;
  }
  // rings
  for (const r of effects.rings) {
    if (!r.active) continue;
    r.life -= dt;
    if (r.life <= 0) { r.active = false; r.mesh.visible = false; continue; }
    const k = 1 - r.life / r.maxLife;
    r.mesh.scale.setScalar(lerp(r.from, r.to, easeOutCubic(k)));
    r.mat.opacity = 0.9 * (1 - k);
  }
  // impact flashes
  for (const f of effects.flashes) {
    if (!f.active) continue;
    f.life -= dt;
    if (f.life <= 0) { f.active = false; f.sprite.visible = false; continue; }
    const k = 1 - f.life / 0.13;
    f.sprite.scale.setScalar(f.base * (0.4 + k * 1.3));
    f.mat.opacity = 0.95 * (1 - k);
  }
  // dust drift
  if (envRefs.dust) {
    const pos = envRefs.dust.geometry.attributes.position;
    const t = perfT;
    for (let i = 0; i < 160; i++) {
      let y = pos.getY(i) + dt * 0.22;
      if (y > 7.6) y = 0.2;
      pos.setY(i, y);
      pos.setX(i, pos.getX(i) + Math.sin(t * 0.4 + i) * dt * 0.12);
    }
    pos.needsUpdate = true;
  }
  if (envRefs.stars) envRefs.stars.rotation.y += dt * 0.004;
  // shake decay
  effects.shakeAmp *= Math.exp(-dt * 6.5);
  if (effects.shakeAmp < 0.001) effects.shakeAmp = 0;
  // damage vignette
  effects.dmgFlash = Math.max(0, effects.dmgFlash - dt * 1.5);
}

/* ---------------- gun viewmodel ---------------- */
const gun = {
  group: null, muzzle: null, ejectPort: null, flashGroup: null, light: null,
  magMesh: null, looseMag: null,
  basePos: new THREE.Vector3(0.26, -0.24, -0.5),
  baseRotY: -0.055,
  recoilZ: 0, recoilVZ: 0, recoilR: 0, recoilVR: 0,
  bobPhase: 0, swayX: 0, swayY: 0,
  reloadT: -1, flashT: 0,
};

function buildGun() {
  const g = new THREE.Group();
  const gunmetal = new THREE.MeshPhongMaterial({ color: 0x32363f, shininess: 90, specular: 0x5a6270 });
  const darkPoly = new THREE.MeshPhongMaterial({ color: 0x1a1b21, shininess: 24, specular: 0x2a2c34 });
  const glowCyan = new THREE.MeshBasicMaterial({ color: 0x00e5ff, toneMapped: false });
  const glowLens = new THREE.MeshBasicMaterial({ color: 0x7df6ff, toneMapped: false });

  const add = (geo, mat, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    m.rotation.set(rx, ry, rz);
    g.add(m);
    return m;
  };

  // receiver + rail
  add(GEO.box, gunmetal, 0, 0, -0.05, 0.075, 0.105, 0.46);
  add(GEO.box, darkPoly, 0, 0.062, -0.06, 0.05, 0.022, 0.4);
  // barrel + brake
  add(GEO.cyl, gunmetal, 0, 0.012, -0.44, 0.04, 0.36, 0.04, Math.PI / 2);
  add(GEO.cyl, darkPoly, 0, 0.012, -0.615, 0.062, 0.075, 0.062, Math.PI / 2);
  add(GEO.cyl, gunmetal, 0, 0.012, -0.66, 0.045, 0.03, 0.045, Math.PI / 2);
  // handguard + vents
  add(GEO.box, darkPoly, 0, 0.002, -0.34, 0.062, 0.072, 0.26);
  add(GEO.box, glowCyan, 0.033, 0.002, -0.3, 0.004, 0.012, 0.055);
  add(GEO.box, glowCyan, -0.033, 0.002, -0.3, 0.004, 0.012, 0.055);
  add(GEO.box, glowCyan, 0.033, 0.002, -0.39, 0.004, 0.012, 0.055);
  add(GEO.box, glowCyan, -0.033, 0.002, -0.39, 0.004, 0.012, 0.055);
  // optic
  add(GEO.box, darkPoly, 0, 0.085, -0.1, 0.03, 0.03, 0.07);
  add(GEO.cyl, gunmetal, 0, 0.115, -0.12, 0.062, 0.21, 0.062, Math.PI / 2);
  add(GEO.cyl, glowLens, 0, 0.115, -0.226, 0.05, 0.006, 0.05, Math.PI / 2);
  add(GEO.cyl, darkPoly, 0, 0.115, -0.012, 0.07, 0.02, 0.07, Math.PI / 2);
  // magazine (angled)
  const mag = add(GEO.box, darkPoly, 0, -0.115, -0.03, 0.05, 0.17, 0.095, -0.28);
  gun.magMesh = mag;
  add(GEO.box, gunmetal, 0, -0.196, -0.055, 0.054, 0.02, 0.1, -0.28);
  // loose (dropped) magazine for reload anim
  const lm = new THREE.Mesh(GEO.box, darkPoly);
  lm.scale.set(0.05, 0.17, 0.095);
  lm.rotation.x = -0.28;
  lm.visible = false;
  g.add(lm);
  gun.looseMag = lm;
  // grip
  add(GEO.box, darkPoly, 0, -0.095, 0.115, 0.046, 0.13, 0.062, 0.32);
  // foregrip
  add(GEO.box, darkPoly, 0, -0.062, -0.3, 0.04, 0.09, 0.05, 0.18);
  // stock
  add(GEO.box, gunmetal, 0, -0.012, 0.245, 0.058, 0.095, 0.17);
  add(GEO.box, darkPoly, 0, 0.045, 0.22, 0.05, 0.035, 0.1);
  add(GEO.box, darkPoly, 0, -0.01, 0.335, 0.062, 0.115, 0.03);
  // charging handle + side accents
  add(GEO.cyl, gunmetal, 0.052, 0.035, 0.09, 0.022, 0.05, 0.022, 0, 0, Math.PI / 2);
  add(GEO.box, glowCyan, 0.0395, -0.028, -0.06, 0.004, 0.011, 0.34);
  add(GEO.box, glowCyan, -0.0395, -0.028, -0.06, 0.004, 0.011, 0.34);

  // muzzle anchor + flash
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.012, -0.68);
  g.add(muzzle);
  gun.muzzle = muzzle;

  const fg = new THREE.Group();
  fg.position.copy(muzzle.position);
  const fm1 = new THREE.MeshBasicMaterial({ map: effects.flashTex, transparent: true, blending: THREE.AdditiveBlending, toneMapped: false, depthWrite: false, side: THREE.DoubleSide });
  const fm2 = fm1.clone();
  const p1 = new THREE.Mesh(GEO.plane, fm1);
  const p2 = new THREE.Mesh(GEO.plane, fm2);
  p2.rotation.z = Math.PI / 2;
  p1.scale.setScalar(0.34); p2.scale.setScalar(0.3);
  fg.add(p1); fg.add(p2);
  fg.visible = false;
  g.add(fg);
  gun.flashGroup = fg;
  gun.flashMats = [fm1, fm2];

  const light = new THREE.PointLight(0xffb050, 0, 9, 2);
  light.position.copy(muzzle.position);
  g.add(light);
  gun.light = light;

  // eject port anchor
  const ep = new THREE.Object3D();
  ep.position.set(0.055, 0.02, -0.02);
  g.add(ep);
  gun.ejectPort = ep;

  g.position.copy(gun.basePos);
  g.rotation.y = gun.baseRotY;
  camera.add(g);
  gun.group = g;
}

function updateGun(dt, moveMag, lookDX, lookDY) {
  const G = gun;
  // recoil springs
  const k = 210, c = 22;
  G.recoilVZ += (-k * G.recoilZ - c * G.recoilVZ) * dt;
  G.recoilZ += G.recoilVZ * dt;
  G.recoilVR += (-k * G.recoilR - c * G.recoilVR) * dt;
  G.recoilR += G.recoilVR * dt;

  // sway from looking (lag)
  const targetSX = clamp(-lookDX * 0.00055, -0.03, 0.03);
  const targetSY = clamp(lookDY * 0.00045, -0.025, 0.025);
  const s = 1 - Math.exp(-dt * 9);
  G.swayX = lerp(G.swayX, targetSX, s);
  G.swayY = lerp(G.swayY, targetSY, s);

  // walk bob
  G.bobPhase += dt * (4.5 + moveMag * 7.5);
  const bobAmp = moveMag * 0.011;
  const bobX = Math.sin(G.bobPhase) * bobAmp;
  const bobY = Math.abs(Math.cos(G.bobPhase)) * bobAmp * 0.8 - bobAmp * 0.4;

  // reload animation offsets
  let rlTilt = 0, rlDrop = 0, rlRoll = 0;
  if (G.reloadT >= 0) {
    const t = clamp(G.reloadT / CFG.reloadTime, 0, 1);
    const bell = Math.sin(t * Math.PI);
    rlTilt = -0.85 * bell;
    rlDrop = -0.1 * bell;
    rlRoll = 0.3 * bell;
    // magazine drop / insert
    if (t > 0.14 && t < 0.52) {
      const mt = (t - 0.14) / 0.38;
      G.magMesh.visible = false;
      G.looseMag.visible = true;
      G.looseMag.position.set(0, -0.115 - mt * 0.55, -0.03 + mt * 0.06);
      G.looseMag.rotation.set(-0.28 + mt * 1.4, mt * 0.8, mt * 0.5);
    } else {
      G.looseMag.visible = false;
      G.magMesh.visible = t < 0.56 ? false : true;
      if (t >= 0.56 && t < 0.78) {
        const it = (t - 0.56) / 0.22;
        G.magMesh.position.y = lerp(-0.3, -0.115, easeOutCubic(it));
      } else {
        G.magMesh.position.y = -0.115;
      }
    }
  } else {
    G.magMesh.visible = true;
    G.looseMag.visible = false;
    G.magMesh.position.y = -0.115;
  }

  G.group.position.set(
    G.basePos.x + bobX + G.swayX,
    G.basePos.y + bobY + G.swayY + rlDrop,
    G.basePos.z + G.recoilZ * 0.055
  );
  G.group.rotation.set(
    G.recoilR * 0.05 + rlTilt - G.swayY * 0.6,
    G.baseRotY + G.swayX * 2.2,
    G.recoilR * 0.012 + rlRoll + G.swayX * 1.4
  );

  // muzzle flash decay
  if (G.flashT > 0) {
    G.flashT -= dt;
    if (G.flashT <= 0) {
      G.flashGroup.visible = false;
    }
  }
  G.light.intensity *= Math.exp(-dt * 26);
  if (G.light.intensity < 0.4) G.light.intensity = 0;
}

function gunFireKick() {
  gun.recoilVZ += 2.6;
  gun.recoilVR += 5.2;
  gun.flashT = 0.05;
  gun.flashGroup.visible = true;
  gun.flashGroup.rotation.z = rand(0, TAU);
  const sc = rand(0.8, 1.35);
  gun.flashGroup.children[0].scale.setScalar(0.34 * sc);
  gun.flashGroup.children[1].scale.setScalar(0.3 * sc);
  gun.light.intensity = 55;
}

/* ---------------- enemies ---------------- */
const enemies = [];
const enemyHitMeshes = [];

function buildEnemyModel(type) {
  const T = ENEMY_TYPES[type];
  const root = new THREE.Group();
  const mats = [];
  const basicMats = [];
  const mkL = (color) => { const m = new THREE.MeshLambertMaterial({ color }); mats.push(m); return m; };
  const mkB = (color) => { const m = new THREE.MeshBasicMaterial({ color, toneMapped: false }); m.userData.base = color; basicMats.push(m); return m; };

  const bodyMat = mkL(T.color);
  const darkMat = mkL(T.dark);
  const accentMat = mkL(T.accent);
  const eyeMat = mkB(T.eye);
  const W = T.wide;

  const add = (parent, geo, mat, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    m.rotation.set(rx, ry, rz);
    parent.add(m);
    return m;
  };

  // hips + legs
  add(root, GEO.box, darkMat, 0, 0.9, 0, 0.42 * W, 0.24, 0.27);
  const legL = new THREE.Group(); legL.position.set(-0.14 * W, 0.86, 0); root.add(legL);
  const legR = new THREE.Group(); legR.position.set(0.14 * W, 0.86, 0); root.add(legR);
  for (const leg of [legL, legR]) {
    add(leg, GEO.box, bodyMat, 0, -0.2, 0, 0.165, 0.4, 0.165);
    add(leg, GEO.box, darkMat, 0, -0.58, 0, 0.135, 0.38, 0.135);
    add(leg, GEO.box, accentMat, 0, -0.815, 0.055, 0.15, 0.085, 0.29);
  }

  // torso
  const torso = new THREE.Group(); torso.position.set(0, 0.98, 0); root.add(torso);
  const chest = add(torso, GEO.box, bodyMat, 0, 0.27, 0, 0.5 * W, 0.54, 0.31 * W);
  add(torso, GEO.box, darkMat, 0, 0.0, 0, 0.38 * W, 0.16, 0.25);
  add(torso, GEO.box, accentMat, 0, 0.33, 0.155 * W, 0.3 * W, 0.26, 0.035);
  add(torso, GEO.box, darkMat, 0, 0.44, -0.14 * W, 0.34 * W, 0.3, 0.06); // back pack
  if (type === 'brute') {
    const core = add(torso, GEO.sphere, mkB(0xcc44ff), 0, 0.28, 0.17 * W, 0.17, 0.17, 0.1);
    const coreGlow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: effects.glowTex, color: 0xcc44ff, transparent: true, opacity: 0.6,
      blending: THREE.AdditiveBlending, toneMapped: false, depthWrite: false,
    }));
    coreGlow.scale.setScalar(0.6);
    coreGlow.position.set(0, 0.28, 0.22 * W);
    torso.add(coreGlow);
  }

  // arms (pivot at shoulders, children of torso)
  const armL = new THREE.Group(); armL.position.set(-(0.25 * W + 0.11), 0.44, 0); torso.add(armL);
  const armR = new THREE.Group(); armR.position.set(0.25 * W + 0.11, 0.44, 0); torso.add(armR);
  for (const [arm, side] of [[armL, -1], [armR, 1]]) {
    add(arm, GEO.box, accentMat, side * 0.02, 0.03, 0, 0.21, 0.17, 0.25); // pad
    add(arm, GEO.box, bodyMat, 0, -0.22, 0, 0.13, 0.38, 0.13);
    add(arm, GEO.box, darkMat, 0, -0.52, 0, 0.115, 0.3, 0.115);
    add(arm, GEO.cone, darkMat, 0, -0.74, 0, 0.085, 0.2, 0.085, Math.PI); // claw
    if (type === 'brute') {
      add(arm, GEO.cone, accentMat, side * 0.06, 0.16, 0, 0.075, 0.26, 0.075, 0, 0, side * -0.45);
    }
    if (type === 'runner') {
      add(arm, GEO.cone, mkB(0xffaa00), 0, -0.72, 0.05, 0.03, 0.3, 0.06, Math.PI * 0.94);
    }
  }

  // head
  const head = new THREE.Group(); head.position.set(0, 0.62, 0); torso.add(head);
  const skull = add(head, GEO.box, bodyMat, 0, 0.06, 0, 0.3, 0.27, 0.32);
  add(head, GEO.box, eyeMat, 0, 0.065, 0.163, 0.24, 0.07, 0.02); // visor
  add(head, GEO.box, darkMat, 0, -0.085, 0.045, 0.2, 0.075, 0.2); // jaw
  add(head, GEO.box, darkMat, 0, 0.2, -0.02, 0.26, 0.05, 0.26); // crest
  if (type === 'brute') {
    add(head, GEO.cone, accentMat, -0.13, 0.24, 0, 0.06, 0.24, 0.06, 0, 0, 0.5);
    add(head, GEO.cone, accentMat, 0.13, 0.24, 0, 0.06, 0.24, 0.06, 0, 0, -0.5);
  }
  const eyeGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: effects.glowTex, color: T.eye, transparent: true, opacity: 0.5,
    blending: THREE.AdditiveBlending, toneMapped: false, depthWrite: false,
  }));
  eyeGlow.scale.setScalar(0.5);
  eyeGlow.position.set(0, 0.065, 0.2);
  head.add(eyeGlow);

  root.scale.setScalar(T.scale);

  // blob shadow (scene-level)
  const shadow = new THREE.Mesh(GEO.plane, new THREE.MeshBasicMaterial({
    map: enemyShadowTex, color: 0xffffff, transparent: true, opacity: 0.4, depthWrite: false,
  }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  shadow.scale.setScalar(1.5 * T.scale);
  scene.add(shadow);

  // health bar (scene-level billboard)
  const hpGroup = new THREE.Group();
  const hpBg = new THREE.Mesh(GEO.plane, new THREE.MeshBasicMaterial({ color: 0x0a0618, transparent: true, opacity: 0.65, depthWrite: false, toneMapped: false }));
  hpBg.scale.set(1.06, 1.5, 1);
  const hpFill = new THREE.Mesh(GEO.hpFill, new THREE.MeshBasicMaterial({ color: 0xff3b5c, transparent: true, opacity: 0.95, depthWrite: false, toneMapped: false }));
  hpFill.position.x = -0.5;
  hpFill.scale.x = 1;
  hpGroup.add(hpBg); hpGroup.add(hpFill);
  hpGroup.visible = false;
  scene.add(hpGroup);

  return {
    root, torso, head, legL, legR, armL, armR, chest, skull,
    mats, basicMats, shadow, hpGroup, hpFill, eyeMat,
    hitMeshes: [chest, skull],
  };
}
let enemyShadowTex = null;

class Enemy {
  constructor(type, wave) {
    this.type = type;
    this.T = ENEMY_TYPES[type];
    const hpScale = 1 + 0.085 * (wave - 1);
    const spScale = Math.min(1 + 0.03 * (wave - 1), 1.45);
    this.maxHp = Math.round(this.T.hp * hpScale);
    this.hp = this.maxHp;
    this.speed = this.T.speed * spScale * rand(0.92, 1.08);
    this.dmg = this.T.dmg;
    this.state = 'spawning';
    this.t = 0;
    this.walkPhase = rand(0, TAU);
    this.flashT = 0;
    this.dieT = 0;
    this.removed = false;
    this.avoidT = 0;
    this.avoidSide = Math.random() < 0.5 ? -1 : 1;
    this.blockedAmt = 0;
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.radius = 0.42 * this.T.scale;
    this.height = 1.95 * this.T.scale;
    this.model = buildEnemyModel(type);
    this.root = this.model.root;
    this.root.position.copy(this.pos);
    this.root.position.y = -2.1 * this.T.scale;
    this.root.rotation.y = rand(0, TAU);
    this.targetYaw = 0;
    scene.add(this.root);

    // register hit meshes
    for (const m of this.model.hitMeshes) {
      m.userData.enemy = this;
      m.userData.head = (m === this.model.skull);
      enemyHitMeshes.push(m);
    }
  }

  placeAt(x, z) {
    this.pos.set(x, 0, z);
    this.root.position.set(x, -2.1 * this.T.scale, z);
    this.targetYaw = Math.atan2(-x, -z); // face arena center-ish at spawn
  }

  damage(amount, isHead, point) {
    if (this.state === 'dying') return;
    this.hp -= amount;
    this.flashT = 0.09;
    this.model.hpGroup.visible = true;
    spawnBurst(point, isHead ? 10 : 6, [0xff5577, 0xff2d78, 0xffffff], { speed: 3.4, life: 0.4, size: 0.8 });
    if (this.hp <= 0) this.die(isHead);
  }

  die(isHead) {
    this.state = 'dying';
    this.dieT = 0;
    this.model.hpGroup.visible = false;
    // remove from raycast targets
    for (const m of this.model.hitMeshes) {
      const i = enemyHitMeshes.indexOf(m);
      if (i >= 0) enemyHitMeshes.splice(i, 1);
    }
    const chestPos = new THREE.Vector3();
    this.model.chest.getWorldPosition(chestPos);
    const col = this.type === 'brute' ? [0xcc44ff, 0x8833cc, 0xffffff] :
                this.type === 'runner' ? [0xffaa00, 0xff7733, 0xffffff] : [0xff3344, 0xff5577, 0xffffff];
    spawnBurst(chestPos, this.type === 'brute' ? 26 : 16, col, { speed: 5.5, life: 0.7, size: this.type === 'brute' ? 1.5 : 1.1 });
    spawnFlash(chestPos, col[0], this.type === 'brute' ? 1.4 : 0.9);
    spawnRing(this.pos, this.T.eye, this.type === 'brute' ? 4.5 : 2.6, 0.5);
    Sound.kill();
    if (this.type === 'brute') addShake(0.35);
    game.onKill(this, isHead);
  }

  update(dt, playerPos) {
    const M = this.model;
    const T = this.T;

    // hit flash
    if (this.flashT > 0) {
      this.flashT -= dt;
      const k = clamp(this.flashT / 0.09, 0, 1);
      for (const m of M.mats) m.emissive.setRGB(k, k * 0.85, k * 0.85);
      for (const m of M.basicMats) m.color.setRGB(1, 0.6 + 0.4 * (1 - k), 0.6 + 0.4 * (1 - k));
      if (this.flashT <= 0) {
        for (const m of M.mats) m.emissive.setRGB(0, 0, 0);
        for (const m of M.basicMats) m.color.set(m.userData.base ?? 0xffffff);
      }
    }

    if (this.state === 'spawning') {
      this.t += dt;
      const k = easeOutCubic(clamp(this.t / 0.55, 0, 1));
      this.root.position.y = lerp(-2.1 * T.scale, 0, k);
      this.root.rotation.y = lerpAngle(this.root.rotation.y, this.targetYaw, 1 - Math.exp(-dt * 6));
      if (this.t >= 0.55) { this.state = 'chase'; this.t = 0; }
    } else if (this.state === 'chase') {
      const toP = new THREE.Vector3().subVectors(playerPos, this.pos);
      toP.y = 0;
      const dist = toP.length();
      if (dist < T.attackRange) {
        this.state = 'windup';
        this.t = 0;
      } else {
        const dir = toP.normalize();
        // separation from other enemies
        for (const o of enemies) {
          if (o === this || o.state === 'dying' || o.state === 'spawning') continue;
          const dx = this.pos.x - o.pos.x, dz = this.pos.z - o.pos.z;
          const minD = this.radius + o.radius + 0.25;
          const d2 = dx * dx + dz * dz;
          if (d2 < minD * minD && d2 > 1e-6) {
            const d = Math.sqrt(d2);
            const push = (minD - d) / d * 0.5;
            dir.x += dx * push; dir.z += dz * push;
          }
        }
        // obstacle unstick steering
        if (this.avoidT > 0) {
          this.avoidT -= dt;
          const perp = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(this.avoidSide);
          dir.addScaledVector(perp, 0.95).normalize();
        }
        this.vel.copy(dir).multiplyScalar(this.speed);
        const before = this.pos.clone();
        this.pos.addScaledVector(this.vel, dt);
        resolveCircle(this.pos, this.radius);
        const moved = before.distanceTo(this.pos);
        this.blockedAmt = dt > 0 ? 1 - moved / (this.speed * dt) : 0;
        if (this.blockedAmt > 0.45 && this.avoidT <= 0) {
          this.avoidT = rand(0.5, 0.9);
          this.avoidSide = Math.random() < 0.5 ? -1 : 1;
        }
        this.targetYaw = Math.atan2(toP.x, toP.z);
        this.root.rotation.y = lerpAngle(this.root.rotation.y, this.targetYaw, 1 - Math.exp(-dt * 7));
        this.walkPhase += dt * T.walkFreq * (0.6 + this.speed * 0.28);
        this.animateWalk(dt, 1);
      }
    } else if (this.state === 'windup') {
      this.t += dt;
      const toP = new THREE.Vector3().subVectors(playerPos, this.pos);
      toP.y = 0;
      const dist = toP.length();
      this.targetYaw = Math.atan2(toP.x, toP.z);
      this.root.rotation.y = lerpAngle(this.root.rotation.y, this.targetYaw, 1 - Math.exp(-dt * 9));
      const k = easeOutCubic(clamp(this.t / T.windup, 0, 1));
      M.armL.rotation.x = -2.35 * k;
      M.armR.rotation.x = -2.35 * k;
      M.torso.rotation.x = -0.18 * k;
      M.root.position.y = -0.06 * k * T.scale;
      if (this.t >= T.windup) {
        // strike!
        this.state = 'recover';
        this.t = 0;
        M.armL.rotation.x = 0.85;
        M.armR.rotation.x = 0.85;
        M.torso.rotation.x = 0.22;
        const lunge = new THREE.Vector3().subVectors(playerPos, this.pos).setY(0).normalize().multiplyScalar(0.55);
        this.pos.add(lunge);
        resolveCircle(this.pos, this.radius);
        if (dist < T.attackRange + 0.75) {
          game.damagePlayer(this.dmg, this);
        }
        const clawPos = new THREE.Vector3();
        M.armR.getWorldPosition(clawPos);
        spawnFlash(clawPos, T.eye, 0.5);
        Sound.noise({ dur: 0.08, vol: 0.18, freq: 900, to: 300 });
      }
    } else if (this.state === 'recover') {
      this.t += dt;
      const k = clamp(this.t / 0.35, 0, 1);
      M.armL.rotation.x = lerp(0.85, 0, k);
      M.armR.rotation.x = lerp(0.85, 0, k);
      M.torso.rotation.x = lerp(0.22, 0, k);
      M.root.position.y = lerp(-0.06 * T.scale, 0, k);
      this.walkPhase += dt * T.walkFreq * 0.4;
      this.animateWalk(dt, 0.3);
      if (this.t >= T.cooldown) { this.state = 'chase'; this.t = 0; }
    } else if (this.state === 'dying') {
      this.dieT += dt;
      const k = clamp(this.dieT / 0.8, 0, 1);
      const ke = easeOutCubic(k);
      M.root.rotation.x = ke * 1.45;
      M.root.rotation.z = (this.avoidSide) * ke * 0.4;
      M.root.position.y = -ke * 0.25 * T.scale;
      const fade = k < 0.55 ? 1 : 1 - (k - 0.55) / 0.45;
      for (const m of M.mats) { m.transparent = true; m.opacity = fade; }
      for (const m of M.basicMats) { m.transparent = true; m.opacity = fade; }
      M.shadow.material.opacity = 0.4 * fade;
      if (k >= 1) this.cleanup();
    }

    // root position sync (x/z from this.pos, y handled per-state)
    if (this.state !== 'spawning' && this.state !== 'dying') {
      this.root.position.x = this.pos.x;
      this.root.position.z = this.pos.z;
      if (this.state === 'chase') this.root.position.y = 0;
    }

    // head tracks player
    if (this.state === 'chase' || this.state === 'windup' || this.state === 'recover') {
      const hp = this.pos;
      const dx = playerPos.x - hp.x, dz = playerPos.z - hp.z;
      const worldYaw = Math.atan2(dx, dz);
      let rel = worldYaw - this.root.rotation.y;
      rel = ((rel + Math.PI) % TAU + TAU) % TAU - Math.PI;
      M.head.rotation.y = clamp(rel, -1.1, 1.1);
      M.head.rotation.x = clamp(Math.atan2(playerPos.y - CFG.eye - (1.6 * T.scale), Math.max(0.5, Math.hypot(dx, dz))) * -0.7, -0.5, 0.5);
    }

    // blob shadow
    M.shadow.position.x = this.pos.x;
    M.shadow.position.z = this.pos.z;
    const airK = this.state === 'spawning' ? clamp(this.root.position.y / (2.1 * T.scale) + 1, 0, 1) : 1;
    M.shadow.scale.setScalar(1.5 * T.scale * (0.4 + 0.6 * airK));

    // health bar billboard
    if (M.hpGroup.visible) {
      M.hpGroup.position.set(this.pos.x, this.height + 0.42, this.pos.z);
      camera.getWorldQuaternion(_hq);
      M.hpGroup.quaternion.copy(_hq);
      const frac = clamp(this.hp / this.maxHp, 0, 1);
      M.hpFill.scale.x = Math.max(frac, 0.001);
    }
  }

  animateWalk(dt, amt) {
    const M = this.model;
    const amp = 0.62 * amt * (this.type === 'brute' ? 1.15 : 1);
    const s = Math.sin(this.walkPhase);
    M.legL.rotation.x = s * amp;
    M.legR.rotation.x = -s * amp;
    if (this.state === 'chase') {
      M.armL.rotation.x = -s * amp * 0.75;
      M.armR.rotation.x = s * amp * 0.75;
    }
    M.torso.position.y = 0.98 + Math.abs(Math.cos(this.walkPhase)) * 0.035 * amt;
    M.torso.rotation.z = s * 0.045 * amt;
    M.torso.rotation.x = (this.type === 'runner' ? 0.16 : 0.05) * amt + (M.torso.rotation.x || 0) * (1 - amt);
  }

  cleanup() {
    if (this.removed) return;
    this.removed = true;
    scene.remove(this.root);
    scene.remove(this.model.shadow);
    scene.remove(this.model.hpGroup);
    for (const m of this.model.mats) m.dispose();
    for (const m of this.model.basicMats) m.dispose();
    this.model.shadow.material.dispose();
    this.model.hpGroup.children.forEach((c) => c.material.dispose());
  }
}
const _hq = new THREE.Quaternion();

function resolveCircle(pos, r) {
  const H = CFG.arenaHalf - 0.15;
  pos.x = clamp(pos.x, -H, H);
  pos.z = clamp(pos.z, -H, H);
  for (const b of colliders) {
    const cx = clamp(pos.x, b.minX, b.maxX);
    const cz = clamp(pos.z, b.minZ, b.maxZ);
    let dx = pos.x - cx, dz = pos.z - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 < r * r) {
      if (d2 > 1e-8) {
        const d = Math.sqrt(d2);
        const push = (r - d) / d;
        pos.x += dx * push;
        pos.z += dz * push;
      } else {
        // center inside box: push out along smallest axis
        const left = pos.x - b.minX, right = b.maxX - pos.x;
        const top = pos.z - b.minZ, bottom = b.maxZ - pos.z;
        const m = Math.min(left, right, top, bottom);
        if (m === left) pos.x = b.minX - r;
        else if (m === right) pos.x = b.maxX + r;
        else if (m === top) pos.z = b.minZ - r;
        else pos.z = b.maxZ + r;
      }
    }
  }
}

/* ---------------- waves ---------------- */
const Waves = {
  num: 0, queue: [], spawnT: 0, phase: 'idle', phaseT: 0,
  begin(n) {
    this.num = n;
    const total = Math.min(5 + n * 3, 34);
    const runners = n >= 2 ? Math.floor(total * 0.32) : 0;
    const brutes = n >= 3 ? Math.min(1 + Math.floor((n - 3) / 2), Math.floor(total / 5)) : 0;
    const grunts = Math.max(1, total - runners - brutes);
    this.queue = [];
    for (let i = 0; i < grunts; i++) this.queue.push('grunt');
    for (let i = 0; i < runners; i++) this.queue.push('runner');
    for (let i = 0; i < brutes; i++) this.queue.push('brute');
    // shuffle
    for (let i = this.queue.length - 1; i > 0; i--) {
      const j = (Math.random() * (i + 1)) | 0;
      [this.queue[i], this.queue[j]] = [this.queue[j], this.queue[i]];
    }
    this.phase = 'active';
    this.spawnT = 1.3;
    UI.waveNum.textContent = n;
    showBanner('WAVE ' + n, total + ' HOSTILES INBOUND');
    Sound.waveStart();
  },
  update(dt) {
    if (this.phase === 'active') {
      this.spawnT -= dt;
      let alive = 0;
      for (const e of enemies) if (e.state !== 'dying') alive++;
      const maxAlive = Math.min(CFG.maxAliveBase + this.num, CFG.maxAliveCap);
      if (this.spawnT <= 0 && this.queue.length > 0 && alive < maxAlive) {
        this.spawnOne(this.queue.pop());
        this.spawnT = Math.max(0.4, 1.15 - this.num * 0.05) * rand(0.7, 1.3);
      }
      if (this.queue.length === 0 && alive === 0) {
        this.phase = 'break';
        this.phaseT = 3.8;
        const bonus = 200 + this.num * 100;
        game.score += bonus;
        game.hp = Math.min(CFG.maxHp, game.hp + 18);
        showBanner('WAVE CLEARED', '+' + bonus + ' BONUS');
        Sound.waveClear();
      }
    } else if (this.phase === 'break') {
      this.phaseT -= dt;
      if (this.phaseT <= 0) this.begin(this.num + 1);
    }
  },
  spawnOne(type) {
    const H = CFG.arenaHalf;
    let x = 0, z = 0, ok = false;
    for (let tries = 0; tries < 30 && !ok; tries++) {
      const a = rand(0, TAU);
      const r = rand(19, H - 2.5);
      x = Math.cos(a) * r;
      z = Math.sin(a) * r;
      ok = Math.hypot(x - yawRig.position.x, z - yawRig.position.z) > 12;
      if (ok) {
        for (const b of colliders) {
          if (x > b.minX - 1.2 && x < b.maxX + 1.2 && z > b.minZ - 1.2 && z < b.maxZ + 1.2) { ok = false; break; }
        }
      }
    }
    const e = new Enemy(type, this.num);
    e.placeAt(x, z);
    enemies.push(e);
    spawnRing(new THREE.Vector3(x, 0, z), ENEMY_TYPES[type].eye, 2.2, 0.6);
    spawnBurst(new THREE.Vector3(x, 0.3, z), 8, [ENEMY_TYPES[type].eye, 0xffffff], { speed: 3, life: 0.5, up: 1.2 });
  },
  remaining() {
    let alive = 0;
    for (const e of enemies) if (e.state !== 'dying') alive++;
    return alive + this.queue.length;
  },
};

/* ---------------- game state ---------------- */
const game = {
  state: 'menu', // menu | playing | gameover
  paused: false,
  hp: CFG.maxHp,
  ammo: CFG.magSize,
  score: 0,
  best: 0,
  kills: 0,
  alive: true,
  deathT: 0,
  gameOverShown: false,
  timeSinceHit: 99,
  yaw: 0, pitch: 0, pitchKick: 0,
  bloom: 0,
  firingBtn: false, firingKey: false, firingMouse: false,
  fireTimer: 0,
  reloading: false,
  emptySndT: 0,
  moveMag: 0,
  lookDX: 0, lookDY: 0,
  lastEnemyCount: -1, lastScore: -1, lastAmmo: -1, lastHp: -1, lastSpread: -1,

  onKill(e, isHead) {
    const pts = e.T.score + (isHead ? 25 : 0);
    this.score += pts;
    this.kills++;
  },

  damagePlayer(dmg, from) {
    if (!this.alive || this.state !== 'playing') return;
    this.hp -= dmg;
    this.timeSinceHit = 0;
    effects.dmgFlash = 1;
    addShake(0.55);
    Sound.hurt();
    if (this.hp <= 0) {
      this.hp = 0;
      this.alive = false;
      this.deathT = 0;
      this.firingBtn = this.firingKey = this.firingMouse = false;
      Sound.death();
      if (document.pointerLockElement) document.exitPointerLock();
    }
  },

  reset() {
    for (const e of enemies) e.cleanup();
    enemies.length = 0;
    enemyHitMeshes.length = 0;
    for (const list of [effects.particles, effects.tracers, effects.casings, effects.rings, effects.flashes]) {
      for (const it of list) { it.active = false; it.mesh ? (it.mesh.visible = false) : (it.sprite.visible = false); }
    }
    this.hp = CFG.maxHp;
    this.ammo = CFG.magSize;
    this.score = 0;
    this.kills = 0;
    this.alive = true;
    this.deathT = 0;
    this.gameOverShown = false;
    this.timeSinceHit = 99;
    this.yaw = 0; this.pitch = 0; this.pitchKick = 0;
    this.bloom = 0;
    this.fireTimer = 0;
    this.reloading = false;
    gun.reloadT = -1;
    gun.recoilZ = gun.recoilVZ = gun.recoilR = gun.recoilVR = 0;
    yawRig.position.set(0, 0, 10);
    yawRig.rotation.set(0, 0, 0);
    pitchRig.rotation.set(0, 0, 0);
    pitchRig.position.y = CFG.eye;
    camera.position.set(0, 0, 0);
    camera.rotation.set(0, 0, 0);
    Waves.phase = 'idle';
    Waves.queue.length = 0;
    UI.reloadMsg.classList.add('hidden');
    UI.reloadBtn.classList.remove('spinning');
    effects.dmgFlash = 0;
    effects.shakeAmp = 0;
    this.lastEnemyCount = this.lastScore = this.lastAmmo = this.lastHp = -1;
  },
};

try { game.best = parseInt(localStorage.getItem('wavefps_qwen4d_best') || '0', 10) || 0; } catch (e) { game.best = 0; }
if (game.best > 0) {
  UI.menuBest.classList.remove('hidden');
  UI.menuBestVal.textContent = game.best;
}

/* ---------------- HUD ---------------- */
function showBanner(title, sub) {
  UI.bannerTitle.textContent = title;
  UI.bannerSub.textContent = sub || '';
  UI.banner.classList.remove('hidden');
  UI.banner.classList.remove('play');
  void UI.banner.offsetWidth;
  UI.banner.classList.add('play');
}

let hmTimeout = 0;
function showHitmarker(kill) {
  const el = UI.hitmarker;
  el.classList.remove('hidden');
  el.classList.remove('show', 'kill');
  void el.offsetWidth;
  if (kill) el.classList.add('kill');
  el.classList.add('show');
  clearTimeout(hmTimeout);
  hmTimeout = setTimeout(() => el.classList.remove('show', 'kill'), 220);
}

function updateHUD() {
  const g = game;
  if (g.lastScore !== g.score) {
    UI.scoreVal.textContent = g.score;
    g.lastScore = g.score;
  }
  const rem = Waves.remaining();
  if (g.lastEnemyCount !== rem) {
    UI.enemyCount.textContent = rem;
    g.lastEnemyCount = rem;
  }
  if (g.lastAmmo !== g.ammo || g.reloading !== (g.lastRel === true)) {
    UI.ammoNow.textContent = g.ammo;
    UI.ammoBox.classList.toggle('low', g.ammo <= 8 && !g.reloading);
    g.lastAmmo = g.ammo;
    g.lastRel = g.reloading;
  }
  const hpInt = Math.ceil(g.hp);
  if (g.lastHp !== hpInt) {
    UI.healthText.textContent = hpInt;
    const frac = g.hp / CFG.maxHp;
    UI.healthFill.style.width = (frac * 100).toFixed(1) + '%';
    UI.healthFill.classList.toggle('warn', frac <= 0.55 && frac > 0.28);
    UI.healthFill.classList.toggle('danger', frac <= 0.28);
    UI.vignette.classList.toggle('crit', g.alive && frac <= 0.28);
    g.lastHp = hpInt;
  }
  // vignette damage flash
  UI.vignette.style.opacity = (effects.dmgFlash * 0.85).toFixed(2);
  // crosshair spread
  const spread = clamp(6 + g.bloom * 30 + g.moveMag * 9, 5, 64);
  const spInt = Math.round(spread);
  if (g.lastSpread !== spInt) {
    UI.crosshair.style.setProperty('--spread', spInt + 'px');
    g.lastSpread = spInt;
  }
}

/* ---------------- shooting ---------------- */
const raycaster = new THREE.Raycaster();
const _ndc = new THREE.Vector2();
const _dir = new THREE.Vector3();
const _right = new THREE.Vector3();
const _upv = new THREE.Vector3();
const _muzzleW = new THREE.Vector3();
const _camW = new THREE.Vector3();
const _hitP = new THREE.Vector3();

function tryFire() {
  const g = game;
  if (!g.alive || g.state !== 'playing' || g.paused) return;
  if (g.reloading) return;
  if (g.fireTimer > 0) return;
  if (g.ammo <= 0) {
    if (g.emptySndT <= 0) { Sound.empty(); g.emptySndT = 0.3; }
    startReload();
    g.fireTimer = 0.3;
    return;
  }
  g.fireTimer += CFG.fireRate;
  fireShot();
}

function fireShot() {
  const g = game;
  g.ammo--;
  g.bloom = Math.min(1, g.bloom + 0.16);
  g.pitchKick += 0.012;
  addShake(0.09);
  gunFireKick();
  Sound.shoot();
  playerCamShake();

  // spread cone
  const spread = 0.006 + g.bloom * 0.03 + g.moveMag * 0.014;
  camera.getWorldDirection(_dir);
  _right.crossVectors(_dir, _up).normalize();
  _upv.crossVectors(_right, _dir).normalize();
  const a = rand(0, TAU), rr = Math.sqrt(Math.random()) * spread;
  _dir.addScaledVector(_right, Math.cos(a) * rr).addScaledVector(_upv, Math.sin(a) * rr).normalize();

  camera.updateWorldMatrix(true, false);
  camera.getWorldPosition(_camW);
  raycaster.set(_camW, _dir);
  scene.updateMatrixWorld();
  const targets = enemyHitMeshes.concat(solidMeshes);
  const hits = raycaster.intersectObjects(targets, false);

  gun.muzzle.getWorldPosition(_muzzleW);

  let end = _hitP.copy(_camW).addScaledVector(_dir, 90);
  if (hits.length > 0) {
    end = _hitP.copy(hits[0].point);
    const hit = hits[0];
    const en = hit.object.userData.enemy;
    if (en && en.state !== 'dying') {
      const isHead = !!hit.object.userData.head;
      const dmg = Math.round(CFG.dmg * (isHead ? CFG.headMult : 1));
      en.damage(dmg, isHead, hit.point);
      showHitmarker(en.hp <= 0);
      if (isHead) Sound.headshot(); else Sound.hit();
    } else {
      spawnBurst(hit.point, 5, [0x7df9ff, 0x00e5ff, 0xffffff], { speed: 3, life: 0.35, size: 0.7, up: 0.4 });
      spawnFlash(hit.point, 0x9df6ff, 0.3);
    }
  }
  spawnTracer(_muzzleW, end);

  // casing
  const epW = new THREE.Vector3();
  gun.ejectPort.getWorldPosition(epW);
  const rightW = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.getWorldQuaternion(new THREE.Quaternion()));
  spawnCasing(epW, rightW);
}

function playerCamShake() { /* shake handled via effects.shakeAmp */ }

function startReload() {
  const g = game;
  if (g.reloading || g.ammo === CFG.magSize || !g.alive || g.state !== 'playing') return;
  g.reloading = true;
  gun.reloadT = 0;
  UI.reloadMsg.classList.remove('hidden');
  UI.reloadBtn.classList.add('spinning');
  Sound.reloadStart();
}

function updateReload(dt) {
  const g = game;
  if (!g.reloading) return;
  gun.reloadT += dt;
  if (gun.reloadT >= CFG.reloadTime) {
    g.reloading = false;
    g.ammo = CFG.magSize;
    gun.reloadT = -1;
    UI.reloadMsg.classList.add('hidden');
    UI.reloadBtn.classList.remove('spinning');
    Sound.reloadEnd();
  }
}

/* ---------------- input ---------------- */
const keys = {};
let joyPointer = null, aimPointer = null, joyVec = { x: 0, y: 0 }, joyR = 60;

window.addEventListener('keydown', (e) => {
  if (e.repeat) { keys[e.code] = true; return; }
  keys[e.code] = true;
  if (e.code === 'Space') {
    e.preventDefault();
    if (game.state === 'playing') game.firingKey = true;
  }
  if (e.code === 'KeyR') startReload();
  if (e.code === 'Enter') {
    if (game.state === 'menu') startGame();
    else if (game.state === 'gameover' && game.gameOverShown) startGame();
  }
  if (e.code === 'KeyP') togglePause();
  if (e.code === 'Escape' && game.paused) togglePause();
});
window.addEventListener('keyup', (e) => {
  keys[e.code] = false;
  if (e.code === 'Space') game.firingKey = false;
});

canvas.addEventListener('pointerdown', (e) => {
  Sound.resume();
  if (game.state !== 'playing' || game.paused || !game.alive) return;
  try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ok */ }
  if (e.pointerType === 'mouse') {
    if (!document.pointerLockElement && !isTouchDevice && canvas.requestPointerLock) {
      canvas.requestPointerLock();
    }
    if (e.button === 0) game.firingMouse = true;
    aimPointer = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), moved: 0 };
  } else {
    if (e.clientX < window.innerWidth * 0.44 && !joyPointer) {
      joyPointer = { id: e.pointerId, ox: e.clientX, oy: e.clientY };
      const sz = UI.joyBase.offsetWidth || 140;
      joyR = sz * 0.36;
      UI.joyBase.classList.remove('hidden');
      UI.joyBase.style.left = (e.clientX - sz / 2) + 'px';
      UI.joyBase.style.top = (e.clientY - sz / 2) + 'px';
      UI.joyKnob.style.transform = 'translate(-50%,-50%)';
    } else if (!aimPointer) {
      aimPointer = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), moved: 0, tap: true };
    }
  }
});

canvas.addEventListener('pointermove', (e) => {
  if (joyPointer && e.pointerId === joyPointer.id) {
    let dx = e.clientX - joyPointer.ox;
    let dy = e.clientY - joyPointer.oy;
    const d = Math.hypot(dx, dy);
    if (d > joyR) { dx = dx / d * joyR; dy = dy / d * joyR; }
    UI.joyKnob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    joyVec.x = dx / joyR;
    joyVec.y = dy / joyR;
    return;
  }
  if (aimPointer && e.pointerId === aimPointer.id) {
    const locked = document.pointerLockElement === canvas;
    let dx, dy;
    if (locked) {
      dx = e.movementX || 0;
      dy = e.movementY || 0;
    } else {
      dx = e.clientX - aimPointer.x;
      dy = e.clientY - aimPointer.y;
      aimPointer.x = e.clientX;
      aimPointer.y = e.clientY;
      // guard against the jump when pointer lock is released mid-drag
      if (Math.abs(dx) > 140 || Math.abs(dy) > 140) { dx = 0; dy = 0; }
    }
    aimPointer.moved += Math.abs(dx) + Math.abs(dy);
    if (aimPointer.moved > 16) aimPointer.tap = false;
    const sens = locked ? CFG.aimSensLocked : (e.pointerType === 'mouse' ? CFG.aimSensMouse : CFG.aimSensTouch);
    game.yaw -= dx * sens;
    // vertical: swipe UP = look UP (non-inverted, direct)
    game.pitch -= dy * sens;
    game.pitch = clamp(game.pitch, -CFG.pitchClamp, CFG.pitchClamp);
    game.lookDX += dx;
    game.lookDY += dy;
  }
});

function endPointer(e) {
  if (joyPointer && e.pointerId === joyPointer.id) {
    joyPointer = null;
    joyVec.x = 0; joyVec.y = 0;
    UI.joyBase.classList.add('hidden');
  }
  if (aimPointer && e.pointerId === aimPointer.id) {
    if (aimPointer.tap && e.pointerType !== 'mouse' && performance.now() - aimPointer.t < 230) {
      // quick tap on aim area = single shot
      if (!game.reloading && game.ammo > 0 && game.fireTimer <= 0) {
        game.fireTimer = CFG.fireRate;
        fireShot();
      } else if (game.ammo <= 0) { Sound.empty(); startReload(); }
    }
    aimPointer = null;
  }
  if (e.pointerType === 'mouse') game.firingMouse = false;
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);

// fire / reload buttons
function bindHold(btn, on, off) {
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    Sound.resume();
    btn.classList.add('pressed');
    try { btn.setPointerCapture(e.pointerId); } catch (err) { /* ok */ }
    on();
  });
  const up = (e) => { e.preventDefault(); btn.classList.remove('pressed'); if (off) off(); };
  btn.addEventListener('pointerup', up);
  btn.addEventListener('pointercancel', up);
  btn.addEventListener('lostpointercapture', () => { btn.classList.remove('pressed'); if (off) off(); });
}
bindHold(UI.fireBtn, () => { game.firingBtn = true; }, () => { game.firingBtn = false; });
bindHold(UI.reloadBtn, () => startReload(), null);

document.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('gesturestart', (e) => e.preventDefault());

/* ---------------- flow ---------------- */
function startGame() {
  Sound.init();
  Sound.resume();
  Sound.ui();
  game.reset();
  game.state = 'playing';
  UI.menu.classList.add('hidden');
  UI.gameover.classList.add('hidden');
  UI.pauseScreen.classList.add('hidden');
  UI.hud.style.display = '';
  Waves.begin(1);
}

function showGameOver() {
  game.state = 'gameover';
  const isBest = game.score > game.best;
  if (isBest) {
    game.best = game.score;
    try { localStorage.setItem('wavefps_qwen4d_best', String(game.best)); } catch (e) { /* ok */ }
  }
  UI.goScore.textContent = game.score;
  UI.goWave.textContent = Waves.num;
  UI.goBest.textContent = game.best;
  UI.newBest.classList.toggle('hidden', !isBest);
  UI.gameover.classList.remove('hidden');
}

function togglePause() {
  if (game.state !== 'playing') return;
  game.paused = !game.paused;
  UI.pauseScreen.classList.toggle('hidden', !game.paused);
  if (game.paused && document.pointerLockElement) document.exitPointerLock();
}

UI.startBtn.addEventListener('click', startGame);
UI.retryBtn.addEventListener('click', startGame);
UI.pauseBtn.addEventListener('click', (e) => { e.stopPropagation(); togglePause(); });
UI.pauseScreen.addEventListener('click', () => { if (game.paused) togglePause(); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden && game.state === 'playing' && !game.paused) togglePause();
});

/* ---------------- movement ---------------- */
const _fwd = new THREE.Vector3(), _rgt = new THREE.Vector3(), _mv = new THREE.Vector3();

function updatePlayer(dt) {
  const g = game;
  // apply look
  g.pitchKick *= Math.exp(-dt * 9);
  yawRig.rotation.y = g.yaw;
  pitchRig.rotation.x = clamp(g.pitch + g.pitchKick, -1.5, 1.5);

  if (!g.alive) {
    // death cam
    g.deathT += dt;
    const k = clamp(g.deathT / 1.1, 0, 1);
    pitchRig.rotation.z = easeOutCubic(k) * 0.55;
    pitchRig.position.y = lerp(CFG.eye, 0.45, easeOutCubic(k));
    gun.group.position.y = lerp(gun.basePos.y, gun.basePos.y - 0.35, k);
    if (g.deathT > 1.35 && !g.gameOverShown) {
      g.gameOverShown = true;
      showGameOver();
    }
    return;
  }

  // input vector
  let fwd = 0, strafe = 0;
  if (keys['KeyW'] || keys['ArrowUp']) fwd += 1;
  if (keys['KeyS'] || keys['ArrowDown']) fwd -= 1;
  if (keys['KeyD'] || keys['ArrowRight']) strafe += 1;
  if (keys['KeyA'] || keys['ArrowLeft']) strafe -= 1;
  fwd += -joyVec.y;
  strafe += joyVec.x;
  let len = Math.hypot(fwd, strafe);
  if (len > 1) { fwd /= len; strafe /= len; len = 1; }
  g.moveMag = len;

  // world-space direction
  const sy = Math.sin(g.yaw), cy = Math.cos(g.yaw);
  _fwd.set(-sy, 0, -cy);
  _rgt.set(cy, 0, -sy);
  _mv.set(0, 0, 0).addScaledVector(_fwd, fwd).addScaledVector(_rgt, strafe);
  if (_mv.lengthSq() > 0) {
    _mv.normalize().multiplyScalar(CFG.playerSpeed * len * dt);
    yawRig.position.add(_mv);
    resolveCircle(yawRig.position, CFG.playerRadius);
  }

  // head bob + shake on camera
  const bobPhase = g.bobPhase = (g.bobPhase || 0) + dt * len * 9.5;
  const sh = effects.shakeAmp;
  camera.position.set(
    Math.cos(bobPhase) * 0.022 * len + (Math.random() - 0.5) * sh * 0.09,
    Math.abs(Math.sin(bobPhase)) * 0.03 * len - 0.015 * len + (Math.random() - 0.5) * sh * 0.09,
    (Math.random() - 0.5) * sh * 0.05
  );
  pitchRig.rotation.z = (Math.random() - 0.5) * sh * 0.03;

  // regen
  g.timeSinceHit += dt;
  if (g.timeSinceHit > CFG.regenDelay && g.hp < CFG.maxHp && g.hp > 0) {
    g.hp = Math.min(CFG.maxHp, g.hp + CFG.regenRate * dt);
  }
}

/* ---------------- main loop ---------------- */
const clock = new THREE.Clock();
let perfT = 0;
let frameAcc = 0, frameCount = 0, perfDropped = false;

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  perfT += dt;

  // adaptive resolution: one-step drop if consistently slow
  if (!perfDropped && game.state === 'playing') {
    frameAcc += dt; frameCount++;
    if (frameCount >= 120) {
      const avg = frameAcc / frameCount;
      if (avg > 0.024 && pixelCap > 1.25) {
        pixelCap = 1.25;
        renderer.setPixelRatio(pixelCap);
      }
      perfDropped = true;
    }
  }

  if (!game.paused) {
    if (game.state === 'playing') {
      updatePlayer(dt);
      // firing (auto)
      const g = game;
      g.fireTimer -= dt;
      g.emptySndT -= dt;
      if (g.fireTimer < -0.5) g.fireTimer = 0;
      const wantFire = g.firingBtn || g.firingKey || g.firingMouse;
      if (wantFire && g.alive) tryFire();
      updateReload(dt);
      Waves.update(dt);
      for (let i = enemies.length - 1; i >= 0; i--) {
        enemies[i].update(dt, yawRig.position);
        if (enemies[i].removed) enemies.splice(i, 1);
      }
      g.bloom = Math.max(0, g.bloom - dt * 2.4);
      updateGun(dt, g.moveMag, g.lookDX, g.lookDY);
      g.lookDX = 0; g.lookDY = 0;
      updateEffects(dt);
      updateHUD();
    } else if (game.state === 'menu') {
      yawRig.rotation.y += dt * 0.05;
      pitchRig.rotation.x = -0.04;
      updateGun(dt, 0, 0, 0);
      updateEffects(dt);
    } else if (game.state === 'gameover') {
      updateEffects(dt);
      updateGun(dt, 0, 0, 0);
    }
  }

  renderer.render(scene, camera);
}

/* ---------------- resize ---------------- */
function fitGun() {
  // keep the viewmodel fully on-screen in narrow portrait aspect ratios
  const halfW = Math.tan((camera.fov * Math.PI) / 360) * 0.5 * camera.aspect;
  gun.basePos.x = Math.min(0.26, Math.max(0.02, halfW * 0.45));
  // landscape: lift it a little so the fire buttons don't cover the receiver
  gun.basePos.y = camera.aspect > 1.25 ? -0.185 : -0.24;
}
function onResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  fitGun();
}
window.addEventListener('resize', onResize);
window.addEventListener('orientationchange', () => setTimeout(onResize, 120));

/* ---------------- boot ---------------- */
buildEnvironment();
initEffects();
enemyShadowTex = blobShadowTexture();
buildGun();
fitGun();
yawRig.position.set(0, 0, 10);
UI.hud.style.display = 'none';
animate();

// debug/testing hook (harmless in production)
window.__wf = { game, Waves, enemies, renderer, scene, camera, gun, effects, startGame, fireShot, startReload };