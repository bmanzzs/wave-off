// Visual effects: GPU-friendly particle pools, tracers, decals, shockwaves.
import * as THREE from 'three';
import { rand, TAU } from './util.js';

const _c0 = new THREE.Color(), _c1 = new THREE.Color();

// ---------------------------------------------------------------------------
// One draw call for up to `max` soft round particles with per-particle size/colour.
// ---------------------------------------------------------------------------
export class Particles {
  constructor(scene, max, additive) {
    this.max = max;
    this.cursor = 0;
    this.alive = 0;
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 4);
    this.size = new Float32Array(max);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.s0 = new Float32Array(max);
    this.s1 = new Float32Array(max);
    this.c0 = new Float32Array(max * 3);
    this.c1 = new Float32Array(max * 3);
    this.grav = new Float32Array(max);
    this.drag = new Float32Array(max);

    const geo = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3); this.aPos.setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.BufferAttribute(this.col, 4); this.aCol.setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.BufferAttribute(this.size, 1); this.aSize.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.aPos);
    geo.setAttribute('color', this.aCol);
    geo.setAttribute('size', this.aSize);

    this.material = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 600 } },
      vertexShader: `
        attribute float size; attribute vec4 color; varying vec4 vColor; uniform float uScale;
        void main(){
          vColor = color;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(size * uScale / max(0.1, -mv.z), 0.0, 256.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        varying vec4 vColor;
        void main(){
          float d = length(gl_PointCoord - 0.5) * 2.0;
          if (d > 1.0) discard;
          float a = 1.0 - d; a *= a;
          gl_FragColor = vec4(vColor.rgb, vColor.a * a);
        }`,
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 5 : 4;
    scene.add(this.points);
  }

  setScale(v) { this.material.uniforms.uScale.value = v; }

  emit(x, y, z, vx, vy, vz, life, s0, s1, c0, c1, grav = 0, drag = 0) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.max;
    const p = i * 3;
    this.pos[p] = x; this.pos[p + 1] = y; this.pos[p + 2] = z;
    this.vel[p] = vx; this.vel[p + 1] = vy; this.vel[p + 2] = vz;
    this.life[i] = life; this.maxLife[i] = life;
    this.s0[i] = s0; this.s1[i] = s1;
    _c0.set(c0); _c1.set(c1 === undefined ? c0 : c1);
    this.c0[p] = _c0.r; this.c0[p + 1] = _c0.g; this.c0[p + 2] = _c0.b;
    this.c1[p] = _c1.r; this.c1[p + 1] = _c1.g; this.c1[p + 2] = _c1.b;
    this.grav[i] = grav; this.drag[i] = drag;
  }

  // burst of `n` particles flying out in a sphere / hemisphere around (nx,ny,nz)
  burst(x, y, z, n, speed, life, s0, s1, c0, c1, grav = 0, drag = 0, nx = 0, ny = 0, nz = 0, spread = 1) {
    for (let i = 0; i < n; i++) {
      let dx = rand(-1, 1), dy = rand(-1, 1), dz = rand(-1, 1);
      const l = Math.hypot(dx, dy, dz) || 1;
      dx /= l; dy /= l; dz /= l;
      if (nx || ny || nz) { dx = dx * spread + nx; dy = dy * spread + ny; dz = dz * spread + nz; }
      const sp = speed * rand(0.35, 1);
      this.emit(x, y, z, dx * sp, dy * sp, dz * sp, life * rand(0.6, 1), s0, s1, c0, c1, grav, drag);
    }
  }

  update(dt) {
    const { pos, vel, life, maxLife, s0, s1, c0, c1, col, size, grav, drag } = this;
    for (let i = 0; i < this.max; i++) {
      if (life[i] <= 0) { size[i] = 0; continue; }
      life[i] -= dt;
      const p = i * 3;
      if (life[i] <= 0) { size[i] = 0; col[i * 4 + 3] = 0; continue; }
      const k = 1 - life[i] / maxLife[i];
      const dr = Math.max(0, 1 - drag[i] * dt);
      vel[p] *= dr; vel[p + 1] = vel[p + 1] * dr - grav[i] * dt; vel[p + 2] *= dr;
      pos[p] += vel[p] * dt; pos[p + 1] += vel[p + 1] * dt; pos[p + 2] += vel[p + 2] * dt;
      if (pos[p + 1] < 0.03 && grav[i] > 0) { pos[p + 1] = 0.03; vel[p + 1] *= -0.35; vel[p] *= 0.7; vel[p + 2] *= 0.7; }
      size[i] = s0[i] + (s1[i] - s0[i]) * k;
      col[i * 4] = c0[p] + (c1[p] - c0[p]) * k;
      col[i * 4 + 1] = c0[p + 1] + (c1[p + 1] - c0[p + 1]) * k;
      col[i * 4 + 2] = c0[p + 2] + (c1[p + 2] - c0[p + 2]) * k;
      col[i * 4 + 3] = Math.min(1, (1 - k) * 1.6);
    }
    this.aPos.needsUpdate = true; this.aCol.needsUpdate = true; this.aSize.needsUpdate = true;
  }
}

// ---------------------------------------------------------------------------
export class Effects {
  constructor(scene, renderer, camera) {
    this.scene = scene;
    this.glow = new Particles(scene, 1400, true);    // sparks, flashes, energy
    this.smoke = new Particles(scene, 500, false);   // dust, debris, smoke
    this.camera = camera;

    // Tracers: stretched additive bars that fly from the muzzle to the impact.
    this.tracers = [];
    const tGeo = new THREE.CylinderGeometry(0.012, 0.012, 1, 5, 1, true);
    tGeo.rotateX(Math.PI / 2); tGeo.translate(0, 0, 0.5); // length along +z, base at origin
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(tGeo, new THREE.MeshBasicMaterial({ color: 0x9fefff, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false }));
      m.visible = false; m.frustumCulled = false; m.renderOrder = 6;
      scene.add(m);
      this.tracers.push({ m, life: 0, start: new THREE.Vector3(), dir: new THREE.Vector3(), dist: 0, t: 0, speed: 260, color: 0x9fefff });
    }

    // Bullet-hole decals
    this.decals = [];
    const dc = document.createElement('canvas'); dc.width = dc.height = 64;
    const g = dc.getContext('2d');
    const grd = g.createRadialGradient(32, 32, 2, 32, 32, 30);
    grd.addColorStop(0, 'rgba(0,0,0,0.95)'); grd.addColorStop(0.35, 'rgba(10,10,14,0.8)'); grd.addColorStop(0.6, 'rgba(255,170,60,0.35)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
    const dTex = new THREE.CanvasTexture(dc); dTex.colorSpace = THREE.SRGBColorSpace;
    const dGeo = new THREE.PlaneGeometry(0.34, 0.34);
    for (let i = 0; i < 28; i++) {
      const m = new THREE.Mesh(dGeo, new THREE.MeshBasicMaterial({ map: dTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, fog: true }));
      m.visible = false;
      scene.add(m);
      this.decals.push({ m, life: 0 });
    }
    this.decalCursor = 0;

    // Expanding rings (death shockwaves, spawn rings)
    this.rings = [];
    const rGeo = new THREE.RingGeometry(0.82, 1, 40);
    rGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 12; i++) {
      const m = new THREE.Mesh(rGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      m.visible = false;
      scene.add(m);
      this.rings.push({ m, life: 0, max: 1, size: 4 });
    }
    this.ringCursor = 0;

    // A single flash light that illuminates the arena when firing
    this.flashLight = new THREE.PointLight(0xffb55a, 0, 14, 1.6);
    scene.add(this.flashLight);
    this.flash = 0;

    this.resize(renderer);
  }

  resize(renderer) {
    const h = renderer.domElement.height;
    const s = h / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2));
    this.glow.setScale(s); this.smoke.setScale(s);
  }

  // --- tracer ---
  tracer(start, dir, dist, color = 0x9fefff) {
    let t = this.tracers.find((x) => x.life <= 0);
    if (!t) t = this.tracers[0];
    t.start.copy(start); t.dir.copy(dir); t.dist = dist; t.t = 0.0; t.life = 1;
    t.m.material.color.set(color);
    t.m.visible = true;
  }

  // --- bullet hole + sparks on world geometry ---
  worldImpact(point, normal, big = false) {
    // decal
    const d = this.decals[this.decalCursor];
    this.decalCursor = (this.decalCursor + 1) % this.decals.length;
    d.m.position.copy(point).addScaledVector(normal, 0.012);
    d.m.lookAt(point.x + normal.x, point.y + normal.y, point.z + normal.z);
    d.m.rotateZ(rand(0, TAU));
    d.m.visible = true; d.life = 9; d.m.material.opacity = 1;
    // sparks
    this.glow.burst(point.x, point.y, point.z, 7, 5, 0.35, 0.09, 0.02, 0xffe9a8, 0xff7a1a, 14, 0.6, normal.x, normal.y, normal.z, 0.9);
    this.glow.emit(point.x, point.y, point.z, 0, 0, 0, 0.09, 0.45, 0.1, 0xffe0a0, 0xff9a40);
    // dust puff
    this.smoke.burst(point.x, point.y, point.z, 3, 1.1, 0.8, 0.22, 0.55, 0x6a7080, 0x2c303a, -0.5, 1.5, normal.x, normal.y, normal.z, 0.6);
  }

  // --- hit on an enemy ---
  enemyImpact(point, dir, color, head) {
    this.glow.burst(point.x, point.y, point.z, head ? 14 : 8, 4.5, 0.45, head ? 0.14 : 0.1, 0.02, head ? 0xfff2a0 : color, head ? 0xff9a20 : 0xff4a1a, 10, 0.8, -dir.x * 0.5, -dir.y * 0.5 + 0.2, -dir.z * 0.5, 1);
    this.glow.emit(point.x, point.y, point.z, 0, 0, 0, 0.12, 0.7, 0.1, 0xffffff, color);
  }

  // --- enemy death ---
  deathBurst(x, y, z, color, size = 1) {
    const n = Math.floor(34 * size);
    this.glow.burst(x, y, z, n, 7 * size, 0.9, 0.2 * size, 0.02, 0xffffff, color, 9, 1.2);
    this.glow.burst(x, y, z, Math.floor(14 * size), 3 * size, 0.7, 0.45 * size, 0.1, 0xffe8b0, color, 0, 2);
    this.smoke.burst(x, y, z, Math.floor(12 * size), 3.2 * size, 1.4, 0.4 * size, 1.1 * size, 0x4a4f5e, 0x16181f, 2, 1.8);
    // metal chunks
    this.smoke.burst(x, y, z, Math.floor(10 * size), 6.5 * size, 1.1, 0.14 * size, 0.1 * size, 0x9aa2b5, 0x30343f, 18, 0.4);
    this.ring(x, 0.05, z, color, 5 * size, 0.55);
    this.flashAt(0.9 * size);
  }

  ring(x, y, z, color, size, life = 0.5) {
    const r = this.rings[this.ringCursor];
    this.ringCursor = (this.ringCursor + 1) % this.rings.length;
    r.m.position.set(x, y, z);
    r.m.material.color.set(color);
    r.m.visible = true; r.life = life; r.max = life; r.size = size;
    r.m.scale.setScalar(0.1);
  }

  muzzleLight(pos) {
    this.flashLight.position.copy(pos);
    this.flash = 1;
  }

  flashAt(v) { /* hook for subtle global light pulse */ this._boost = Math.max(this._boost || 0, v); }

  update(dt) {
    this.glow.update(dt);
    this.smoke.update(dt);

    for (const t of this.tracers) {
      if (t.life <= 0) continue;
      t.t += dt;
      const head = t.t * t.speed, tail = Math.max(0, head - 5);
      const L = Math.min(head, t.dist) - tail;
      if (tail >= t.dist || L <= 0) { t.life = 0; t.m.visible = false; continue; }
      t.m.position.copy(t.start).addScaledVector(t.dir, tail);
      t.m.lookAt(t.m.position.x + t.dir.x, t.m.position.y + t.dir.y, t.m.position.z + t.dir.z);
      t.m.scale.set(1, 1, L);
      t.m.material.opacity = 0.9;
    }

    for (const d of this.decals) {
      if (d.life <= 0) continue;
      d.life -= dt;
      if (d.life <= 0) { d.m.visible = false; continue; }
      if (d.life < 1.5) d.m.material.opacity = d.life / 1.5;
    }

    for (const r of this.rings) {
      if (r.life <= 0) continue;
      r.life -= dt;
      if (r.life <= 0) { r.m.visible = false; continue; }
      const k = 1 - r.life / r.max;
      r.m.scale.setScalar(0.1 + r.size * (1 - Math.pow(1 - k, 3)));
      r.m.material.opacity = (1 - k) * 0.9;
    }

    if (this.flash > 0) {
      this.flash = Math.max(0, this.flash - dt * 16);
      this.flashLight.intensity = this.flash * 55;
    }
  }
}
