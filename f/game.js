import * as THREE from './three.module.js';

/* =============================================================
   WAVE FPS — a small browser FPS. Three.js is vendored locally.
   ============================================================= */

const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const FOG_COLOR = 0x152233;
scene.fog = new THREE.Fog(FOG_COLOR, 34, 120);

const camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.05, 300);
camera.rotation.order = 'YXZ';
camera.position.set(0, 1.7, 0);

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});
addEventListener('contextmenu', e => e.preventDefault());

/* ---------------- lights & sky ---------------- */
scene.add(new THREE.HemisphereLight(0x9cc2ee, 0x202a38, 1.05));
const sun = new THREE.DirectionalLight(0xd6e9ff, 1.7);
sun.position.set(28, 42, 18);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -55; sun.shadow.camera.right = 55;
sun.shadow.camera.top = 55; sun.shadow.camera.bottom = -55;
sun.shadow.camera.far = 130;
scene.add(sun);

function makeSkyTexture() {
  const c = document.createElement('canvas'); c.width = 16; c.height = 256;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#04060c');
  grad.addColorStop(0.35, '#0b1626');
  grad.addColorStop(0.62, '#1c3049');
  grad.addColorStop(0.78, '#39556f');
  grad.addColorStop(0.84, '#5a4a44');
  grad.addColorStop(0.9, '#20242c');
  grad.addColorStop(1.0, '#0a0d12');
  g.fillStyle = grad; g.fillRect(0, 0, 16, 256);
  return new THREE.CanvasTexture(c);
}
const sky = new THREE.Mesh(
  new THREE.SphereGeometry(160, 24, 20),
  new THREE.MeshBasicMaterial({ map: makeSkyTexture(), side: THREE.BackSide, fog: false })
);
scene.add(sky);

// starfield (real points, no stretched texture artifacts)
{
  const N = 420, pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const a = Math.random() * Math.PI * 2;
    const el = Math.random() * Math.PI * 0.42 + 0.06; // upper sky only
    const r = 145;
    pos[i * 3] = Math.cos(a) * Math.cos(el) * r;
    pos[i * 3 + 1] = Math.sin(el) * r;
    pos[i * 3 + 2] = Math.sin(a) * Math.cos(el) * r;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const starColors = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const b = 0.45 + Math.random() * 0.55;
    starColors[i * 3] = b; starColors[i * 3 + 1] = b; starColors[i * 3 + 2] = Math.min(1, b + 0.12);
  }
  g.setAttribute('color', new THREE.BufferAttribute(starColors, 3));
  const stars = new THREE.Points(g, new THREE.PointsMaterial({ size: 1.7, sizeAttenuation: false, vertexColors: true, fog: false, transparent: true, opacity: 0.9 }));
  scene.add(stars);
}

/* ---------------- ground & props ---------------- */
function makeGroundTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#12161d'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 900; i++) {
    g.fillStyle = `rgba(${140 + Math.random() * 60},${150 + Math.random() * 60},${170 + Math.random() * 60},${Math.random() * 0.06})`;
    g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  g.strokeStyle = 'rgba(63,216,255,0.10)'; g.lineWidth = 2;
  g.strokeRect(1, 1, 254, 254);
  g.strokeStyle = 'rgba(63,216,255,0.05)';
  g.beginPath(); g.moveTo(128, 0); g.lineTo(128, 256); g.moveTo(0, 128); g.lineTo(256, 128); g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;  t.repeat.set(60, 60);
  return t;
}
const groundMat = new THREE.MeshStandardMaterial({ map: makeGroundTexture(), roughness: 0.92, metalness: 0.12 });
const ground = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), groundMat);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const solidMeshes = [ground];
const propMat = new THREE.MeshStandardMaterial({ color: 0x1b222c, roughness: 0.7, metalness: 0.35 });
const propGlowMat = new THREE.MeshStandardMaterial({ color: 0x16222e, roughness: 0.6, metalness: 0.4, emissive: 0x15466a, emissiveIntensity: 0.6 });

function rng(seed) { // deterministic scatter
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
}
const rand = rng(42);
for (let i = 0; i < 12; i++) { // crates near the player or far out — keep the enemy lane clear
  const a = rand() * Math.PI * 2;
  const d = (rand() < 0.4 ? 4 + rand() * 6 : 26 + rand() * 8);
  const w = 1 + rand() * 1.4, h = 0.8 + rand() * 1.8;
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), rand() < 0.3 ? propGlowMat : propMat);
  m.position.set(Math.cos(a) * d, h / 2, Math.sin(a) * d);
  m.rotation.y = rand() * Math.PI;
  m.castShadow = true; m.receiveShadow = true;
  scene.add(m); solidMeshes.push(m);
}
const windowMat = new THREE.MeshStandardMaterial({ color: 0x0a0d10, emissive: 0x3f8fbf, emissiveIntensity: 0.75, roughness: 0.4 });
for (let i = 0; i < 26; i++) { // distant monolith skyline with lit window strips
  const a = rand() * Math.PI * 2, d = 70 + rand() * 55;
  const w = 6 + rand() * 14, h = 8 + rand() * 26;
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, w * (0.5 + rand())), new THREE.MeshStandardMaterial({ color: 0x151c27, roughness: 0.95 }));
  m.position.set(Math.cos(a) * d, h / 2, Math.sin(a) * d);
  scene.add(m);
  // vertical lit strips on the faces turned toward the arena
  const nStrips = 2 + Math.floor(rand() * 3);
  for (let k = 0; k < nStrips; k++) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.55, h * (0.4 + rand() * 0.4), 0.3), windowMat);
    const side = rand() < 0.5 ? 1 : -1;
    const toward = Math.atan2(-m.position.z, -m.position.x); // face the arena
    strip.position.set(
      m.position.x + Math.cos(toward) * (w / 2 * (rand() < 0.5 ? 1 : 0.3)) + side * w * 0.25 * (rand() < 0.5 ? 1 : 0),
      h * (0.25 + rand() * 0.5),
      m.position.z + Math.sin(toward) * (w / 2 + 0.1)
    );
    strip.rotation.y = toward;
    scene.add(strip);
  }
}

/* ---------------- audio (tiny synth, no assets) ---------------- */
let AC = null, noiseBuf = null;
function audio() {
  if (!AC) {
    try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { /* silent */ }
    if (AC) {
      noiseBuf = AC.createBuffer(1, AC.sampleRate * 0.3, AC.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
  }
  if (AC && AC.state === 'suspended') AC.resume();
  return AC;
}
function sfx(type) {
  const ac = audio(); if (!ac) return;
  const t = ac.currentTime;
  const gain = ac.createGain(); gain.connect(ac.destination);
  if (type === 'shot') {
    const src = ac.createBufferSource(); src.buffer = noiseBuf;
    const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(2400, t); f.frequency.exponentialRampToValueAtTime(400, t + 0.12);
    src.connect(f); f.connect(gain);
    gain.gain.setValueAtTime(0.5, t); gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    src.start(t); src.stop(t + 0.15);
    const o = ac.createOscillator(); o.type = 'square'; o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.1);
    const g2 = ac.createGain(); g2.gain.setValueAtTime(0.32, t); g2.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    o.connect(g2); g2.connect(ac.destination); o.start(t); o.stop(t + 0.12);
  } else if (type === 'hit') {
    const o = ac.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(700, t); o.frequency.exponentialRampToValueAtTime(320, t + 0.08);
    gain.gain.setValueAtTime(0.22, t); gain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    o.connect(gain); o.start(t); o.stop(t + 0.1);
  } else if (type === 'kill') {
    const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(420, t); o.frequency.exponentialRampToValueAtTime(60, t + 0.35);
    gain.gain.setValueAtTime(0.3, t); gain.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
    o.connect(gain); o.start(t); o.stop(t + 0.37);
    const src = ac.createBufferSource(); src.buffer = noiseBuf;
    const g3 = ac.createGain(); g3.gain.setValueAtTime(0.2, t); g3.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    src.connect(g3); g3.connect(ac.destination); src.start(t); src.stop(t + 0.26);
  } else if (type === 'hurt') {
    const o = ac.createOscillator(); o.type = 'square'; o.frequency.setValueAtTime(160, t); o.frequency.exponentialRampToValueAtTime(55, t + 0.25);
    gain.gain.setValueAtTime(0.35, t); gain.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
    o.connect(gain); o.start(t); o.stop(t + 0.27);
  } else if (type === 'wave') {
    [440, 660].forEach((fr, i) => {
      const o = ac.createOscillator(); o.type = 'sine'; o.frequency.value = fr;
      const g2 = ac.createGain(); const s = t + i * 0.18;
      g2.gain.setValueAtTime(0, s); g2.gain.linearRampToValueAtTime(0.22, s + 0.03); g2.gain.exponentialRampToValueAtTime(0.001, s + 0.4);
      o.connect(g2); g2.connect(ac.destination); o.start(s); o.stop(s + 0.42);
    });
  } else if (type === 'empty') {
    const o = ac.createOscillator(); o.type = 'square'; o.frequency.value = 1200;
    gain.gain.setValueAtTime(0.08, t); gain.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
    o.connect(gain); o.start(t); o.stop(t + 0.05);
  } else if (type === 'reload') {
    const o = ac.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(300, t); o.frequency.linearRampToValueAtTime(900, t + 0.2);
    gain.gain.setValueAtTime(0.12, t); gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    o.connect(gain); o.start(t); o.stop(t + 0.25);
  }
}

/* ---------------- weapon model ---------------- */
const gun = new THREE.Group();
const metalMat = new THREE.MeshStandardMaterial({ color: 0x232830, metalness: 0.85, roughness: 0.35 });
const darkMetal = new THREE.MeshStandardMaterial({ color: 0x14171d, metalness: 0.75, roughness: 0.4 });
const polyMat = new THREE.MeshStandardMaterial({ color: 0x2f3640, metalness: 0.2, roughness: 0.6 });
const polyLight = new THREE.MeshStandardMaterial({ color: 0x404855, metalness: 0.25, roughness: 0.55 });
const glowMat = new THREE.MeshStandardMaterial({ color: 0x0f2733, emissive: 0x36d0ff, emissiveIntensity: 1.2, metalness: 0.4, roughness: 0.4 });
const magMat = new THREE.MeshStandardMaterial({ color: 0x1d2229, metalness: 0.6, roughness: 0.45 });

function gunPart(geo, mat, x, y, z, rx = 0, rz = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z); m.rotation.x = rx; m.rotation.z = rz;
  gun.add(m); return m;
}
// layered receiver (two-tone body with side panels)
gunPart(new THREE.BoxGeometry(0.09, 0.13, 0.5), metalMat, 0, 0, -0.18);
gunPart(new THREE.BoxGeometry(0.1, 0.07, 0.24), polyMat, 0, 0.045, -0.05);      // lower receiver
gunPart(new THREE.BoxGeometry(0.024, 0.07, 0.2), darkMetal, 0.056, 0.02, -0.12); // side panel L/R look
gunPart(new THREE.BoxGeometry(0.024, 0.07, 0.2), darkMetal, -0.056, 0.02, -0.12);
gunPart(new THREE.BoxGeometry(0.07, 0.055, 0.06), polyLight, 0.03, 0.03, 0.02);  // bolt / ejection block
// top rail with energy sight line
gunPart(new THREE.BoxGeometry(0.055, 0.035, 0.42), polyLight, 0, 0.088, -0.2);
gunPart(new THREE.BoxGeometry(0.014, 0.014, 0.32), glowMat, 0, 0.106, -0.24);
// barrel assembly
gunPart(new THREE.CylinderGeometry(0.026, 0.026, 0.5, 14), darkMetal, 0, 0.015, -0.68, Math.PI / 2);
gunPart(new THREE.BoxGeometry(0.075, 0.07, 0.3), polyMat, 0, 0.015, -0.52);        // free-float sleeve
gunPart(new THREE.BoxGeometry(0.014, 0.085, 0.24), darkMetal, 0.048, 0.02, -0.54); // cooling fins
gunPart(new THREE.BoxGeometry(0.014, 0.085, 0.24), darkMetal, -0.048, 0.02, -0.54);
gunPart(new THREE.CylinderGeometry(0.038, 0.032, 0.08, 12), metalMat, 0, 0.015, -0.93, Math.PI / 2); // muzzle brake
gunPart(new THREE.BoxGeometry(0.09, 0.02, 0.05), darkMetal, 0, 0.055, -0.93);      // brake port
// foregrip
gunPart(new THREE.BoxGeometry(0.045, 0.09, 0.11), polyMat, 0, -0.07, -0.52, -0.15);
// grip with trigger guard + trigger
gunPart(new THREE.BoxGeometry(0.058, 0.17, 0.1), polyMat, 0, -0.13, 0.03, 0.32);
gunPart(new THREE.BoxGeometry(0.05, 0.018, 0.14), polyMat, 0, -0.065, -0.04);
gunPart(new THREE.BoxGeometry(0.014, 0.05, 0.02), darkMetal, 0, -0.085, -0.03);
// magazine (animates on reload): body + base plate + witness holes strip
const mag = gunPart(new THREE.BoxGeometry(0.056, 0.23, 0.105), magMat, 0, -0.15, -0.2, -0.12);
gunPart(new THREE.BoxGeometry(0.066, 0.025, 0.115), polyLight, 0, -0.27, -0.22, -0.12);
// stock: spacer, cheek riser, butt pad, glow accent
gunPart(new THREE.BoxGeometry(0.055, 0.05, 0.16), darkMetal, 0, 0.0, 0.15);
gunPart(new THREE.BoxGeometry(0.065, 0.075, 0.22), polyMat, 0, -0.03, 0.25, -0.14);
gunPart(new THREE.BoxGeometry(0.07, 0.11, 0.035), polyLight, 0, -0.02, 0.36, -0.14);
gunPart(new THREE.BoxGeometry(0.02, 0.02, 0.18), glowMat, 0.035, -0.03, 0.25, 0, -0.14);
// scope on top rail: mount, tube, glow lenses
gunPart(new THREE.BoxGeometry(0.03, 0.035, 0.1), darkMetal, 0, 0.115, -0.14);
gunPart(new THREE.CylinderGeometry(0.03, 0.03, 0.24, 12), darkMetal, 0, 0.175, -0.24, Math.PI / 2);
const lensFront = gunPart(new THREE.CylinderGeometry(0.026, 0.026, 0.008, 12), glowMat.clone(), 0, 0.175, -0.362, Math.PI / 2);
const lensRear = gunPart(new THREE.CylinderGeometry(0.022, 0.022, 0.008, 12), glowMat.clone(), 0, 0.175, -0.118, Math.PI / 2);
// side energy cell (pulses)
const cell = gunPart(new THREE.BoxGeometry(0.022, 0.07, 0.15), glowMat.clone(), 0.058, -0.02, -0.12);

const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.015, -0.98); gun.add(muzzle);

function flashTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 2, 64, 64, 62);
  gr.addColorStop(0, 'rgba(255,255,240,1)');
  gr.addColorStop(0.25, 'rgba(255,210,110,0.9)');
  gr.addColorStop(0.55, 'rgba(255,140,40,0.45)');
  gr.addColorStop(1, 'rgba(255,120,20,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 6; i++) { // star spikes
    g.save(); g.translate(64, 64); g.rotate(i * Math.PI / 3);
    g.fillStyle = 'rgba(255,225,150,0.8)';
    g.beginPath(); g.moveTo(0, -4); g.lineTo(58, 0); g.lineTo(0, 4); g.closePath(); g.fill();
    g.restore();
  }
  return new THREE.CanvasTexture(c);
}
const flashMat = new THREE.MeshBasicMaterial({ map: flashTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
const muzzleFlash = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.6), flashMat);
muzzleFlash.position.set(0, 0.03, -1.08);
muzzleFlash.visible = false;
gun.add(muzzleFlash);
const flashLight = new THREE.PointLight(0xffc466, 0, 8);
flashLight.position.set(0, 0.06, -1.02);
gun.add(flashLight);

gun.scale.setScalar(1.12);
gun.position.set(0.25, -0.22, -0.46);
gun.rotation.y = -0.06;
camera.add(gun);
scene.add(camera);

/* ---------------- particles & tracers pools ---------------- */
const sparkGeo = new THREE.BoxGeometry(0.09, 0.09, 0.09);
const sparks = [];
for (let i = 0; i < 90; i++) {
  const m = new THREE.Mesh(sparkGeo, new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  m.visible = false; scene.add(m);
  sparks.push({ mesh: m, vel: new THREE.Vector3(), life: 0, max: 0 });
}
let sparkIdx = 0;
function burst(pos, color, n, speed, life = 0.4) {
  for (let i = 0; i < n; i++) {
    const s = sparks[sparkIdx % sparks.length]; sparkIdx++;
    s.mesh.visible = true;
    s.mesh.position.copy(pos);
    s.vel.set((Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2 + 0.4, (Math.random() - 0.5) * 2).normalize().multiplyScalar(speed * (0.5 + Math.random()));
    s.life = s.max = life * (0.6 + Math.random() * 0.7);
    s.mesh.material.color.set(color);
    s.mesh.scale.setScalar(0.6 + Math.random());
  }
}
const tracerGeo = new THREE.BufferGeometry();
tracerGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0], 3));
const tracers = [];
for (let i = 0; i < 8; i++) {
  const mat = new THREE.LineBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const l = new THREE.Line(tracerGeo.clone(), mat);
  l.frustumCulled = false; scene.add(l);
  tracers.push({ line: l, mat, life: 0 });
}
let tracerIdx = 0;
function tracer(from, to) {
  const t = tracers[tracerIdx % tracers.length]; tracerIdx++;
  const p = t.line.geometry.attributes.position;
  p.setXYZ(0, from.x, from.y, from.z);
  p.setXYZ(1, to.x, to.y, to.z);
  p.needsUpdate = true;
  t.mat.opacity = 0.9; t.life = 0.09;
}

/* ---------------- enemy model factory ---------------- */
function waveColor(n) {
  const h = ((0.02 + n * 0.13) % 1);
  return new THREE.Color().setHSL(h, 0.75, 0.5);
}
function makeEnemy(wave, brute) {
  const accent = waveColor(wave);
  const bodyM = new THREE.MeshStandardMaterial({ color: 0x454e5d, metalness: 0.55, roughness: 0.45, transparent: true, emissive: accent, emissiveIntensity: 0.22 });
  const plateM = new THREE.MeshStandardMaterial({ color: 0x5d6878, metalness: 0.7, roughness: 0.35, transparent: true, emissive: accent, emissiveIntensity: 0.16 });
  const jointM = new THREE.MeshStandardMaterial({ color: 0x232a34, metalness: 0.5, roughness: 0.6, transparent: true });
  const visorM = new THREE.MeshStandardMaterial({ color: 0x0a0d10, metalness: 0.4, roughness: 0.3, transparent: true, emissive: accent, emissiveIntensity: 1.6 });
  const coreM = new THREE.MeshStandardMaterial({ color: 0x0a0d10, metalness: 0.2, roughness: 0.3, transparent: true, emissive: accent, emissiveIntensity: 1.5 });
  const allMats = [bodyM, plateM, jointM, visorM, coreM];
  bodyM.userData.base = 0.22; plateM.userData.base = 0.16; jointM.userData.base = 0.12; visorM.userData.base = 1.6; coreM.userData.base = 1.5;

  const group = new THREE.Group();
  const body = new THREE.Group(); group.add(body);

  function part(geo, mat, x, y, z, parent = body, shadow = false) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    if (shadow) m.castShadow = true;
    parent.add(m); return m;
  }
  // pelvis + torso (front faces +Z)
  part(new THREE.BoxGeometry(0.44, 0.2, 0.32), jointM, 0, 0.98, 0, body, true);
  part(new THREE.BoxGeometry(0.58, 0.62, 0.38), bodyM, 0, 1.38, 0, body, true);
  part(new THREE.BoxGeometry(0.46, 0.4, 0.08), plateM, 0, 1.44, 0.22, body, true);
  const core = part(new THREE.SphereGeometry(0.085, 12, 10), coreM, 0, 1.44, 0.28);
  part(new THREE.BoxGeometry(0.1, 0.34, 0.03), visorM, -0.16, 1.38, 0.255, body); // chest vents (flush with plate)
  part(new THREE.BoxGeometry(0.1, 0.34, 0.03), visorM, 0.16, 1.38, 0.255, body);
  // backpack with two glowing coils
  part(new THREE.BoxGeometry(0.36, 0.38, 0.16), jointM, 0, 1.42, -0.26, body, true);
  part(new THREE.CylinderGeometry(0.05, 0.05, 0.3, 8), visorM, -0.11, 1.44, -0.32, body);
  part(new THREE.CylinderGeometry(0.05, 0.05, 0.3, 8), visorM, 0.11, 1.44, -0.32, body);
  // hip armor + thigh plates
  part(new THREE.BoxGeometry(0.5, 0.14, 0.36), plateM, 0, 1.04, 0, body, true);
  part(new THREE.BoxGeometry(0.22, 0.24, 0.06), plateM, 0.17, 0.82, 0.12, body);
  part(new THREE.BoxGeometry(0.22, 0.24, 0.06), plateM, -0.17, 0.82, 0.12, body);

  // shoulders
  part(new THREE.SphereGeometry(0.16, 12, 10), plateM, -0.4, 1.6, 0, body, true);
  part(new THREE.SphereGeometry(0.16, 12, 10), plateM, 0.4, 1.6, 0, body, true);
  // shoulder fins
  part(new THREE.BoxGeometry(0.1, 0.12, 0.24), plateM, -0.5, 1.68, 0, body, true).rotation.z = 0.35;
  part(new THREE.BoxGeometry(0.1, 0.12, 0.24), plateM, 0.5, 1.68, 0, body, true).rotation.z = -0.35;

  // head
  const head = new THREE.Group(); head.position.set(0, 1.92, 0); body.add(head);
  part(new THREE.BoxGeometry(0.3, 0.3, 0.32), bodyM, 0, 0, 0, head, true);
  part(new THREE.BoxGeometry(0.26, 0.1, 0.05), visorM, 0, 0.02, 0.18, head);
  part(new THREE.CylinderGeometry(0.015, 0.015, 0.16, 6), jointM, 0.12, 0.24, -0.05, head);
  part(new THREE.BoxGeometry(0.14, 0.12, 0.1), jointM, 0, -0.16, -0.02, head); // neck

  // arms (pivot at shoulder)
  function makeArm(side) {
    const p = new THREE.Group(); p.position.set(0.42 * side, 1.58, 0); body.add(p);
    part(new THREE.BoxGeometry(0.15, 0.44, 0.15), bodyM, 0, -0.24, 0, p, true);
    const fore = new THREE.Group(); fore.position.set(0, -0.46, 0); p.add(fore);
    part(new THREE.BoxGeometry(0.13, 0.4, 0.13), jointM, 0, -0.2, 0, fore, true);
    part(new THREE.BoxGeometry(0.15, 0.1, 0.1), plateM, 0, -0.42, 0.02, fore);
    const claw = new THREE.ConeGeometry(0.06, 0.18, 6);
    part(claw, plateM, -0.05, -0.55, 0.04, fore).rotation.x = Math.PI;
    part(claw, plateM, 0.05, -0.55, 0.04, fore).rotation.x = Math.PI;
    return { pivot: p, fore };
  }
  const armL = makeArm(-1), armR = makeArm(1);

  // legs (pivot at hip)
  function makeLeg(side) {
    const p = new THREE.Group(); p.position.set(0.17 * side, 0.95, 0); body.add(p);
    part(new THREE.BoxGeometry(0.19, 0.46, 0.19), bodyM, 0, -0.24, 0, p, true);
    const shin = new THREE.Group(); shin.position.set(0, -0.48, 0); p.add(shin);
    part(new THREE.BoxGeometry(0.16, 0.44, 0.16), jointM, 0, -0.22, 0, shin, true);
    part(new THREE.BoxGeometry(0.18, 0.1, 0.3), plateM, 0, -0.45, 0.07, shin, true);
    return { pivot: p, shin };
  }
  const legL = makeLeg(-1), legR = makeLeg(1);

  // spawn ring effect
  const ringMat = new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.55, 24), ringMat);
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.04; group.add(ring);

  const hp = (brute ? 240 : 100) + (wave - 1) * 22;
  return {
    group, body, ring, ringMat, coreM,
    mats: allMats,
    joints: { armL, armR, legL, legR, head },
    hp, maxHp: hp,
    speed: (brute ? 1.15 : 1.45 + Math.min(1.1, (wave - 1) * 0.13)) * (0.9 + Math.random() * 0.2),
    dmg: (brute ? 16 : 8) + Math.floor(wave * 1.5),
    state: 'rise', t: 0, phase: Math.random() * 6.28, cool: 1 + Math.random(),
    flash: 0, alive: true, scale: brute ? 1.35 : 0.95 + Math.random() * 0.15,
  };
}

/* ---------------- game state ---------------- */
const P = {
  yaw: 0, pitch: 0, pos: new THREE.Vector3(0, 1.7, 0),
  vel: new THREE.Vector3(), hp: 100, score: 0, kills: 0,
  ammo: 30, reloading: false, reloadT: 0, fireCd: 0,
  recoilPitch: 0, recoilKick: 0, bobPhase: 0, state: 'menu',
};
const enemies = [];
const wave = { n: 0, phase: 'idle', queue: 0, spawnT: 0, interT: 0 };
const raycaster = new THREE.Raycaster();
raycaster.far = 120;

const $ = id => document.getElementById(id);
const ui = {
  hpFill: $('hpFill'), hpText: $('hpText'), waveNum: $('waveNum'), score: $('scoreVal'),
  kills: $('killVal'), ammo: $('ammoVal'), reloadTag: $('reloadTag'),
  banner: $('banner'), bannerMain: $('bannerMain'), bannerSub: $('bannerSub'),
  toast: $('toast'), vignette: $('vignette'), hitmark: $('hitmark'), cross: $('cross'),
  start: $('startScreen'), over: $('overScreen'), finalStats: $('finalStats'),
  joyBase: $('joyBase'), joyKnob: $('joyKnob'),
};

function showBanner(main, sub) {
  ui.bannerMain.textContent = main; ui.bannerSub.textContent = sub;
  ui.banner.classList.remove('show'); void ui.banner.offsetWidth; ui.banner.classList.add('show');
}
function showToast(text) {
  ui.toast.textContent = text;
  ui.toast.classList.remove('show'); void ui.toast.offsetWidth; ui.toast.classList.add('show');
}
function flashHitmark(kill) {
  ui.hitmark.classList.toggle('kill', !!kill);
  ui.hitmark.classList.remove('show'); void ui.hitmark.offsetWidth; ui.hitmark.classList.add('show');
}
function pulseCross() {
  ui.cross.classList.remove('pulse'); void ui.cross.offsetWidth; ui.cross.classList.add('pulse');
}
function updateHUD() {
  ui.hpFill.style.width = Math.max(0, P.hp) + '%';
  ui.hpFill.classList.toggle('warn', P.hp <= 60 && P.hp > 30);
  ui.hpFill.classList.toggle('danger', P.hp <= 30);
  ui.hpText.textContent = Math.max(0, Math.ceil(P.hp));
  ui.waveNum.textContent = wave.n || 1;
  ui.score.textContent = P.score;
  ui.kills.textContent = P.kills;
  ui.ammo.textContent = P.ammo;
  ui.reloadTag.style.display = P.reloading ? 'inline' : 'none';
  ui.vignette.style.opacity = Math.max(P.hp < 35 ? 0.35 + 0.2 * Math.sin(performance.now() / 260) : 0, dmgFlash);
}

/* ---------------- waves ---------------- */
function startWave(n) {
  wave.n = n;
  wave.phase = 'intermission';
  wave.interT = n === 1 ? 2.2 : 3.4;
  wave.queue = 2 + n * 2;
  wave.spawnT = 0;
  showBanner('WAVE ' + n, 'INCOMING');
  sfx('wave');
  if (n > 1) { P.hp = Math.min(100, P.hp + 25); showToast('+25 HULL REPAIRED'); }
  updateHUD();
}
function spawnEnemy() {
  const brute = wave.n >= 4 && wave.queue === 1 && Math.random() < 0.6;
  const e = makeEnemy(wave.n, brute);
  const a = Math.random() * Math.PI * 2;
  const d = 14 + Math.random() * 9;
  e.group.position.set(P.pos.x + Math.cos(a) * d, 0, P.pos.z + Math.sin(a) * d);
  e.group.scale.setScalar(e.scale);
  e.group.position.y = -1.7;
  scene.add(e.group);
  e.group.traverse(o => { if (o.isMesh) o.userData.enemy = e; });
  enemies.push(e);
  burst(new THREE.Vector3(e.group.position.x, 0.15, e.group.position.z), e.ringMat.color, 10, 2.5, 0.5);
}

/* ---------------- shooting ---------------- */
const _muzzleW = new THREE.Vector3(), _dir = new THREE.Vector3();
function fireWeapon() {
  if (P.state !== 'play' || P.fireCd > 0 || P.reloading) return;
  if (P.ammo <= 0) { sfx('empty'); startReload(); return; }
  P.ammo--; P.fireCd = 0.16;
  sfx('shot');
  P.recoilKick = 1; P.recoilPitch += 0.014 + Math.random() * 0.008;
  muzzleFlash.visible = true; muzzleFlash.rotation.z = Math.random() * Math.PI * 2;
  muzzleFlash.scale.setScalar(0.85 + Math.random() * 0.55);
  flashLight.intensity = 4.5;

  camera.getWorldDirection(_dir);
  raycaster.set(camera.position, _dir);
  const targets = [];
  for (const e of enemies) if (e.alive) targets.push(e.group);
  const hits = raycaster.intersectObjects(targets, true);
  let point = camera.position.clone().addScaledVector(_dir, 80);

  if (hits.length) {
    const hit = hits[0];
    point = hit.point.clone();
    const e = hit.object.userData.enemy;
    if (e && e.alive) {
      const headish = hit.object.geometry && hit.object.position.y > 1.5;
      const dmg = headish ? 70 : 34;
      damageEnemy(e, dmg, point);
    }
  } else {
    const solids = raycaster.intersectObjects(solidMeshes, false);
    if (solids.length) {
      point = solids[0].point.clone();
      burst(point.clone().add(new THREE.Vector3(0, 0.05, 0)), 0x9ab8d8, 6, 3, 0.3);
    }
  }
  muzzle.getWorldPosition(_muzzleW);
  tracer(_muzzleW, point);
  pulseCross();
  if (P.ammo <= 0) startReload();
  updateHUD();
}
function startReload() {
  if (P.reloading || P.ammo === 30) return;
  P.reloading = true; P.reloadT = 1.4; sfx('reload'); updateHUD();
}
function damageEnemy(e, dmg, at) {
  e.hp -= dmg; e.flash = 0.14;
  burst(at, e.ringMat.color.getHex(), 10, 4.5, 0.35);
  sfx('hit'); flashHitmark(false);
  if (e.hp <= 0 && e.alive) {
    e.alive = false; e.state = 'dying'; e.t = 0;
    P.kills++; P.score += 100 + wave.n * 15;
    sfx('kill'); flashHitmark(true);
    burst(e.group.position.clone().setY(1.2), e.ringMat.color.getHex(), 24, 5.5, 0.6);
    updateHUD();
  }
}

/* ---------------- player damage / game over ---------------- */
let dmgFlash = 0;
function damagePlayer(dmg) {
  if (P.state !== 'play') return;
  P.hp -= dmg; dmgFlash = 0.9; sfx('hurt');
  camera.getWorldDirection(_dir);
  P.recoilPitch -= 0.03;
  if (P.hp <= 0) {
    P.hp = 0; P.state = 'over';
    ui.finalStats.innerHTML =
      `WAVES SURVIVED <b>${Math.max(0, wave.n - 1)}</b><br>SCORE <b>${P.score}</b><br>KILLS <b>${P.kills}</b>`;
    ui.over.classList.remove('hidden');
    releasePointerLock();
  }
  updateHUD();
}

/* ---------------- enemy AI & animation ---------------- */
const _to = new THREE.Vector3();
function updateEnemies(dt, time) {
  for (let i = enemies.length - 1; i >= 0; i--) {
    const e = enemies[i]; const g = e.group, J = e.joints;
    _to.set(P.pos.x - g.position.x, 0, P.pos.z - g.position.z);
    const dist = _to.length();

    if (e.state !== 'dying') g.rotation.y = Math.atan2(_to.x, _to.z);

    // material flash
    if (e.flash > 0) {
      e.flash -= dt;
      for (const m of e.mats) m.emissiveIntensity = 2.2;
      if (e.flash <= 0) restoreEmissive(e);
    }
    // core pulse
    e.coreM.emissiveIntensity = 1.3 + 0.7 * Math.sin(time * 5 + e.phase) + (e.state === 'windup' ? 2.2 * Math.abs(Math.sin(time * 14)) : 0);

    if (e.state === 'rise') {
      e.t += dt;
      const k = Math.min(1, e.t / 0.7);
      g.position.y = -1.7 + 1.7 * k;
      e.ringMat.opacity = 0.8 * (1 - k) + (k >= 1 ? 0 : 0);
      if (k >= 1) { e.ring.visible = false; e.state = 'walk'; }
    }
    else if (e.state === 'walk') {
      const sp = e.speed;
      if (dist > 1.7) {
        g.position.x += _to.x / dist * sp * dt;
        g.position.z += _to.z / dist * sp * dt;
      }
      e.phase += dt * (4.5 + sp);
      const sw = Math.sin(e.phase);
      J.legL.pivot.rotation.x = sw * 0.62;
      J.legR.pivot.rotation.x = -sw * 0.62;
      J.legL.shin.rotation.x = Math.max(0, -sw) * 0.5;
      J.legR.shin.rotation.x = Math.max(0, sw) * 0.5;
      J.armL.pivot.rotation.x = -sw * 0.45;
      J.armR.pivot.rotation.x = sw * 0.45;
      J.armL.pivot.rotation.z = 0.12; J.armR.pivot.rotation.z = -0.12;
      J.head.rotation.x = Math.sin(e.phase * 0.5) * 0.06;
      e.body.position.y = Math.abs(Math.sin(e.phase)) * 0.05;
      e.body.rotation.x = 0.06; // slight forward lean while advancing
      e.cool -= dt;
      if (dist < 2.3 && e.cool <= 0) { e.state = 'windup'; e.t = 0; }
    }
    else if (e.state === 'windup') {
      e.t += dt;
      const k = Math.min(1, e.t / 0.55);
      e.body.rotation.x = -0.3 * k;                      // rears back
      J.armL.pivot.rotation.x = -1.6 * k; J.armR.pivot.rotation.x = -1.6 * k; // arms raise
      J.legL.pivot.rotation.x = 0.15; J.legR.pivot.rotation.x = -0.15;
      if (e.t >= 0.55) { e.state = 'lunge'; e.t = 0; }
    }
    else if (e.state === 'lunge') {
      e.t += dt;
      const k = Math.min(1, e.t / 0.3);
      e.body.rotation.x = -0.3 + 0.85 * k;               // snaps forward
      J.armL.pivot.rotation.x = -1.6 + 2.4 * k; J.armR.pivot.rotation.x = -1.6 + 2.4 * k;
      g.position.x += _to.x / Math.max(dist, 0.1) * 2.2 * dt * (1 - k * 0.5);
      g.position.z += _to.z / Math.max(dist, 0.1) * 2.2 * dt * (1 - k * 0.5);
      if (e.t >= 0.14 && !e.hitDone) {
        e.hitDone = true;
        if (dist < 3.0) damagePlayer(e.dmg);
        burst(P.pos.clone().setY(1.3), e.ringMat.color.getHex(), 8, 3, 0.3);
      }
      if (e.t >= 0.3) { e.state = 'recover'; e.t = 0; }
    }
    else if (e.state === 'recover') {
      e.t += dt;
      const k = Math.min(1, e.t / 0.7);
      e.body.rotation.x = 0.55 * (1 - k);
      J.armL.pivot.rotation.x = 0.8 * (1 - k); J.armR.pivot.rotation.x = 0.8 * (1 - k);
      if (e.t >= 0.7) {
        e.state = 'walk'; e.cool = 1.25; e.hitDone = false;
        e.body.rotation.x = 0; J.armL.pivot.rotation.x = 0; J.armR.pivot.rotation.x = 0;
      }
    }
    else if (e.state === 'dying') {
      e.t += dt;
      const k = Math.min(1, e.t / 0.9);
      e.body.rotation.x = -k * 1.55;                       // topples backward
      g.position.y = -1.8 * Math.max(0, (k - 0.45)) / 0.55;
      const op = k > 0.45 ? 1 - (k - 0.45) / 0.55 : 1;
      for (const m of e.mats) { m.opacity = op; m.emissiveIntensity = 2.2 * (1 - k); }
      e.ringMat.opacity = 0;
      if (k >= 1) {
        scene.remove(g);
        g.traverse(o => { if (o.isMesh) o.geometry.dispose(); });
        for (const m of e.mats) m.dispose(); e.ringMat.dispose();
        enemies.splice(i, 1);
        continue;
      }
    }

    // simple separation so enemies don't stack
    if (e.state === 'walk' || e.state === 'rise') {
      for (let j = i - 1; j >= 0; j--) {
        const o = enemies[j];
        if (!o.alive || o.state === 'dying') continue;
        const dx = g.position.x - o.group.position.x, dz = g.position.z - o.group.position.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < 0.64 && d2 > 0.0001) {
          const d = Math.sqrt(d2), push = (0.8 - d) * 0.5 * dt * 6;
          g.position.x += dx / d * push; g.position.z += dz / d * push;
        }
      }
    }
  }
}
function restoreEmissive(e) {
  for (const m of e.mats) m.emissiveIntensity = m.userData.base ?? 0.15;
}

/* ---------------- input ---------------- */
const joy = { on: false, id: null, ox: 0, oy: 0, dx: 0, dy: 0 };
const look = { id: null, lx: 0, ly: 0, t0: 0, moved: 0 };
const keys = {};
let firing = false, locked = false;
const SENS_TOUCH = 0.0048, SENS_MOUSE = 0.0022;
const UI_SEL = '#fireBtn,#reloadBtn,#playBtn,#retryBtn';

function isUI(t) { return t.closest && t.closest(UI_SEL); }

addEventListener('touchstart', e => {
  if (P.state !== 'play') return;
  for (const t of e.changedTouches) {
    if (isUI(t.target)) continue;
    if (t.clientX < innerWidth * 0.42 && !joy.on) {
      joy.on = true; joy.id = t.identifier; joy.ox = t.clientX; joy.oy = t.clientY; joy.dx = 0; joy.dy = 0;
      ui.joyBase.style.display = 'block';
      ui.joyBase.style.left = joy.ox + 'px'; ui.joyBase.style.top = joy.oy + 'px';
      ui.joyKnob.style.transform = 'translate(-50%,-50%)';
    } else if (!look.id) {
      look.id = t.identifier; look.lx = t.clientX; look.ly = t.clientY;
      look.t0 = performance.now(); look.moved = 0;
    }
  }
}, { passive: true });

addEventListener('touchmove', e => {
  for (const t of e.changedTouches) {
    if (t.identifier === joy.id) {
      let dx = t.clientX - joy.ox, dy = t.clientY - joy.oy;
      const max = Math.min(90, innerWidth * 0.11);
      const m = Math.hypot(dx, dy);
      if (m > max) { dx = dx / m * max; dy = dy / m * max; }
      joy.dx = dx; joy.dy = dy;
      ui.joyKnob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    } else if (t.identifier === look.id) {
      const dx = t.clientX - look.lx, dy = t.clientY - look.ly;
      look.moved += Math.abs(dx) + Math.abs(dy);
      look.lx = t.clientX; look.ly = t.clientY;
      P.yaw -= dx * SENS_TOUCH;            // swipe right = look right
      P.pitch += -dy * SENS_TOUCH;         // swipe up = look up (not inverted)
      P.pitch = Math.max(-1.45, Math.min(1.45, P.pitch));
    }
  }
}, { passive: true });

function endTouch(e) {
  for (const t of e.changedTouches) {
    if (t.identifier === joy.id) {
      joy.on = false; joy.id = null; joy.dx = 0; joy.dy = 0;
      ui.joyBase.style.display = 'none';
    } else if (t.identifier === look.id) {
      // quick tap on the look area = quick-shoot
      if (look.moved < 14 && performance.now() - look.t0 < 260) fireWeapon();
      look.id = null;
    }
  }
}
addEventListener('touchend', endTouch);
addEventListener('touchcancel', endTouch);

// FIRE button: hold to auto-fire
const fireBtn = $('fireBtn');
fireBtn.addEventListener('pointerdown', e => { e.preventDefault(); firing = true; fireWeapon(); fireBtn.classList.add('down'); });
addEventListener('pointerup', () => { firing = false; fireBtn.classList.remove('down'); });
$('reloadBtn').addEventListener('pointerdown', e => { e.preventDefault(); startReload(); });

// desktop: keyboard + pointer-lock mouse
addEventListener('keydown', e => {
  keys[e.code] = true;
  if (e.code === 'KeyR') startReload();
});
addEventListener('keyup', e => keys[e.code] = false);
canvas.addEventListener('click', () => {
  if (P.state === 'play' && !locked) requestPointerLock();
});
function requestPointerLock() {
  const p = canvas.requestPointerLock || canvas.mozRequestPointerLock;
  if (p) p.call(canvas);
}
function releasePointerLock() { if (document.exitPointerLock) document.exitPointerLock(); }
document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === canvas;
});
addEventListener('mousedown', e => { if (locked && P.state === 'play' && e.button === 0) { firing = true; fireWeapon(); } });
addEventListener('mouseup', () => firing = false);
addEventListener('mousemove', e => {
  if (!locked) return;
  P.yaw -= e.movementX * SENS_MOUSE;
  P.pitch -= e.movementY * SENS_MOUSE;   // mouse up = look up
  P.pitch = Math.max(-1.45, Math.min(1.45, P.pitch));
});

/* ---------------- start / restart ---------------- */
function reset() {
  for (const e of [...enemies]) { scene.remove(e.group); }
  enemies.length = 0;
  P.hp = 100; P.score = 0; P.kills = 0; P.ammo = 30; P.reloading = false; P.fireCd = 0;
  P.pos.set(0, 1.7, 0); P.vel.set(0, 0, 0); P.yaw = 0; P.pitch = 0;
  wave.n = 0; wave.phase = 'idle';
  updateHUD();
}
$('playBtn').addEventListener('click', () => {
  audio();
  ui.start.classList.add('hidden');
  reset(); P.state = 'play';
  startWave(1);
});
$('retryBtn').addEventListener('click', () => {
  audio();
  ui.over.classList.add('hidden');
  reset(); P.state = 'play';
  startWave(1);
});

/* ---------------- main loop ---------------- */
let prev = performance.now();
let time = 0;
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min((now - prev) / 1000, 0.05); prev = now;
  time += dt;

  // ---- movement ----
  if (P.state === 'play') {
    let ix = joy.dx, iy = joy.dy;
    const max = Math.min(90, innerWidth * 0.11);
    ix /= max; iy /= max;
    if (keys['KeyW'] || keys['ArrowUp']) iy = -1;
    if (keys['KeyS'] || keys['ArrowDown']) iy = 1;
    if (keys['KeyA'] || keys['ArrowLeft']) ix = -1;
    if (keys['KeyD'] || keys['ArrowRight']) ix = 1;
    const m2 = Math.hypot(ix, iy); if (m2 > 1) { ix /= m2; iy /= m2; }

    const speed = 4.4;
    const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw);   // camera forward
    const rx = Math.cos(P.yaw), rz = -Math.sin(P.yaw);    // camera right
    const tx = (fx * -iy + rx * ix) * speed;
    const tz = (fz * -iy + rz * ix) * speed;
    P.vel.x += (tx - P.vel.x) * Math.min(1, dt * 10);
    P.vel.z += (tz - P.vel.z) * Math.min(1, dt * 10);
    P.pos.x += P.vel.x * dt; P.pos.z += P.vel.z * dt;
    const r = Math.hypot(P.pos.x, P.pos.z);
    if (r > 42) { P.pos.x *= 42 / r; P.pos.z *= 42 / r; }

    const moving = Math.hypot(P.vel.x, P.vel.z);
    P.bobPhase += dt * moving * 1.9;
    camera.position.set(P.pos.x, 1.7 + Math.sin(P.bobPhase) * 0.03 * Math.min(1, moving / 3), P.pos.z);
    P.recoilPitch *= Math.pow(0.0025, dt); // exponential decay
    camera.rotation.y = P.yaw;
    camera.rotation.x = P.pitch + P.recoilPitch;

    // weapon animation
    const swayX = Math.sin(time * 1.7) * 0.006 - P.vel.z * 0.004;
    const swayY = Math.cos(time * 2.3) * 0.006 - Math.sin(P.bobPhase) * 0.012 * Math.min(1, moving / 3);
    P.recoilKick *= Math.pow(0.0001, dt);
    const rk = P.recoilKick;
    gun.position.set(0.25 + swayX, -0.22 + swayY - rk * 0.015, -0.46 + rk * 0.06);
    gun.rotation.x = rk * 0.14 + (P.reloading ? -0.55 * Math.sin(Math.min(1, (1.4 - P.reloadT) / 1.4) * Math.PI) : 0);
    gun.rotation.y = -0.06 + swayX * 2;
    mag.position.y = -0.15 - (P.reloading ? 0.16 * Math.sin(Math.min(1, (1.4 - P.reloadT) / 1.4) * Math.PI) : 0);
    cell.material.emissiveIntensity = 1 + 0.8 * Math.sin(time * 4);

    if (P.reloading) {
      P.reloadT -= dt;
      if (P.reloadT <= 0) { P.reloading = false; P.ammo = 30; updateHUD(); }
    }
    P.fireCd -= dt;
    if (firing && P.fireCd <= 0) fireWeapon();

    if (muzzleFlash.visible) { muzzleFlash.visible = flashLight.intensity > 0.4; flashLight.intensity *= Math.pow(0.0003, dt); }

    // ---- wave logic ----
    if (wave.phase === 'intermission') {
      wave.interT -= dt;
      if (wave.interT <= 0) { wave.phase = 'spawning'; wave.spawnT = 0; }
    } else if (wave.phase === 'spawning') {
      const alive = enemies.filter(e => e.alive).length;
      if (wave.queue > 0 && alive < 12) {
        wave.spawnT -= dt;
        if (wave.spawnT <= 0) { spawnEnemy(); wave.queue--; wave.spawnT = 0.55 + Math.random() * 0.5; }
      }
      if (wave.queue === 0 && enemies.length === 0) {
        showToast('WAVE ' + wave.n + ' CLEARED');
        startWave(wave.n + 1);
      }
    }
    updateEnemies(dt, time);
  }

  // particles & tracers decay
  for (const s of sparks) {
    if (s.life <= 0) continue;
    s.life -= dt;
    if (s.life <= 0) { s.mesh.visible = false; continue; }
    s.vel.y -= 9.8 * dt;
    s.mesh.position.addScaledVector(s.vel, dt);
    if (s.mesh.position.y < 0.02) { s.mesh.position.y = 0.02; s.vel.y *= -0.3; s.vel.x *= 0.6; s.vel.z *= 0.6; }
    s.mesh.material.opacity = s.life / s.max;
  }
  for (const t of tracers) {
    if (t.life <= 0) continue;
    t.life -= dt;
    t.mat.opacity = Math.max(0, t.life / 0.09) * 0.9;
  }
  if (dmgFlash > 0) dmgFlash = Math.max(0, dmgFlash - dt * 2.2);
  if (P.state === 'play') updateHUD();

  renderer.render(scene, camera);
}
requestAnimationFrame(frame);

/* test/debug hook */
window.__wfd = {
  get state() { return { state: P.state, wave: wave.n, wavePhase: wave.phase, enemies: enemies.length, hp: P.hp, score: P.score, ammo: P.ammo, kills: P.kills, pitch: +P.pitch.toFixed(3), yaw: +P.yaw.toFixed(3), px: +P.pos.x.toFixed(2), pz: +P.pos.z.toFixed(2), fps: null }; },
  start() { $('playBtn').click(); },
  fire() { fireWeapon(); },
  damagePlayer(n) { damagePlayer(n); },
  debugEnemies() { return enemies.map(e => ({ state: e.state, alive: e.alive, hp: Math.round(e.hp), x: +e.group.position.x.toFixed(1), z: +e.group.position.z.toFixed(1), y: +e.group.position.y.toFixed(2), d: Math.round(Math.hypot(e.group.position.x - P.pos.x, e.group.position.z - P.pos.z)) })); },
  aimAtEnemy() { // test helper: face nearest enemy
    let best = null, bd = 1e9;
    for (const e of enemies) if (e.alive) {
      const d = Math.hypot(e.group.position.x - P.pos.x, e.group.position.z - P.pos.z);
      if (d < bd) { bd = d; best = e; }
    }
    if (!best) return false;
    const dx = best.group.position.x - P.pos.x, dz = best.group.position.z - P.pos.z;
    P.yaw = Math.atan2(-dx, -dz);
    P.pitch = Math.atan2(1.35 - 1.7, bd);
    return true;
  },
};
