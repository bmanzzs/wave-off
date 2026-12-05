import * as THREE from '../vendor/three.module.js';

window.addEventListener('error', e => {
  window.__errs = window.__errs || [];
  window.__errs.push(e.message + ' @' + (e.filename || '').split('/').pop() + ':' + e.lineno);
});
window.addEventListener('unhandledrejection', e => {
  window.__errs = window.__errs || [];
  window.__errs.push('rejection: ' + String(e.reason).slice(0, 300));
});

/* ============================================================
   WAVE FPS — Inkling
   First-person wave defense arena. Vanilla + three.js.
   ============================================================ */

const app = document.getElementById('app');
const canvas = document.getElementById('game');
const healthFill = document.getElementById('health-fill');
const healthText = document.getElementById('health-text');
const waveBig = document.getElementById('wave-big');
const enemiesLeft = document.getElementById('enemies-left');
const scoreLine = document.getElementById('score-line');
const crosshair = document.getElementById('crosshair');
const banner = document.getElementById('banner');
const dmgFlash = document.getElementById('dmg-flash');
const joystickEl = document.getElementById('joystick');
const joyKnob = document.getElementById('joy-knob');
const fireBtn = document.getElementById('fire-btn');
const menuScreen = document.getElementById('menu');
const gameoverScreen = document.getElementById('gameover');
const gameoverStats = document.getElementById('gameover-stats');
const startBtn = document.getElementById('start-btn');
const restartBtn = document.getElementById('restart-btn');

// ---------- renderer / scene ----------
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = false;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b0e1a);
scene.fog = new THREE.Fog(0x10142a, 40, 105);

const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.1, 200);
camera.position.set(0, 1.7, 0);
const player = new THREE.Group(); // yaw/position container
player.position.copy(camera.position);
scene.add(player);
player.add(camera);
camera.position.set(0, 0, 0);

function gunBase() {
  const portrait = camera.aspect < 1;
  // in portrait, pull the gun toward center-bottom where it can be read clearly
  return { x: portrait ? 0.07 : 0.2, y: portrait ? -0.235 : -0.21, z: portrait ? -0.55 : -0.52, scale: portrait ? 0.68 : 1.0 };
}

function resize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.fov = camera.aspect < 1 ? 84 : 70;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}
window.addEventListener('resize', resize);
resize();

// ---------- lights ----------
const hemi = new THREE.HemisphereLight(0x9fb2e8, 0x241d33, 1.15);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff0dd, 1.55);
sun.position.set(12, 22, 8);
scene.add(sun);
const arenaGlow = new THREE.PointLight(0xff4d5e, 40, 60, 1.8);
arenaGlow.position.set(0, 6, 0);
scene.add(arenaGlow);

// ---------- arena ----------
const ARENA_R = 42;
const groundGeo = new THREE.CircleGeometry(ARENA_R, 64);
const groundMat = new THREE.MeshStandardMaterial({ color: 0x252c4a, roughness: 0.9, metalness: 0.12 });
const ground = new THREE.Mesh(groundGeo, groundMat);
ground.rotation.x = -Math.PI / 2;
scene.add(ground);

const grid = new THREE.GridHelper(ARENA_R * 2, 42, 0x6a7cb8, 0x46557f);
grid.material.transparent = true;
grid.material.opacity = 0.75;
grid.position.y = 0.02;
scene.add(grid);

// glowing center pad
const pad = new THREE.Mesh(
  new THREE.CircleGeometry(2.6, 40),
  new THREE.MeshStandardMaterial({ color: 0x2a3558, emissive: 0x4a5bff, emissiveIntensity: 0.5, roughness: 0.7 })
);
pad.rotation.x = -Math.PI / 2;
pad.position.y = 0.03;
scene.add(pad);
const padRing = new THREE.Mesh(
  new THREE.TorusGeometry(2.9, 0.09, 10, 48),
  new THREE.MeshStandardMaterial({ color: 0x6a7cff, emissive: 0x4a5bff, emissiveIntensity: 1.8, roughness: 0.5 })
);
padRing.rotation.x = Math.PI / 2;
padRing.position.y = 0.06;
scene.add(padRing);

// glowing rim ring
const rim = new THREE.Mesh(
  new THREE.TorusGeometry(ARENA_R, 0.35, 12, 96),
  new THREE.MeshStandardMaterial({ color: 0xff4d5e, emissive: 0xff2244, emissiveIntensity: 1.6, roughness: 0.4 })
);
rim.rotation.x = Math.PI / 2;
rim.position.y = 0.25;
scene.add(rim);

// distant pillars / decor
const pillarMat = new THREE.MeshStandardMaterial({ color: 0x232a48, roughness: 0.9 });
const pillarTopMat = new THREE.MeshStandardMaterial({ color: 0x3a4470, emissive: 0x4a5bff, emissiveIntensity: 0.55, roughness: 0.5 });
for (let i = 0; i < 10; i++) {
  const a = (i / 10) * Math.PI * 2 + 0.35;
  const r = ARENA_R + 6 + (i % 3) * 5;
  const h = 6 + (i % 4) * 3.2;
  const group = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.6, h, 8), pillarMat);
  body.position.y = h / 2;
  const top = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.45, 0.6, 8), pillarTopMat);
  top.position.y = h + 0.3;
  group.add(body, top);
  group.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
  scene.add(group);
}

// stars
const starCount = 500;
const starGeo = new THREE.BufferGeometry();
const starPos = new Float32Array(starCount * 3);
for (let i = 0; i < starCount; i++) {
  const a = Math.random() * Math.PI * 2;
  const r = 70 + Math.random() * 60;
  starPos[i * 3] = Math.cos(a) * r;
  starPos[i * 3 + 1] = 8 + Math.random() * 70;
  starPos[i * 3 + 2] = Math.sin(a) * r;
}
starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xcfd8ff, size: 0.55, sizeAttenuation: true, transparent: true, opacity: 0.9 }));
scene.add(stars);

// ---------- gun ----------
const gun = new THREE.Group();
const gunBody = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.2, 0.55), new THREE.MeshStandardMaterial({ color: 0x5a6278, roughness: 0.35, metalness: 0.8 }));
const gunBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.42, 12), new THREE.MeshStandardMaterial({ color: 0x3a3f4e, roughness: 0.3, metalness: 0.9 }));
gunBarrel.rotation.x = Math.PI / 2;
gunBarrel.position.set(0, 0.045, -0.46);
const gunGrip = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.28, 0.18), new THREE.MeshStandardMaterial({ color: 0x6b4630, roughness: 0.8 }));
gunGrip.position.set(0, -0.2, 0.12);
gunGrip.rotation.x = 0.35;
const gunSight = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.07, 0.16), new THREE.MeshStandardMaterial({ color: 0x3c4459, roughness: 0.4, metalness: 0.7 }));
gunSight.position.set(0, 0.135, -0.1);
const gunAccent = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.05, 0.3), new THREE.MeshStandardMaterial({ color: 0xff4d5e, emissive: 0xff2244, emissiveIntensity: 0.9, roughness: 0.4 }));
gunAccent.position.set(0, -0.02, -0.02);
const gunMuzzle = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.06, 12), new THREE.MeshStandardMaterial({ color: 0x555c70, roughness: 0.3, metalness: 0.9 }));
gunMuzzle.rotation.x = Math.PI / 2;
gunMuzzle.position.set(0, 0.045, -0.68);
// muzzle flash
const flashMat = new THREE.MeshBasicMaterial({ color: 0xffd76e, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
const flash = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.34), flashMat);
flash.position.set(0, 0.045, -0.75);
flash.visible = false;
const flash2 = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.22), flashMat.clone());
flash2.position.set(0, 0.045, -0.74);
flash2.rotation.z = Math.PI / 4;
flash2.visible = false;

const gunLight = new THREE.PointLight(0xffc36e, 0, 7, 2);
gunLight.position.set(0, 0.1, -0.7);

gun.add(gunBody, gunBarrel, gunGrip, gunSight, gunAccent, gunMuzzle, flash, flash2, gunLight);
const gunBase0 = gunBase();
gun.scale.setScalar(gunBase0.scale);
gun.position.set(gunBase0.x, gunBase0.y, gunBase0.z);
gun.rotation.set(0.08, -0.12, 0.04);
camera.add(gun);

// shell casing eject particles (simple)
const casings = [];
const casingGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.05, 6);
const casingMat = new THREE.MeshStandardMaterial({ color: 0xd9a441, roughness: 0.35, metalness: 0.8 });

// ---------- enemies ----------
function makeEnemy(tier) {
  const g = new THREE.Group();
  const palette = tier <= 1 ? [0x3fae72, 0x24543c] : tier === 2 ? [0xd84f7d, 0x55203a] : [0x5f8fe0, 0x24365c];
  const skinMat = new THREE.MeshStandardMaterial({ color: palette[0], roughness: 0.7 });
  const darkMat = new THREE.MeshStandardMaterial({ color: palette[1], roughness: 0.8 });
  const glowMat = new THREE.MeshStandardMaterial({ color: 0xff2233, emissive: 0xff2233, emissiveIntensity: 2.2 });
  glowMat.userData = { keepGlow: true };

  // legs
  const legGeo = new THREE.BoxGeometry(0.22, 0.85, 0.26);
  const legL = new THREE.Mesh(legGeo, darkMat); legL.position.set(-0.16, 0.42, 0);
  const legR = new THREE.Mesh(legGeo, darkMat); legR.position.set(0.16, 0.42, 0);
  // torso
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.72, 0.38), skinMat); torso.position.y = 1.2;
  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.3, 0.12), darkMat); chest.position.set(0, 1.32, 0.22);
  // shoulders
  const shoulderGeo = new THREE.SphereGeometry(0.16, 10, 10);
  const shL = new THREE.Mesh(shoulderGeo, darkMat); shL.position.set(-0.4, 1.5, 0);
  const shR = new THREE.Mesh(shoulderGeo, darkMat); shR.position.set(0.4, 1.5, 0);
  // arms
  const armGeo = new THREE.BoxGeometry(0.18, 0.72, 0.2);
  const armL = new THREE.Mesh(armGeo, skinMat); armL.position.set(-0.44, 1.14, 0);
  const armR = new THREE.Mesh(armGeo, skinMat); armR.position.set(0.44, 1.14, 0);
  // fists
  const fistGeo = new THREE.SphereGeometry(0.13, 8, 8);
  const fistL = new THREE.Mesh(fistGeo, darkMat); fistL.position.set(-0.44, 0.72, 0);
  const fistR = new THREE.Mesh(fistGeo, darkMat); fistR.position.set(0.44, 0.72, 0);
  // head + visor
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.26, 14, 14), skinMat); head.position.y = 1.78;
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.09, 0.12), glowMat); visor.position.set(0, 1.8, 0.2);
  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.3, 6), darkMat); antenna.position.set(0.1, 2.12, 0);
  const antennaTip = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), glowMat); antennaTip.position.set(0.1, 2.28, 0);

  g.add(legL, legR, torso, chest, shL, shR, armL, armR, fistL, fistR, head, visor, antenna, antennaTip);
  g.userData = { legL, legR, armL, armR, fistL, fistR, torso, head };

  // blob shadow
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.5, 20), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  g.add(shadow);

  return g;
}

const enemies = [];
const particles = [];

function spawnEnemy(waveNum) {
  const tier = waveNum <= 2 ? 1 : waveNum <= 4 ? 2 : 3;
  const mesh = makeEnemy(tier);
  const a = Math.random() * Math.PI * 2;
  const r = 19 + Math.random() * 8;
  mesh.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
  const scale = tier === 3 ? 1.22 : tier === 2 ? 1.1 : 1.0;
  mesh.scale.setScalar(scale);
  scene.add(mesh);
  const e = {
    mesh,
    hp: 34 + waveNum * 9 + (tier - 1) * 22,
    maxHp: 34 + waveNum * 9 + (tier - 1) * 22,
    speed: (tier === 3 ? 2.35 : tier === 2 ? 2.05 : 1.8) + Math.min(waveNum * 0.08, 0.9),
    dmg: tier === 3 ? 22 : tier === 2 ? 16 : 12,
    attackCd: 0,
    walkPhase: Math.random() * Math.PI * 2,
    hitFlash: 0,
    tier
  };
  enemies.push(e);
  e.mesh.userData.enemy = e;
}

// hit particles (burst)
function spawnBurst(pos, color) {
  const count = 10;
  const geo = new THREE.BoxGeometry(0.09, 0.09, 0.09);
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1 });
  const inst = new THREE.InstancedMesh(geo, mat, count);
  const dummy = new THREE.Object3D();
  const vel = [];
  const base = [];
  for (let i = 0; i < count; i++) {
    base.push(pos.clone());
    dummy.position.copy(pos);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
    vel.push(new THREE.Vector3((Math.random() - 0.5) * 6, Math.random() * 5 + 2, (Math.random() - 0.5) * 6));
  }
  inst.instanceMatrix.needsUpdate = true;
  scene.add(inst);
  particles.push({ mesh: inst, vel, base, life: 0.55, t: 0 });
}

// ---------- game state ----------
const PLAYER_HEIGHT = 1.7;

const state = {
  phase: 'menu', // menu | playing | over
  health: 100,
  maxHealth: 100,
  score: 0,
  wave: 0,
  kills: 0,
  playerYaw: 0,
  pitch: 0,
  fireCooldown: 0,
  lastDamageAt: -10,
  waveTimer: 0,
  toSpawn: 0,
  spawnTimer: 0,
  time: 0,
  recoil: 0,
  recoilRot: 0
};

const keys = {};
const moveVec = { x: 0, y: 0 }; // from joystick (x: strafe, y: forward)
const mouseLook = { dx: 0, dy: 0 };
let dragging = false;
let dragLast = null;
let pointerLocked = false;
let yawTouchId = null;
let pitchTouchId = null;
let lastAimPt = null;
let joystickTouchId = null;
let joyAnchor = null;
let firing = false;

// ---------- input ----------
window.addEventListener('keydown', e => { keys[e.code] = true; if (e.code === 'KeyR' && state.phase === 'over') restart(); });
window.addEventListener('keyup', e => { keys[e.code] = false; });

// desktop: pointer lock + mouse drag fallback
canvas.addEventListener('click', () => {
  if (state.phase !== 'playing') return;
  if (!pointerLocked && !isTouchDevice()) canvas.requestPointerLock?.();
});
document.addEventListener('pointerlockchange', () => { pointerLocked = document.pointerLockElement === canvas; });
document.addEventListener('mousemove', e => {
  if (state.phase !== 'playing') return;
  if (pointerLocked) { applyLook(e.movementX, e.movementY); }
  else if (dragging && dragLast) { applyLook(e.clientX - dragLast.x, e.clientY - dragLast.y); dragLast = { x: e.clientX, y: e.clientY }; }
});
canvas.addEventListener('mousedown', e => { if (state.phase === 'playing' && !isTouchDevice()) { dragging = true; dragLast = { x: e.clientX, y: e.clientY }; firing = true; } });
window.addEventListener('mouseup', () => { dragging = false; firing = false; });

function isTouchDevice() { return window.matchMedia('(hover: none), (pointer: coarse)').matches; }

function applyLook(dx, dy) {
  // dragging/moving RIGHT looks RIGHT; UP looks UP
  state.playerYaw -= dx * 0.0024;
  state.pitch -= dy * 0.0024;
  state.pitch = Math.max(-1.05, Math.min(1.05, state.pitch));
}

// ---------- touch controls ----------
const joystick = { active: false, cx: 0, cy: 0, dx: 0, dy: 0 };

function touchPos(t) { return { x: t.clientX, y: t.clientY }; }

canvas.addEventListener('touchstart', e => {
  e.preventDefault();
  if (state.phase !== 'playing') return;
  for (const t of e.changedTouches) {
    const p = touchPos(t);
    if (p.x < window.innerWidth * 0.45 && joystick.active === false) {
      joystick.active = true; joystick.cx = p.x; joystick.cy = p.y; joystick.dx = 0; joystick.dy = 0;
      joystick.touchId = t.identifier;
      joystickEl.style.display = 'block';
      joystickEl.style.left = (p.x - 65) + 'px';
      joystickEl.style.top = (p.y - 65) + 'px';
      knobReset();
    } else if (yawTouchId === null) {
      yawTouchId = t.identifier;
      lastAimPt = p;
    }
  }
}, { passive: false });

canvas.addEventListener('touchmove', e => {
  e.preventDefault();
  for (const t of e.changedTouches) {
    const p = touchPos(t);
    if (t.identifier === joystick.touchId) {
      let dx = p.x - joystick.cx;
      let dy = p.y - joystick.cy;
      const len = Math.hypot(dx, dy);
      const max = 52;
      if (len > max) { dx = dx / len * max; dy = dy / len * max; }
      joystick.dx = dx / max; joystick.dy = dy / max;
      joyKnob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    } else if (t.identifier === yawTouchId) {
      const dx = p.x - lastAimPt.x;
      const dy = p.y - lastAimPt.y;
      applyLook(dx * 2.2, dy * 2.2);
      lastAimPt = p;
    }
  }
}, { passive: false });

function endTouch(e) {
  for (const t of e.changedTouches) {
    if (t.identifier === joystick.touchId) {
      joystick.active = false; joystick.touchId = null; joystick.dx = 0; joystick.dy = 0;
      joystickEl.style.display = 'none'; knobReset();
    } else if (t.identifier === yawTouchId) {
      yawTouchId = null; lastAimPt = null;
    }
  }
}
canvas.addEventListener('touchend', endTouch);
canvas.addEventListener('touchcancel', endTouch);

function knobReset() { joyKnob.style.transform = 'translate(-50%,-50%)'; }

fireBtn.addEventListener('touchstart', e => { e.preventDefault(); firing = true; }, { passive: false });
fireBtn.addEventListener('touchend', e => { e.preventDefault(); firing = false; }, { passive: false });
fireBtn.addEventListener('mousedown', e => { e.preventDefault(); firing = true; });
window.addEventListener('mouseup', () => { firing = false; });

// ---------- firing ----------
const raycaster = new THREE.Raycaster();
const centerNDC = new THREE.Vector2(0, 0);

function tryFire(dt) {
  state.fireCooldown -= dt;
  if (!firing || state.fireCooldown > 0) return;
  state.fireCooldown = 0.24;
  state.recoil = 1;
  state.recoilRot = 1;

  // muzzle flash + sound-less light
  flash.visible = true; flash2.visible = true;
  flashMat.opacity = 1;
  gunLight.intensity = 60;
  setTimeout(() => { flash.visible = false; flash2.visible = false; gunLight.intensity = 0; }, 45);

  // eject casing
  spawnCasing();

  // raycast from camera center
  raycaster.setFromCamera(centerNDC, camera);
  const targets = enemies.map(e => e.mesh);
  const hits = raycaster.intersectObjects(targets, true);
  let hit = false;
  if (hits.length) {
    // find enemy root
    let obj = hits[0].object;
    while (obj && !obj.userData.enemy) obj = obj.parent;
    if (obj && obj.userData.enemy) {
      const e = obj.userData.enemy;
      hit = true;
      e.hp -= 34;
      e.hitFlash = 0.14;
      spawnBurst(hits[0].point, 0xff6a5e);
      crosshair.classList.remove('hit'); void crosshair.offsetWidth; crosshair.classList.add('hit');
      if (e.hp <= 0) killEnemy(e);
    }
  }
  if (!hit) {
    // small dust puff on far ground impact
    const far = raycaster.ray.at(90, new THREE.Vector3());
    if (far.y < 0.2) spawnBurst(new THREE.Vector3(far.x, 0.15, far.z), 0x5a668f);
  }
}

function spawnCasing() {
  const m = new THREE.Mesh(casingGeo, casingMat);
  const p = new THREE.Vector3(0.12, -0.05, -0.1).applyMatrix4(camera.matrixWorld);
  m.position.copy(p);
  m.rotation.set(Math.random() * 6, Math.random() * 6, 0);
  scene.add(m);
  casings.push({ mesh: m, vel: new THREE.Vector3((Math.random() - 0.5) * 1.4 + 1.2, 2.4 + Math.random(), -(Math.random() * 0.8)), life: 0.9 });
}

function killEnemy(e) {
  const idx = enemies.indexOf(e);
  if (idx === -1) return;
  enemies.splice(idx, 1);
  state.kills++;
  state.score += 100 + state.wave * 10;
  spawnBurst(e.mesh.position.clone().add(new THREE.Vector3(0, 1.1, 0)), 0xff8a5c);
  spawnBurst(e.mesh.position.clone().add(new THREE.Vector3(0, 1.5, 0)), 0xffe08a);
  scene.remove(e.mesh);
}

// ---------- damage ----------
function damagePlayer(amount) {
  if (state.phase !== 'playing') return;
  state.health -= amount;
  state.lastDamageAt = state.time;
  dmgFlash.classList.add('on');
  setTimeout(() => dmgFlash.classList.remove('on'), 120);
  if (state.health <= 0) {
    state.health = 0;
    gameOver();
  }
}

// ---------- waves ----------
function startWave(n) {
  state.wave = n;
  waveBig.textContent = 'WAVE ' + n;
  state.toSpawn = 4 + n * 3;
  state.spawnTimer = 0.4;
  state.phase = 'playing';
  banner.innerHTML = 'WAVE ' + n + '<span class="sub">DEFEND THE ARENA</span>';
  banner.classList.add('show');
  setTimeout(() => banner.classList.remove('show'), 1800);
}

function updateEnemies(dt) {
  // spawn from wave queue
  if (state.toSpawn > 0) {
    state.spawnTimer -= dt;
    if (state.spawnTimer <= 0) {
      state.spawnTimer = 0.55;
      spawnEnemy(state.wave);
      state.toSpawn--;
    }
  }

  const playerPos = player.position;
  for (let i = enemies.length - 1; i >= 0; i--) {
    const e = enemies[i];
    const m = e.mesh;
    const dx = playerPos.x - m.position.x;
    const dz = playerPos.z - m.position.z;
    const dist = Math.hypot(dx, dz);

    // face player
    m.rotation.y = Math.atan2(dx, dz);

    // walk / attack
    e.walkPhase += dt * (e.hp > 0 ? e.speed * 4.2 : 0);
    const swing = Math.sin(e.walkPhase) * 0.55;
    e.mesh.userData.legL.rotation.x = swing;
    e.mesh.userData.legR.rotation.x = -swing;
    e.mesh.userData.armL.rotation.x = -swing * 0.8;
    e.mesh.userData.armR.rotation.x = swing * 0.8;
    e.mesh.userData.fistL.position.y = 0.72 + Math.sin(e.walkPhase) * 0.06;
    e.mesh.userData.fistR.position.y = 0.72 + Math.sin(e.walkPhase + Math.PI) * 0.06;

    if (dist > 1.9) {
      const step = e.speed * dt;
      m.position.x += (dx / dist) * step;
      m.position.z += (dz / dist) * step;
    } else {
      // attack
      e.attackCd -= dt;
      if (e.attackCd <= 0) {
        e.attackCd = 1.05;
        damagePlayer(e.dmg);
        e.mesh.userData.torso.scale.set(1.15, 0.85, 1.15);
        setTimeout(() => e.mesh.userData.torso.scale.set(1, 1, 1), 140);
      }
      // idle bob
      m.position.y = Math.sin(state.time * 6 + e.walkPhase) * 0.04;
    }

    // hit flash
    if (e.hitFlash > 0) {
      e.hitFlash -= dt;
      e.mesh.traverse(o => {
        if (o.isMesh && o.material && o.material.emissive && !(o.material.userData && o.material.userData.keepGlow)) {
          o.material.emissive.setHex(0xffffff);
          o.material.emissiveIntensity = 0.7;
        }
      });
    } else {
      e.mesh.traverse(o => {
        if (o.isMesh && o.material && o.material.emissive && !(o.material.userData && o.material.userData.keepGlow)) {
          o.material.emissive.setHex(0x000000);
          o.material.emissiveIntensity = 0;
        }
      });
    }
  }

  // wave clear check
  if (state.toSpawn === 0 && enemies.length === 0 && state.phase === 'playing') {
    state.phase = 'wavebreak';
    state.waveTimer = 2.2;
    state.score += 250 + state.wave * 50;
  }
}

// ---------- casings / particles update ----------
function updateCasings(dt) {
  for (let i = casings.length - 1; i >= 0; i--) {
    const c = casings[i];
    c.life -= dt;
    c.vel.y -= 14 * dt;
    c.mesh.position.addScaledVector(c.vel, dt);
    c.mesh.rotation.x += dt * 18;
    c.mesh.rotation.y += dt * 12;
    if (c.mesh.position.y < 0.02) { c.mesh.position.y = 0.02; c.vel.set(0, 0, 0); }
    if (c.life <= 0) { scene.remove(c.mesh); casings.splice(i, 1); }
  }
}

function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.t += dt;
    const dummy = new THREE.Object3D();
    for (let j = 0; j < p.vel.length; j++) {
      p.vel[j].y -= 12 * dt;
      p.base[j].addScaledVector(p.vel[j], dt);
      dummy.position.copy(p.base[j]);
      dummy.updateMatrix();
      p.mesh.setMatrixAt(j, dummy.matrix);
    }
    p.mesh.instanceMatrix.needsUpdate = true;
    p.mesh.material.opacity = Math.max(0, 1 - p.t / p.life);
    p.mesh.material.transparent = true;
    if (p.t >= p.life) { scene.remove(p.mesh); particles.splice(i, 1); }
  }
}

// ---------- UI ----------
function updateHUD() {
  const pct = Math.max(0, state.health / state.maxHealth) * 100;
  healthFill.style.width = pct + '%';
  healthText.textContent = Math.ceil(state.health);
  enemiesLeft.textContent = 'Enemies: ' + (enemies.length + state.toSpawn);
  scoreLine.textContent = 'SCORE ' + state.score;
  healthText.style.color = pct > 50 ? '#7dffa8' : pct > 25 ? '#ffd76e' : '#ff6a5e';
}

function gameOver() {
  state.phase = 'over';
  firing = false;
  document.exitPointerLock?.();
  gameoverStats.innerHTML = `You reached <b>WAVE ${state.wave}</b><br>${state.kills} ${state.kills === 1 ? "enemy" : "enemies"} destroyed<br>Final score: <b>${state.score}</b>`;
  gameoverScreen.classList.remove('hidden');
}

function restart() {
  // clear enemies
  for (const e of enemies) scene.remove(e.mesh);
  enemies.length = 0;
  for (const p of particles) scene.remove(p.mesh);
  particles.length = 0;
  for (const c of casings) scene.remove(c.mesh);
  casings.length = 0;

  state.health = 100;
  state.score = 0;
  state.wave = 0;
  state.kills = 0;
  state.pitch = 0;
  state.playerYaw = 0;
  player.position.set(0, 1.7, 0);
  camera.rotation.set(0, 0, 0);
  player.rotation.y = 0;

  gameoverScreen.classList.add('hidden');
  menuScreen.classList.add('hidden');
  startWave(1);
}

startBtn.addEventListener('click', () => {
  menuScreen.classList.add('hidden');
  restart();
  if (!isTouchDevice()) canvas.requestPointerLock?.();
});
restartBtn.addEventListener('click', () => {
  restart();
  if (!isTouchDevice()) canvas.requestPointerLock?.();
});

// ---------- main loop ----------
const clock = new THREE.Clock();

let lastFrameAt = 0; // ms timestamp of last rendered frame

function frameOnce() {
  window.__frames = (window.__frames || 0) + 1;
  lastFrameAt = performance.now();
  const dt = Math.min(clock.getDelta(), 0.05);
  state.time += dt;

  // player movement (keyboard + joystick)
  if (state.phase === 'playing' || state.phase === 'wavebreak') {
    let mx = 0, mz = 0;
    if (keys['KeyW'] || keys['ArrowUp']) mz += 1;
    if (keys['KeyS'] || keys['ArrowDown']) mz -= 1;
    if (keys['KeyA'] || keys['ArrowLeft']) mx -= 1;
    if (keys['KeyD'] || keys['ArrowRight']) mx += 1;
    mx += joystick.dx;
    mz -= joystick.dy; // joystick up (dy<0) = forward
    const len = Math.hypot(mx, mz);
    if (len > 1) { mx /= len; mz /= len; }

    const speed = 4.6;
    const sin = Math.sin(state.playerYaw), cos = Math.cos(state.playerYaw);
    const forward = new THREE.Vector3(-sin, 0, -cos);
    const right = new THREE.Vector3(cos, 0, -sin);
    const move = forward.multiplyScalar(mz).add(right.multiplyScalar(mx));
    player.position.addScaledVector(move, speed * dt);
    // clamp to arena
    const d = Math.hypot(player.position.x, player.position.z);
    if (d > ARENA_R - 1.5) {
      player.position.x *= (ARENA_R - 1.5) / d;
      player.position.z *= (ARENA_R - 1.5) / d;
    }

    // regen
    if (state.time - state.lastDamageAt > 4 && state.health < state.maxHealth) {
      state.health = Math.min(state.maxHealth, state.health + 3.2 * dt);
    }

    updateCasings(dt);
    updateParticles(dt);

    if (state.phase === 'playing') {
      updateEnemies(dt);
      tryFire(dt);
    } else if (state.phase === 'wavebreak') {
      state.waveTimer -= dt;
      if (state.waveTimer <= 0) startWave(state.wave + 1);
    }
  } else if (state.phase === 'menu') {
    // idle camera drift in menu
    state.playerYaw += dt * 0.08;
    state.pitch = 0.06 * Math.sin(state.time * 0.5);
  } else if (state.phase === 'over') {
    updateParticles(dt);
  }

  // apply rotation (yaw on player group, pitch on camera)
  player.rotation.y = state.playerYaw;
  camera.rotation.x = state.pitch;
  camera.rotation.y = 0;
  camera.rotation.z = 0;

  // gun sway + recoil
  const swayX = Math.sin(state.time * 1.8) * 0.008;
  const swayY = Math.cos(state.time * 2.3) * 0.006;
  state.recoil = Math.max(0, state.recoil - dt * 6);
  state.recoilRot = Math.max(0, state.recoilRot - dt * 8);
  const gb = gunBase();
  gun.scale.setScalar(gb.scale);
  gun.position.set(gb.x + swayX, gb.y + swayY + state.recoil * 0.09, gb.z + state.recoil * 0.16);
  gun.rotation.set(0.08 + state.recoil * 0.28, -0.12, 0.04 + state.recoil * 0.12);

  // rim pulse
  rim.material.emissiveIntensity = 1.3 + Math.sin(state.time * 2.4) * 0.55;
  arenaGlow.intensity = 36 + Math.sin(state.time * 2.4) * 10;

  // stars twinkle-ish rotation
  stars.rotation.y += dt * 0.004;

  updateHUD();
  renderer.render(scene, camera);
}

function tick() {
  frameOnce();
  requestAnimationFrame(tick);
}

// Watchdog: if requestAnimationFrame stops firing (headless/throttled tabs),
// drive the game via a timer so it still runs. Never fires in normal browsers.
setInterval(() => {
  if (performance.now() - lastFrameAt > 450) {
    frameOnce();
  }
}, 400);

// Debug / test handle (harmless; undocumented)
window.__game = {
  state, enemies, player, scene, camera, spawnEnemy, startWave, killEnemy,
  damagePlayer, setFire: v => { firing = v; }
};

// service worker (network-first)
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js', { scope: './' }).catch(() => {});
  });
}

updateHUD();
requestAnimationFrame(tick);
