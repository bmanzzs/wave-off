// ============ WAVE FPS (qwen27b) — main game ============
import * as THREE from './three.module.js';

// ---------- tiny helpers ----------
const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const rand = (a, b) => a + Math.random() * (b - a);
const lerpAngle = (a, b, t) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d * Math.min(1, t); };

const els = {
  hud: $('hud'),
  waveNum: $('waveNum'), scoreNum: $('scoreNum'), enemyNum: $('enemyNum'),
  hpBar: $('hpBar'), hpGhost: $('hpGhost'), hpText: $('hpText'),
  crosshair: $('crosshair'), hitmarker: $('hitmarker'),
  banner: $('banner'), bannerMain: $('bannerMain'), bannerSub: $('bannerSub'),
  dmgFlash: $('dmgFlash'), lowhp: $('lowhp'),
  joyBase: $('joyBase'), joyKnob: $('joyKnob'),
  fireBtn: $('fireBtn'), pauseBtn: $('pauseBtn'),
  startScreen: $('startScreen'), playBtn: $('playBtn'),
  pauseScreen: $('pauseScreen'), resumeBtn: $('resumeBtn'), quitBtn: $('quitBtn'),
  overScreen: $('overScreen'), retryBtn: $('retryBtn'),
  finalScore: $('finalScore'), finalWave: $('finalWave'), finalKills: $('finalKills'),
  newBest: $('newBest'), bestLine: $('bestLine'), bestScore: $('bestScore'),
  ammoNum: $('ammoNum'), reloadHint: $('reloadHint'),
  noWebGL: $('noWebGL'),
};
const canvas = $('game');

// error catcher (readable in devtools / test harness)
window.__werr = [];
window.addEventListener('error', (e) => { window.__werr.push(String(e.message || e.error)); });
window.addEventListener('unhandledrejection', (e) => { window.__werr.push('promise:' + String(e.reason)); });

// ---------- config ----------
const CFG = {
  playerSpeed: 6.9,
  maxHp: 100,
  eye: 1.62,
  arenaR: 33,
  aimSens: 0.0035,
  mouseSens: 0.0021,
  fireInterval: 0.105,
  damage: 34,
  headMult: 2.5,
  magazine: 30,
  reloadTime: 0.95,
  regenDelay: 3.4,
  regenRate: 15,
};
const BEST_KEY = 'wavefps_qwen27b_best';

// ---------- state ----------
let state = 'menu';
const P = {
  pos: new THREE.Vector3(0, CFG.eye, 0),
  yaw: 0, pitch: 0,
  hp: CFG.maxHp, ammo: CFG.magazine,
  reloading: false, reloadT: 0,
  fireCd: 0, recoil: 0, shake: 0,
  lastHit: -99, score: 0, kills: 0, wave: 0,
  moving: false, bobT: 0,
};
let elapsed = 0, menuT = 0, ghostF = 1, dmgFlashA = 0, flashT = 0;
let fireHeld = false, firingKey = false, mouseDown = false, pointerLocked = false;
const joyVec = { x: 0, y: 0 };
const lookVel = { x: 0, y: 0 };
const keys = {};
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
const moveV = new THREE.Vector3();
const center = new THREE.Vector2(0, 0);

// ---------- renderer / scene ----------
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (err) {
  els.noWebGL.classList.remove('hidden');
  throw err;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x0b0820, 30, 118);
const camera = new THREE.PerspectiveCamera(76, window.innerWidth / window.innerHeight, 0.05, 500);
camera.rotation.order = "YXZ";
scene.add(camera);

// image-based lighting so metallic surfaces (gun, enemy cores) catch neon reflections
{
  const pmrem = new THREE.PMREMGenerator(renderer);
  const es = new THREE.Scene();
  es.background = new THREE.Color(0x0a0718);
  const panel = (hex, x, y, z, w, h, rx, ry) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: hex, side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.rotation.set(rx, ry, 0); es.add(m);
  };
  panel(0xcfeaff, 0, 10, 0, 18, 18, Math.PI / 2, 0);   // bright ceiling
  panel(0x28f0ff, -10, 2, 0, 8, 10, 0, Math.PI / 2);   // cyan side
  panel(0xff2d95, 10, 2, 0, 8, 10, 0, -Math.PI / 2);   // magenta side
  panel(0x6a3bff, 0, 2, -10, 16, 10, 0, 0);            // purple back
  scene.environment = pmrem.fromScene(es, 0.05).texture;
}

// soft light attached to the view model so the gun is always readable
const gunLight = new THREE.PointLight(0x9fe0ff, 1.9, 4, 2);
gunLight.position.set(0.25, 0.25, -0.6);
camera.add(gunLight);
const clock = new THREE.Clock();

// ---------- lights ----------
scene.add(new THREE.HemisphereLight(0x6a4a8a, 0x0a0a18, 1.15));
scene.add(new THREE.AmbientLight(0x2a2450, 0.5));
const sun = new THREE.DirectionalLight(0xffb0d0, 2.3);
sun.position.set(-14, 26, -10);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.near = 1; sun.shadow.camera.far = 80;
sun.shadow.camera.left = -18; sun.shadow.camera.right = 18;
sun.shadow.camera.top = 18; sun.shadow.camera.bottom = -18;
sun.shadow.bias = -0.0006;
scene.add(sun); scene.add(sun.target);

// ---------- textures ----------
function makeSkyTex() {
  const c = document.createElement('canvas'); c.width = 4; c.height = 256;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.00, '#040209');
  grad.addColorStop(0.45, '#0a0820');
  grad.addColorStop(0.70, '#1c1238');
  grad.addColorStop(0.85, '#4a1c52');
  grad.addColorStop(0.95, '#9c2f63');
  grad.addColorStop(1.00, '#d14d77');
  g.fillStyle = grad; g.fillRect(0, 0, 4, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function makeFloorTex() {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = '#0a0916'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 520; i++) { const v = Math.floor(rand(10, 30)); g.fillStyle = `rgba(${v},${v + 4},${v + 16},0.5)`; g.fillRect(rand(0, S), rand(0, S), rand(1, 10), rand(1, 10)); }
  g.lineWidth = 1; g.strokeStyle = 'rgba(40,240,255,0.16)';
  for (let i = 0; i <= 16; i++) { const p = i * S / 16; g.beginPath(); g.moveTo(p, 0); g.lineTo(p, S); g.stroke(); g.beginPath(); g.moveTo(0, p); g.lineTo(S, p); g.stroke(); }
  g.lineWidth = 2; g.strokeStyle = 'rgba(255,45,149,0.30)';
  for (let i = 0; i <= 4; i++) { const p = i * S / 4; g.beginPath(); g.moveTo(p, 0); g.lineTo(p, S); g.stroke(); g.beginPath(); g.moveTo(0, p); g.lineTo(S, p); g.stroke(); }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(12, 12);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return t;
}
function makeDotTex() {
  const S = 64, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.4, 'rgba(255,255,255,0.7)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function makeFlashTex() {
  const S = 128, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(S / 2, S / 2, 2, S / 2, S / 2, S / 2);
  grd.addColorStop(0, 'rgba(255,255,240,1)');
  grd.addColorStop(0.25, 'rgba(255,224,150,0.95)');
  grd.addColorStop(0.5, 'rgba(255,150,60,0.6)');
  grd.addColorStop(1, 'rgba(255,120,30,0)');
  g.fillStyle = grd; g.fillRect(0, 0, S, S);
  g.globalCompositeOperation = 'lighter'; g.strokeStyle = 'rgba(255,220,160,0.55)'; g.lineWidth = 3;
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; g.beginPath(); g.moveTo(S / 2, S / 2); g.lineTo(S / 2 + Math.cos(a) * S / 2, S / 2 + Math.sin(a) * S / 2); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ---------- environment ----------
const solidMeshes = [];
{
  // sky dome
  const dome = new THREE.Mesh(new THREE.SphereGeometry(235, 24, 16), new THREE.MeshBasicMaterial({ map: makeSkyTex(), side: THREE.BackSide, fog: false, depthWrite: false }));
  scene.add(dome);
  // stars
  const N = 760, pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const th = Math.random() * 6.283, ph = Math.acos(rand(0.06, 0.95)), r = rand(180, 222);
    pos[i * 3] = r * Math.sin(ph) * Math.cos(th); pos[i * 3 + 1] = r * Math.cos(ph); pos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
    const b = rand(0.5, 1); col[i * 3] = b; col[i * 3 + 1] = b * rand(0.85, 1); col[i * 3 + 2] = b * rand(0.9, 1);
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  sg.setAttribute('color', new THREE.BufferAttribute(col, 3));
  scene.add(new THREE.Points(sg, new THREE.PointsMaterial({ size: 1.7, sizeAttenuation: false, vertexColors: true, fog: false, transparent: true, opacity: 0.95, depthWrite: false })));

  // floor
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(96, 96), new THREE.MeshStandardMaterial({ map: makeFloorTex(), roughness: 0.85, metalness: 0.15 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
  scene.add(floor); solidMeshes.push(floor);

  // arena boundary: neon ring + translucent wall
  const ringMat = new THREE.MeshStandardMaterial({ color: 0x001416, emissive: 0x28f0ff, emissiveIntensity: 2.2, roughness: 0.4 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(CFG.arenaR, 0.16, 10, 120), ringMat);
  ring.rotation.x = Math.PI / 2; ring.position.y = 0.06; scene.add(ring);
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(CFG.arenaR + 0.6, CFG.arenaR + 0.6, 3.2, 96, 1, true),
    new THREE.MeshStandardMaterial({ color: 0x0a1830, emissive: 0x102040, emissiveIntensity: 0.4, transparent: true, opacity: 0.16, side: THREE.DoubleSide, roughness: 0.9, metalness: 0.1, fog: true }));
  wall.position.y = 1.6; scene.add(wall);
  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(CFG.arenaR + 0.6, 0.10, 8, 120), ringMat);
  ring2.rotation.x = Math.PI / 2; ring2.position.y = 3.2; scene.add(ring2);

  // crates (obstacles)
  const crateMat = new THREE.MeshStandardMaterial({ color: 0x141826, roughness: 0.6, metalness: 0.3 });
  const edgeMat = new THREE.MeshStandardMaterial({ color: 0x001416, emissive: 0xff2d95, emissiveIntensity: 1.8, roughness: 0.4 });
  const cratePos = [[-12, -8], [11, -14], [-17, 12], [15, 10], [0, -21], [-23, -3], [21, -1], [-7, 18], [8, 20], [18, 17], [-4, -13], [4, 14]];
  for (const [cx, cz] of cratePos) {
    const s = rand(1.3, 2.0), ry = rand(0, 6.28);
    const crate = new THREE.Mesh(new THREE.BoxGeometry(s, s, s), crateMat);
    crate.position.set(cx, s / 2, cz); crate.rotation.y = ry; crate.castShadow = true; crate.receiveShadow = true;
    scene.add(crate); solidMeshes.push(crate);
    // glowing top rim
    const rim = new THREE.Mesh(new THREE.BoxGeometry(s * 1.05, 0.08, s * 1.05), edgeMat);
    rim.position.set(cx, s + 0.05, cz); rim.rotation.y = ry;
    scene.add(rim);
    // glowing vertical strip on one edge
    const fx = Math.cos(ry) * (s / 2 + 0.04), fz = -Math.sin(ry) * (s / 2 + 0.04);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.08, s * 0.9, 0.08), edgeMat);
    strip.position.set(cx + fx, s / 2, cz + fz);
    scene.add(strip);
  }

  // neon pillars around perimeter
  const pilMat = new THREE.MeshStandardMaterial({ color: 0x0d1220, roughness: 0.5, metalness: 0.4 });
  const pilGlow = new THREE.MeshStandardMaterial({ color: 0x001416, emissive: 0xff8a1f, emissiveIntensity: 2.0, roughness: 0.4 });
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * 6.283 + 0.3;
    const px = Math.cos(a) * (CFG.arenaR - 2.5), pz = Math.sin(a) * (CFG.arenaR - 2.5);
    const pil = new THREE.Mesh(new THREE.BoxGeometry(1.2, 5, 1.2), pilMat);
    pil.position.set(px, 2.5, pz); pil.castShadow = true; pil.receiveShadow = true;
    scene.add(pil); solidMeshes.push(pil);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.1, 4.6, 0.1), pilGlow);
    strip.position.set(px, 2.5, pz);
    strip.rotation.y = a;
    // put strip on the inner face
    strip.position.x -= Math.cos(a) * 0.62; strip.position.z -= Math.sin(a) * 0.62;
    scene.add(strip);
  }

  // neon accent point lights
  const p1 = new THREE.PointLight(0x28f0ff, 42, 26, 2); p1.position.set(-14, 4.5, 10); scene.add(p1);
  const p2 = new THREE.PointLight(0xff2d95, 42, 26, 2); p2.position.set(15, 5, -11); scene.add(p2);
  const p3 = new THREE.PointLight(0xff8a1f, 30, 22, 2); p3.position.set(0, 3.5, 17); scene.add(p3);
}

// ---------- shared enemy geometry ----------
const GEO = {};
GEO.body = new THREE.CapsuleGeometry(0.42, 0.62, 6, 14);
GEO.head = new THREE.SphereGeometry(0.30, 18, 14);
GEO.eye = new THREE.SphereGeometry(0.07, 10, 8);
GEO.core = new THREE.SphereGeometry(0.14, 12, 10);
GEO.limb = (function () { const g = new THREE.CapsuleGeometry(0.135, 0.5, 5, 10); g.translate(0, -(0.25 + 0.135), 0); return g; })();
GEO.claw = new THREE.ConeGeometry(0.11, 0.24, 8);
GEO.horn = new THREE.ConeGeometry(0.075, 0.32, 8);

// ---------- enemy types ----------
const ETYPES = {
  grunt: { label: 'Grunt', body: 0x2b2447, dark: 0x181329, glow: 0x28f0ff, hp: 72, speed: 2.7, dmg: 9, score: 100, scale: 1.0, attackRange: 2.2 },
  wisp: { label: 'Wisp', body: 0x3d2150, dark: 0x1c1030, glow: 0xff2d95, hp: 44, speed: 4.7, dmg: 6, score: 150, scale: 0.8, attackRange: 2.0, hover: true },
  brute: { label: 'Brute', body: 0x4a2c1a, dark: 0x25150c, glow: 0xff8a1f, hp: 280, speed: 1.75, dmg: 22, score: 340, scale: 1.75, attackRange: 3.0 },
};
const enemies = [];
const enemyHitMeshes = [];

function buildEnemy(type, x, z) {
  const spec = ETYPES[type];
  const g = new THREE.Group(); g.position.set(x, 0, z);
  const bodyMat = new THREE.MeshStandardMaterial({ color: spec.body, roughness: 0.5, metalness: 0.3, emissive: spec.body, emissiveIntensity: 0.14 });
  const darkMat = new THREE.MeshStandardMaterial({ color: spec.dark, roughness: 0.7, metalness: 0.15 });
  const glowMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: spec.glow, emissiveIntensity: 2.4, roughness: 0.4, metalness: 0 });
  const parts = {};

  const torso = new THREE.Mesh(GEO.body, bodyMat); torso.position.y = 1.12; torso.castShadow = true; g.add(torso);
  const core = new THREE.Mesh(GEO.core, glowMat); core.position.set(0, 0.14, -0.40); torso.add(core);
  const headG = new THREE.Group(); headG.position.y = 1.80; g.add(headG); parts.headG = headG;
  const head = new THREE.Mesh(GEO.head, bodyMat); head.castShadow = true; headG.add(head);
  const eyeL = new THREE.Mesh(GEO.eye, glowMat); eyeL.position.set(-0.11, 0.02, -0.24); headG.add(eyeL);
  const eyeR = new THREE.Mesh(GEO.eye, glowMat); eyeR.position.set(0.11, 0.02, -0.24); headG.add(eyeR);
  const hornL = new THREE.Mesh(GEO.horn, darkMat); hornL.position.set(-0.16, 0.20, -0.02); hornL.rotation.x = -0.5; hornL.rotation.z = 0.4; headG.add(hornL);
  const hornR = new THREE.Mesh(GEO.horn, darkMat); hornR.position.set(0.16, 0.20, -0.02); hornR.rotation.x = -0.5; hornR.rotation.z = -0.4; headG.add(hornR);
  const armL = new THREE.Mesh(GEO.limb, bodyMat); armL.position.set(-0.5, 1.5, 0.02); armL.castShadow = true; g.add(armL);
  const clawL = new THREE.Mesh(GEO.claw, darkMat); clawL.position.y = -0.72; clawL.rotation.x = Math.PI; armL.add(clawL);
  const armR = new THREE.Mesh(GEO.limb, bodyMat); armR.position.set(0.5, 1.5, 0.02); armR.castShadow = true; g.add(armR);
  const clawR = new THREE.Mesh(GEO.claw, darkMat); clawR.position.y = -0.72; clawR.rotation.x = Math.PI; armR.add(clawR);
  const legL = new THREE.Mesh(GEO.limb, darkMat); legL.position.set(-0.22, 0.82, 0); legL.castShadow = true; g.add(legL);
  const legR = new THREE.Mesh(GEO.limb, darkMat); legR.position.set(0.22, 0.82, 0); legR.castShadow = true; g.add(legR);
  parts.armL = armL; parts.armR = armR; parts.legL = legL; parts.legR = legR; parts.torso = torso; parts.head = head;
  g.scale.setScalar(spec.scale);

  const e = { g, type, spec, parts, hp: spec.hp, maxHp: spec.hp, speed: spec.speed, dmg: spec.dmg, state: 'walk', attackCd: rand(0.4, 1), attackT: 0, damagedThisAttack: false, deathT: 0, phase: rand(0, 6.28), bodyMat, darkMat, glowMat, hitMeshes: [] };
  const mark = (m, part) => { m.userData.enemy = e; m.userData.part = part; e.hitMeshes.push(m); };
  mark(head, 'head'); mark(eyeL, 'head'); mark(eyeR, 'head'); mark(hornL, 'head'); mark(hornR, 'head');
  mark(torso, 'body'); mark(core, 'body'); mark(armL, 'body'); mark(clawL, 'body'); mark(armR, 'body'); mark(clawR, 'body'); mark(legL, 'body'); mark(legR, 'body');
  return e;
}

function spawnEnemy(type) {
  const a = Math.random() * 6.283, r = rand(15, CFG.arenaR - 4);
  let x = P.pos.x + Math.cos(a) * r, z = P.pos.z + Math.sin(a) * r;
  const d = Math.hypot(x, z); if (d > CFG.arenaR - 3) { x = x / d * (CFG.arenaR - 3); z = z / d * (CFG.arenaR - 3); }
  const e = buildEnemy(type, x, z);
  scene.add(e.g); enemies.push(e);
  for (const m of e.hitMeshes) enemyHitMeshes.push(m);
  return e;
}
function disposeEnemy(e) { e.bodyMat.dispose(); e.darkMat.dispose(); e.glowMat.dispose(); }
function removeEnemy(e) {
  scene.remove(e.g);
  const i = enemies.indexOf(e); if (i >= 0) enemies.splice(i, 1);
  for (const m of e.hitMeshes) { const k = enemyHitMeshes.indexOf(m); if (k >= 0) enemyHitMeshes.splice(k, 1); }
  disposeEnemy(e);
}

// ---------- gun ----------
let gun, flashSprite, flashLight, muzzleRef, magMesh, magBaseY, magBaseRotX;
{
  gun = new THREE.Group();
  const gunMetal = new THREE.MeshStandardMaterial({ color: 0x1a1e2a, metalness: 0.85, roughness: 0.38 });
  const gunDark = new THREE.MeshStandardMaterial({ color: 0x0b0d12, metalness: 0.7, roughness: 0.5 });
  const accCyan = new THREE.MeshStandardMaterial({ color: 0x03181b, emissive: 0x28f0ff, emissiveIntensity: 2.2, metalness: 0.4, roughness: 0.3 });
  const accMag = new THREE.MeshStandardMaterial({ color: 0x1a0510, emissive: 0xff2d95, emissiveIntensity: 2.4, metalness: 0.4, roughness: 0.3 });
  const brass = new THREE.MeshStandardMaterial({ color: 0xb08a3e, metalness: 0.95, roughness: 0.28 });
  const lensM = new THREE.MeshStandardMaterial({ color: 0x001014, emissive: 0x28f0ff, emissiveIntensity: 1.6, transparent: true, opacity: 0.85, metalness: 0.2, roughness: 0.2 });
  const B = (w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); gun.add(m); return m; };
  const C = (rt, rb, len, mat, x, y, z, rx = 0, seg = 14) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, len, seg), mat); m.position.set(x, y, z); m.rotation.x = rx; gun.add(m); return m; };

  B(0.085, 0.17, 0.24, gunDark, 0, -0.03, 0.34, 0.12);
  B(0.06, 0.12, 0.10, gunMetal, 0, 0.02, 0.28, 0.12);
  B(0.10, 0.15, 0.36, gunMetal, 0, 0.0, -0.02);
  B(0.08, 0.03, 0.30, gunDark, 0, 0.085, -0.02);
  B(0.006, 0.05, 0.28, accCyan, 0.054, 0.0, -0.02);
  B(0.006, 0.05, 0.28, accCyan, -0.054, 0.0, -0.02);
  B(0.11, 0.12, 0.26, gunDark, 0, -0.01, -0.32);
  for (let i = 0; i < 5; i++) B(0.116, 0.012, 0.03, gunMetal, 0, -0.01, -0.24 - i * 0.05);
  B(0.02, 0.02, 0.24, accMag, 0, -0.075, -0.32);
  C(0.028, 0.028, 0.42, gunMetal, 0, 0.012, -0.5, Math.PI / 2, 16);
  C(0.017, 0.017, 0.44, gunDark, 0, 0.012, -0.5, Math.PI / 2, 10);
  B(0.075, 0.075, 0.13, gunDark, 0, 0.012, -0.71);
  B(0.05, 0.02, 0.13, gunMetal, 0, 0.03, -0.71);
  const muzzleRing = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.008, 8, 18), accMag); muzzleRing.position.set(0, 0.012, -0.78); gun.add(muzzleRing);
  B(0.05, 0.028, 0.44, gunMetal, 0, 0.10, -0.04);
  B(0.075, 0.07, 0.16, gunDark, 0, 0.16, -0.12);
  B(0.05, 0.04, 0.01, lensM, 0, 0.16, -0.205);
  B(0.05, 0.03, 0.03, gunMetal, 0, 0.125, 0.12);
  C(0.008, 0.008, 0.06, gunMetal, 0, 0.13, -0.55, 0, 6);
  magMesh = B(0.075, 0.22, 0.12, gunDark, 0, -0.15, -0.02, 0.22);
  B(0.075, 0.03, 0.12, brass, 0, -0.26, -0.03, 0.22);
  B(0.075, 0.16, 0.09, gunDark, 0, -0.15, 0.16, -0.5);
  B(0.02, 0.02, 0.12, gunMetal, 0, -0.10, 0.04);
  B(0.02, 0.05, 0.02, gunMetal, 0, -0.125, 0.10);
  B(0.02, 0.02, 0.02, gunMetal, 0, -0.10, 0.10);
  C(0.03, 0.035, 0.10, gunDark, 0, -0.12, -0.34, 0.1, 10);
  C(0.012, 0.012, 0.11, brass, 0, -0.05, 0.0, Math.PI / 2, 8);
  magBaseY = magMesh.position.y; magBaseRotX = magMesh.rotation.x;

  const fs = new THREE.Sprite(new THREE.SpriteMaterial({ map: makeFlashTex(), color: 0xffdca0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true }));
  fs.position.set(0, 0.012, -0.80); fs.scale.setScalar(0.5); fs.visible = false; gun.add(fs); flashSprite = fs;
  flashLight = new THREE.PointLight(0xffb060, 0, 9, 2); flashLight.position.set(0, 0.012, -0.82); flashLight.visible = false; gun.add(flashLight);
  muzzleRef = new THREE.Object3D(); muzzleRef.position.set(0, 0.012, -0.80); gun.add(muzzleRef);

  gun.position.set(0.18, -0.18, -0.42);
  gun.rotation.set(0, -0.06, 0);
  camera.add(gun);
}

// ---------- particles ----------
const PMAX = 440;
const pPos = new Float32Array(PMAX * 3), pCol = new Float32Array(PMAX * 3), pBase = new Float32Array(PMAX * 3);
const pVel = new Float32Array(PMAX * 3), pLife = new Float32Array(PMAX), pMax = new Float32Array(PMAX);
const pGeo = new THREE.BufferGeometry();
pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3).setUsage(THREE.DynamicDrawUsage));
pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3).setUsage(THREE.DynamicDrawUsage));
const pMat = new THREE.PointsMaterial({ size: 0.17, sizeAttenuation: true, map: makeDotTex(), vertexColors: true, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true });
const points = new THREE.Points(pGeo, pMat); points.frustumCulled = false; scene.add(points);
let pHead = 0;
function burst(pos, colorHex, count, speed, life) {
  const col = new THREE.Color(colorHex);
  for (let i = 0; i < count; i++) {
    const idx = pHead; pHead = (pHead + 1) % PMAX;
    pPos[idx * 3] = pos.x; pPos[idx * 3 + 1] = pos.y; pPos[idx * 3 + 2] = pos.z;
    const th = rand(0, 6.283), ph = Math.acos(rand(-1, 1)), s = speed * rand(0.3, 1);
    pVel[idx * 3] = Math.sin(ph) * Math.cos(th) * s;
    pVel[idx * 3 + 1] = Math.cos(ph) * s * 0.8 + 1.6;
    pVel[idx * 3 + 2] = Math.sin(ph) * Math.sin(th) * s;
    const l = life * rand(0.6, 1.1); pLife[idx] = l; pMax[idx] = l;
    pBase[idx * 3] = col.r; pBase[idx * 3 + 1] = col.g; pBase[idx * 3 + 2] = col.b;
    pCol[idx * 3] = col.r; pCol[idx * 3 + 1] = col.g; pCol[idx * 3 + 2] = col.b;
  }
}
function resetParticles() { for (let i = 0; i < PMAX; i++) { pLife[i] = 0; pPos[i * 3 + 1] = -9999; pCol[i * 3] = pCol[i * 3 + 1] = pCol[i * 3 + 2] = 0; } pGeo.attributes.position.needsUpdate = true; pGeo.attributes.color.needsUpdate = true; }
function updateParticles(dt) {
  for (let i = 0; i < PMAX; i++) {
    if (pLife[i] > 0) {
      pLife[i] -= dt;
      if (pLife[i] <= 0) { pPos[i * 3 + 1] = -9999; pCol[i * 3] = pCol[i * 3 + 1] = pCol[i * 3 + 2] = 0; continue; }
      pVel[i * 3 + 1] -= 9 * dt;
      const drag = 1 - dt * 1.6; pVel[i * 3] *= drag; pVel[i * 3 + 1] *= drag; pVel[i * 3 + 2] *= drag;
      pPos[i * 3] += pVel[i * 3] * dt; pPos[i * 3 + 1] += pVel[i * 3 + 1] * dt; pPos[i * 3 + 2] += pVel[i * 3 + 2] * dt;
      if (pPos[i * 3 + 1] < 0.02) { pPos[i * 3 + 1] = 0.02; pVel[i * 3 + 1] *= -0.3; }
      const f = pLife[i] / pMax[i];
      pCol[i * 3] = pBase[i * 3] * f; pCol[i * 3 + 1] = pBase[i * 3 + 1] * f; pCol[i * 3 + 2] = pBase[i * 3 + 2] * f;
    }
  }
  pGeo.attributes.position.needsUpdate = true; pGeo.attributes.color.needsUpdate = true;
}

// ---------- tracer ----------
const tracerGeo = new THREE.BufferGeometry();
const tracerPos = new Float32Array(6);
tracerGeo.setAttribute('position', new THREE.BufferAttribute(tracerPos, 3).setUsage(THREE.DynamicDrawUsage));
const tracerMat = new THREE.LineBasicMaterial({ color: 0x9ff6ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthTest: false });
const tracer = new THREE.Line(tracerGeo, tracerMat); tracer.frustumCulled = false; scene.add(tracer);
let tracerA = 0;
function setTracer(from, to) {
  tracerPos[0] = from.x; tracerPos[1] = from.y; tracerPos[2] = from.z;
  tracerPos[3] = to.x; tracerPos[4] = to.y; tracerPos[5] = to.z;
  tracerGeo.attributes.position.needsUpdate = true; tracerA = 0.9;
}

// ---------- raycaster ----------
const raycaster = new THREE.Raycaster();

// ---------- score floaters ----------
const floaters = [];
for (let i = 0; i < 8; i++) { const d = document.createElement('div'); d.className = 'score-float'; document.body.appendChild(d); floaters.push(d); }
let floatIdx = 0;
function toScreen(v) { const p = v.clone().project(camera); return { x: (p.x * 0.5 + 0.5) * window.innerWidth, y: (-p.y * 0.5 + 0.5) * window.innerHeight }; }
function scoreFloat(x, y, txt, color) {
  const d = floaters[floatIdx]; floatIdx = (floatIdx + 1) % floaters.length;
  d.textContent = txt; d.style.color = color; d.style.left = x + 'px'; d.style.top = y + 'px';
  d.classList.remove('go'); void d.offsetWidth; d.classList.add('go');
}

// ---------- wave ----------
const wave = { n: 0, queue: [], spawnT: 0, state: 'idle', clearT: 0, maxConc: 8 };
function buildWave(n) {
  const count = 5 + Math.floor(n * 1.8);
  const brutes = n >= 3 ? Math.min(Math.floor((n - 1) / 2), 3 + Math.floor(n / 5)) : 0;
  const wisps = n >= 2 ? Math.min(Math.floor(n / 2), Math.floor(count / 2)) : 0;
  const list = [];
  for (let i = 0; i < brutes; i++) list.push('brute');
  for (let i = 0; i < wisps; i++) list.push('wisp');
  while (list.length < count) list.push('grunt');
  for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  return list;
}
function startWave(n) {
  wave.n = n; wave.queue = buildWave(n); wave.spawnT = 0.6; wave.state = 'spawning';
  wave.maxConc = Math.min(16, 7 + n); P.wave = n;
  showBanner('WAVE ' + n, n === 1 ? 'GET READY' : 'HOSTILES INBOUND');
  updateHUD();
}
function updateWave(dt) {
  const alive = enemies.reduce((a, e) => a + (e.state !== 'dead' ? 1 : 0), 0);
  if (wave.state === 'spawning') {
    if (wave.queue.length > 0) {
      wave.spawnT -= dt;
      if (wave.spawnT <= 0 && alive < wave.maxConc) {
        // scale stats with wave
        const type = wave.queue.shift();
        const e = spawnEnemy(type);
        const s = 1 + (wave.n - 1) * 0.13, ss = 1 + (wave.n - 1) * 0.028, sd = 1 + (wave.n - 1) * 0.05;
        e.hp = e.maxHp = e.spec.hp * s; e.speed = Math.min(8, e.spec.speed * ss); e.dmg = e.spec.dmg * sd;
        wave.spawnT = Math.max(0.28, 0.78 - wave.n * 0.04);
      }
    } else if (alive === 0) {
      wave.state = 'cleared'; wave.clearT = 4.0;
      P.score += wave.n * 100;
      showBanner('WAVE CLEAR', '+' + (wave.n * 100) + '  BONUS');
      updateHUD();
    }
  } else if (wave.state === 'cleared') {
    wave.clearT -= dt;
    if (wave.clearT <= 0) startWave(wave.n + 1);
  }
}

// ---------- combat ----------
function muzzleFlash() {
  flashSprite.visible = true;
  flashSprite.scale.setScalar(rand(0.42, 0.6));
  flashSprite.material.rotation = Math.random() * 6.28;
  flashLight.visible = true; flashLight.intensity = rand(28, 55);
  flashT = 0.045;
  burst(muzzleRef.getWorldPosition(_v3), 0xffd28a, 6, 7, 0.13);
}
function fireShot() {
  P.fireCd = CFG.fireInterval; P.ammo--; P.recoil = Math.min(1.5, P.recoil + 0.55);
  muzzleFlash();
  raycaster.setFromCamera(center, camera); raycaster.far = 240;
  const targets = enemyHitMeshes.concat(solidMeshes);
  const hits = raycaster.intersectObjects(targets, false);
  let end = null;
  const mw = muzzleRef.getWorldPosition(_v1);
  if (hits.length) {
    const h = hits[0]; const e = h.object.userData.enemy; end = h.point;
    if (e && e.state !== 'dead') damageEnemy(e, CFG.damage * (h.object.userData.part === 'head' ? CFG.headMult : 1), h.point, h.object.userData.part === 'head');
    else burst(h.point, 0x9fdfff, 7, 4, 0.25);
  } else {
    end = camera.position.clone().add(camera.getWorldDirection(_v2).multiplyScalar(80));
  }
  setTracer(mw, end);
  if (P.ammo <= 0) startReload();
  updateHUD();
}
function startReload() { if (P.reloading || P.ammo === CFG.magazine) return; P.reloading = true; P.reloadT = CFG.reloadTime; updateHUD(); }
function damageEnemy(e, dmg, point, isHead) {
  if (e.state === 'dead') return;
  e.hp -= dmg;
  burst(point, isHead ? 0xffe08a : 0x8ff6ff, isHead ? 16 : 9, isHead ? 7 : 5, 0.28);
  hitMarker(isHead);
  if (e.hp <= 0) killEnemy(e, isHead);
}
function killEnemy(e, isHead) {
  e.state = 'dead'; e.deathT = 0;
  const pts = Math.round(e.spec.score * (isHead ? 1.5 : 1));
  P.score += pts; P.kills++;
  for (const m of e.hitMeshes) { const k = enemyHitMeshes.indexOf(m); if (k >= 0) enemyHitMeshes.splice(k, 1); }
  const c = e.g.position.clone(); c.y += 1.0 * e.spec.scale;
  burst(c, e.spec.glow, 30, 9, 0.7);
  burst(c, 0xffffff, 8, 5, 0.4);
  const s = toScreen(c); scoreFloat(s.x, s.y, '+' + pts, isHead ? '#ffd23f' : '#8ff6ff');
  updateHUD();
}
function damagePlayer(dmg) {
  P.hp -= dmg; P.lastHit = elapsed; P.shake = Math.min(1.3, P.shake + 0.75); dmgFlashA = Math.max(dmgFlashA, 0.85);
  if (P.hp <= 0) { P.hp = 0; updateHUD(); gameOver(); }
  else updateHUD();
}

// ---------- enemy update ----------
function updateEnemy(e, dt) {
  const g = e.g;
  if (e.state === 'dead') {
    e.deathT += dt;
    const t = e.deathT / 0.7;
    if (t >= 1) { removeEnemy(e); return; }
    g.rotation.x = -t * 1.6;
    g.position.y = -t * 0.7 * e.spec.scale;
    g.scale.setScalar(e.spec.scale * (1 - t * 0.12));
    e.glowMat.emissiveIntensity = 2.4 * (1 - t);
    return;
  }
  const ex = g.position.x, ez = g.position.z;
  const dx = P.pos.x - ex, dz = P.pos.z - ez;
  const dist = Math.hypot(dx, dz) || 0.0001;
  g.rotation.y = lerpAngle(g.rotation.y, Math.atan2(-dx, -dz), dt * 9);
  const attackRange = e.spec.attackRange * (e.spec.scale * 0.5 + 0.7);
  if (e.state === 'attack') {
    e.attackT += dt;
    const lt = Math.min(1, e.attackT / 0.55);
    g.rotation.x = 0.16 + Math.sin(lt * Math.PI) * 0.24;
    e.parts.armL.rotation.x = -1.2 - Math.sin(lt * Math.PI) * 0.7;
    e.parts.armR.rotation.x = -1.2 - Math.sin(lt * Math.PI) * 0.7;
    g.position.x += (dx / dist) * e.speed * 0.5 * dt;
    g.position.z += (dz / dist) * e.speed * 0.5 * dt;
    if (!e.damagedThisAttack && e.attackT > 0.18 && dist < attackRange * 1.4) { e.damagedThisAttack = true; damagePlayer(e.dmg); }
    if (e.attackT > 0.55) { e.state = 'walk'; e.attackCd = rand(0.9, 1.4); g.rotation.x = 0.08; }
  } else {
    e.attackCd -= dt;
    if (dist < attackRange && e.attackCd <= 0) { e.state = 'attack'; e.attackT = 0; e.damagedThisAttack = false; }
    else {
      g.rotation.x = 0.08;
      let mvx = dx / dist, mvz = dz / dist;
      for (const o of enemies) { if (o === e || o.state === 'dead') continue; const ox = ex - o.g.position.x, oz = ez - o.g.position.z; const od = Math.hypot(ox, oz); if (od < 1.05 && od > 0.001) { mvx += ox / od * 0.6; mvz += oz / od * 0.6; } }
      const ml = Math.hypot(mvx, mvz) || 1; mvx /= ml; mvz /= ml;
      g.position.x += mvx * e.speed * dt; g.position.z += mvz * e.speed * dt;
      const pd = Math.hypot(g.position.x, g.position.z); const mr = CFG.arenaR - 1.5;
      if (pd > mr) { g.position.x = g.position.x / pd * mr; g.position.z = g.position.z / pd * mr; }
      e.phase += dt * (e.speed * 2.2);
      const sw = Math.sin(e.phase), hover = e.spec.hover ? 1 : 0;
      e.parts.legL.rotation.x = sw * 0.62 * (1 - hover * 0.7);
      e.parts.legR.rotation.x = -sw * 0.62 * (1 - hover * 0.7);
      e.parts.armL.rotation.x = -sw * 0.5 - 0.1;
      e.parts.armR.rotation.x = sw * 0.5 - 0.1;
      e.parts.headG.rotation.y = Math.sin(e.phase * 0.5) * 0.12;
      const bob = Math.abs(Math.cos(e.phase * 0.5)) * 0.06 * (1 - hover * 0.5) + (hover ? Math.sin(e.phase) * 0.05 : 0);
      g.position.y = Math.max(0, bob);
    }
  }
}

// ---------- UI ----------
function showBanner(main, sub) {
  els.bannerMain.textContent = main; els.bannerSub.textContent = sub || '';
  els.banner.classList.remove('hidden', 'show'); void els.banner.offsetWidth; els.banner.classList.add('show');
  clearTimeout(showBanner._t);
  showBanner._t = setTimeout(() => els.banner.classList.add('hidden'), 2600);
}
function hitMarker(isHead) {
  els.hitmarker.classList.toggle('kill', isHead);
  els.hitmarker.classList.remove('hidden', 'show'); void els.hitmarker.offsetWidth; els.hitmarker.classList.add('show');
  clearTimeout(hitMarker._t);
  hitMarker._t = setTimeout(() => els.hitmarker.classList.add('hidden'), 220);
}
function updateHUD() {
  els.waveNum.textContent = P.wave; els.scoreNum.textContent = P.score;
  const alive = enemies.reduce((a, e) => a + (e.state !== 'dead' ? 1 : 0), 0) + wave.queue.length;
  els.enemyNum.textContent = alive;
  els.ammoNum.textContent = P.ammo;
  els.reloadHint.classList.toggle('hidden', !P.reloading);
}
function updateHUDFrame(dt) {
  const f = P.hp / CFG.maxHp;
  els.hpBar.style.width = (f * 100) + '%';
  els.hpBar.classList.toggle('dmg', f < 0.35);
  ghostF += (f - ghostF) * Math.min(1, dt * 2.5);
  els.hpGhost.style.width = (ghostF * 100) + '%';
  els.hpText.textContent = Math.ceil(P.hp);
  els.lowhp.classList.toggle('hidden', f > 0.3 || P.hp <= 0);
  els.crosshair.classList.toggle('firing', fireHeld || firingKey || (pointerLocked && mouseDown));
  dmgFlashA = Math.max(0, dmgFlashA - dt * 2.4);
  els.dmgFlash.style.opacity = dmgFlashA;
  if (flashT > 0) { flashT -= dt; if (flashT <= 0) { flashSprite.visible = false; flashLight.visible = false; } }
  if (tracerA > 0) { tracerA -= dt * 11; tracerMat.opacity = Math.max(0, tracerA); }
}

// ---------- input ----------
const active = { move: null, look: null };
function joyR() { const r = els.joyBase.getBoundingClientRect(); return r.width * 0.42; }
function showJoyAt(x, y) { els.joyBase.style.left = x + 'px'; els.joyBase.style.top = y + 'px'; els.joyBase.classList.remove('hidden'); }
canvas.addEventListener('pointerdown', (e) => {
  if (state !== 'playing') return;
  if (e.target.closest && e.target.closest('#fireBtn,#pauseBtn')) return;
  const isLeft = e.clientX < window.innerWidth * 0.5;
  if (isLeft && !active.move) {
    active.move = { id: e.pointerId, ox: e.clientX, oy: e.clientY };
    joyVec.x = 0; joyVec.y = 0; showJoyAt(e.clientX, e.clientY);
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
  } else if (!active.look) {
    active.look = { id: e.pointerId, px: e.clientX, py: e.clientY };
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
  }
});
window.addEventListener('pointermove', (e) => {
  if (active.move && active.move.id === e.pointerId) {
    let kx = e.clientX - active.move.ox, ky = e.clientY - active.move.oy;
    const R = joyR() || 90, len = Math.hypot(kx, ky);
    if (len > R) { kx = kx / len * R; ky = ky / len * R; }
    els.joyKnob.style.transform = `translate(calc(-50% + ${kx}px), calc(-50% + ${ky}px))`;
    joyVec.x = clamp(kx / R, -1, 1); joyVec.y = clamp(ky / R, -1, 1);
  } else if (active.look && active.look.id === e.pointerId) {
    const dx = e.clientX - active.look.px, dy = e.clientY - active.look.py;
    active.look.px = e.clientX; active.look.py = e.clientY;
    // NON-INVERTED: swipe up -> look up, right -> look right
    P.yaw -= dx * CFG.aimSens;
    P.pitch -= dy * CFG.aimSens;
    P.pitch = clamp(P.pitch, -1.45, 1.45);
    lookVel.x = dx * 0.0005; lookVel.y = dy * 0.0005;
  }
});
const endPointer = (e) => {
  if (active.move && active.move.id === e.pointerId) { active.move = null; joyVec.x = 0; joyVec.y = 0; els.joyKnob.style.transform = 'translate(-50%,-50%)'; els.joyBase.classList.add('hidden'); }
  if (active.look && active.look.id === e.pointerId) active.look = null;
};
window.addEventListener('pointerup', endPointer);
window.addEventListener('pointercancel', endPointer);
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// fire button
els.fireBtn.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); fireHeld = true; els.fireBtn.classList.add('firing'); });
['pointerup', 'pointercancel'].forEach((ev) => els.fireBtn.addEventListener(ev, () => { fireHeld = false; els.fireBtn.classList.remove('firing'); }));
els.pauseBtn.addEventListener('pointerdown', (e) => { e.stopPropagation(); if (state === 'playing') pause(); else if (state === 'paused') resume(); });

// keyboard
window.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'Space') { if (state === 'playing') firingKey = true; e.preventDefault(); }
  if (e.code === 'KeyR') { if (state === 'playing') startReload(); }
  if (e.code === 'KeyP' || e.code === 'Escape') { if (state === 'playing') pause(); else if (state === 'paused') resume(); }
  if (e.code === 'Enter') { if (state === 'menu' || state === 'over') startGame(); }
  if (e.code.startsWith('Arrow')) e.preventDefault();
});
window.addEventListener('keyup', (e) => { keys[e.code] = false; if (e.code === 'Space') firingKey = false; });

// pointer lock (desktop mouse aim)
canvas.addEventListener('click', () => { if (state === 'playing' && matchMedia('(pointer:fine)').matches && !pointerLocked) { if (canvas.requestPointerLock) canvas.requestPointerLock(); } });
document.addEventListener('pointerlockchange', () => { pointerLocked = document.pointerLockElement === canvas; });
document.addEventListener('mousemove', (e) => {
  if (pointerLocked && state === 'playing') {
    P.yaw -= e.movementX * CFG.mouseSens;
    P.pitch -= e.movementY * CFG.mouseSens;
    P.pitch = clamp(P.pitch, -1.45, 1.45);
    lookVel.x = e.movementX * 0.0005; lookVel.y = e.movementY * 0.0005;
  }
});
canvas.addEventListener('mousedown', (e) => { if (pointerLocked && e.button === 0) mouseDown = true; });
window.addEventListener('mouseup', (e) => { if (e.button === 0) mouseDown = false; });

document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'playing') pause(); });

function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w / h; camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
}
window.addEventListener('resize', onResize);

// ---------- game flow ----------
function clearField() {
  for (const e of enemies.slice()) { scene.remove(e.g); disposeEnemy(e); }
  enemies.length = 0; enemyHitMeshes.length = 0;
  resetParticles();
}
function startGame() {
  clearField();
  P.pos.set(0, CFG.eye, 0); P.yaw = 0; P.pitch = 0;
  P.hp = CFG.maxHp; P.ammo = CFG.magazine; P.reloading = false; P.recoil = 0; P.shake = 0;
  P.score = 0; P.kills = 0; P.lastHit = -99; P.fireCd = 0; elapsed = 0; ghostF = 1; dmgFlashA = 0;
  lookVel.x = lookVel.y = 0; joyVec.x = joyVec.y = 0; fireHeld = false; firingKey = false;
  gun.visible = true;
  els.startScreen.classList.add('hidden'); els.overScreen.classList.add('hidden'); els.pauseScreen.classList.add('hidden');
  els.hud.classList.remove('hidden');
  state = 'playing';
  startWave(1); updateHUD();
}
function pause() { if (state !== 'playing') return; state = 'paused'; fireHeld = false; firingKey = false; mouseDown = false; els.pauseScreen.classList.remove('hidden'); }
function resume() { if (state !== 'paused') return; state = 'playing'; els.pauseScreen.classList.add('hidden'); }
function quitToMenu() { state = 'menu'; fireHeld = false; clearField(); showStart(); }
function gameOver() {
  if (state === 'over') return;
  state = 'over'; fireHeld = false;
  let best = 0; try { best = parseInt(localStorage.getItem(BEST_KEY) || '0', 10) || 0; } catch (_) {}
  const isNew = P.score > best;
  if (isNew) { best = P.score; try { localStorage.setItem(BEST_KEY, String(best)); } catch (_) {} }
  els.finalScore.textContent = P.score; els.finalWave.textContent = P.wave; els.finalKills.textContent = P.kills;
  els.newBest.classList.toggle('hidden', !isNew);
  els.overScreen.classList.remove('hidden');
}
function showStart() {
  state = 'menu';
  els.hud.classList.add('hidden'); els.overScreen.classList.add('hidden'); els.pauseScreen.classList.add('hidden');
  els.startScreen.classList.remove('hidden');
  let best = 0; try { best = parseInt(localStorage.getItem(BEST_KEY) || '0', 10) || 0; } catch (_) {}
  els.bestScore.textContent = best; els.bestLine.classList.toggle('hidden', best <= 0);
  P.yaw = 0; P.pitch = 0; P.pos.set(0, CFG.eye, 0); menuT = 0;
  gun.visible = true;
}
els.playBtn.addEventListener('click', () => startGame());
els.retryBtn.addEventListener('click', () => startGame());
els.resumeBtn.addEventListener('click', () => resume());
els.quitBtn.addEventListener('click', () => quitToMenu());

// ---------- update ----------
function update(dt) {
  // movement
  let kx = 0, ky = 0;
  if (keys.KeyW || keys.ArrowUp) ky -= 1;
  if (keys.KeyS || keys.ArrowDown) ky += 1;
  if (keys.KeyA || keys.ArrowLeft) kx -= 1;
  if (keys.KeyD || keys.ArrowRight) kx += 1;
  const fwdInput = -(joyVec.y + ky);
  const strafeInput = joyVec.x + kx;
  _v1.set(-Math.sin(P.yaw), 0, -Math.cos(P.yaw));
  _v2.set(Math.cos(P.yaw), 0, -Math.sin(P.yaw));
  moveV.copy(_v1).multiplyScalar(fwdInput).addScaledVector(_v2, strafeInput);
  let ml = moveV.length(); if (ml > 1) moveV.multiplyScalar(1 / ml);
  P.moving = ml > 0.08;
  if (P.moving) { P.pos.x += moveV.x * CFG.playerSpeed * dt; P.pos.z += moveV.z * CFG.playerSpeed * dt; }
  const pd = Math.hypot(P.pos.x, P.pos.z), maxR = CFG.arenaR - 1.2;
  if (pd > maxR) { P.pos.x = P.pos.x / pd * maxR; P.pos.z = P.pos.z / pd * maxR; }
  if (P.moving) P.bobT += dt * 11; else P.bobT *= (1 - dt * 8);
  const bobY = Math.sin(P.bobT) * 0.05 * (P.moving ? 1 : 0.25);
  P.pos.y = CFG.eye + bobY;
  P.recoil = Math.max(0, P.recoil - dt * 9);
  P.shake = Math.max(0, P.shake - dt * 3);
  lookVel.x *= (1 - dt * 8); lookVel.y *= (1 - dt * 8);

  // camera
  let shx = 0, shy = 0, shroll = 0;
  if (P.shake > 0.001) { shx = (Math.random() - 0.5) * P.shake * 0.12; shy = (Math.random() - 0.5) * P.shake * 0.12; shroll = (Math.random() - 0.5) * P.shake * 0.03; }
  camera.position.set(P.pos.x + shx, P.pos.y + shy, P.pos.z);
  camera.rotation.set(P.pitch, P.yaw, shroll);

  // gun
  const gswayX = clamp(lookVel.x * 0.05, -0.10, 0.10);
  const gswayY = clamp(lookVel.y * 0.05, -0.10, 0.10);
  const gbobX = Math.sin(P.bobT) * 0.012 * (P.moving ? 1 : 0);
  const gbobY = Math.abs(Math.cos(P.bobT)) * 0.010 * (P.moving ? 1 : 0) + Math.sin(elapsed * 1.3) * 0.004;
  gun.position.set(0.18 - gbobX, -0.18 - gbobY + P.recoil * 0.012, -0.42 + P.recoil * 0.07);
  gun.rotation.set(P.recoil * 0.16 + gswayY, -0.06 + gswayX, 0);
  if (P.reloading) {
    P.reloadT -= dt;
    const p = 1 - P.reloadT / CFG.reloadTime;
    const drop = Math.sin(clamp(p, 0, 1) * Math.PI);
    magMesh.position.y = magBaseY - drop * 0.16;
    magMesh.rotation.x = magBaseRotX + drop * 0.35;
    if (P.reloadT <= 0) { P.reloading = false; P.ammo = CFG.magazine; magMesh.position.y = magBaseY; magMesh.rotation.x = magBaseRotX; updateHUD(); }
  }

  // shooting
  P.fireCd -= dt;
  if (!P.reloading && (fireHeld || firingKey || (pointerLocked && mouseDown)) && P.fireCd <= 0 && P.ammo > 0) fireShot();

  // enemies
  for (const e of enemies.slice()) updateEnemy(e, dt);
  updateWave(dt);
  updateParticles(dt);

  // regen
  if (P.hp < CFG.maxHp && P.hp > 0 && (elapsed - P.lastHit) > CFG.regenDelay) P.hp = Math.min(CFG.maxHp, P.hp + CFG.regenRate * dt);

  // shadow light follows player
  sun.position.set(P.pos.x - 14, 26, P.pos.z - 10); sun.target.position.set(P.pos.x, 0, P.pos.z); sun.target.updateMatrixWorld();

  updateHUDFrame(dt);
}

// ---------- loop ----------
function tick() {
  const dt = Math.min(clock.getDelta(), 0.05);
  if (state === 'playing') { elapsed += dt; update(dt); }
  else if (state === 'menu') {
    menuT += dt; P.yaw += dt * 0.07;
    P.pos.set(0, CFG.eye + Math.sin(menuT * 0.6) * 0.06, 0);
    camera.position.set(0, P.pos.y, 0); camera.rotation.set(-0.03, P.yaw, 0);
  }
  renderer.render(scene, camera);
}

// ---------- init ----------
onResize();
resetParticles();
showStart();
renderer.setAnimationLoop(tick);
window.__ready = true;
