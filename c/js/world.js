// The arena: procedural textures, props, lighting, sky, colliders and ray queries.
import * as THREE from 'three';
import { rand, clamp, TAU } from './util.js';

const ARENA_R = 35;

// ---------- canvas texture helpers ----------------------------------------
function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

function canvasTex(c, { repeat, srgb = true, aniso = 4 } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  t.anisotropy = aniso;
  return t;
}

function speckle(ctx, w, h, count, alpha) {
  for (let i = 0; i < count; i++) {
    const v = Math.random() < 0.5 ? 0 : 255;
    ctx.fillStyle = `rgba(${v},${v},${v},${Math.random() * alpha})`;
    ctx.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
}

function floorTexture() {
  const [c, g] = makeCanvas(512, 512);
  g.fillStyle = '#242a35'; g.fillRect(0, 0, 512, 512);
  // 2x2 big plates with bevels
  for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) {
    const px = x * 256, py = y * 256;
    const grd = g.createLinearGradient(px, py, px + 256, py + 256);
    grd.addColorStop(0, '#2d3441'); grd.addColorStop(1, '#222732');
    g.fillStyle = grd; g.fillRect(px + 3, py + 3, 250, 250);
    g.strokeStyle = 'rgba(0,0,0,0.65)'; g.lineWidth = 3; g.strokeRect(px + 1.5, py + 1.5, 253, 253);
    g.strokeStyle = 'rgba(160,190,230,0.14)'; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(px + 5, py + 252); g.lineTo(px + 5, py + 5); g.lineTo(px + 252, py + 5); g.stroke();
    // rivets
    g.fillStyle = 'rgba(10,12,16,0.8)';
    for (const [rx, ry] of [[16, 16], [240, 16], [16, 240], [240, 240]]) {
      g.beginPath(); g.arc(px + rx, py + ry, 4, 0, TAU); g.fill();
      g.fillStyle = 'rgba(150,175,210,0.25)'; g.beginPath(); g.arc(px + rx - 1, py + ry - 1, 1.6, 0, TAU); g.fill();
      g.fillStyle = 'rgba(10,12,16,0.8)';
    }
    // inner grille slots on some plates
    if ((x + y) % 2 === 0) {
      g.fillStyle = 'rgba(8,10,14,0.55)';
      for (let i = 0; i < 6; i++) g.fillRect(px + 70, py + 80 + i * 16, 116, 6);
    }
  }
  speckle(g, 512, 512, 2600, 0.12);
  return canvasTex(c, { repeat: [28, 28], aniso: 8 });
}

function floorBumpTexture() {
  const [c, g] = makeCanvas(256, 256);
  g.fillStyle = '#808080'; g.fillRect(0, 0, 256, 256);
  g.strokeStyle = '#202020'; g.lineWidth = 4; g.strokeRect(0, 0, 256, 256);
  g.strokeStyle = '#d0d0d0'; g.lineWidth = 2; g.strokeRect(5, 5, 246, 246);
  speckle(g, 256, 256, 1500, 0.35);
  return canvasTex(c, { repeat: [56, 56], srgb: false, aniso: 4 });
}

function wallTexture() {
  const [c, g] = makeCanvas(512, 512);
  g.fillStyle = '#2a303c'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 4; i++) {
    const x = i * 128;
    const grd = g.createLinearGradient(x, 0, x + 128, 0);
    grd.addColorStop(0, '#343b49'); grd.addColorStop(0.5, '#2c3240'); grd.addColorStop(1, '#262b37');
    g.fillStyle = grd; g.fillRect(x + 2, 0, 124, 512);
    g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(x, 0, 3, 512);
    g.fillStyle = 'rgba(180,200,235,0.1)'; g.fillRect(x + 3, 0, 1, 512);
  }
  for (let y = 0; y < 512; y += 128) {
    g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(0, y, 512, 4);
    g.fillStyle = 'rgba(180,200,235,0.1)'; g.fillRect(0, y + 4, 512, 1);
  }
  // vent slats
  g.fillStyle = 'rgba(6,8,12,0.65)';
  for (let k = 0; k < 4; k++) for (let i = 0; i < 5; i++) g.fillRect(k * 128 + 30, 24 + i * 9 + (k % 2) * 256, 68, 4);
  speckle(g, 512, 512, 2200, 0.1);
  return canvasTex(c, { repeat: [10, 1.4], aniso: 6 });
}

function crateTexture(accent) {
  const [c, g] = makeCanvas(256, 256);
  g.fillStyle = '#3a4150'; g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#2b303c'; g.fillRect(14, 14, 228, 228);
  g.strokeStyle = 'rgba(0,0,0,0.7)'; g.lineWidth = 4; g.strokeRect(14, 14, 228, 228);
  g.strokeStyle = accent; g.lineWidth = 6;
  g.beginPath(); g.moveTo(14, 14); g.lineTo(242, 242); g.moveTo(242, 14); g.lineTo(14, 242); g.stroke();
  g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(14, 14); g.lineTo(242, 242); g.moveTo(242, 14); g.lineTo(14, 242); g.stroke();
  // edge hazard stripes
  g.save();
  g.beginPath(); g.rect(0, 0, 256, 14); g.rect(0, 242, 256, 14); g.clip();
  g.fillStyle = '#d9a514'; g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#111';
  for (let x = -20; x < 280; x += 24) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 12, 0); g.lineTo(x - 2, 256); g.lineTo(x - 14, 256); g.fill(); }
  g.restore();
  g.fillStyle = 'rgba(10,12,16,0.85)';
  for (const [x, y] of [[26, 26], [230, 26], [26, 230], [230, 230]]) { g.beginPath(); g.arc(x, y, 5, 0, TAU); g.fill(); }
  speckle(g, 256, 256, 900, 0.14);
  return canvasTex(c);
}

function hazardTexture() {
  const [c, g] = makeCanvas(256, 64);
  g.fillStyle = '#d9a514'; g.fillRect(0, 0, 256, 64);
  g.fillStyle = '#14161b';
  for (let x = -64; x < 300; x += 40) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 20, 0); g.lineTo(x - 12, 64); g.lineTo(x - 32, 64); g.fill(); }
  speckle(g, 256, 64, 400, 0.2);
  return canvasTex(c, { repeat: [1, 1] });
}

function emblemTexture() {
  const S = 1024;
  const [c, g] = makeCanvas(S, S);
  g.translate(S / 2, S / 2);
  g.clearRect(-S / 2, -S / 2, S, S);
  const ring = (r, w, col, a = 1) => { g.strokeStyle = col; g.globalAlpha = a; g.lineWidth = w; g.beginPath(); g.arc(0, 0, r, 0, TAU); g.stroke(); g.globalAlpha = 1; };
  const disc = g.createRadialGradient(0, 0, 0, 0, 0, 500);
  disc.addColorStop(0, 'rgba(10,14,22,0.85)'); disc.addColorStop(0.9, 'rgba(14,20,32,0.7)'); disc.addColorStop(1, 'rgba(14,20,32,0)');
  g.fillStyle = disc; g.beginPath(); g.arc(0, 0, 500, 0, TAU); g.fill();
  g.shadowColor = '#18d4ff'; g.shadowBlur = 18;
  ring(470, 6, '#18d4ff', 0.9);
  ring(440, 2, '#18d4ff', 0.6);
  ring(300, 4, '#18d4ff', 0.7);
  ring(150, 6, '#ff3d8a', 0.85);
  // tick marks
  g.strokeStyle = '#18d4ff'; g.lineWidth = 4; g.globalAlpha = 0.8;
  for (let i = 0; i < 72; i++) {
    const a = i / 72 * TAU, r0 = 445, r1 = i % 6 === 0 ? 410 : 428;
    g.beginPath(); g.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); g.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); g.stroke();
  }
  g.globalAlpha = 1;
  // chevrons pointing at the centre, at 8 gates
  g.fillStyle = '#ff3d8a'; g.shadowColor = '#ff3d8a';
  for (let i = 0; i < 8; i++) {
    g.save(); g.rotate(i / 8 * TAU + TAU / 16);
    g.translate(0, -360);
    g.beginPath(); g.moveTo(0, 26); g.lineTo(24, -8); g.lineTo(0, 0); g.lineTo(-24, -8); g.closePath(); g.fill();
    g.restore();
  }
  // hex core
  g.strokeStyle = '#18d4ff'; g.shadowColor = '#18d4ff'; g.lineWidth = 3; g.globalAlpha = 0.8;
  for (const r of [70, 100]) {
    g.beginPath();
    for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    g.closePath(); g.stroke();
  }
  g.globalAlpha = 1;
  const t = canvasTex(c, { aniso: 8 });
  return t;
}

function skyTexture() {
  const [c, g] = makeCanvas(1024, 512);
  const grd = g.createLinearGradient(0, 0, 0, 512);
  grd.addColorStop(0, '#04060f'); grd.addColorStop(0.45, '#0d1530'); grd.addColorStop(0.62, '#2a2150'); grd.addColorStop(0.72, '#5a2a5e'); grd.addColorStop(0.78, '#1a1430'); grd.addColorStop(1, '#080a14');
  g.fillStyle = grd; g.fillRect(0, 0, 1024, 512);
  // nebula blotches
  for (let i = 0; i < 14; i++) {
    const x = Math.random() * 1024, y = 40 + Math.random() * 220, r = 60 + Math.random() * 160;
    const n = g.createRadialGradient(x, y, 0, x, y, r);
    const hue = Math.random() < 0.5 ? '90,60,200' : '40,140,220';
    n.addColorStop(0, `rgba(${hue},${0.10 + Math.random() * 0.1})`); n.addColorStop(1, `rgba(${hue},0)`);
    g.fillStyle = n; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // stars
  for (let i = 0; i < 700; i++) {
    const y = Math.random() * 300;
    const a = 0.2 + Math.random() * 0.8;
    g.fillStyle = `rgba(255,255,255,${a})`;
    const s = Math.random() < 0.06 ? 2 : 1;
    g.fillRect(Math.random() * 1024, y, s, s);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function skylineTexture() {
  const [c, g] = makeCanvas(2048, 256);
  g.clearRect(0, 0, 2048, 256);
  let x = 0;
  while (x < 2048) {
    const w = 30 + Math.random() * 70, h = 50 + Math.random() * 150 + (Math.random() < 0.12 ? 60 : 0);
    g.fillStyle = `rgb(${8 + Math.random() * 8},${10 + Math.random() * 8},${20 + Math.random() * 12})`;
    g.fillRect(x, 256 - h, w, h);
    // windows
    for (let wy = 256 - h + 8; wy < 252; wy += 9) for (let wx = x + 5; wx < x + w - 6; wx += 8) {
      if (Math.random() < 0.18) {
        g.fillStyle = Math.random() < 0.7 ? 'rgba(80,200,255,0.75)' : (Math.random() < 0.5 ? 'rgba(255,120,200,0.7)' : 'rgba(255,200,110,0.7)');
        g.fillRect(wx, wy, 3, 4);
      }
    }
    if (Math.random() < 0.35) { g.fillStyle = '#ff2a4a'; g.fillRect(x + w / 2 - 1, 256 - h - 12, 2, 12); }
    x += w + Math.random() * 6;
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

export function glowTexture(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)') {
  const [c, g] = makeCanvas(128, 128);
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, inner); grd.addColorStop(0.35, inner.replace(/[\d.]+\)$/, '0.45)')); grd.addColorStop(1, outer);
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  return canvasTex(c);
}

function gateTexture() {
  const [c, g] = makeCanvas(128, 256);
  const grd = g.createLinearGradient(0, 0, 0, 256);
  grd.addColorStop(0, 'rgba(255,60,140,0.0)'); grd.addColorStop(0.5, 'rgba(255,60,140,0.35)'); grd.addColorStop(1, 'rgba(255,60,140,0.8)');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 256);
  g.globalCompositeOperation = 'destination-in';
  const side = g.createLinearGradient(0, 0, 128, 0);
  side.addColorStop(0, 'rgba(0,0,0,0)'); side.addColorStop(0.2, 'rgba(0,0,0,1)'); side.addColorStop(0.8, 'rgba(0,0,0,1)'); side.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = side; g.fillRect(0, 0, 128, 256);
  return canvasTex(c);
}

// ---------- World ---------------------------------------------------------
export class World {
  constructor(scene, renderer) {
    this.scene = scene;
    this.R = ARENA_R;
    this.colliders = [];   // {t:'c',x,z,r,h} | {t:'b',x,z,hx,hz,h}
    this.rayTargets = [];  // meshes that stop bullets
    this.gates = [];       // spawn gate descriptors
    this.animated = [];
    this._ray = new THREE.Raycaster();
    this._v = new THREE.Vector3();
    this._n = new THREE.Vector3();
    this.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

    this._environment(renderer);
    this._lighting();
    this._sky();
    this._floor();
    this._walls();
    this._gates();
    this._props();
  }

  _environment(renderer) {
    // Soft studio-like reflections so metals read as metal.
    import('three/addons/RoomEnvironment.js').then(({ RoomEnvironment }) => {
      const pm = new THREE.PMREMGenerator(renderer);
      const env = pm.fromScene(new RoomEnvironment(), 0.04).texture;
      this.scene.environment = env;
      this.scene.environmentIntensity = 0.35;
      this.envMap = env;
      pm.dispose();
      this.onEnvironment && this.onEnvironment(env);
    });
  }

  _lighting() {
    const s = this.scene;
    s.background = new THREE.Color(0x070a14);
    s.fog = new THREE.FogExp2(0x151a33, 0.0125);
    s.add(new THREE.HemisphereLight(0x6f8cff, 0x2a1f3a, 1.05));
    const moon = new THREE.DirectionalLight(0xaecbff, 1.9);
    moon.position.set(-30, 50, 20);
    s.add(moon);
    const rim = new THREE.DirectionalLight(0xff5fa8, 0.7);
    rim.position.set(35, 18, -25);
    s.add(rim);

    // coloured lights that make props pop
    this.lights = [];
    const mk = (color, x, y, z, i, d) => {
      const l = new THREE.PointLight(color, i, d, 1.6);
      l.position.set(x, y, z);
      s.add(l);
      this.lights.push({ l, base: i, ph: Math.random() * 10 });
    };
    mk(0x18d4ff, 0, 4.5, 0, 90, 28);
    mk(0xff3d8a, 20, 5, 10, 55, 24);
    mk(0xff3d8a, -20, 5, -10, 55, 24);
    mk(0xffa23a, -8, 4, 22, 40, 20);
  }

  _sky() {
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(400, 32, 16),
      new THREE.MeshBasicMaterial({ map: skyTexture(), side: THREE.BackSide, fog: false, depthWrite: false })
    );
    sky.renderOrder = -10;
    this.scene.add(sky);
    this.sky = sky;

    const skyline = new THREE.Mesh(
      new THREE.CylinderGeometry(150, 150, 70, 48, 1, true),
      new THREE.MeshBasicMaterial({ map: skylineTexture(), side: THREE.BackSide, transparent: true, fog: false, depthWrite: false })
    );
    skyline.position.y = 22;
    skyline.renderOrder = -9;
    this.scene.add(skyline);

    // distant planet / moon
    const moonMat = new THREE.SpriteMaterial({ map: glowTexture('rgba(210,225,255,1)', 'rgba(120,140,255,0)'), fog: false, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.9 });
    const moon = new THREE.Sprite(moonMat);
    moon.scale.set(140, 140, 1);
    moon.position.set(-170, 120, -230);
    moon.renderOrder = -8;
    this.scene.add(moon);
  }

  _floor() {
    const s = this.scene;
    const map = floorTexture();
    map.anisotropy = this.anisotropy;
    const bump = floorBumpTexture();
    const mat = new THREE.MeshStandardMaterial({ map, bumpMap: bump, bumpScale: 1.2, roughness: 0.72, metalness: 0.55, color: 0xb8c4dd });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(ARENA_R + 6, 72), mat);
    floor.rotation.x = -Math.PI / 2;
    s.add(floor);

    // glowing emblem decal
    const em = new THREE.Mesh(
      new THREE.CircleGeometry(ARENA_R * 0.98, 72),
      new THREE.MeshBasicMaterial({ map: emblemTexture(), transparent: true, depthWrite: false, blending: THREE.NormalBlending, fog: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
    );
    em.rotation.x = -Math.PI / 2;
    em.position.y = 0.012;
    s.add(em);
    this.emblem = em;

    // slowly pulsing inner glow ring
    const pulse = new THREE.Mesh(
      new THREE.RingGeometry(4.4, 4.6, 64),
      new THREE.MeshBasicMaterial({ color: 0x18d4ff, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    pulse.rotation.x = -Math.PI / 2;
    pulse.position.y = 0.02;
    s.add(pulse);
    this.pulseRing = pulse;
  }

  _walls() {
    const s = this.scene;
    const tex = wallTexture();
    tex.anisotropy = this.anisotropy;
    const wallMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, metalness: 0.6, side: THREE.BackSide, color: 0xc0cae0 });
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(ARENA_R, ARENA_R, 11, 64, 1, true), wallMat);
    wall.position.y = 5.5;
    s.add(wall);
    this.rayTargets.push(wall);

    // heavy ribs between gates (instanced -> one draw call)
    const ribGeo = new THREE.BoxGeometry(1.1, 11, 0.9);
    const ribMat = new THREE.MeshStandardMaterial({ color: 0x1b1f29, roughness: 0.5, metalness: 0.8 });
    const count = 32;
    const ribs = new THREE.InstancedMesh(ribGeo, ribMat, count);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3(), e = new THREE.Euler();
    for (let i = 0; i < count; i++) {
      const a = i / count * TAU + TAU / 64;
      p.set(Math.cos(a) * (ARENA_R - 0.45), 5.5, Math.sin(a) * (ARENA_R - 0.45));
      e.set(0, -a + Math.PI / 2, 0);
      q.setFromEuler(e);
      m.compose(p, q, sc);
      ribs.setMatrixAt(i, m);
    }
    s.add(ribs);

    // neon light bands
    const bandMat = (c) => new THREE.MeshBasicMaterial({ color: c, side: THREE.BackSide, blending: THREE.AdditiveBlending, transparent: true, opacity: 0.85, depthWrite: false });
    const band1 = new THREE.Mesh(new THREE.CylinderGeometry(ARENA_R - 0.05, ARENA_R - 0.05, 0.25, 64, 1, true), bandMat(0x18d4ff));
    band1.position.y = 9.6;
    const band2 = new THREE.Mesh(new THREE.CylinderGeometry(ARENA_R - 0.05, ARENA_R - 0.05, 0.12, 64, 1, true), bandMat(0xff3d8a));
    band2.position.y = 0.5;
    s.add(band1, band2);

    // rim cap on top
    const cap = new THREE.Mesh(new THREE.TorusGeometry(ARENA_R + 0.2, 0.45, 8, 64), new THREE.MeshStandardMaterial({ color: 0x151922, metalness: 0.9, roughness: 0.4 }));
    cap.rotation.x = Math.PI / 2;
    cap.position.y = 11;
    s.add(cap);
  }

  _gates() {
    const s = this.scene;
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x222733, metalness: 0.85, roughness: 0.4 });
    const glowMat = new THREE.MeshBasicMaterial({ color: 0xff3d8a });
    const portalTex = gateTexture();
    const n = 8;
    for (let i = 0; i < n; i++) {
      const a = i / n * TAU + TAU / 16;
      const g = new THREE.Group();
      const r = ARENA_R - 0.9;
      g.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
      g.lookAt(0, 0, 0);
      const post = (x) => {
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.9, 7, 1.3), frameMat);
        p.position.set(x, 3.5, 0);
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.12, 6.4, 0.12), glowMat);
        strip.position.set(x * 0.72, 3.5, 0.62);
        g.add(p, strip);
      };
      post(-2.4); post(2.4);
      const beam = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.9, 1.3), frameMat);
      beam.position.y = 7.2;
      const beamGlow = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.1, 0.12), glowMat);
      beamGlow.position.set(0, 6.7, 0.62);
      g.add(beam, beamGlow);

      const portal = new THREE.Mesh(
        new THREE.PlaneGeometry(4.0, 6.6),
        new THREE.MeshBasicMaterial({ map: portalTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
      );
      portal.position.set(0, 3.3, 0.1);
      g.add(portal);

      // floor glow in front of the gate
      const fg = new THREE.Mesh(
        new THREE.PlaneGeometry(5, 5),
        new THREE.MeshBasicMaterial({ map: glowTexture('rgba(255,70,150,0.9)', 'rgba(255,70,150,0)'), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      fg.rotation.x = -Math.PI / 2;
      fg.position.set(0, 0.03, 2.4);
      g.add(fg);

      s.add(g);
      this.animated.push({ portal, fg, ph: Math.random() * 10 });
      this.gates.push({
        x: Math.cos(a) * (ARENA_R - 3.2), z: Math.sin(a) * (ARENA_R - 3.2), angle: a, portal, fg,
        flash: 0,
      });
      // posts block movement
      for (const sx of [-2.4, 2.4]) {
        const px = g.position.x + Math.cos(a + Math.PI / 2) * sx * -1;
        const pz = g.position.z + Math.sin(a + Math.PI / 2) * sx * -1;
        this.addCollider({ t: 'c', x: px, z: pz, r: 0.7, h: 7 });
      }
    }
  }

  addCollider(c) { this.colliders.push(c); }

  _blob(x, z, w, d, op = 0.55) {
    if (!this._blobTex) {
      const [c, g] = makeCanvas(64, 64);
      const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      grd.addColorStop(0, 'rgba(0,0,0,0.9)'); grd.addColorStop(0.6, 'rgba(0,0,0,0.45)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
      this._blobTex = canvasTex(c);
    }
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshBasicMaterial({ map: this._blobTex, transparent: true, opacity: op, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })
    );
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.02, z);
    this.scene.add(m);
  }

  _props() {
    const s = this.scene;
    const metal = new THREE.MeshStandardMaterial({ color: 0x252b38, metalness: 0.85, roughness: 0.4 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x14171e, metalness: 0.7, roughness: 0.5 });

    // --- pillars ---
    const pillarGeo = new THREE.CylinderGeometry(1.15, 1.3, 8, 20);
    const bandGeo = new THREE.CylinderGeometry(1.2, 1.2, 0.22, 20);
    const capGeo = new THREE.CylinderGeometry(1.5, 1.2, 0.7, 20);
    const pillarCols = [0x18d4ff, 0xff3d8a];
    const nP = 8;
    for (let i = 0; i < nP; i++) {
      const a = i / nP * TAU;
      const rr = i % 2 ? 22 : 13;
      const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      const col = pillarCols[i % 2];
      const p = new THREE.Mesh(pillarGeo, metal);
      p.position.set(x, 4, z);
      s.add(p);
      this.rayTargets.push(p);
      const glow = new THREE.MeshBasicMaterial({ color: col });
      for (const y of [1.2, 3.2, 5.8]) {
        const b = new THREE.Mesh(bandGeo, glow);
        b.position.set(x, y, z);
        s.add(b);
      }
      const cap = new THREE.Mesh(capGeo, dark);
      cap.position.set(x, 8.2, z);
      s.add(cap);
      const halo = new THREE.Mesh(
        new THREE.PlaneGeometry(6, 6),
        new THREE.MeshBasicMaterial({ map: glowTexture(i % 2 ? 'rgba(255,61,138,0.8)' : 'rgba(24,212,255,0.8)', 'rgba(0,0,0,0)'), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      halo.rotation.x = -Math.PI / 2; halo.position.set(x, 0.035, z);
      s.add(halo);
      this._blob(x, z, 4.4, 4.4);
      this.addCollider({ t: 'c', x, z, r: 1.3, h: 8 });
    }

    // --- crates ---
    const crateMats = [crateTexture('#18d4ff'), crateTexture('#ff3d8a'), crateTexture('#ffb02e')].map(
      (t) => new THREE.MeshStandardMaterial({ map: t, metalness: 0.55, roughness: 0.55, color: 0xd0d6e6 })
    );
    const crateSpots = [
      [-9, -8, 2.2, 1.6], [-6.4, -9.6, 1.6, 1.2], [9.5, 6, 2.4, 1.8], [11.5, 8.4, 1.5, 1.1],
      [-3, 16, 2.0, 1.5], [16, -9, 2.2, 1.6], [-17, 6, 2.4, 1.7], [4, -17, 2.0, 1.5],
    ];
    crateSpots.forEach(([x, z, size, h], i) => {
      const mat = crateMats[i % 3];
      const c = new THREE.Mesh(new THREE.BoxGeometry(size, h, size), mat);
      c.position.set(x, h / 2, z);
      s.add(c);
      this.rayTargets.push(c);
      this._blob(x, z, size * 1.9, size * 1.9, 0.5);
      this.addCollider({ t: 'b', x, z, hx: size / 2, hz: size / 2, h });
      if (i % 2 === 0) { // stacked smaller crate
        const sm = size * 0.62;
        const c2 = new THREE.Mesh(new THREE.BoxGeometry(sm, sm * 0.8, sm), mat);
        c2.position.set(x + 0.1, h + sm * 0.4, z - 0.05);
        c2.rotation.y = 0.35;
        s.add(c2);
        this.rayTargets.push(c2);
      }
    });

    // --- low barriers (hazard striped) ---
    const hz = hazardTexture();
    const barrierMat = new THREE.MeshStandardMaterial({ color: 0x3a414f, metalness: 0.6, roughness: 0.5 });
    const stripeMat = new THREE.MeshStandardMaterial({ map: hz, metalness: 0.3, roughness: 0.7 });
    const barriers = [[0, 9.5, 5, 0.7, 0], [0, -9.5, 5, 0.7, 0], [9.5, -1, 0.7, 5, 1], [-10.5, 0.5, 0.7, 5, 1], [-22, -16, 4.6, 0.7, 0], [24, 8, 0.7, 4.6, 1]];
    for (const [x, z, w, d] of barriers) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(w, 1.25, d), barrierMat);
      body.position.y = 0.625;
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(w + 0.02, 0.3, d + 0.02), stripeMat);
      stripe.position.y = 1.05;
      g.add(body, stripe);
      g.position.set(x, 0, z);
      s.add(g);
      this.rayTargets.push(body, stripe);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(w > d ? 0.5 : d * 0 + 0.3, 0.12, w > d ? 0.3 : 0.5), new THREE.MeshBasicMaterial({ color: 0xff3d3d }));
      lamp.position.set(0, 1.32, 0);
      g.add(lamp);
      this._blob(x, z, w * 1.5 + 1.5, d * 1.5 + 1.5, 0.45);
      this.addCollider({ t: 'b', x, z, hx: w / 2, hz: d / 2, h: 1.3 });
    }

    // --- fuel tanks ---
    const tankMat = new THREE.MeshStandardMaterial({ color: 0x5a2c32, metalness: 0.7, roughness: 0.4 });
    const ringMat = new THREE.MeshStandardMaterial({ color: 0x1c1f27, metalness: 0.8, roughness: 0.4 });
    for (const [x, z] of [[-26, 4], [26, -4], [3, 26]]) {
      const t = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.7, 3.6, 24), tankMat);
      t.position.set(x, 1.8, z);
      const top = new THREE.Mesh(new THREE.SphereGeometry(1.7, 24, 10, 0, TAU, 0, Math.PI / 2), tankMat);
      top.position.set(x, 3.6, z);
      s.add(t, top);
      this.rayTargets.push(t, top);
      for (const y of [0.6, 1.8, 3.0]) {
        const rg = new THREE.Mesh(new THREE.TorusGeometry(1.72, 0.07, 6, 24), ringMat);
        rg.rotation.x = Math.PI / 2; rg.position.set(x, y, z);
        s.add(rg);
      }
      this._blob(x, z, 5.4, 5.4);
      this.addCollider({ t: 'c', x, z, r: 1.7, h: 4.5 });
    }
  }

  update(dt, t) {
    for (const L of this.lights) L.l.intensity = L.base * (1 + Math.sin(t * 2 + L.ph) * 0.06);
    this.pulseRing.scale.setScalar(1 + (Math.sin(t * 1.6) * 0.5 + 0.5) * 3.2);
    this.pulseRing.material.opacity = 0.65 * (1 - (Math.sin(t * 1.6) * 0.5 + 0.5));
    for (const a of this.animated) {
      const f = 0.82 + Math.sin(t * 6 + a.ph) * 0.1 + Math.sin(t * 13 + a.ph * 2) * 0.06;
      a.portal.material.opacity = f;
      a.portal.scale.y = 1 + Math.sin(t * 3 + a.ph) * 0.03;
    }
    for (const g of this.gates) {
      if (g.flash > 0) g.flash = Math.max(0, g.flash - dt * 1.6);
      g.fg.material.opacity = 1 + g.flash * 2;
      g.fg.scale.setScalar(1 + g.flash * 0.6);
    }
  }

  // Resolve a circle (x,z,r) against the arena bounds and every prop. Mutates `p`.
  collide(p, r) {
    let hit = false;
    const d = Math.hypot(p.x, p.z);
    const maxR = ARENA_R - r - 1.1;
    if (d > maxR) { p.x *= maxR / d; p.z *= maxR / d; hit = true; }
    for (const c of this.colliders) {
      if (c.t === 'c') {
        let dx = p.x - c.x, dz = p.z - c.z;
        const dist = Math.hypot(dx, dz), min = c.r + r;
        if (dist < min) {
          if (dist < 1e-4) { dx = 1; dz = 0; } else { dx /= dist; dz /= dist; }
          p.x = c.x + dx * min; p.z = c.z + dz * min; hit = true;
        }
      } else {
        const nx = clamp(p.x, c.x - c.hx, c.x + c.hx), nz = clamp(p.z, c.z - c.hz, c.z + c.hz);
        let dx = p.x - nx, dz = p.z - nz;
        const d2 = dx * dx + dz * dz;
        if (d2 < r * r) {
          hit = true;
          if (d2 > 1e-8) { const dist = Math.sqrt(d2); p.x = nx + dx / dist * r; p.z = nz + dz / dist * r; }
          else { // centre inside box: push along the shallowest axis
            const px = c.hx - Math.abs(p.x - c.x), pz = c.hz - Math.abs(p.z - c.z);
            if (px < pz) p.x = c.x + Math.sign(p.x - c.x || 1) * (c.hx + r);
            else p.z = c.z + Math.sign(p.z - c.z || 1) * (c.hz + r);
          }
        }
      }
    }
    return hit;
  }

  // Is the point (x,y,z) inside a solid prop / outside the arena?
  pointBlocked(x, y, z) {
    if (y < 0) return true;
    if (x * x + z * z > (ARENA_R - 0.6) * (ARENA_R - 0.6)) return true;
    for (const c of this.colliders) {
      if (y > c.h) continue;
      if (c.t === 'c') { const dx = x - c.x, dz = z - c.z; if (dx * dx + dz * dz < c.r * c.r) return true; }
      else if (Math.abs(x - c.x) < c.hx && Math.abs(z - c.z) < c.hz) return true;
    }
    return false;
  }

  // Cast a ray against the world. Returns {dist, point, normal} or null.
  rayHit(origin, dir, maxDist) {
    let best = null;
    if (dir.y < -1e-4) {
      const t = -origin.y / dir.y;
      if (t > 0 && t < maxDist) best = { dist: t, normal: this._n.set(0, 1, 0).clone() };
    }
    this._ray.set(origin, dir);
    this._ray.near = 0; this._ray.far = best ? best.dist : maxDist;
    const hits = this._ray.intersectObjects(this.rayTargets, false);
    if (hits.length) {
      const h = hits[0];
      const n = h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld) : new THREE.Vector3(0, 1, 0);
      if (n.dot(dir) > 0) n.negate(); // the wall is back-faced; flip towards the shooter
      best = { dist: h.distance, normal: n };
    }
    if (!best) return null;
    best.point = new THREE.Vector3().copy(dir).multiplyScalar(best.dist).add(origin);
    return best;
  }

  randomGate() { return this.gates[Math.floor(Math.random() * this.gates.length)]; }
}
