// First-person viewmodel: a detailed procedural pulse rifle with gloved hands,
// recoil springs, walking bob, look-sway, muzzle flash, ejecting casings and a
// full reload animation. Rendered in its own scene on top of the world.
import * as THREE from 'three';
import { clamp, lerp, damp, smooth, rand, TAU } from './util.js';
import { glowTexture } from './world.js';

export const WEAPON = {
  name: 'AR-7 PULSE RIFLE',
  mag: 30,
  interval: 0.085,   // seconds between shots (~700 rpm)
  reloadTime: 1.75,
  damage: 20,
  headMult: 2.2,
};

class Spring {
  constructor(stiff = 180, damping = 16) { this.x = 0; this.v = 0; this.k = stiff; this.d = damping; }
  kick(v) { this.v += v; }
  update(dt) {
    // sub-step for stability at low frame rates
    const n = Math.max(1, Math.ceil(dt / 0.008));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      this.v += (-this.k * this.x - this.d * this.v) * h;
      this.x += this.v * h;
    }
  }
}

export class Weapon {
  constructor(wScene) {
    this.scene = wScene;
    this.ammo = WEAPON.mag;
    this.cooldown = 0;
    this.reloading = false;
    this.reloadT = 0;
    this.spread = 0;       // extra spread from sustained fire
    this.flashT = 0;
    this.phase = 0;
    this.raise = 0;        // 0 = lowered, 1 = ready
    this.swayX = 0; this.swayY = 0;

    this.sKickZ = new Spring(260, 20);
    this.sKickRot = new Spring(220, 17);
    this.sKickY = new Spring(240, 19);
    this.sKickYaw = new Spring(200, 16);
    this.sBolt = new Spring(900, 38);
    this.sFov = new Spring(160, 14);

    this.root = new THREE.Group();
    this.sway = new THREE.Group();
    this.gun = new THREE.Group();
    this.root.add(this.sway);
    this.sway.add(this.gun);
    wScene.add(this.root);

    this._materials();
    this._build();
    this._lights(wScene);

    this.casings = [];
    this._makeCasings(wScene);
    this.droppedMag = null;
    this.muzzleWorld = new THREE.Vector3();
    this._tmp = new THREE.Vector3();
  }

  setEnvironment(env) {
    this.scene.environment = env;
    this.scene.environmentIntensity = 0.7;
  }

  _materials() {
    this.mMetal = new THREE.MeshStandardMaterial({ color: 0x3b414d, metalness: 0.92, roughness: 0.3 });
    this.mDark = new THREE.MeshStandardMaterial({ color: 0x15181e, metalness: 0.8, roughness: 0.42 });
    this.mPoly = new THREE.MeshStandardMaterial({ color: 0x20242b, metalness: 0.15, roughness: 0.65 });
    this.mSteel = new THREE.MeshStandardMaterial({ color: 0x6a7282, metalness: 0.9, roughness: 0.34 });
    this.mGlow = new THREE.MeshBasicMaterial({ color: 0x28e0ff, toneMapped: false });
    this.mAccent = new THREE.MeshStandardMaterial({ color: 0xff3d8a, metalness: 0.6, roughness: 0.35, emissive: 0xff1a6a, emissiveIntensity: 0.55 });
    this.mGlove = new THREE.MeshStandardMaterial({ color: 0x1b1e24, metalness: 0.0, roughness: 0.92 });
    this.mGlovePad = new THREE.MeshStandardMaterial({ color: 0x2c3038, metalness: 0.1, roughness: 0.7 });
    this.mSleeve = new THREE.MeshStandardMaterial({ color: 0x232830, metalness: 0.05, roughness: 0.85 });
    this.mGlass = new THREE.MeshPhysicalMaterial({ color: 0x66d9ff, metalness: 0, roughness: 0.05, transparent: true, opacity: 0.22, clearcoat: 1, depthWrite: false });
    this.mBrass = new THREE.MeshStandardMaterial({ color: 0xd7a84a, metalness: 1, roughness: 0.3 });
  }

  _box(w, h, d, mat, x, y, z, parent) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    (parent || this.gun).add(m);
    return m;
  }

  _cyl(r1, r2, len, mat, x, y, z, parent, seg = 16) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, len, seg), mat);
    m.rotation.x = Math.PI / 2; // axis along z
    m.position.set(x, y, z);
    (parent || this.gun).add(m);
    return m;
  }

  _cap(r, len, mat, x, y, z, rx, ry, rz, parent) {
    const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 4, 10), mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    (parent || this.gun).add(m);
    return m;
  }

  _build() {
    const g = this.gun;
    const { mMetal, mDark, mPoly, mSteel, mGlow, mAccent } = this;

    // --- receiver ---
    this._box(0.064, 0.072, 0.30, mMetal, 0, 0, 0.02);
    this._box(0.058, 0.036, 0.36, mDark, 0, 0.052, 0.0);
    this._box(0.070, 0.016, 0.20, mAccent, 0, -0.018, 0.0);               // magenta lower trim
    this._box(0.0665, 0.006, 0.12, mSteel, 0, 0.037, -0.02);               // polished top edge
    // top picatinny rail with teeth
    this._box(0.028, 0.010, 0.56, mDark, 0, 0.076, -0.05);
    for (let i = 0; i < 16; i++) this._box(0.034, 0.006, 0.012, mMetal, 0, 0.083, -0.30 + i * 0.0335);
    // ejection port + side glow
    this._box(0.003, 0.03, 0.075, mDark, 0.0325, 0.05, 0.03);
    this._box(0.0026, 0.007, 0.15, mGlow, 0.0335, 0.012, 0.0);
    this._box(0.0026, 0.007, 0.15, mGlow, -0.0335, 0.012, 0.0);
    // energy cell: glass tube with glowing core on the left side
    const tube = this._cyl(0.017, 0.017, 0.11, mDark, -0.047, 0.03, 0.04);
    this._cyl(0.011, 0.011, 0.105, mGlow, -0.047, 0.03, 0.04);
    this._cyl(0.019, 0.019, 0.012, mSteel, -0.047, 0.03, 0.098);
    this._cyl(0.019, 0.019, 0.012, mSteel, -0.047, 0.03, -0.018);
    tube.renderOrder = 1;
    // screws
    for (const [x, y, z] of [[0.0325, -0.02, 0.12], [0.0325, 0.02, -0.1], [-0.0325, -0.02, 0.12], [-0.0325, 0.02, -0.1]])
      this._cyl(0.005, 0.005, 0.004, mSteel, x, y, z).rotation.set(0, 0, Math.PI / 2);

    // --- charging handle / bolt (animated) ---
    this.bolt = new THREE.Group();
    this.bolt.position.set(0.04, 0.056, 0.0);
    this._box(0.012, 0.010, 0.05, mSteel, 0, 0, 0, this.bolt);
    this._box(0.016, 0.016, 0.014, mDark, 0.008, 0, 0.018, this.bolt);
    g.add(this.bolt);

    // --- handguard ---
    this._box(0.074, 0.072, 0.27, mPoly, 0, -0.002, -0.285);
    this._box(0.078, 0.01, 0.275, mMetal, 0, 0.034, -0.285);
    this._box(0.078, 0.01, 0.275, mMetal, 0, -0.038, -0.285);
    for (const s of [-1, 1]) {
      this._box(0.003, 0.012, 0.17, mGlow, s * 0.0375, 0.012, -0.285);
      for (let i = 0; i < 5; i++) this._box(0.004, 0.022, 0.014, mDark, s * 0.0375, -0.016, -0.2 - i * 0.04 - 0.05);
    }
    this._box(0.02, 0.014, 0.22, mDark, 0, -0.049, -0.285);               // bottom rail
    for (let i = 0; i < 8; i++) this._box(0.026, 0.006, 0.012, mMetal, 0, -0.057, -0.19 - i * 0.027);
    this._box(0.012, 0.022, 0.24, mDark, 0.0385, 0.0, -0.285); // side rail R
    this._box(0.012, 0.022, 0.24, mDark, -0.0385, 0.0, -0.285);

    // --- barrel + gas block + muzzle ---
    this._cyl(0.0105, 0.0105, 0.22, mSteel, 0, 0.004, -0.52);
    this._box(0.026, 0.03, 0.04, mDark, 0, 0.018, -0.45);
    this._box(0.006, 0.036, 0.012, mMetal, 0, 0.054, -0.45);               // front sight post
    this._box(0.022, 0.006, 0.016, mMetal, 0, 0.074, -0.45);
    this.muzzle = new THREE.Object3D();
    this.muzzle.position.set(0, 0.004, -0.71);
    g.add(this.muzzle);
    this._cyl(0.021, 0.021, 0.08, mDark, 0, 0.004, -0.645);
    for (let i = 0; i < 4; i++) this._cyl(0.0225, 0.0225, 0.006, mSteel, 0, 0.004, -0.615 - i * 0.02);
    const mz = new THREE.Mesh(new THREE.TorusGeometry(0.0205, 0.0028, 8, 24), mGlow);
    mz.position.set(0, 0.004, -0.688); g.add(mz);
    for (const s of [-1, 1]) this._box(0.003, 0.016, 0.03, mGlow, s * 0.0222, 0.004, -0.645);

    // --- red-dot / holo sight ---
    const sight = new THREE.Group();
    sight.position.set(0, 0.089, 0.045);
    g.add(sight);
    this._box(0.036, 0.012, 0.08, mDark, 0, 0, 0, sight);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) this._box(0.005, 0.034, 0.008, mMetal, sx * 0.019, 0.022, sz * 0.032, sight);
    this._box(0.044, 0.007, 0.075, mMetal, 0, 0.041, 0, sight);
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.033, 0.03), this.mGlass);
    glass.position.set(0, 0.024, -0.0); sight.add(glass);
    const dot = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('rgba(255,70,90,1)', 'rgba(255,70,90,0)'), blending: THREE.AdditiveBlending, depthTest: false, transparent: true }));
    dot.scale.set(0.012, 0.012, 1); dot.position.set(0, 0.024, 0.002); dot.renderOrder = 8; sight.add(dot);

    // --- stock ---
    this._box(0.048, 0.088, 0.17, mPoly, 0, -0.012, 0.275).rotation.x = -0.1;
    this._box(0.052, 0.012, 0.15, mMetal, 0, 0.034, 0.275);
    this._box(0.056, 0.115, 0.022, mDark, 0, -0.024, 0.365).rotation.x = -0.1;
    this._box(0.003, 0.012, 0.11, mGlow, 0.0245, -0.01, 0.275);
    this._box(0.003, 0.012, 0.11, mGlow, -0.0245, -0.01, 0.275);
    this._box(0.04, 0.03, 0.08, mMetal, 0, 0.0, 0.2);

    // --- pistol grip + trigger ---
    const grip = this._box(0.04, 0.115, 0.052, mPoly, 0, -0.092, 0.105);
    grip.rotation.x = -0.28;
    for (let i = 0; i < 5; i++) { const r = this._box(0.043, 0.004, 0.054, mDark, 0, -0.06 - i * 0.016, 0.11 - i * 0.0045); r.rotation.x = -0.28; }
    this._box(0.034, 0.006, 0.075, mDark, 0, -0.04, 0.055);                // guard bottom
    this._box(0.034, 0.045, 0.006, mDark, 0, -0.06, 0.018);                // guard front
    this._box(0.008, 0.026, 0.008, mSteel, 0, -0.03, 0.045).rotation.x = 0.3; // trigger
    this.grip = grip;

    // --- magazine ---
    this.mag = new THREE.Group();
    this.mag.position.set(0, -0.078, -0.035);
    this.mag.rotation.x = 0.1;
    g.add(this.mag);
    this._box(0.05, 0.17, 0.08, mDark, 0, -0.065, 0, this.mag);
    this._box(0.054, 0.014, 0.088, mSteel, 0, -0.152, 0, this.mag);
    this._box(0.052, 0.01, 0.084, mAccent, 0, -0.02, 0, this.mag);
    const barGeo = new THREE.BoxGeometry(0.003, 0.11, 0.04);
    barGeo.translate(0, 0.055, 0);
    this.ammoMat = new THREE.MeshBasicMaterial({ color: 0x28e0ff, toneMapped: false });
    this.ammoBars = [];
    for (const s of [-1, 1]) {
      const b = new THREE.Mesh(barGeo, this.ammoMat);
      b.position.set(s * 0.0255, -0.14, 0.0);
      this.mag.add(b);
      this.ammoBars.push(b);
    }

    // --- muzzle flash (two crossed star quads + soft glow) ---
    this.flash = new THREE.Group();
    this.flash.position.copy(this.muzzle.position);
    g.add(this.flash);
    const sc = document.createElement('canvas'); sc.width = sc.height = 128;
    const c = sc.getContext('2d');
    c.translate(64, 64);
    const rg = c.createRadialGradient(0, 0, 0, 0, 0, 62);
    rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(0.25, 'rgba(255,220,130,0.9)'); rg.addColorStop(1, 'rgba(255,120,30,0)');
    c.fillStyle = rg;
    c.beginPath();
    for (let i = 0; i < 16; i++) { const a = i / 16 * TAU, r = i % 2 ? 14 : 62; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    c.closePath(); c.fill();
    const starTex = new THREE.CanvasTexture(sc); starTex.colorSpace = THREE.SRGBColorSpace;
    const fm = new THREE.MeshBasicMaterial({ map: starTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    const q1 = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.2), fm);
    const q2 = q1.clone(); q2.rotation.z = 0.7;
    const q3 = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.2), fm); q3.rotation.y = Math.PI / 2; q3.position.z = -0.03;
    this.flash.add(q1, q2, q3);
    const gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('rgba(255,190,90,0.9)', 'rgba(255,120,30,0)'), blending: THREE.AdditiveBlending, depthTest: false, transparent: true }));
    gl.scale.set(0.34, 0.34, 1); gl.position.z = -0.02;
    this.flash.add(gl);
    this.flash.visible = false;

    this._buildHands();

    // resting pose of the whole viewmodel
    this.gun.scale.setScalar(0.85);
    this.basePos = new THREE.Vector3(0.15, -0.135, -0.5);
    this.root.position.copy(this.basePos);
    this.root.rotation.set(0, 0.035, 0);
  }

  _buildHands() {
    const g = this.gun;
    const { mGlove, mGlovePad, mSleeve, mSteel } = this;
    // ---- right (trigger) hand ----
    const R = new THREE.Group();
    g.add(R);
    this._box(0.052, 0.078, 0.032, mGlove, 0, -0.092, 0.142, R).rotation.x = -0.28;
    this._box(0.045, 0.03, 0.02, mGlovePad, 0, -0.07, 0.15, R);
    for (let i = 0; i < 3; i++) this._cap(0.0105, 0.04, mGlove, 0.0, -0.07 - i * 0.022, 0.068 - i * 0.004, 0, 0, Math.PI / 2, R);   // fingers around grip
    this._cap(0.01, 0.03, mGlove, 0.0115, -0.034, 0.05, 0.9, 0, 0.1, R);                       // index on trigger
    this._cap(0.012, 0.05, mGlove, -0.026, -0.06, 0.1, 0.35, 0, 0.1, R);                       // thumb
    this._limb(0.034, 0.34, mSleeve, [0.012, -0.11, 0.175], [0.1, -0.5, 0.85], R);             // forearm
    this._limb(0.039, 0.035, mSteel, [0.012, -0.12, 0.2], [0.1, -0.5, 0.85], R);               // cuff
    this.rightHand = R;

    // ---- left (support) hand ----
    const L = new THREE.Group();
    g.add(L);
    this._box(0.08, 0.034, 0.1, mGlove, -0.004, -0.066, -0.285, L);
    this._box(0.07, 0.02, 0.06, mGlovePad, -0.004, -0.082, -0.31, L);
    for (let i = 0; i < 4; i++) this._cap(0.0105, 0.05, mGlove, 0.032, -0.03 - Math.abs(i - 1.5) * 0.004, -0.34 + i * 0.028, 0, 0, Math.PI / 2, L); // fingers wrap right side
    this._cap(0.0125, 0.055, mGlove, -0.043, 0.002, -0.245, 1.35, 0.0, 0.25, L);                // thumb along left side
    this._limb(0.037, 0.36, mSleeve, [-0.012, -0.07, -0.225], [-0.35, -0.4, 0.85], L);           // forearm
    this._limb(0.042, 0.035, mSteel, [-0.02, -0.08, -0.21], [-0.35, -0.4, 0.85], L);             // cuff
    this.leftHand = L;
  }

  // capsule starting at `from`, pointing along `dir` (a forearm / sleeve segment)
  _limb(r, len, mat, from, dir, parent) {
    const d = new THREE.Vector3(...dir).normalize();
    const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 4, 12), mat);
    m.position.set(...from).addScaledVector(d, len / 2 + r * 0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
    parent.add(m);
    return m;
  }

  _lights(wScene) {
    wScene.add(new THREE.HemisphereLight(0x9fb4ff, 0x2b2230, 1.25));
    const key = new THREE.DirectionalLight(0xffffff, 2.4); key.position.set(-1.5, 2.5, 1.2); wScene.add(key);
    const rim = new THREE.DirectionalLight(0xff4d9a, 1.5); rim.position.set(2, 0.6, -1.5); wScene.add(rim);
    const cyan = new THREE.PointLight(0x28e0ff, 0.5, 1.2, 1.5); cyan.position.set(0, 0.05, -0.3); this.gun.add(cyan);
    this.flashLight = new THREE.PointLight(0xffaa55, 0, 2.5, 1.4);
    this.flashLight.position.copy(this.muzzle.position).add(new THREE.Vector3(0, 0.03, -0.05));
    this.gun.add(this.flashLight);
  }

  _makeCasings(scene) {
    const geo = new THREE.CylinderGeometry(0.0045, 0.0045, 0.02, 8);
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(geo, this.mBrass);
      m.visible = false;
      scene.add(m);
      this.casings.push({ m, life: 0, v: new THREE.Vector3(), spin: new THREE.Vector3() });
    }
    this.casingCursor = 0;
  }

  // ---------------------------------------------------------------------
  get canFire() { return !this.reloading && this.cooldown <= 0 && this.ammo > 0; }

  tryFire() {
    if (this.reloading || this.cooldown > 0) return false;
    if (this.ammo <= 0) return false;
    this.ammo--;
    this.cooldown = WEAPON.interval;
    this.spread = Math.min(this.spread + 0.0035, 0.03);
    this.flashT = 0.05;
    this.flash.visible = true;
    this.flash.rotation.z = rand(0, TAU);
    const s = rand(0.8, 1.25);
    this.flash.scale.set(s, s, s);
    this.flashLight.intensity = 5;
    this.sKickZ.kick(0.85 + rand(0, 0.25));   // gun slides back
    this.sKickRot.kick(1.5 + rand(0, 0.6));   // muzzle climbs
    this.sKickY.kick(0.25);
    this.sKickYaw.kick(rand(-0.3, 0.3));
    this.sBolt.kick(1.9);
    this.sFov.kick(1.0);
    this._ejectCasing();
    return true;
  }

  startReload() {
    if (this.reloading || this.ammo >= WEAPON.mag) return false;
    this.reloading = true;
    this.reloadT = 0;
    this._magDropped = false;
    this._magInserted = false;
    return true;
  }

  cancelReload() { this.reloading = false; this.reloadT = 0; this.mag.visible = true; this.mag.position.set(0, -0.078, -0.035); }

  reset() {
    this.ammo = WEAPON.mag; this.cooldown = 0; this.reloading = false; this.reloadT = 0; this.spread = 0;
    this.raise = 0; this.mag.visible = true;
    this.gun.visible = true;
  }

  _ejectCasing() {
    const c = this.casings[this.casingCursor];
    this.casingCursor = (this.casingCursor + 1) % this.casings.length;
    this.gun.updateWorldMatrix(true, false);
    c.m.position.set(0.04, 0.05, 0.03).applyMatrix4(this.gun.matrixWorld);
    c.m.visible = true; c.life = 0.9;
    c.v.set(rand(0.9, 1.5), rand(0.8, 1.4), rand(0.2, 0.7));
    c.spin.set(rand(-20, 20), rand(-20, 20), rand(-20, 20));
    c.m.rotation.set(rand(0, TAU), rand(0, TAU), 0);
  }

  _dropMag() {
    this.gun.updateWorldMatrix(true, true);
    if (!this.droppedMag) {
      const m = new THREE.Group();
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.17, 0.08), this.mDark);
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.014, 0.088), this.mSteel);
      p.position.y = -0.08; m.add(b, p);
      this.scene.add(m);
      this.droppedMag = { m, life: 0, v: new THREE.Vector3(), spin: new THREE.Vector3() };
    }
    const d = this.droppedMag;
    this.mag.getWorldPosition(d.m.position);
    this.mag.getWorldQuaternion(d.m.quaternion);
    d.m.visible = true; d.life = 0.9;
    d.v.set(-0.25, -0.1, 0.1); d.spin.set(2, 0.5, 3);
    this.mag.visible = false;
  }

  // ---------------------------------------------------------------------
  update(dt, o) {
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.spread = Math.max(0, this.spread - dt * 0.05);
    this.raise = Math.min(1, this.raise + dt * 2.6);

    // reload timeline
    let rP = 0, rTilt = 0, rShift = 0, rMagY = 0, rBolt = 0;
    if (this.reloading) {
      this.reloadT += dt;
      const p = clamp(this.reloadT / WEAPON.reloadTime, 0, 1);
      rP = p;
      const tilt = smooth(p / 0.18) * (1 - smooth((p - 0.82) / 0.18));       // gun tilts out and back
      rTilt = tilt;
      if (p > 0.22 && !this._magDropped) { this._magDropped = true; this._dropMag(); }
      if (p > 0.5 && !this._magInserted) {
        this._magInserted = true;
        this.mag.visible = true;
      }
      if (this._magInserted) {
        const ip = smooth((p - 0.5) / 0.2);
        rMagY = (1 - ip) * -0.2;
        this.mag.position.set(0, -0.078 + rMagY, -0.035);
      }
      // charging handle slap
      if (p > 0.78 && p < 0.9) rBolt = smooth((p - 0.78) / 0.06) * (1 - smooth((p - 0.84) / 0.06)) * 0.045;
      // left hand moves to the mag during the swap
      rShift = smooth((p - 0.15) / 0.12) * (1 - smooth((p - 0.7) / 0.15));
      this.ammo = p > 0.62 ? WEAPON.mag : this.ammo;
      if (p >= 1) { this.reloading = false; this.ammo = WEAPON.mag; this.mag.position.set(0, -0.078, -0.035); this.mag.visible = true; }
    }
    this._rTilt = rTilt;

    // springs
    this.sKickZ.update(dt); this.sKickRot.update(dt); this.sKickY.update(dt); this.sKickYaw.update(dt); this.sBolt.update(dt); this.sFov.update(dt);

    // walking bob + idle breathing + look sway
    const spd = o.speed01;
    this.phase += dt * (6.2 + spd * 5.5) * (0.35 + spd * 0.65);
    const bobX = Math.sin(this.phase) * 0.0085 * spd;
    const bobY = -Math.abs(Math.cos(this.phase)) * 0.0105 * spd;
    const breathe = Math.sin(o.t * 1.5) * 0.0012;
    // the gun lags behind the view: turn right -> gun drifts left, look up -> gun drifts down
    this.swayX = damp(this.swayX, clamp(o.lookYaw * 0.8, -0.05, 0.05), 10, dt);
    this.swayY = damp(this.swayY, clamp(-o.lookPitch * 0.8, -0.04, 0.04), 10, dt);
    const lowered = (1 - smooth(this.raise)) * -0.28;

    this.root.position.set(
      this.basePos.x + bobX + this.swayX * 0.6 + o.strafe * 0.01,
      this.basePos.y + bobY + breathe + this.swayY * 0.5 + lowered - rTilt * 0.055 + this.sKickY.x,
      this.basePos.z + this.sKickZ.x + rTilt * 0.02
    );
    this.root.rotation.set(
      this.sKickRot.x + this.swayY * 0.5 - rTilt * 0.38 + (1 - smooth(this.raise)) * -0.8,
      0.035 + this.swayX * 1.2 + this.sKickYaw.x,
      -this.swayX * 0.8 + bobX * 1.5 + rTilt * 0.6
    );

    // bolt / charging handle (positive z = back towards the shooter)
    this.bolt.position.z = this.sBolt.x + rBolt;

    // left hand follows mag during reload
    this.leftHand.position.set(rShift * -0.01, rShift * -0.09, rShift * 0.2);
    this.leftHand.rotation.x = rShift * 0.2;

    // ammo window shows remaining ammo
    const fr = this.ammo / WEAPON.mag;
    for (const b of this.ammoBars) b.scale.y = Math.max(0.001, fr);
    this.ammoMat.color.setHex(fr > 0.5 ? 0x28e0ff : fr > 0.25 ? 0xffb02e : 0xff3d4d);

    // muzzle flash
    if (this.flashT > 0) {
      this.flashT -= dt;
      if (this.flashT <= 0) this.flash.visible = false;
    }
    this.flashLight.intensity = Math.max(0, this.flashLight.intensity - dt * 90);

    // casings & dropped magazine
    for (const c of this.casings) {
      if (c.life <= 0) continue;
      c.life -= dt;
      if (c.life <= 0) { c.m.visible = false; continue; }
      c.v.y -= 6 * dt;
      c.m.position.addScaledVector(c.v, dt);
      c.m.rotation.x += c.spin.x * dt; c.m.rotation.y += c.spin.y * dt; c.m.rotation.z += c.spin.z * dt;
    }
    const d = this.droppedMag;
    if (d && d.life > 0) {
      d.life -= dt;
      d.v.y -= 5 * dt;
      d.m.position.addScaledVector(d.v, dt);
      d.m.rotation.x += d.spin.x * dt; d.m.rotation.z += d.spin.z * dt;
      if (d.life <= 0) d.m.visible = false;
    }

    this.fovKick = this.sFov.x * 25;
  }

  getMuzzleWorld(cam, out) {
    this.muzzle.getWorldPosition(out);        // viewmodel scene == camera space
    return out.applyMatrix4(cam.matrixWorld);
  }
}
