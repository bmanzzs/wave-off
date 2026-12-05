// Enemies: three procedurally modelled, fully animated types + their AI.
//   Stalker  - fast armoured melee runner
//   Hunter   - hovering drone that strafes and fires slow plasma bolts
//   Juggernaut - huge slow bruiser with a heavy slam attack
import * as THREE from 'three';
import { rand, clamp, lerp, damp, smooth, easeOutBack, angleDiff, TAU, raySphere } from './util.js';
import { glowTexture } from './world.js';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';

// ---------- geometry cache (shared by every enemy) ----------
const cache = new Map();
const geo = (k, f) => { let g = cache.get(k); if (!g) { g = f(); cache.set(k, g); } return g; };
const BOX = (w, h, d) => geo(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d));
const SPH = (r, ws = 14, hs = 10) => geo(`s${r},${ws}`, () => new THREE.SphereGeometry(r, ws, hs));
const CAP = (r, l) => geo(`c${r},${l}`, () => new THREE.CapsuleGeometry(r, l, 4, 10));
const CONE = (r, h, seg = 8) => geo(`k${r},${h},${seg}`, () => new THREE.ConeGeometry(r, h, seg));
const CYL = (rt, rb, h, seg = 12) => geo(`y${rt},${rb},${h},${seg}`, () => new THREE.CylinderGeometry(rt, rb, h, seg));
const TOR = (r, t, seg = 28) => geo(`t${r},${t}`, () => new THREE.TorusGeometry(r, t, 8, seg));

function mesh(g, m, parent, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  o.rotation.set(rx, ry, rz);
  o.scale.set(sx, sy, sz);
  parent.add(o);
  return o;
}

let _blobGeo, _blobMat, _thrustMat;
function blob() {
  if (!_blobGeo) {
    _blobGeo = new THREE.PlaneGeometry(1, 1);
    _blobGeo.rotateX(-Math.PI / 2);
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(0,0,0,0.85)'); grd.addColorStop(0.55, 'rgba(0,0,0,0.4)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c);
    _blobMat = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    _thrustMat = new THREE.SpriteMaterial({ map: glowTexture('rgba(150,255,90,0.95)', 'rgba(60,200,40,0)'), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
  }
  return new THREE.Mesh(_blobGeo, _blobMat);
}

// ---------- type definitions ----------
export const TYPES = {
  stalker: {
    name: 'Stalker', kind: 'melee', hp: 70, speed: 4.7, damage: 12, range: 1.75, cooldown: 1.0, windup: 0.42,
    score: 100, radius: 0.55, scale: 1.0, glow: 0xff6a1a, armor: 0x7a4650, heavy: false, headMult: 2.2, drop: 0.2,
  },
  juggernaut: {
    name: 'Juggernaut', kind: 'melee', hp: 380, speed: 2.5, damage: 32, range: 2.7, cooldown: 1.7, windup: 0.75,
    score: 400, radius: 1.05, scale: 1.6, glow: 0xff2d8a, armor: 0x57548a, heavy: true, headMult: 1.6, drop: 1.0,
  },
  hunter: {
    name: 'Hunter', kind: 'ranged', hp: 55, speed: 4.4, damage: 11, range: 14, cooldown: 2.6, windup: 0.8,
    score: 150, radius: 0.6, scale: 1.0, glow: 0x7dff3a, armor: 0x3f7480, heavy: false, headMult: 1.0, drop: 0.3,
  },
};

// ---------- model builders ----------
// Role placeholders: the builders tag parts with these; mergeStatic() later bakes every part
// into a few merged meshes that use ONE per-enemy vertex-coloured material (+ the glow material).
const ROLE = {
  armor: Object.assign(new THREE.MeshBasicMaterial(), { userData: { role: 'armor' } }),
  dark: Object.assign(new THREE.MeshBasicMaterial(), { userData: { role: 'dark' } }),
  trim: Object.assign(new THREE.MeshBasicMaterial(), { userData: { role: 'trim' } }),
};
const ROLE_COL = { dark: 0x1b1f29, trim: 0x707688 };

function makeMats(def) {
  const glow = new THREE.MeshBasicMaterial({ color: def.glow, toneMapped: false });
  glow.userData.role = 'glow';
  return {
    armor: ROLE.armor, dark: ROLE.dark, trim: ROLE.trim,
    body: new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.72, roughness: 0.4, emissive: 0x1a1d28, emissiveIntensity: 0.6 }),
    glow,
  };
}

const mergedCache = new Map();
const _I = new THREE.Matrix4();
function collect(g, parentM, out) {
  for (const c of g.children) {
    if (c.isMesh && c.material && c.material.userData && c.material.userData.role && !c.userData.keep) {
      c.updateMatrix();
      out.push({ mesh: c, matrix: parentM.clone().multiply(c.matrix), role: c.material.userData.role });
    } else if (c.isGroup && c.userData.fold) {
      c.updateMatrix();
      out.folded.push(c);
      collect(c, parentM.clone().multiply(c.matrix), out);
    }
  }
}

function mergeStatic(root, typeKey, M, def) {
  const col = { armor: new THREE.Color(def.armor), dark: new THREE.Color(ROLE_COL.dark), trim: new THREE.Color(ROLE_COL.trim) };
  const groups = [];
  root.traverse((o) => { if (o !== root && o.isGroup && !o.userData.fold) groups.push(o); });
  for (const g of groups) {
    const items = []; items.folded = [];
    collect(g, _I, items);
    if (!items.length) continue;
    for (const kind of ['body', 'glow']) {
      const list = items.filter((it) => (kind === 'glow') === (it.role === 'glow'));
      if (!list.length) continue;
      const key = `${typeKey}|${g.name}|${kind}`;
      let geom = mergedCache.get(key);
      if (!geom) {
        const parts = list.map((it) => {
          const gg = it.mesh.geometry.clone();
          gg.applyMatrix4(it.matrix);
          if (kind === 'body') {
            const c = col[it.role], n = gg.attributes.position.count, arr = new Float32Array(n * 3);
            for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
            gg.setAttribute('color', new THREE.BufferAttribute(arr, 3));
          }
          return gg;
        });
        geom = mergeGeometries(parts);
        parts.forEach((p) => p.dispose());
        mergedCache.set(key, geom);
      }
      const m = new THREE.Mesh(geom, kind === 'body' ? M.body : M.glow);
      g.add(m);
    }
    for (const it of items) it.mesh.removeFromParent();
    for (const f of items.folded) f.removeFromParent();
  }
}

function buildHumanoid(def) {
  const M = makeMats(def);
  const { armor, dark, glow, trim } = M;
  const heavy = def.heavy;
  const root = new THREE.Group();
  const rig = new THREE.Group();
  rig.scale.setScalar(def.scale);
  root.add(rig);
  const R = { M, rig, legs: [], arms: [] };

  const hips = new THREE.Group();
  hips.name = 'hips';
  hips.position.y = 0.9;
  rig.add(hips);
  R.hips = hips; R.hipBase = 0.9;
  mesh(BOX(0.42, 0.2, 0.28), dark, hips, 0, 0, 0);
  mesh(BOX(0.46, 0.07, 0.32), armor, hips, 0, 0.1, 0);
  mesh(BOX(0.16, 0.2, 0.05), armor, hips, 0, -0.06, 0.16, 0.1);  // groin plate

  // --- legs (digitigrade) ---
  for (const s of [-1, 1]) {
    const hip = new THREE.Group();
    hip.name = 'hip' + s;
    hip.position.set(s * 0.2, -0.04, 0);
    hips.add(hip);
    mesh(SPH(0.095), dark, hip);
    mesh(CAP(0.075, 0.28), armor, hip, 0, -0.2, 0.07, -0.35);
    mesh(BOX(0.05, 0.22, 0.04), glow, hip, s * 0.075, -0.2, 0.07, -0.35);     // glowing thigh strip
    const knee = new THREE.Group();
    knee.name = 'knee' + s;
    knee.position.set(0, -0.43, 0.15);
    hip.add(knee);
    mesh(SPH(0.085), dark, knee);
    mesh(CONE(0.05, 0.14, 6), trim, knee, 0, 0.0, 0.1, Math.PI / 2);          // knee spike
    mesh(CAP(0.06, 0.23), armor, knee, 0, -0.16, -0.075, 0.44);
    const ankle = new THREE.Group();
    ankle.name = 'ankle' + s;
    ankle.position.set(0, -0.32, -0.15);
    knee.add(ankle);
    mesh(SPH(0.06), dark, ankle);
    mesh(BOX(0.15, 0.06, 0.26), armor, ankle, 0, -0.03, 0.1);
    for (let i = -1; i <= 1; i++) mesh(CONE(0.025, 0.14, 5), trim, ankle, i * 0.05, -0.03, 0.27, Math.PI / 2);
    mesh(CONE(0.03, 0.12, 5), trim, ankle, 0, 0.0, -0.1, -Math.PI / 2);        // heel spur
    R.legs.push({ hip, knee, ankle, s });
  }

  // --- torso ---
  const torso = new THREE.Group();
  torso.name = 'torso';
  torso.position.y = 0.15;
  hips.add(torso);
  R.torso = torso;
  mesh(CYL(0.17, 0.2, 0.22, 10), dark, torso, 0, 0.08, 0);
  for (let i = 0; i < 3; i++) mesh(TOR(0.19, 0.022, 14), trim, torso, 0, 0.0 + i * 0.07, 0, Math.PI / 2);
  mesh(BOX(0.56, 0.46, 0.34), armor, torso, 0, 0.36, 0);
  mesh(BOX(0.46, 0.3, 0.08), armor, torso, 0, 0.38, 0.19, 0.12);
  mesh(BOX(0.05, 0.28, 0.02), glow, torso, -0.14, 0.38, 0.235, 0.12);
  mesh(BOX(0.05, 0.28, 0.02), glow, torso, 0.14, 0.38, 0.235, 0.12);
  mesh(BOX(0.58, 0.07, 0.36), trim, torso, 0, 0.6, 0);
  // core in a cage
  R.core = mesh(SPH(0.07), glow, torso, 0, 0.3, 0.22);
  R.core.userData.keep = true;
  mesh(TOR(0.1, 0.015, 16), dark, torso, 0, 0.3, 0.22);
  mesh(TOR(0.1, 0.015, 16), dark, torso, 0, 0.3, 0.22, 0, Math.PI / 2);
  // ribs on the sides
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) mesh(BOX(0.03, 0.05, 0.28), dark, torso, s * 0.285, 0.22 + i * 0.1, 0);
  // back pack with exhaust vents + dorsal spikes
  mesh(BOX(0.36, 0.38, 0.16), dark, torso, 0, 0.38, -0.25);
  for (const s of [-1, 1]) {
    mesh(CYL(0.06, 0.07, 0.14, 10), glow, torso, s * 0.1, 0.34, -0.36, Math.PI / 2);
    mesh(TOR(0.07, 0.015, 12), trim, torso, s * 0.1, 0.34, -0.33);
  }
  for (let i = 0; i < 4; i++) mesh(CONE(0.04 - i * 0.004, 0.22 - i * 0.025, 6), armor, torso, 0, 0.58 - i * 0.1, -0.34, -2.2 + i * 0.1);

  // --- shoulders + arms ---
  for (const s of [-1, 1]) {
    const sh = new THREE.Group();
    sh.name = 'sh' + s;
    sh.position.set(s * 0.4, 0.53, 0);
    torso.add(sh);
    mesh(SPH(heavy ? 0.22 : 0.17), armor, sh, 0, 0.03, 0, 0, 0, 0, 1, 0.78, 1.05);
    mesh(CONE(0.045, heavy ? 0.34 : 0.22, 6), trim, sh, s * 0.1, 0.18, 0, 0, 0, -s * 0.5);
    mesh(CONE(0.04, heavy ? 0.28 : 0.18, 6), trim, sh, s * 0.05, 0.16, -0.08, -0.5, 0, -s * 0.3);
    if (heavy) { mesh(BOX(0.18, 0.26, 0.46), armor, sh, s * 0.12, 0.04, 0, 0, 0, -s * 0.2); mesh(BOX(0.03, 0.2, 0.3), glow, sh, s * 0.22, 0.04, 0); }
    mesh(CAP(0.062, 0.24), armor, sh, 0, -0.19, 0);
    mesh(BOX(0.03, 0.2, 0.05), glow, sh, s * 0.062, -0.19, 0);
    const elbow = new THREE.Group();
    elbow.name = 'elbow' + s;
    elbow.position.set(0, -0.37, 0);
    sh.add(elbow);
    mesh(SPH(0.075), dark, elbow);
    mesh(CONE(0.045, 0.16, 6), trim, elbow, 0, 0, -0.1, -Math.PI / 2);     // elbow blade
    mesh(CAP(0.055, 0.22), armor, elbow, 0, -0.17, 0.04, -0.18);
    // hand: claws (or a big fist for the heavy)
    const hand = new THREE.Group();
    hand.name = 'hand' + s;
    hand.userData.fold = true;
    hand.position.set(0, -0.36, 0.08);
    elbow.add(hand);
    if (heavy) {
      mesh(SPH(0.15), armor, hand, 0, -0.03, 0.02, 0, 0, 0, 1, 1, 1.1);
      for (let i = -1; i <= 1; i++) mesh(CONE(0.035, 0.12, 6), trim, hand, i * 0.07, -0.02, 0.16, Math.PI / 2);
      mesh(SPH(0.06), glow, hand, 0, 0.05, 0.1);
    } else {
      mesh(BOX(0.09, 0.1, 0.12), dark, hand, 0, 0, 0);
      for (let i = -1; i <= 1; i++) {
        mesh(CONE(0.026, 0.4, 6), trim, hand, i * 0.04, -0.01, 0.26, Math.PI / 2, 0, i * 0.12);
        mesh(CONE(0.012, 0.22, 5), glow, hand, i * 0.04, -0.01, 0.33, Math.PI / 2, 0, i * 0.12);
      }
    }
    R.arms.push({ sh, elbow, hand, s });
  }

  // --- head ---
  const neck = mesh(CYL(0.07, 0.09, 0.14, 8), dark, torso, 0, 0.67, 0);
  const head = new THREE.Group();
  head.name = 'head';
  head.position.set(0, 0.78, 0.03);
  torso.add(head);
  R.head = head;
  mesh(SPH(0.17, 16, 12), armor, head, 0, 0.02, 0, 0, 0, 0, 1, 0.9, 1.18);
  mesh(BOX(0.28, 0.07, 0.12), glow, head, 0, 0.03, 0.15, -0.06);             // visor
  mesh(BOX(0.34, 0.025, 0.18), trim, head, 0, 0.09, 0.1, -0.12);              // brow
  mesh(BOX(0.16, 0.06, 0.14), dark, head, 0, -0.11, 0.1);                     // jaw
  for (let i = -2; i <= 2; i++) mesh(CONE(0.012, 0.045, 4), trim, head, i * 0.028, -0.15, 0.16, Math.PI);
  mesh(SPH(0.03), glow, head, -0.15, 0.0, 0.03); mesh(SPH(0.03), glow, head, 0.15, 0.0, 0.03);
  for (const s of [-1, 1]) {
    mesh(CONE(heavy ? 0.05 : 0.035, heavy ? 0.38 : 0.28, 6), armor, head, s * 0.1, 0.15, -0.04, -1.0, 0, -s * 0.35);
  }
  mesh(CYL(0.006, 0.006, 0.3, 4), dark, head, -0.1, 0.25, -0.12, -0.3, 0, 0.1);
  mesh(SPH(0.018), glow, head, -0.113, 0.4, -0.15);

  // blob shadow
  R.shadow = blob();
  R.shadow.position.y = 0.025;
  R.shadow.scale.setScalar(1.7 * def.scale);
  root.add(R.shadow);

  // hit spheres (local, before scale)
  R.hit = [
    { x: 0, y: 1.78, z: 0.1, r: 0.27, head: true },
    { x: 0, y: 1.32, z: 0.0, r: 0.5, head: false },
    { x: 0, y: 0.68, z: 0.0, r: 0.46, head: false },
  ];
  R.center = 1.1;
  mergeStatic(root, def.heavy ? 'juggernaut' : 'stalker', M, def);
  return { root, R };
}

function buildDrone(def) {
  const M = makeMats(def);
  const { armor, dark, glow, trim } = M;
  const root = new THREE.Group();
  const rig = new THREE.Group();
  root.add(rig);
  const R = { M, rig, rotors: [] };

  const body = new THREE.Group();
  body.name = 'body';
  rig.add(body);
  R.body = body;
  mesh(SPH(0.44, 20, 14), armor, body, 0, 0, 0, 0, 0, 0, 1.2, 0.8, 1.2);
  mesh(SPH(0.3, 14, 8), trim, body, 0, 0.2, -0.05, 0, 0, 0, 1, 0.5, 1);
  mesh(TOR(0.52, 0.035, 36), glow, body, 0, 0.0, 0, Math.PI / 2);
  // front eye assembly
  mesh(TOR(0.2, 0.055, 20), dark, body, 0, 0.0, 0.5);
  R.eye = mesh(SPH(0.17), glow, body, 0, 0, 0.5, 0, 0, 0, 1, 1, 0.65);
  R.eye.userData.keep = true;
  R.pupil = mesh(SPH(0.07), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), body, 0, 0, 0.58, 0, 0, 0, 1, 1, 0.5);
  // side armour + cannons
  for (const s of [-1, 1]) {
    mesh(BOX(0.1, 0.34, 0.62), armor, body, s * 0.52, 0.0, 0.0, 0, s * 0.18, 0);
    mesh(BOX(0.025, 0.2, 0.4), glow, body, s * 0.585, 0.0, 0.0, 0, s * 0.18, 0);
    mesh(CYL(0.05, 0.06, 0.5, 10), dark, body, s * 0.5, -0.12, 0.5, Math.PI / 2);
    mesh(CYL(0.065, 0.065, 0.06, 10), trim, body, s * 0.5, -0.12, 0.74, Math.PI / 2);
    mesh(SPH(0.04), glow, body, s * 0.5, -0.12, 0.77);
  }
  // equator gyro ring (spins)
  R.gyro = new THREE.Group();
  R.gyro.name = 'gyro';
  body.add(R.gyro);
  mesh(TOR(0.66, 0.03, 36), dark, R.gyro, 0, 0, 0, 0, 0, 0);
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; mesh(SPH(0.04), glow, R.gyro, Math.cos(a) * 0.66, Math.sin(a) * 0.66, 0); }
  // four rotor pods (static parts live directly on the body so they merge into it)
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * TAU + TAU / 8;
    const px = Math.cos(a) * 0.7, pz = Math.sin(a) * 0.7;
    mesh(BOX(0.5, 0.045, 0.07), dark, body, Math.cos(a) * 0.4, 0.05, Math.sin(a) * 0.4, 0, -a, 0);
    mesh(CYL(0.07, 0.09, 0.14, 8), armor, body, px, 0.08, pz);
    mesh(TOR(0.27, 0.018, 24), glow, body, px, 0.15, pz, Math.PI / 2);
    const blades = new THREE.Group();
    blades.name = 'blades' + i;
    blades.position.set(px, 0.14, pz);
    body.add(blades);
    mesh(BOX(0.5, 0.012, 0.055), dark, blades);
    mesh(BOX(0.055, 0.012, 0.5), dark, blades);
    R.rotors.push(blades);
  }
  // underside thruster + antenna
  mesh(CONE(0.16, 0.22, 10), dark, body, 0, -0.42, 0, Math.PI);
  R.thrust = new THREE.Sprite(_thrustMat || (blob(), _thrustMat));
  R.thrust.scale.set(0.9, 0.9, 1);
  R.thrust.position.y = -0.62;
  body.add(R.thrust);
  mesh(CYL(0.008, 0.008, 0.4, 4), dark, body, -0.25, 0.5, -0.2, 0.2, 0, 0.2);
  mesh(SPH(0.02), glow, body, -0.28, 0.7, -0.24);

  R.shadow = blob();
  R.shadow.position.y = 0.025;
  R.shadow.scale.setScalar(1.6);
  root.add(R.shadow);
  R.hit = [{ x: 0, y: 0, z: 0, r: 0.72, head: false }];
  R.center = 0;
  mergeStatic(root, 'hunter', M, def);
  return { root, R };
}

// ---------- the Enemy ----------
export class Enemy {
  constructor(typeKey, x, z, level, gate) {
    const def = (this.def = TYPES[typeKey]);
    this.type = typeKey;
    this.kind = def.kind;
    const built = def.kind === 'ranged' ? buildDrone(def) : buildHumanoid(def);
    this.root = built.root;
    this.R = built.R;
    this.M = built.R.M;
    this.hp = this.maxHp = Math.round(def.hp * (1 + 0.09 * (level - 1)));
    this.speed = def.speed * Math.min(1.35, 1 + 0.025 * (level - 1)) * rand(0.92, 1.08);
    this.damage = def.damage * (1 + 0.04 * (level - 1));
    this.radius = def.radius;
    this.x = x; this.z = z;
    this.y = def.kind === 'ranged' ? 2.4 : 0;
    this.hover = 2.1 + rand(0, 0.7);
    this.yaw = 0;
    this.state = 'spawn';
    this.t = 0;
    this.phase = rand(0, TAU);
    this.cool = rand(0.2, 1.0);
    this.attackT = 0;
    this.flashT = 0;
    this.flinch = 0;
    this.kx = 0; this.kz = 0;
    this.avoidT = 0; this.avoidSide = 1;
    this.strafe = Math.random() < 0.5 ? 1 : -1; this.strafeT = rand(1, 3);
    this.charging = false;
    this.gate = gate;
    this.baseGlow = new THREE.Color(def.glow);
    this.hs = this.R.hit.map((h) => ({ x: 0, y: 0, z: 0, r: h.r, head: h.head }));
    this.dead = false;
    this.deathT = 0;
    this.lastStep = 0;
    this.root.position.set(x, 0, z);
    this.root.rotation.y = 0;
    this.R.rig.scale.setScalar(0.001);
  }

  get alive() { return this.state !== 'dying' && this.state !== 'dead'; }

  // refresh world-space hit spheres
  getHitSpheres() {
    const s = this.def.scale;
    const cos = Math.cos(this.yaw), sin = Math.sin(this.yaw);
    for (let i = 0; i < this.hs.length; i++) {
      const h = this.R.hit[i], o = this.hs[i];
      const lz = h.z * s, lx = h.x * s;
      o.x = this.x + lx * cos + lz * sin;
      o.z = this.z - lx * sin + lz * cos;
      o.y = (this.kind === 'ranged' ? this.y : 0) + h.y * s;
      o.r = h.r * s * (this.state === 'spawn' ? 0.6 : 1) * 1.08;
      o.head = h.head;
    }
    return this.hs;
  }

  // chest height used for aiming / effects
  get cy() { return this.kind === 'ranged' ? this.y : this.R.center * this.def.scale; }

  damageBy(amount, head, dirX, dirZ) {
    this.hp -= amount;
    this.flashT = 0.09;
    this.flinch = Math.min(1, this.flinch + (this.def.heavy ? 0.15 : 0.5));
    if (this.kind !== 'ranged') { const k = this.def.heavy ? 0.4 : 1.4; this.kx += dirX * k; this.kz += dirZ * k; }
    if (this.hp <= 0 && this.alive) return true;
    return false;
  }

  die() {
    this.state = 'dying';
    this.deathT = 0;
    this.R.shadow.visible = false;
    this.deathSide = Math.random() < 0.5 ? -1 : 1;
  }

  // ---- per-frame ----
  update(dt, ctx) {
    this.t += dt;
    const def = this.def, R = this.R;
    const px = ctx.player.x, pz = ctx.player.z;

    // hit flash
    if (this.flashT > 0) this.flashT -= dt;
    const f = Math.max(0, this.flashT / 0.09);
    // hit flash: blend the base emissive towards white
    this.M.body.emissive.set(0x1a1d28).lerp(_white, f * 0.9);
    this.M.body.emissiveIntensity = 0.6 + f * 0.9;
    this.M.glow.color.copy(this.baseGlow).lerp(_white, f * 0.85);
    this.flinch = Math.max(0, this.flinch - dt * 4);

    if (this.state === 'dying') { this._updateDeath(dt); return; }

    // knockback
    if (this.kx || this.kz) {
      this.x += this.kx * dt; this.z += this.kz * dt;
      const d = Math.exp(-9 * dt); this.kx *= d; this.kz *= d;
      if (Math.abs(this.kx) + Math.abs(this.kz) < 0.02) { this.kx = 0; this.kz = 0; }
    }

    const dx = px - this.x, dz = pz - this.z;
    const dist = Math.hypot(dx, dz) || 0.001;
    const want = Math.atan2(dx, dz);

    if (this.state === 'spawn') {
      const k = clamp(this.t / 0.75, 0, 1);
      const s = def.scale * Math.max(0.001, easeOutBack(k));
      R.rig.scale.setScalar(s);
      this.yaw = want;
      if (k >= 1) { this.state = 'chase'; R.rig.scale.setScalar(def.scale); }
      if (this.kind === 'melee') this._animateRun(dt, 0.4);
      else this._animateDrone(dt, 0, ctx);
      this._apply();
      return;
    }

    // turn towards the player
    const turn = (this.kind === 'ranged' ? 7 : (def.heavy ? 4 : 8)) * dt;
    this.yaw += clamp(angleDiff(this.yaw, want), -turn, turn);

    if (this.kind === 'melee') this._updateMelee(dt, ctx, dx, dz, dist, want);
    else this._updateRanged(dt, ctx, dx, dz, dist, want);

    // separate from other enemies
    for (const o of ctx.enemies) {
      if (o === this || !o.alive) continue;
      if (o.kind !== this.kind && (o.kind === 'ranged' || this.kind === 'ranged')) continue;
      const ox = this.x - o.x, oz = this.z - o.z;
      const min = this.radius + o.radius;
      const d2 = ox * ox + oz * oz;
      if (d2 < min * min && d2 > 1e-6) {
        const d = Math.sqrt(d2), push = (min - d) * 0.5;
        this.x += ox / d * push; this.z += oz / d * push;
      }
    }
    if (this.kind === 'melee') {
      const p = { x: this.x, z: this.z };
      if (ctx.world.collide(p, this.radius)) {
        if (this.avoidT <= 0) { this.avoidT = 0.5; this.avoidSide = Math.random() < 0.5 ? -1 : 1; }
      }
      this.x = p.x; this.z = p.z;
      // never stand inside the player
      const pd = Math.hypot(px - this.x, pz - this.z);
      const minP = this.radius + 0.45;
      if (pd < minP && pd > 1e-4) { this.x = px - (px - this.x) / pd * minP; this.z = pz - (pz - this.z) / pd * minP; }
    } else {
      const d = Math.hypot(this.x, this.z), max = ctx.world.R - 3;
      if (d > max) { this.x *= max / d; this.z *= max / d; }
    }
    if (this.avoidT > 0) this.avoidT -= dt;
    this._apply();
  }

  _updateMelee(dt, ctx, dx, dz, dist, want) {
    const def = this.def;
    this.cool -= dt;
    if (this.state === 'chase') {
      let heading = want;
      if (this.avoidT > 0) heading += this.avoidSide * 1.0;
      const spd = this.speed * (dist < def.range + 3 ? 0.9 : 1);
      if (dist > def.range * 0.8) {
        this.x += Math.sin(heading) * spd * dt;
        this.z += Math.cos(heading) * spd * dt;
        this._animateRun(dt, spd / 4.7);
      } else {
        this._animateRun(dt, 0.0);
      }
      if (dist < def.range + 0.4 && this.cool <= 0) {
        this.state = 'attack'; this.attackT = 0; this.struck = false;
        ctx.sfx.swing(ctx.pan(this.x, this.z), ctx.vol(dist));
      }
    } else if (this.state === 'attack') {
      this.attackT += dt;
      const w = def.windup;
      if (!this.struck && this.attackT >= w) {
        this.struck = true;
        if (dist < def.range + 0.9) ctx.damagePlayer(this.damage, this.x, this.z);
        if (def.heavy) { ctx.fx.ring(this.x + Math.sin(this.yaw) * 1.8, 0.06, this.z + Math.cos(this.yaw) * 1.8, 0xff2d8a, 4.5, 0.45); ctx.shake(dist < 9 ? 0.25 : 0.08); }
      }
      if (this.attackT >= w + 0.45) { this.state = 'chase'; this.cool = def.cooldown * rand(0.85, 1.15); }
      this._animateAttack(dt);
    }
  }

  _updateRanged(dt, ctx, dx, dz, dist, want) {
    const def = this.def;
    this.cool -= dt;
    this.strafeT -= dt;
    if (this.strafeT <= 0) { this.strafe = -this.strafe; this.strafeT = rand(1.5, 3.5); }
    let mx = 0, mz = 0;
    const nx = dx / dist, nz = dz / dist;
    if (dist > 15) { mx += nx; mz += nz; }
    else if (dist < 8) { mx -= nx * 0.9; mz -= nz * 0.9; }
    mx += -nz * this.strafe * 0.7; mz += nx * this.strafe * 0.7;
    const l = Math.hypot(mx, mz) || 1;
    const spd = this.speed * (this.charging ? 0.35 : 1);
    this.x += mx / l * spd * dt; this.z += mz / l * spd * dt;
    this.vx = damp(this.vx || 0, mx / l * spd, 6, dt);
    this.vz = damp(this.vz || 0, mz / l * spd, 6, dt);

    const targetY = this.hover + Math.sin(this.t * 2 + this.phase) * 0.18;
    this.y = damp(this.y, targetY, 3, dt);

    if (!this.charging && this.cool <= 0 && dist < 26) {
      this.charging = true; this.chargeT = 0;
      ctx.sfx.charge(ctx.pan(this.x, this.z), ctx.vol(dist));
    }
    if (this.charging) {
      this.chargeT += dt;
      if (this.chargeT >= def.windup) {
        this.charging = false;
        this.cool = def.cooldown * rand(0.8, 1.3);
        const ox = this.x + Math.sin(this.yaw) * 0.8, oy = this.y - 0.1, oz = this.z + Math.cos(this.yaw) * 0.8;
        const ty = 1.3, ex = rand(-0.5, 0.5), ez = rand(-0.5, 0.5);
        let ddx = ctx.player.x + ex - ox, ddy = ty - oy + rand(-0.3, 0.3), ddz = ctx.player.z + ez - oz;
        const dl = Math.hypot(ddx, ddy, ddz);
        ctx.spawnBolt(ox, oy, oz, ddx / dl, ddy / dl, ddz / dl, this.damage);
        ctx.sfx.zap(ctx.pan(this.x, this.z), ctx.vol(dist));
      }
    }
    this._animateDrone(dt, Math.hypot(this.vx, this.vz) / this.speed, ctx);
  }

  // ---- animation ----
  _animateRun(dt, speed01) {
    const R = this.R, def = this.def;
    this.phase += dt * (3 + speed01 * 9.5) * (def.heavy ? 0.75 : 1);
    const p = this.phase, sw = Math.sin(p), cw = Math.cos(p);
    const amp = 0.35 + 0.5 * Math.min(1, speed01);
    for (const L of R.legs) {
      const ph = L.s > 0 ? 0 : Math.PI;
      const a = Math.sin(p + ph), c = Math.cos(p + ph);
      L.hip.rotation.x = a * amp;
      L.knee.rotation.x = 0.25 + Math.max(0, c) * 0.95 * Math.min(1, speed01 + 0.2);
      L.ankle.rotation.x = -L.knee.rotation.x * 0.55 - a * 0.2;
    }
    const lean = 0.2 + speed01 * 0.12 + this.flinch * -0.35;
    R.torso.rotation.set(lean, sw * 0.16 * speed01, 0);
    R.head.rotation.set(-lean * 0.8 + this.flinch * 0.3, -sw * 0.14 * speed01, 0);
    R.hips.position.y = R.hipBase + Math.abs(cw) * 0.06 * speed01 - 0.02;
    R.hips.rotation.y = -sw * 0.1 * speed01;
    for (const A of R.arms) {
      const ph = A.s > 0 ? Math.PI : 0;
      const a = Math.sin(p + ph);
      A.sh.rotation.set(-0.6 + a * 0.55 * Math.min(1, speed01 + 0.2), 0, A.s * (0.25 + (1 - speed01) * 0.1));
      A.elbow.rotation.x = -1.0 - Math.max(0, a) * 0.4;
    }
    R.core.scale.setScalar(1 + Math.sin(this.t * 7) * 0.15);
  }

  _animateAttack(dt) {
    const R = this.R, def = this.def;
    const w = def.windup, t = this.attackT;
    let raise, slam;
    if (t < w) { raise = smooth(t / w); slam = 0; } else { raise = 1 - smooth((t - w) / 0.12); slam = smooth((t - w) / 0.1) * (1 - smooth((t - w - 0.15) / 0.3)); }
    for (const A of R.arms) {
      A.sh.rotation.set(-0.6 - raise * 2.3 + slam * 3.0, 0, A.s * 0.2);
      A.elbow.rotation.x = -1.0 + raise * 0.6 - slam * 0.3;
    }
    R.torso.rotation.set(0.2 - raise * 0.5 + slam * 0.9, 0, 0);
    R.head.rotation.set(-0.1 + raise * 0.4 - slam * 0.5, 0, 0);
    for (const L of R.legs) { L.hip.rotation.x = L.s > 0 ? -0.35 : 0.45; L.knee.rotation.x = 0.5; L.ankle.rotation.x = -0.2; }
    R.hips.position.y = R.hipBase - 0.08 * raise - 0.04 * slam;
    R.core.scale.setScalar(1 + raise * 0.6);
    const g = 0.5 + raise * 0.5;
    this.M.glow.color.copy(this.baseGlow).multiplyScalar(0.8 + g * 0.5);
  }

  _animateDrone(dt, speed01, ctx) {
    const R = this.R;
    for (let i = 0; i < R.rotors.length; i++) R.rotors[i].rotation.y += dt * (28 + i);
    R.gyro.rotation.z += dt * 2.2;
    // tilt into the direction of travel
    const cos = Math.cos(this.yaw), sin = Math.sin(this.yaw);
    const vx = this.vx || 0, vz = this.vz || 0;
    const fwd = vx * sin + vz * cos, side = vx * cos - vz * sin;
    R.body.rotation.x = damp(R.body.rotation.x, clamp(fwd * 0.05, -0.3, 0.3), 6, dt);
    R.body.rotation.z = damp(R.body.rotation.z, clamp(-side * 0.05, -0.3, 0.3), 6, dt);
    // eye pulse / charge telegraph
    let k = 1;
    if (this.charging) {
      const c = clamp(this.chargeT / this.def.windup, 0, 1);
      k = 1 + c * 1.1 + Math.sin(this.t * 40) * 0.1;
      this.M.glow.color.copy(this.baseGlow).lerp(_white, c * 0.7);
    }
    R.eye.scale.set(k, k, 0.65 * k);
    R.thrust.scale.setScalar(0.8 + Math.sin(this.t * 25 + this.phase) * 0.1);
  }

  _apply() {
    this.root.position.set(this.x, this.kind === 'ranged' ? this.y : 0, this.z);
    this.root.rotation.y = this.yaw;
    if (this.kind === 'ranged') {
      this.R.shadow.position.y = -this.y + 0.025;
      const s = 1.6 * (1 - Math.min(0.5, this.y * 0.1));
      this.R.shadow.scale.setScalar(s);
      this.R.shadow.rotation.y = -this.yaw;
    }
  }

  _updateDeath(dt) {
    this.deathT += dt;
    const t = this.deathT, R = this.R;
    if (this.kind === 'ranged') {
      // drone: spins out, falls and shatters
      this.y = Math.max(0.5, this.y - (3 + t * 14) * dt);
      R.body.rotation.z += dt * 9 * this.deathSide;
      R.body.rotation.x += dt * 3;
      this.x += (this.vx || 0) * dt * 0.6; this.z += (this.vz || 0) * dt * 0.6;
      this.yaw += dt * 6;
      if (this.y <= 0.55 || t > 1.1) { this.state = 'dead'; this.dead = true; this.exploded = true; }
      this.M.glow.color.copy(this.baseGlow).multiplyScalar(0.6 + Math.sin(t * 40) * 0.3);
      this._apply();
      return;
    }
    const fall = smooth(t / 0.5);
    this.root.rotation.x = -Math.PI / 2 * fall * 0.95;
    this.root.rotation.z = 0.25 * this.deathSide * fall;
    this.root.position.y = fall * 0.12 - Math.max(0, t - 0.9) * 0.9;
    this.M.glow.color.copy(this.baseGlow).multiplyScalar(Math.max(0, 1 - t * 1.4));
    R.hips.position.y = R.hipBase;
    for (const A of R.arms) { A.sh.rotation.x = lerp(A.sh.rotation.x, -2.0, 0.2); A.elbow.rotation.x = lerp(A.elbow.rotation.x, -0.2, 0.2); }
    for (const L of R.legs) { L.hip.rotation.x = lerp(L.hip.rotation.x, 0.3 * L.s, 0.2); L.knee.rotation.x = lerp(L.knee.rotation.x, 0.6, 0.2); }
    if (t > 1.7) { this.state = 'dead'; this.dead = true; }
  }

  dispose() {
    this.root.removeFromParent();
    this.M.body.dispose(); this.M.glow.dispose();
  }
}

const _white = new THREE.Color(1, 1, 1);

// ---------- manager ----------
export class Enemies {
  constructor(scene) {
    this.scene = scene;
    this.list = [];
  }

  spawn(typeKey, gate, level) {
    const jitter = rand(-1.2, 1.2);
    const gx = gate.x + Math.cos(gate.angle + Math.PI / 2) * jitter, gz = gate.z + Math.sin(gate.angle + Math.PI / 2) * jitter;
    const e = new Enemy(typeKey, gx, gz, level, gate);
    this.scene.add(e.root);
    this.list.push(e);
    return e;
  }

  get aliveCount() { let n = 0; for (const e of this.list) if (e.alive) n++; return n; }

  update(dt, ctx) {
    ctx.enemies = this.list;
    for (const e of this.list) e.update(dt, ctx);
    for (let i = this.list.length - 1; i >= 0; i--) {
      const e = this.list[i];
      if (e.dead) {
        if (e.exploded) ctx.onDroneCrash && ctx.onDroneCrash(e);
        e.dispose();
        this.list.splice(i, 1);
      }
    }
  }

  // nearest enemy hit by the ray, or null. Returns {enemy, dist, head}
  rayCast(o, d, maxDist) {
    let best = null;
    for (const e of this.list) {
      if (!e.alive) continue;
      // cheap reject
      const hs = e.getHitSpheres();
      for (const s of hs) {
        const t = raySphere(o.x, o.y, o.z, d.x, d.y, d.z, s.x, s.y, s.z, s.r);
        if (t >= 0 && t < maxDist && (!best || t < best.dist)) best = { enemy: e, dist: t, head: s.head };
      }
    }
    return best;
  }

  clear() {
    for (const e of this.list) e.dispose();
    this.list.length = 0;
  }
}
