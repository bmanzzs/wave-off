// WAVE FPS — game orchestration: renderer, player, waves, HUD, menus, main loop.
import * as THREE from 'three';
import { World, glowTexture } from './world.js';
import { Weapon, WEAPON } from './weapon.js';
import { Enemies, Enemy, TYPES } from './enemies.js';
import { Effects } from './fx.js';
import { Input } from './input.js';
import { Sfx } from './audio.js';
import { clamp, lerp, damp, rand, shuffle, TAU, storage } from './util.js';

const $ = (id) => document.getElementById(id);
const DEBUG = new URLSearchParams(location.search).has('debug');

// ---------------------------------------------------------------- setup
const canvas = $('gl');
const input = new Input(canvas);
const sfx = new Sfx();

const settings = {
  sens: storage.get('sens', 1),
  autoFire: storage.get('autoFire', true),
  sound: storage.get('sound', true),
  vibe: storage.get('vibe', true),
};
input.sensitivity = settings.sens;
sfx.muted = !settings.sound;

const renderer = new THREE.WebGLRenderer({ canvas, antialias: !input.touchMode, powerPreference: 'high-performance' });
renderer.autoClear = false;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.3;
const MAX_PR = Math.min(window.devicePixelRatio || 1, 2);
let pixelRatio = MAX_PR;

const BASE_FOV = 70;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(BASE_FOV, 1, 0.08, 900);
camera.rotation.order = 'YXZ';
const wScene = new THREE.Scene();
const wCam = new THREE.PerspectiveCamera(56, 1, 0.01, 10);

const world = new World(scene, renderer);
const weapon = new Weapon(wScene);
const fx = new Effects(scene, renderer, camera);
const enemies = new Enemies(scene);
world.onEnvironment = (env) => weapon.setEnvironment(env);
if (world.envMap) weapon.setEnvironment(world.envMap);

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  wCam.aspect = w / h; wCam.updateProjectionMatrix();
  fx.resize(renderer);
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 200));
resize();

// ---------------------------------------------------------------- state
const P = {
  x: 0, z: 2, vx: 0, vz: 0, yaw: 0, pitch: 0, hp: 100, maxHp: 100, eye: 1.65, bob: 0,
  recoilPitch: 0, recoilYaw: 0, shake: 0, dmgFlash: 0, dead: false, deadT: 0, roll: 0,
};
const S = { score: 0, kills: 0, shots: 0, hits: 0, combo: 0, comboT: 0 };
const W = { n: 0, queue: [], spawnT: 0, state: 'idle', breakT: 0, total: 0 };
let state = 'menu';       // menu | playing | paused | over
let tAbs = 0;

const ctx = {
  player: P, world, fx, sfx, enemies: enemies.list,
  pan(x, z) {
    const dx = x - P.x, dz = z - P.z, l = Math.hypot(dx, dz) || 1;
    return clamp((dx * Math.cos(P.yaw) - dz * Math.sin(P.yaw)) / l, -1, 1);
  },
  vol(d) { return clamp(1.25 - d / 38, 0.12, 1); },
  damagePlayer: (d, x, z) => damagePlayer(d, x, z),
  spawnBolt: (...a) => spawnBolt(...a),
  shake: (v) => { P.shake = Math.max(P.shake, v); },
  onDroneCrash: (e) => { fx.deathBurst(e.x, e.y, e.z, e.def.glow, 0.9); sfx.enemyDie(ctx.pan(e.x, e.z), ctx.vol(Math.hypot(e.x - P.x, e.z - P.z)), false); },
};

// ---------------------------------------------------------------- HUD
const el = {
  hud: $('hud'), hpPanel: $('hpPanel'), hpFill: $('hpFill'), hpGhost: $('hpGhost'), hpText: $('hpText'),
  waveNum: $('waveNum'), foes: $('foes'), score: $('score'), combo: $('combo'),
  ammoPanel: $('ammoPanel'), ammoNow: $('ammoNow'), ammoMax: $('ammoMax'), ammoFill: $('ammoFill'),
  crosshair: $('crosshair'), hitmark: $('hitmark'), vignette: $('vignette'), lowhp: $('lowhp'),
  dirs: $('dirs'), popups: $('popups'), banner: $('banner'), bigB: $('bannerBig'), smallB: $('bannerSmall'),
};
const uPx = () => clamp(Math.min(window.innerWidth, window.innerHeight) * 0.01, 3.4, 6.5);
const cache = {};
function setText(key, node, v) { if (cache[key] !== v) { cache[key] = v; node.textContent = v; } }

function updateHud() {
  const hp = Math.ceil(P.hp);
  setText('hp', el.hpText, hp);
  const f = clamp(P.hp / P.maxHp, 0, 1);
  el.hpFill.style.transform = `scaleX(${f})`;
  el.hpGhost.style.transform = `scaleX(${f})`;
  el.hpPanel.classList.toggle('low', f < 0.3);
  el.hpPanel.classList.toggle('mid', f >= 0.3 && f < 0.6);
  el.lowhp.classList.toggle('on', f < 0.3 && P.hp > 0);
  setText('wave', el.waveNum, W.n);
  setText('foes', el.foes, W.queue.length + enemies.aliveCount);
  setText('score', el.score, S.score.toLocaleString());
  setText('ammo', el.ammoNow, weapon.ammo);
  setText('ammoMax', el.ammoMax, '/ ' + WEAPON.mag);
  el.ammoFill.style.transform = `scaleX(${weapon.ammo / WEAPON.mag})`;
  el.ammoPanel.classList.toggle('low', weapon.ammo <= 8);
  el.ammoPanel.classList.toggle('reloading', weapon.reloading);
  // combo
  if (S.combo >= 3 && S.comboT > 0) {
    const mult = 1 + Math.min(4, Math.floor(S.combo / 3));
    setText('combo', el.combo, `x${mult} COMBO`);
    el.combo.style.opacity = Math.min(1, S.comboT * 1.5);
  } else el.combo.style.opacity = 0;
  // crosshair spread
  const focal = window.innerHeight / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
  const gap = uPx() * 1.6 + (currentSpread() * focal);
  el.crosshair.style.setProperty('--gap', gap.toFixed(1) + 'px');
  el.vignette.style.opacity = Math.min(1, P.dmgFlash);
}

function showBanner(big, small) {
  el.bigB.textContent = big;
  el.smallB.textContent = small || '';
  el.banner.getAnimations().forEach((a) => a.cancel());
  el.banner.animate([
    { opacity: 0, transform: 'scale(1.35)' },
    { opacity: 1, transform: 'scale(1)', offset: 0.12 },
    { opacity: 1, transform: 'scale(1)', offset: 0.78 },
    { opacity: 0, transform: 'scale(0.96)' },
  ], { duration: 2800, easing: 'ease-out', fill: 'forwards' });
}

function hitMarker(head) {
  el.hitmark.classList.toggle('head', !!head);
  el.hitmark.getAnimations().forEach((a) => a.cancel());
  el.hitmark.animate([
    { opacity: 1, transform: 'scale(1.5)' },
    { opacity: 1, transform: 'scale(1)', offset: 0.35 },
    { opacity: 0, transform: 'scale(1)' },
  ], { duration: 240 });
}

const _pv = new THREE.Vector3();
function popup(x, y, z, text, cls) {
  _pv.set(x, y, z).project(camera);
  if (_pv.z > 1) return;
  const d = document.createElement('div');
  d.className = 'popup' + (cls ? ' ' + cls : '');
  d.textContent = text;
  d.style.left = ((_pv.x * 0.5 + 0.5) * window.innerWidth) + 'px';
  d.style.top = ((-_pv.y * 0.5 + 0.5) * window.innerHeight) + 'px';
  el.popups.appendChild(d);
  const rise = uPx() * 12;
  d.animate([
    { opacity: 0, transform: 'translate(-50%,-50%) scale(0.6)' },
    { opacity: 1, transform: 'translate(-50%,-70%) scale(1.1)', offset: 0.15 },
    { opacity: 1, transform: `translate(-50%,calc(-50% - ${rise * 0.6}px)) scale(1)`, offset: 0.6 },
    { opacity: 0, transform: `translate(-50%,calc(-50% - ${rise}px)) scale(1)` },
  ], { duration: 950, easing: 'ease-out' }).onfinish = () => d.remove();
}

function dirIndicator(ax, az) {
  const dx = ax - P.x, dz = az - P.z;
  const r = dx * Math.cos(P.yaw) - dz * Math.sin(P.yaw);
  const f = -dx * Math.sin(P.yaw) - dz * Math.cos(P.yaw);
  const ang = Math.atan2(r, f) * 180 / Math.PI;
  const d = document.createElement('div');
  d.className = 'dir';
  d.style.transform = `rotate(${ang}deg)`;
  d.innerHTML = '<i></i>';
  el.dirs.appendChild(d);
  d.animate([{ opacity: 1 }, { opacity: 1, offset: 0.4 }, { opacity: 0 }], { duration: 1300 }).onfinish = () => d.remove();
}

function vibrate(ms) { if (settings.vibe && navigator.vibrate) { try { navigator.vibrate(ms); } catch (e) { /* ignore */ } } }

// ---------------------------------------------------------------- projectiles (enemy plasma bolts)
const bolts = [];
{
  const coreGeo = new THREE.SphereGeometry(0.14, 12, 8);
  const coreMat = new THREE.MeshBasicMaterial({ color: 0xd9ff9a, toneMapped: false });
  const haloMat = new THREE.SpriteMaterial({ map: glowTexture('rgba(130,255,70,0.95)', 'rgba(60,220,40,0)'), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
  for (let i = 0; i < 20; i++) {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(coreGeo, coreMat));
    const h = new THREE.Sprite(haloMat); h.scale.set(1.1, 1.1, 1);
    g.add(h);
    g.visible = false;
    scene.add(g);
    bolts.push({ g, life: 0, vx: 0, vy: 0, vz: 0, dmg: 0 });
  }
}
function spawnBolt(ox, oy, oz, dx, dy, dz, dmg) {
  const b = bolts.find((x) => x.life <= 0);
  if (!b) return;
  const sp = 15;
  b.g.position.set(ox, oy, oz);
  b.vx = dx * sp; b.vy = dy * sp; b.vz = dz * sp; b.life = 6; b.dmg = dmg; b.g.visible = true;
  fx.glow.burst(ox, oy, oz, 8, 2.5, 0.3, 0.22, 0.02, 0xd9ff9a, 0x4aff3a);
}
function updateBolts(dt) {
  for (const b of bolts) {
    if (b.life <= 0) continue;
    b.life -= dt;
    const p = b.g.position;
    p.x += b.vx * dt; p.y += b.vy * dt; p.z += b.vz * dt;
    fx.glow.emit(p.x, p.y, p.z, rand(-0.3, 0.3), rand(-0.3, 0.3), rand(-0.3, 0.3), 0.35, 0.3, 0.02, 0x9aff5a, 0x1fa83a);
    b.g.children[1].scale.setScalar(1.0 + Math.sin(tAbs * 40) * 0.12);
    // hit the player
    if (!P.dead) {
      const dx = p.x - P.x, dz = p.z - P.z;
      if (dx * dx + dz * dz < 0.6 * 0.6 && p.y > 0.2 && p.y < 2.0) {
        damagePlayer(b.dmg, p.x - b.vx, p.z - b.vz);
        fx.glow.burst(p.x, p.y, p.z, 14, 4, 0.4, 0.2, 0.02, 0xd9ff9a, 0x4aff3a);
        b.life = 0; b.g.visible = false; continue;
      }
    }
    if (world.pointBlocked(p.x, p.y, p.z) || b.life <= 0) {
      fx.glow.burst(p.x, Math.max(0.1, p.y), p.z, 10, 3.5, 0.35, 0.18, 0.02, 0xd9ff9a, 0x4aff3a, 6, 1);
      b.life = 0; b.g.visible = false;
    }
  }
}

// ---------------------------------------------------------------- pickups
const pickups = [];
const pickupAssets = {
  core: new THREE.SphereGeometry(0.22, 14, 10),
  ring: new THREE.TorusGeometry(0.4, 0.03, 8, 28),
  coreMat: new THREE.MeshBasicMaterial({ color: 0x7dffc0, toneMapped: false }),
  ringMat: new THREE.MeshBasicMaterial({ color: 0x3dffa0, toneMapped: false }),
  halo: new THREE.SpriteMaterial({ map: glowTexture('rgba(61,255,160,0.9)', 'rgba(61,255,160,0)'), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }),
};
function spawnPickup(x, z) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(pickupAssets.core, pickupAssets.coreMat));
  const r1 = new THREE.Mesh(pickupAssets.ring, pickupAssets.ringMat);
  const r2 = new THREE.Mesh(pickupAssets.ring, pickupAssets.ringMat);
  r2.rotation.y = Math.PI / 2;
  g.add(r1, r2);
  const h = new THREE.Sprite(pickupAssets.halo); h.scale.set(2.2, 2.2, 1); g.add(h);
  // little cross to read as "health"
  const cm = pickupAssets.ringMat;
  g.add(new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.1, 0.1), cm), new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.34, 0.1), cm));
  g.position.set(x, 0.9, z);
  scene.add(g);
  pickups.push({ g, x, z, life: 22, r1, r2 });
}
function updatePickups(dt) {
  for (let i = pickups.length - 1; i >= 0; i--) {
    const p = pickups[i];
    p.life -= dt;
    p.g.position.y = 0.85 + Math.sin(tAbs * 3 + p.x) * 0.12;
    p.g.rotation.y += dt * 1.6;
    p.r1.rotation.x += dt * 2;
    p.g.visible = p.life > 4 || Math.sin(tAbs * 18) > 0;
    fx.glow.emit(p.x + rand(-0.3, 0.3), 0.2, p.z + rand(-0.3, 0.3), 0, rand(0.6, 1.2), 0, 0.8, 0.14, 0.02, 0x7dffc0, 0x1fe08a);
    const d = Math.hypot(P.x - p.x, P.z - p.z);
    if (!P.dead && d < 1.5 && P.hp < P.maxHp + 0.01) {
      P.hp = Math.min(P.maxHp, P.hp + 30);
      popup(p.x, 1.4, p.z, '+30 HP', 'heal');
      sfx.pickup(); vibrate(25);
      fx.glow.burst(p.x, 0.9, p.z, 22, 4, 0.7, 0.2, 0.02, 0xb8ffe0, 0x1fe08a);
      fx.ring(p.x, 0.05, p.z, 0x3dffa0, 3.5, 0.5);
      scene.remove(p.g); pickups.splice(i, 1);
    } else if (p.life <= 0) { scene.remove(p.g); pickups.splice(i, 1); }
  }
}

// ---------------------------------------------------------------- combat
const _o = new THREE.Vector3(), _d = new THREE.Vector3(), _m = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3();
const _e = new THREE.Vector3(), _end = new THREE.Vector3(), _td = new THREE.Vector3(), _hp = new THREE.Vector3();
let moveAmount = 0;

function currentSpread() {
  return 0.0035 + weapon.spread + moveAmount * 0.012;
}

let aimOnEnemy = false;
function checkAim() {
  aimOnEnemy = false;
  if (!enemies.list.length) return;
  camera.getWorldDirection(_d);
  const hit = enemies.rayCast(camera.position, _d, 120);
  if (!hit) return;
  const wh = world.rayHit(camera.position, _d, hit.dist);
  aimOnEnemy = !wh;
}

function fire() {
  if (P.dead) return;
  if (weapon.ammo <= 0 && !weapon.reloading) { if (weapon.startReload()) sfx.reload(); else sfx.empty(); return; }
  if (!weapon.tryFire()) return;
  S.shots++;
  camera.updateMatrixWorld();
  _o.copy(camera.position);
  camera.getWorldDirection(_d);

  // aim assist on touch: gently snap towards an enemy near the crosshair
  if (input.touchMode) {
    let best = null, bestA = 0.05;
    for (const e of enemies.list) {
      if (!e.alive) continue;
      _e.set(e.x, e.cy, e.z).sub(_o);
      const dist = _e.length();
      if (dist > 70) continue;
      _e.divideScalar(dist);
      const a = Math.acos(clamp(_e.dot(_d), -1, 1));
      const need = a * dist; // closeness in metres
      if (a < bestA && need < 2.4) { bestA = a; best = _e.clone(); }
    }
    if (best) _d.lerp(best, 0.65).normalize();
  }

  // spread
  const sp = currentSpread();
  _r.set(1, 0, 0).applyQuaternion(camera.quaternion);
  _u.set(0, 1, 0).applyQuaternion(camera.quaternion);
  const ang = rand(0, TAU), rad = Math.sqrt(Math.random()) * sp;
  _d.addScaledVector(_r, Math.cos(ang) * rad).addScaledVector(_u, Math.sin(ang) * rad).normalize();

  const wh = world.rayHit(_o, _d, 150);
  const maxD = wh ? wh.dist : 150;
  const eh = enemies.rayCast(_o, _d, maxD);

  weapon.getMuzzleWorld(camera, _m);
  let endDist;
  if (eh) {
    endDist = eh.dist;
    _hp.copy(_d).multiplyScalar(eh.dist).add(_o);
    const e = eh.enemy;
    let dmg = WEAPON.damage * (eh.head ? e.def.headMult : 1);
    S.hits++;
    fx.enemyImpact(_hp, _d, e.def.glow, eh.head);
    sfx.hitMarker(eh.head);
    sfx.enemyHit(ctx.pan(e.x, e.z), ctx.vol(eh.dist));
    hitMarker(eh.head);
    if (e.damageBy(dmg, eh.head, _d.x, _d.z)) onKill(e, eh.head);
  } else if (wh) {
    endDist = wh.dist;
    fx.worldImpact(wh.point, wh.normal);
  } else endDist = 90;

  _end.copy(_d).multiplyScalar(endDist).add(_o);
  _td.copy(_end).sub(_m);
  const tl = _td.length();
  if (tl > 0.5) fx.tracer(_m, _td.divideScalar(tl), tl, Math.random() < 0.3 ? 0xffffff : 0x9fefff);
  fx.muzzleLight(_m);
  sfx.shoot();

  // view kick (returns to rest by itself)
  P.recoilPitch += 0.0052 + rand(0, 0.0032);
  P.recoilYaw += rand(-0.0028, 0.0028);
  P.shake = Math.max(P.shake, 0.012);
  if (weapon.ammo === 0) { weapon.startReload(); sfx.reload(); }
}

function onKill(e, head) {
  const def = e.def;
  S.kills++;
  S.combo++; S.comboT = 3.2;
  const mult = 1 + Math.min(4, Math.floor(S.combo / 3));
  const pts = (def.score + (head ? 50 : 0)) * mult;
  S.score += pts;
  popup(e.x, e.cy + 0.9 * def.scale, e.z, '+' + pts, head ? 'head' : '');
  const dist = Math.hypot(e.x - P.x, e.z - P.z);
  const size = def.heavy ? 1.9 : def.kind === 'ranged' ? 0.9 : 1.1;
  if (def.kind !== 'ranged') fx.deathBurst(e.x, e.cy, e.z, def.glow, size);
  else fx.glow.burst(e.x, e.y, e.z, 16, 4, 0.5, 0.2, 0.02, 0xffffff, def.glow);
  sfx.enemyDie(ctx.pan(e.x, e.z), ctx.vol(dist), def.heavy);
  if (def.heavy && dist < 12) P.shake = Math.max(P.shake, 0.1);
  e.die();
  if (Math.random() < def.drop) spawnPickup(clamp(e.x, -28, 28), clamp(e.z, -28, 28));
}

function damagePlayer(dmg, ax, az) {
  if (P.dead || state !== 'playing') return;
  P.hp = Math.max(0, P.hp - dmg);
  P.dmgFlash = Math.min(1.2, 0.55 + dmg / 30);
  P.shake = Math.max(P.shake, 0.05 + dmg * 0.0025);
  S.combo = 0; S.comboT = 0;
  sfx.hurt();
  vibrate(dmg > 20 ? [60, 30, 60] : 45);
  dirIndicator(ax, az);
  if (P.hp <= 0) gameOver();
}

// ---------------------------------------------------------------- waves
function waveComposition(n) {
  const q = [];
  const stalkers = 5 + Math.floor(n * 2.1);
  const hunters = n >= 2 ? Math.min(8, Math.floor(0.9 * n + 0.3)) : 0;
  const brutes = n >= 3 ? Math.min(5, Math.floor((n - 1) / 2)) : 0;
  for (let i = 0; i < stalkers; i++) q.push('stalker');
  for (let i = 0; i < hunters; i++) q.push('hunter');
  for (let i = 0; i < brutes; i++) q.push('juggernaut');
  shuffle(q);
  // make sure the first enemies are stalkers so waves ramp in gently
  q.sort((a, b) => (a === 'stalker' ? 0 : 1) - (b === 'stalker' ? 0 : 1) + (Math.random() - 0.5) * 1.2);
  return q;
}

function startWave(n) {
  W.n = n;
  W.queue = waveComposition(n);
  W.total = W.queue.length;
  W.state = 'active';
  W.spawnT = 1.2;
  showBanner('WAVE ' + n, W.total + ' HOSTILES INBOUND');
  sfx.waveStart();
}

function pickGate() {
  const far = world.gates.filter((g) => Math.hypot(g.x - P.x, g.z - P.z) > 20);
  const list = far.length ? far : world.gates;
  return list[Math.floor(Math.random() * list.length)];
}

function updateWaves(dt) {
  if (W.state === 'active') {
    W.spawnT -= dt;
    const maxAlive = Math.min(8 + W.n * 2, 15);
    if (W.queue.length && W.spawnT <= 0 && enemies.aliveCount < maxAlive) {
      const type = W.queue.shift();
      const gate = pickGate();
      const e = enemies.spawn(type, gate, W.n);
      gate.flash = 1;
      fx.ring(gate.x, 0.06, gate.z, 0xff3d8a, 3.5, 0.7);
      fx.glow.burst(e.x, 1.2, e.z, 16, 3.5, 0.6, 0.25, 0.02, 0xffa0d0, 0xff3d8a);
      sfx.spawn(ctx.pan(gate.x, gate.z), ctx.vol(Math.hypot(gate.x - P.x, gate.z - P.z)));
      W.spawnT = Math.max(0.45, 1.5 - W.n * 0.07) * rand(0.8, 1.2);
    }
    if (!W.queue.length && enemies.aliveCount === 0) {
      W.state = 'break'; W.breakT = 5;
      const bonus = 250 * W.n;
      S.score += bonus;
      P.hp = Math.min(P.maxHp, P.hp + 25);
      spawnPickup(rand(-4, 4), rand(-4, 4));
      showBanner('WAVE CLEARED', `+${bonus} BONUS  ·  +25 HEALTH`);
      sfx.waveClear();
    }
  } else if (W.state === 'break') {
    W.breakT -= dt;
    if (W.breakT <= 0) startWave(W.n + 1);
  } else if (W.state === 'ready') {
    W.breakT -= dt;
    if (W.breakT <= 0) startWave(1);
  }
}

// ---------------------------------------------------------------- game flow
function resetGame() {
  enemies.clear();
  for (const b of bolts) { b.life = 0; b.g.visible = false; }
  for (const p of pickups) scene.remove(p.g);
  pickups.length = 0;
  Object.assign(P, { x: 0, z: 2, vx: 0, vz: 0, yaw: 0, pitch: 0, hp: 100, eye: 1.65, bob: 0, recoilPitch: 0, recoilYaw: 0, shake: 0, dmgFlash: 0, dead: false, deadT: 0, roll: 0 });
  Object.assign(S, { score: 0, kills: 0, shots: 0, hits: 0, combo: 0, comboT: 0 });
  Object.assign(W, { n: 0, queue: [], spawnT: 0, state: 'ready', breakT: 2.6, total: 0 });
  weapon.reset();
  el.dirs.innerHTML = ''; el.popups.innerHTML = '';
}

function setScreens(which) {
  for (const id of ['menuStart', 'menuPause', 'menuOver']) $(id).classList.toggle('hidden', id !== which);
  const playing = which === null;
  document.body.classList.toggle('playing', playing);
  el.hud.classList.toggle('hidden', which === 'menuStart' || which === 'menuOver');
}

async function goFullscreen() {
  try {
    const de = document.documentElement;
    if (!document.fullscreenElement && de.requestFullscreen) await de.requestFullscreen({ navigationUI: 'hide' });
  } catch (e) { /* not allowed / unsupported */ }
  try { if (screen.orientation && screen.orientation.lock) await screen.orientation.lock('landscape'); } catch (e) { /* ignore */ }
}
let wakeLock = null;
async function keepAwake() { try { if (navigator.wakeLock) wakeLock = await navigator.wakeLock.request('screen'); } catch (e) { /* ignore */ } }

function startGame() {
  sfx.init(); sfx.click();
  resetGame();
  state = 'playing';
  setScreens(null);
  if (input.touchMode) goFullscreen(); else input.requestLock();
  keepAwake();
  showBanner('GET READY', 'HOLD THE ARENA');
  last = performance.now();
}

function pause() {
  if (state !== 'playing') return;
  state = 'paused';
  input.resetTouch && input.resetTouch();
  input.fireHeld = false;
  input.releaseLock();
  sfx.suspend();
  setScreens('menuPause');
}

function resume() {
  if (state !== 'paused') return;
  sfx.init(); sfx.resume(); sfx.click();
  state = 'playing';
  setScreens(null);
  if (!input.touchMode) input.requestLock();
  last = performance.now();
}

function quitToMenu() {
  state = 'menu';
  input.releaseLock();
  sfx.resume();
  enemies.clear();
  setScreens('menuStart');
  refreshBest();
}

function gameOver() {
  P.dead = true; P.deadT = 0;
  input.fireHeld = false;
  input.resetTouch && input.resetTouch();
  sfx.gameOver();
  vibrate([120, 60, 200]);
  const best = storage.get('best', { wave: 0, score: 0 });
  const newBest = W.n > best.wave || (W.n === best.wave && S.score > best.score);
  if (newBest || S.score > best.score) storage.set('best', { wave: Math.max(best.wave, W.n), score: Math.max(best.score, S.score) });
  gameOver.newBest = newBest;
}

function showGameOver() {
  state = 'over';
  input.releaseLock();
  $('oWave').textContent = W.n;
  $('oScore').textContent = S.score.toLocaleString();
  $('oKills').textContent = S.kills;
  $('oAcc').textContent = (S.shots ? Math.round(S.hits / S.shots * 100) : 0) + '%';
  $('overBest').textContent = gameOver.newBest ? '★ NEW PERSONAL BEST ★' : (() => { const b = storage.get('best', { wave: 0, score: 0 }); return `BEST: WAVE ${b.wave} · ${b.score.toLocaleString()} PTS`; })();
  setScreens('menuOver');
}

function refreshBest() {
  const b = storage.get('best', null);
  $('bestLine').textContent = b && b.wave ? `BEST: WAVE ${b.wave}  ·  ${b.score.toLocaleString()} PTS` : '';
}

// ---------------------------------------------------------------- per-frame update
let last = performance.now();

function updatePlaying(dt) {
  if (input.takePause()) { pause(); return; }

  // ---- look
  const look = input.consumeLook();
  if (!P.dead) {
    P.yaw += look.yaw;
    P.pitch = clamp(P.pitch + look.pitch, -1.45, 1.45);
  }
  P.recoilPitch = damp(P.recoilPitch, 0, 9, dt);
  P.recoilYaw = damp(P.recoilYaw, 0, 9, dt);

  // ---- movement
  const mv = P.dead ? { x: 0, y: 0, len: 0 } : input.getMove();
  const top = 6.3 * (input.sprint ? 1.3 : 1);
  const fx_ = -Math.sin(P.yaw), fz_ = -Math.cos(P.yaw), rx = Math.cos(P.yaw), rz = -Math.sin(P.yaw);
  const wx = (rx * mv.x + fx_ * mv.y) * top, wz = (rz * mv.x + fz_ * mv.y) * top;
  const acc = mv.len > 0.01 ? 14 : 11;
  P.vx = damp(P.vx, wx, acc, dt); P.vz = damp(P.vz, wz, acc, dt);
  P.x += P.vx * dt; P.z += P.vz * dt;
  world.collide(P, 0.42);
  const speed = Math.hypot(P.vx, P.vz);
  moveAmount = clamp(speed / 6.3, 0, 1.2);
  P.bob += dt * speed * 1.7;

  // ---- camera
  P.shake = Math.max(0, P.shake - dt * 0.35);
  P.dmgFlash = Math.max(0, P.dmgFlash - dt * 1.4);
  const sk = P.shake;
  if (P.dead) {
    P.deadT += dt;
    P.eye = damp(P.eye, 0.35, 3, dt);
    P.roll = damp(P.roll, 0.7, 2.5, dt);
    P.pitch = damp(P.pitch, -0.15, 2, dt);
    if (P.deadT > 1.9 && state === 'playing') showGameOver();
  }
  const bobY = Math.sin(P.bob * 2) * 0.035 * moveAmount;
  const bobX = Math.cos(P.bob) * 0.025 * moveAmount;
  camera.position.set(P.x + rx * bobX, P.eye + bobY + (Math.random() - 0.5) * sk * 0.6, P.z + rz * bobX);
  camera.rotation.set(
    P.pitch + P.recoilPitch + (Math.random() - 0.5) * sk,
    P.yaw + P.recoilYaw + (Math.random() - 0.5) * sk,
    P.roll + (Math.random() - 0.5) * sk * 0.6 - mv.x * 0.012
  );
  camera.fov = BASE_FOV + weapon.fovKick + moveAmount * (input.sprint ? 3 : 1);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();

  // ---- weapon
  if (!P.dead && input.takeReload() && weapon.startReload()) sfx.reload();
  weapon.update(dt, {
    speed01: moveAmount, t: tAbs, strafe: mv.x,
    lookYaw: clamp(look.yaw / Math.max(dt, 0.001), -12, 12) * 0.012,
    lookPitch: clamp(look.pitch / Math.max(dt, 0.001), -12, 12) * 0.012,
  });
  checkAim();
  el.crosshair.classList.toggle('target', aimOnEnemy);
  let wantFire = input.fireHeld;
  if (!wantFire && settings.autoFire && input.touchMode && aimOnEnemy) wantFire = true;
  if (wantFire) fire();

  // ---- world
  S.comboT = Math.max(0, S.comboT - dt);
  if (S.comboT === 0) S.combo = 0;
  enemies.update(dt, ctx);
  updateBolts(dt);
  updatePickups(dt);
  updateWaves(dt);
  fx.update(dt);
  world.update(dt, tAbs);
  updateHud();
}

const orbit = { a: 0 };
function updateMenuScene(dt) {
  orbit.a += dt * 0.08;
  const r = 20;
  camera.position.set(Math.cos(orbit.a) * r, 5.2 + Math.sin(orbit.a * 2) * 0.8, Math.sin(orbit.a) * r);
  camera.lookAt(0, 2.6, 0);
  camera.fov = 62; camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  fx.update(dt);
  world.update(dt, tAbs);
  enemies.update(dt, ctx);
}

// ---------------------------------------------------------------- render loop
let perfAcc = 0, perfN = 0, perfCool = 3;
function adaptResolution(dt) {
  perfAcc += dt; perfN++;
  if (perfAcc < 2) return;
  const avg = perfAcc / perfN;
  perfAcc = 0; perfN = 0;
  if (perfCool > 0) { perfCool -= 2; return; }
  if (avg > 1 / 46 && pixelRatio > 1.0) {
    pixelRatio = Math.max(1.0, pixelRatio * 0.85); resize(); perfCool = 2;
  } else if (avg < 1 / 80 && pixelRatio < MAX_PR) {
    pixelRatio = Math.min(MAX_PR, pixelRatio * 1.12); resize(); perfCool = 4;
  }
}

function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - last) / 1000;
  last = now;
  if (!(dt > 0)) dt = 0.016;
  dt = Math.min(dt, 0.05);
  if (state === 'playing') {
    tAbs += dt;
    adaptResolution(dt);
    updatePlaying(dt);
  } else if (state === 'menu' || state === 'over') {
    tAbs += dt;
    updateMenuScene(dt);
  }
  // paused: frozen scene, still re-rendered below

  renderer.clear();
  renderer.render(scene, camera);
  if (state === 'playing' || state === 'paused') {
    renderer.clearDepth();
    wCam.position.set(0, 0, 0);
    renderer.render(wScene, wCam);
  }
}

// ---------------------------------------------------------------- UI wiring
function bindUI() {
  $('playBtn').addEventListener('click', startGame);
  $('againBtn').addEventListener('click', startGame);
  $('resumeBtn').addEventListener('click', resume);
  $('quitBtn').addEventListener('click', quitToMenu);
  $('fsBtn').addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen(); else goFullscreen();
  });
  const sens = $('sensSlider'), sensVal = $('sensVal');
  sens.value = settings.sens; sensVal.textContent = settings.sens.toFixed(1) + 'x';
  sens.addEventListener('input', () => {
    settings.sens = parseFloat(sens.value); input.sensitivity = settings.sens;
    sensVal.textContent = settings.sens.toFixed(1) + 'x'; storage.set('sens', settings.sens);
  });
  const bindToggle = (id, key, fn) => {
    const c = $(id); c.checked = settings[key];
    c.addEventListener('change', () => { settings[key] = c.checked; storage.set(key, c.checked); fn && fn(c.checked); });
  };
  bindToggle('autoFire', 'autoFire');
  bindToggle('soundOn', 'sound', (on) => sfx.setMuted(!on));
  bindToggle('vibeOn', 'vibe');

  input.onLockChange = (locked) => { if (!locked && state === 'playing' && !input.touchMode) pause(); };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { if (state === 'playing') pause(); }
    else if (wakeLock === null && state === 'playing') keepAwake();
  });
  // keep any scrolling in menus from nudging the page
  document.querySelectorAll('.card').forEach((c) => c.addEventListener('touchmove', (e) => e.stopPropagation(), { passive: true }));
}
bindUI();
refreshBest();

// Pre-compile shaders (so the first enemy spawn doesn't hitch) then show the title screen.
function prewarm() {
  const dummies = ['stalker', 'hunter', 'juggernaut'].map((t, i) => { const e = new Enemy(t, i * 2, 0, 1, null); e.R.rig.scale.setScalar(e.def.scale); scene.add(e.root); return e; });
  camera.position.set(0, 3, 10); camera.lookAt(0, 1, 0); camera.updateMatrixWorld();
  try { renderer.compile(scene, camera); renderer.compile(wScene, wCam); } catch (e) { /* ignore */ }
  renderer.render(scene, camera);
  dummies.forEach((e) => e.dispose());
}
prewarm();
setScreens('menuStart');
requestAnimationFrame((t) => {
  last = t;
  frame(t);
  $('loading').classList.add('done');
});

if (DEBUG) {
  // Test helpers (only with ?debug in the URL): step the simulation deterministically.
  const advance = (sec, step = 1 / 60) => {
    for (let t = 0; t < sec; t += step) { tAbs += step; updatePlaying(step); }
    renderer.clear(); renderer.render(scene, camera); renderer.clearDepth(); renderer.render(wScene, wCam);
  };
  window.__g = { P, S, W, ctx, enemies, weapon, world, fx, camera, scene, renderer, input, fire, damagePlayer, startGame, startWave, onKill, spawnPickup, advance, settings, get state() { return state; } };
}
