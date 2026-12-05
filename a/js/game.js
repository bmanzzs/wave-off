// Core Game Loop, Player Physics, Weapon Choreography, Wave Director, Enemy AI & VFX for WAVE-FPS-NEON

import { SceneNode, createMaterial } from './renderer.js';
import {
  clamp, lerp, damp, randRange,
  Mat4, rayIntersectAABB, rayIntersectSphere, rayIntersectCylinderY,
} from './math.js';

const MAX_AMMO = 30;
const RELOAD_TIME = 1.25;
const PLAYER_EYE_HEIGHT = 1.68;
const PLAYER_RADIUS = 0.58;

export class WaveFPSGame {
  constructor({ renderer, models, audio, controls, ui }) {
    this.renderer = renderer;
    this.models = models;
    this.audio = audio;
    this.controls = controls;
    this.ui = ui;

    // State: 'title' | 'playing' | 'paused' | 'gameover'
    this.state = 'title';
    this.time = 0;

    // Scene graphs
    this.sceneRoot = new SceneNode('sceneRoot');
    this.arena = models.buildArena(this.sceneRoot);
    this.weapon = models.createPulseRifle();
    this.weapon.root.visible = false;

    // Dynamic world containers
    this.enemiesNode = new SceneNode('enemies');
    this.vfxNode = new SceneNode('vfx');
    this.sceneRoot.add(this.enemiesNode);
    this.sceneRoot.add(this.vfxNode);

    // Shared VFX materials
    this.matLaserPlayer = createMaterial({
      color: [0.35, 0.98, 1.0],
      emissive: [0.1, 0.95, 1.0],
      emissiveStrength: 3.4,
      additive: true, transparent: true, depthWrite: false, unlit: true,
    });
    this.matEnemyBolt = createMaterial({
      color: [1.0, 0.35, 0.65],
      emissive: [1.0, 0.14, 0.55],
      emissiveStrength: 3.2,
      unlit: true,
    });
    this.matEnemyBoltAmber = createMaterial({
      color: [1.0, 0.75, 0.2],
      emissive: [1.0, 0.55, 0.05],
      emissiveStrength: 3.2,
      unlit: true,
    });
    this.matEnemyBoltViolet = createMaterial({
      color: [0.85, 0.4, 1.0],
      emissive: [0.72, 0.15, 1.0],
      emissiveStrength: 3.4,
      unlit: true,
    });
    this.matShell = createMaterial({
      color: [0.2, 0.95, 1.0],
      emissive: [0.05, 0.9, 1.0],
      emissiveStrength: 2.2,
      roughness: 0.2, metalness: 0.9,
    });

    // Player state
    this.player = {
      x: 0, y: 0, z: 14,
      vx: 0, vy: 0, vz: 0,
      yaw: 0, pitch: 0,
      grounded: true,
      hp: 100, maxHp: 100,
      shield: 100, maxShield: 100,
      timeSinceHit: 10,
      dashCooldown: 0,
      dashTimer: 0,
      dashDirX: 0, dashDirZ: -1,
      fov: 74,
      bobPhase: 0,
      bobAmount: 0,
    };

    // Weapon animation state
    this.gunState = {
      ammo: MAX_AMMO,
      reloading: false,
      reloadTimer: 0,
      reloadStage: 0,
      fireCooldown: 0,
      recoilZ: 0,
      recoilPitch: 0,
      boltOffset: 0,
      heat: 0,
      muzzleTimer: 0,
      swayX: 0,
      swayY: 0,
      drawProgress: 0,
      crosshairSpread: 0,
      lastAmmoTexAmmo: -1,
      lastAmmoTexReload: false,
    };

    // Gameplay / Wave state
    this.wave = 1;
    this.score = 0;
    this.kills = 0;
    this.headshots = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.autoFire = false;

    this.waveState = 'intermission'; // 'active' | 'intermission'
    this.waveTimer = 0;
    this.spawnQueue = [];
    this.spawnTimer = 0;

    // Entity arrays
    this.enemies = [];
    this.projectiles = [];
    this.tracers = [];
    this.debris = [];
    this.shockwaves = [];
    this.particles = [];
    this.damageNumbers = [];
    this.dynamicLights = [];
    this.damageIndicators = []; // { angle, alpha }

    // Spawn ambient floating neon dust motes
    this.ambientMotes = [];
    for (let i = 0; i < 65; i++) {
      this.ambientMotes.push({
        x: randRange(-23, 23),
        y: randRange(0.4, 9.5),
        z: randRange(-23, 23),
        speed: randRange(0.25, 0.75),
        phase: randRange(0, Math.PI * 2),
        cyan: i % 2 === 0,
      });
    }

    // Spawn 3 demo showcase enemies on the title screen so the attract background looks alive!
    this._spawnShowcaseEnemies();

    // Scratch camera arrays
    this._camPos = new Float32Array(3);
    this._camTarget = new Float32Array(3);
    this._projOut = new Float32Array(3);
  }

  _spawnShowcaseEnemies() {
    this._clearEntities();
    this._createEnemy('stalker', -6, -6, true);
    this._createEnemy('drone', 0, -4, true);
    this._createEnemy('juggernaut', 6, -6, true);
  }

  _clearEntities() {
    for (const e of this.enemies) this.enemiesNode.remove(e.model.root);
    for (const p of this.projectiles) this.vfxNode.remove(p.node);
    for (const t of this.tracers) this.vfxNode.remove(t.node);
    for (const d of this.debris) this.vfxNode.remove(d.node);
    for (const s of this.shockwaves) this.vfxNode.remove(s.node);
    this.enemies.length = 0;
    this.projectiles.length = 0;
    this.tracers.length = 0;
    this.debris.length = 0;
    this.shockwaves.length = 0;
    this.particles.length = 0;
    this.damageNumbers.length = 0;
    this.damageIndicators.length = 0;
    this.dynamicLights.length = 0;
    this.ui.clearFloatingNumbers();
  }

  startNewGame() {
    this.audio.unlock();
    this._clearEntities();

    // Reset player
    this.player.x = 0;
    this.player.y = 0;
    this.player.z = 16;
    this.player.vx = 0;
    this.player.vy = 0;
    this.player.vz = 0;
    this.player.yaw = 0;
    this.player.pitch = 0;
    this.player.grounded = true;
    this.player.hp = 100;
    this.player.shield = 100;
    this.player.timeSinceHit = 10;
    this.player.dashCooldown = 0;
    this.player.dashTimer = 0;
    this.player.fov = 74;

    // Reset weapon
    this.gunState.ammo = MAX_AMMO;
    this.gunState.reloading = false;
    this.gunState.reloadTimer = 0;
    this.gunState.fireCooldown = 0;
    this.gunState.recoilZ = 0;
    this.gunState.recoilPitch = 0;
    this.gunState.boltOffset = 0;
    this.gunState.heat = 0;
    this.gunState.muzzleTimer = 0;
    this.gunState.drawProgress = 0;
    this._syncGunAmmoTexture(true);

    // Reset wave & score
    this.wave = 1;
    this.score = 0;
    this.kills = 0;
    this.headshots = 0;
    this.combo = 0;
    this.comboTimer = 0;

    this.state = 'playing';
    this.weapon.root.visible = true;
    this.controls.setEnabled(true);
    this.renderer.damageFlash = 0;

    this._beginWave(1);
    this.ui.onGameStateChange('playing');
  }

  pauseGame() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.controls.setEnabled(false);
    if (document.pointerLockElement) document.exitPointerLock?.();
    this.ui.onGameStateChange('paused');
  }

  resumeGame() {
    if (this.state !== 'paused') return;
    this.audio.unlock();
    this.state = 'playing';
    this.controls.setEnabled(true);
    this.ui.onGameStateChange('playing');
  }

  returnToTitle() {
    this.state = 'title';
    this.controls.setEnabled(false);
    this.weapon.root.visible = false;
    if (document.pointerLockElement) document.exitPointerLock?.();
    this._spawnShowcaseEnemies();
    this.ui.onGameStateChange('title');
  }

  _beginWave(waveNum) {
    this.wave = waveNum;
    this.waveState = 'active';
    this.spawnQueue = [];
    this.spawnTimer = 0.4;

    // Craft balanced, exciting wave compositions
    const stalkers = 3 + Math.min(10, Math.floor(waveNum * 1.6));
    const drones = waveNum >= 1 ? Math.min(7, 1 + Math.floor(waveNum * 0.9)) : 0;
    const juggernauts = waveNum >= 2 ? Math.min(4, Math.floor(waveNum * 0.55)) : 0;

    for (let i = 0; i < stalkers; i++) this.spawnQueue.push('stalker');
    for (let i = 0; i < drones; i++) this.spawnQueue.push('drone');
    for (let i = 0; i < juggernauts; i++) this.spawnQueue.push('juggernaut');

    // Shuffle spawn order slightly while keeping first enemies quick to appear
    for (let i = this.spawnQueue.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [this.spawnQueue[i], this.spawnQueue[j]] = [this.spawnQueue[j], this.spawnQueue[i]];
    }

    this.audio.playWaveStart();
    const total = this.spawnQueue.length;
    this.ui.showBanner(`WAVE ${String(waveNum).padStart(2, '0')}`, `${total} HOSTILES INCOMING`, 'cyan');
  }

  _createEnemy(type, x, z, isShowcase = false) {
    let model, hp, speed, radius, height, headY, headR, scoreVal, fireRate, color;
    const waveScale = 1 + (this.wave - 1) * 0.14;

    if (type === 'drone') {
      model = this.models.createDroneModel();
      hp = Math.round(62 * waveScale);
      speed = 5.4 + Math.min(2.2, this.wave * 0.25);
      radius = 0.85;
      height = 0.95;
      headY = 0.04; // Eye center relative to drone y
      headR = 0.34;
      scoreVal = 150;
      fireRate = Math.max(1.35, 2.3 - this.wave * 0.08);
      color = [1.0, 0.62, 0.08];
    } else if (type === 'juggernaut') {
      model = this.models.createJuggernautModel();
      hp = Math.round(210 * waveScale);
      speed = 3.1 + Math.min(1.4, this.wave * 0.14);
      radius = 0.95;
      height = 2.55;
      headY = 2.42;
      headR = 0.42;
      scoreVal = 320;
      fireRate = Math.max(1.8, 2.9 - this.wave * 0.09);
      color = [0.75, 0.2, 1.0];
    } else {
      // stalker
      model = this.models.createStalkerModel();
      hp = Math.round(78 * waveScale);
      speed = 5.2 + Math.min(2.6, this.wave * 0.25);
      radius = 0.62;
      height = 1.98;
      headY = 1.84;
      headR = 0.34;
      scoreVal = 100;
      fireRate = Math.max(1.45, 2.5 - this.wave * 0.08);
      color = [1.0, 0.16, 0.55];
    }

    const y = type === 'drone' ? randRange(2.4, 3.6) : 0;
    model.root.setPos(x, y, z);
    this.enemiesNode.add(model.root);

    const enemy = {
      type,
      model,
      x, y, z,
      baseHoverY: y,
      yaw: Math.atan2(this.player.x - x, this.player.z - z),
      hp, maxHp: hp,
      speed,
      radius,
      height,
      headY,
      headR,
      scoreVal,
      color,
      animPhase: randRange(0, Math.PI * 2),
      strafeDir: Math.random() > 0.5 ? 1 : -1,
      strafeTimer: randRange(1.5, 3.5),
      fireTimer: randRange(0.9, fireRate),
      fireRate,
      telegraphTimer: 0,
      burstRemaining: 0,
      burstDelay: 0,
      hitFlash: 0,
      flinch: 0,
      spawnProgress: isShowcase ? 1 : 0,
      isShowcase,
    };

    if (!isShowcase) {
      this._spawnShockwave(x, 0.12, z, color, 2.8);
      this._spawnParticleBurst(x, 1.1, z, color, 16, 4.5);
    }

    this.enemies.push(enemy);
    return enemy;
  }

  _pickSpawnPoint() {
    const half = this.arena.arenaHalf - 3.2;
    for (let tries = 0; tries < 20; tries++) {
      // Spawn along arena perimeter quadrants away from player
      const edge = Math.floor(Math.random() * 4);
      let x, z;
      if (edge === 0) { x = randRange(-half, half); z = -half + randRange(0, 4); }
      else if (edge === 1) { x = randRange(-half, half); z = half - randRange(0, 4); }
      else if (edge === 2) { x = -half + randRange(0, 4); z = randRange(-half, half); }
      else { x = half - randRange(0, 4); z = randRange(-half, half); }

      const distToPlayer = Math.hypot(x - this.player.x, z - this.player.z);
      if (distToPlayer < 13) continue;
      if (!this._collidesAny(x, z, 1.1)) return { x, z };
    }
    return { x: 0, z: -18 };
  }

  _collidesAny(x, z, radius) {
    const half = this.arena.arenaHalf - radius;
    if (x < -half || x > half || z < -half || z > half) return true;
    for (const c of this.arena.colliders) {
      const cx = clamp(x, c.minX, c.maxX);
      const cz = clamp(z, c.minZ, c.maxZ);
      const dx = x - cx;
      const dz = z - cz;
      if (dx * dx + dz * dz < radius * radius) return true;
    }
    return false;
  }

  _resolveCollisionsXZ(entity, radius) {
    const half = this.arena.arenaHalf - radius;
    entity.x = clamp(entity.x, -half, half);
    entity.z = clamp(entity.z, -half, half);

    for (let pass = 0; pass < 2; pass++) {
      for (const c of this.arena.colliders) {
        // Ignore perimeter walls since we already clamped to arenaHalf
        if (c.maxX - c.minX > 30 || c.maxZ - c.minZ > 30) continue;
        const cx = clamp(entity.x, c.minX, c.maxX);
        const cz = clamp(entity.z, c.minZ, c.maxZ);
        const dx = entity.x - cx;
        const dz = entity.z - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 < radius * radius) {
          const d = Math.sqrt(d2);
          if (d > 1e-4) {
            const push = radius - d;
            entity.x += (dx / d) * push;
            entity.z += (dz / d) * push;
          } else {
            // Inside box fallback: push out along nearest axis
            const ox = Math.min(Math.abs(entity.x - c.minX), Math.abs(c.maxX - entity.x));
            const oz = Math.min(Math.abs(entity.z - c.minZ), Math.abs(c.maxZ - entity.z));
            if (ox < oz) entity.x = entity.x < (c.minX + c.maxX) * 0.5 ? c.minX - radius : c.maxX + radius;
            else entity.z = entity.z < (c.minZ + c.maxZ) * 0.5 ? c.minZ - radius : c.maxZ + radius;
          }
        }
      }
    }
  }

  // =========================================================================
  // MAIN FRAME UPDATE
  // =========================================================================
  update(dt) {
    dt = Math.min(dt, 0.05);
    this.time += dt;

    // Spin arena corner pylon neon rings always (even on title screen!)
    for (const sp of this.arena.spinners) {
      sp.node.rotation[1] += sp.speedY * dt;
      sp.node.rotation[0] += sp.speedX * dt;
    }

    if (this.state === 'title') {
      this._updateShowcaseEnemies(dt);
      this._updateAmbientParticles(dt);
      this._renderTitleAttract();
      return;
    }

    if (this.state === 'playing') {
      this.controls.update();
      this._updatePlayer(dt);
      this._updateWeapon(dt);
      this._updateWaveDirector(dt);
      this._updateEnemies(dt);
      this._updateProjectiles(dt);
      this._updateVFX(dt);
      this._updateHUD(dt);
    } else if (this.state === 'paused' || this.state === 'gameover') {
      this._updateVFX(dt * 0.35);
    }

    this._renderGameplay();
  }

  _updateShowcaseEnemies(dt) {
    for (const e of this.enemies) {
      e.animPhase += dt * 3.0;
      if (e.type === 'drone') {
        e.y = e.baseHoverY + Math.sin(e.animPhase) * 0.28;
        e.model.root.setPos(e.x, e.y, e.z);
        e.model.parts.gyroRing.rotation[1] += dt * 3.2;
        e.model.parts.gyroRing.rotation[0] = Math.sin(e.animPhase * 0.7) * 0.25;
      } else if (e.type === 'stalker') {
        const p = e.model.parts;
        p.pelvis.position[1] = 1.0 + Math.sin(e.animPhase) * 0.04;
        p.leftArm.rotation[0] = -0.3 + Math.sin(e.animPhase * 0.6) * 0.15;
        p.rightArm.rotation[0] = -0.5 + Math.cos(e.animPhase * 0.6) * 0.12;
      } else if (e.type === 'juggernaut') {
        e.model.parts.cannonBarrel.rotation[2] += dt * 3.5;
        e.model.parts.pelvis.position[1] = 1.25 + Math.sin(e.animPhase * 0.7) * 0.04;
      }
      e.model.root.rotation[1] = Math.sin(this.time * 0.4 + e.x) * 0.35;
    }
  }

  _updatePlayer(dt) {
    const p = this.player;
    const { lookRight, lookUp } = this.controls.consumeLook();

    // Non-inverted aiming:
    //   lookRight > 0 => turn right (+yaw)
    //   lookUp > 0    => tilt up (+pitch)
    p.yaw += lookRight;
    p.pitch = clamp(p.pitch + lookUp, -1.32, 1.32);

    // Feed weapon inertia sway
    this.gunState.swayX = damp(this.gunState.swayX, clamp(-lookRight * 1.4, -0.06, 0.06), 14, dt);
    this.gunState.swayY = damp(this.gunState.swayY, clamp(-lookUp * 1.2, -0.05, 0.05), 14, dt);

    // Movement basis on XZ plane
    const fwdX = Math.sin(p.yaw);
    const fwdZ = -Math.cos(p.yaw);
    const rightX = Math.cos(p.yaw);
    const rightZ = Math.sin(p.yaw);

    const inX = this.controls.moveX;
    const inF = this.controls.moveForward;
    const moveMag = Math.min(1, Math.hypot(inX, inF));

    // Dash trigger
    if (p.dashCooldown > 0) p.dashCooldown = Math.max(0, p.dashCooldown - dt);
    if (this.controls.dashQueued) {
      this.controls.dashQueued = false;
      if (p.dashCooldown <= 0) {
        p.dashCooldown = 2.4;
        p.dashTimer = 0.22;
        if (moveMag > 0.15) {
          const dx = rightX * inX + fwdX * inF;
          const dz = rightZ * inX + fwdZ * inF;
          const l = Math.hypot(dx, dz) || 1;
          p.dashDirX = dx / l;
          p.dashDirZ = dz / l;
        } else {
          p.dashDirX = fwdX;
          p.dashDirZ = fwdZ;
        }
        this.audio.playDash();
      }
    }

    // Jump trigger
    if (this.controls.jumpQueued) {
      this.controls.jumpQueued = false;
      if (p.grounded) {
        p.vy = 7.4;
        p.grounded = false;
      }
    }

    // Horizontal velocity
    const baseSpeed = 8.4;
    if (p.dashTimer > 0) {
      p.dashTimer = Math.max(0, p.dashTimer - dt);
      p.vx = p.dashDirX * 22.0;
      p.vz = p.dashDirZ * 22.0;
      this.renderer.dashBoost = damp(this.renderer.dashBoost, 1.0, 18, dt);
      p.fov = damp(p.fov, 86, 16, dt);
    } else {
      const targetVx = (rightX * inX + fwdX * inF) * baseSpeed;
      const targetVz = (rightZ * inX + fwdZ * inF) * baseSpeed;
      const accel = p.grounded ? 14 : 5;
      p.vx = damp(p.vx, targetVx, accel, dt);
      p.vz = damp(p.vz, targetVz, accel, dt);
      this.renderer.dashBoost = damp(this.renderer.dashBoost, 0, 10, dt);
      p.fov = damp(p.fov, 74 + moveMag * 2.5, 10, dt);
    }

    // Gravity
    p.vy -= 21.0 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
    if (p.y <= 0) {
      p.y = 0;
      p.vy = 0;
      p.grounded = true;
    }

    this._resolveCollisionsXZ(p, PLAYER_RADIUS);

    // Smooth walk bob
    const horizSpeed = Math.hypot(p.vx, p.vz);
    if (p.grounded && horizSpeed > 0.4) {
      p.bobPhase += dt * (7.5 + horizSpeed * 0.42);
      p.bobAmount = damp(p.bobAmount, Math.min(1, horizSpeed / baseSpeed), 10, dt);
    } else {
      p.bobAmount = damp(p.bobAmount, 0, 8, dt);
    }

    // Shield auto-regeneration after avoiding hits for 3.6s
    p.timeSinceHit += dt;
    if (p.timeSinceHit > 3.6 && p.shield < p.maxShield) {
      p.shield = Math.min(p.maxShield, p.shield + 22 * dt);
    }

    // Decay screen damage flash & combo timer
    this.renderer.damageFlash = damp(this.renderer.damageFlash, 0, 6.5, dt);
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 0;
    }
  }

  _getAimRay() {
    const p = this.player;
    const cp = Math.cos(p.pitch);
    const dir = [
      Math.sin(p.yaw) * cp,
      Math.sin(p.pitch),
      -Math.cos(p.yaw) * cp,
    ];
    const orig = [p.x, p.y + PLAYER_EYE_HEIGHT, p.z];
    return { orig, dir };
  }

  _isCrosshairOverEnemy() {
    const { orig, dir } = this._getAimRay();
    const hit = this._raycastShot(orig, dir, true);
    return hit && hit.type === 'enemy';
  }

  _updateWeapon(dt) {
    const gs = this.gunState;

    // Weapon draw-in flourish on game start
    gs.drawProgress = Math.min(1, gs.drawProgress + dt * 2.8);

    if (gs.fireCooldown > 0) gs.fireCooldown = Math.max(0, gs.fireCooldown - dt);
    if (gs.muzzleTimer > 0) gs.muzzleTimer = Math.max(0, gs.muzzleTimer - dt);

    // Manual or auto reload
    if (this.controls.reloadQueued) {
      this.controls.reloadQueued = false;
      if (!gs.reloading && gs.ammo < MAX_AMMO) this._startReload();
    }

    // Reload multi-stage choreography
    if (gs.reloading) {
      gs.reloadTimer += dt;
      const t = gs.reloadTimer / RELOAD_TIME;
      if (t >= 0.45 && gs.reloadStage < 1) {
        gs.reloadStage = 1;
        this.audio.playReload('insert');
      }
      if (t >= 0.78 && gs.reloadStage < 2) {
        gs.reloadStage = 2;
        this.audio.playReload('rack');
      }
      if (gs.reloadTimer >= RELOAD_TIME) {
        gs.reloading = false;
        gs.ammo = MAX_AMMO;
        this._syncGunAmmoTexture(true);
      } else {
        this._syncGunAmmoTexture(false);
      }
    }

    // Firing (manual trigger OR optional auto-fire assist when crosshair is on enemy)
    const wantFire = this.controls.firing || (this.autoFire && this._isCrosshairOverEnemy());
    if (wantFire && !gs.reloading && gs.fireCooldown <= 0 && gs.drawProgress > 0.7) {
      if (gs.ammo > 0) {
        this._firePulseRifle();
      } else {
        this._startReload();
      }
    }

    // Decay recoil, bolt cycle, heat, crosshair spread
    gs.recoilZ = damp(gs.recoilZ, 0, 18, dt);
    gs.recoilPitch = damp(gs.recoilPitch, 0, 15, dt);
    gs.boltOffset = damp(gs.boltOffset, 0, 24, dt);
    gs.heat = damp(gs.heat, 0, 1.8, dt);
    gs.crosshairSpread = damp(gs.crosshairSpread, 0, 12, dt);

    // Update glowing barrel cooling coils color based on heat (cyan -> electric magenta-orange!)
    const h = clamp(gs.heat, 0, 1);
    const cm = this.weapon.coilMat;
    cm.emissive[0] = lerp(0.05, 1.0, h);
    cm.emissive[1] = lerp(0.92, 0.25, h);
    cm.emissive[2] = lerp(1.0, 0.45, h);
    cm.emissiveStrength = 1.7 + h * 1.9;

    // Muzzle flash star visibility & spin
    const flashOn = gs.muzzleTimer > 0;
    this.weapon.muzzleFlashNode.visible = flashOn;
    if (flashOn) {
      this.weapon.muzzleFlashNode.rotation[2] += dt * 42;
      const sc = 0.8 + (gs.muzzleTimer / 0.055) * 0.55;
      this.weapon.muzzleFlashNode.setScale(sc, sc, sc);
    }
    this.weapon.root.muzzleLight = flashOn ? (gs.muzzleTimer / 0.055) : 0;

    // Animate detailed weapon pose (base stance + walk bob + sway + recoil + reload!)
    const bob = this.player.bobAmount;
    const bp = this.player.bobPhase;
    const bobX = Math.cos(bp) * 0.016 * bob;
    const bobY = Math.abs(Math.sin(bp)) * -0.018 * bob;
    const idleBreathY = Math.sin(this.time * 2.1) * 0.0035;

    // Draw-in drop curve
    const drawEase = 1 - Math.pow(1 - gs.drawProgress, 3);
    const drawDropY = (1 - drawEase) * -0.26;
    const drawPitch = (1 - drawEase) * -0.45;

    // Reload choreography offsets
    let relX = 0, relY = 0, relPitch = 0, relRoll = 0, magY = -0.095, boltExtra = 0;
    if (gs.reloading) {
      const t = clamp(gs.reloadTimer / RELOAD_TIME, 0, 1);
      const env = Math.sin(t * Math.PI);
      relRoll = env * 0.52;
      relPitch = env * 0.22;
      relY = env * -0.04;
      relX = env * -0.04;
      if (t < 0.35) {
        // Magazine slides down out of rifle
        magY = -0.095 - (t / 0.35) * 0.32;
      } else if (t < 0.55) {
        // Fresh magazine snaps upward into well
        const k = (t - 0.35) / 0.20;
        magY = -0.415 + Math.pow(k, 0.7) * 0.32;
      } else if (t >= 0.76 && t <= 0.94) {
        // Bolt rack pull back and release
        const b = Math.sin(((t - 0.76) / 0.18) * Math.PI);
        boltExtra = b * 0.085;
      }
    }

    // Adapt weapon framing smoothly for both Landscape and Portrait phone orientations (e.g. S24+)
    const aspect = this.renderer.width / Math.max(1, this.renderer.height);
    const portraitT = clamp((1.0 - aspect) / 0.55, 0, 1);
    const baseGunX = lerp(0.21, 0.085, portraitT);
    const baseGunY = lerp(-0.20, -0.175, portraitT);
    const baseGunZ = lerp(-0.36, -0.45, portraitT);

    const g = this.weapon.gun;
    g.setPos(
      baseGunX + bobX + gs.swayX + relX,
      baseGunY + bobY + idleBreathY + gs.swayY + drawDropY + relY,
      baseGunZ + gs.recoilZ
    );
    g.setRot(
      gs.recoilPitch + drawPitch + relPitch + gs.swayY * 0.6,
      -0.04 + gs.swayX * 0.8,
      -0.02 + relRoll - gs.swayX * 0.9
    );

    // Reciprocating bolt & magazine positions
    this.weapon.boltNode.position[2] = -0.12 + gs.boltOffset + boltExtra;
    this.weapon.magNode.position[1] = magY;
  }

  _startReload() {
    this.gunState.reloading = true;
    this.gunState.reloadTimer = 0;
    this.gunState.reloadStage = 0;
    this.audio.playReload('start');
    this._syncGunAmmoTexture(true);
  }

  _syncGunAmmoTexture(force) {
    const gs = this.gunState;
    if (!force && gs.ammo === gs.lastAmmoTexAmmo && gs.reloading === gs.lastAmmoTexReload && !gs.reloading) return;
    gs.lastAmmoTexAmmo = gs.ammo;
    gs.lastAmmoTexReload = gs.reloading;
    this.weapon.ammoDisplay.update(gs.ammo, MAX_AMMO, gs.reloading, gs.heat);
    this.renderer.updateTexture(this.weapon.ammoTex, this.weapon.ammoDisplay.canvas);
  }

  _firePulseRifle() {
    const gs = this.gunState;
    gs.ammo--;
    gs.fireCooldown = 0.115; // Crisp ~520 RPM sci-fi pulse rifle
    gs.recoilZ = Math.min(0.095, gs.recoilZ + 0.055);
    gs.recoilPitch = Math.min(0.14, gs.recoilPitch + 0.048);
    gs.boltOffset = 0.078;
    gs.heat = Math.min(1, gs.heat + 0.11);
    gs.muzzleTimer = 0.055;
    gs.crosshairSpread = Math.min(1, gs.crosshairSpread + 0.38);

    // Subtle actual camera kick upward (tiny, punchy, feels awesome without throwing off touch aim)
    this.player.pitch = clamp(this.player.pitch + 0.0045, -1.32, 1.32);

    this.audio.playShot(gs.heat);
    this._syncGunAmmoTexture(true);

    // Compute world ray from center crosshair (tiny spread that scales gently)
    const { orig, dir } = this._getAimRay();
    const spread = 0.004 + gs.heat * 0.008;
    dir[0] += randRange(-spread, spread);
    dir[1] += randRange(-spread, spread);
    dir[2] += randRange(-spread, spread);
    const dl = Math.hypot(dir[0], dir[1], dir[2]) || 1;
    dir[0] /= dl; dir[1] /= dl; dir[2] /= dl;

    // World-space approximate muzzle origin for crisp glowing laser tracer
    const p = this.player;
    const rightX = Math.cos(p.yaw), rightZ = Math.sin(p.yaw);
    const startX = orig[0] + rightX * 0.22 + dir[0] * 0.85;
    const startY = orig[1] - 0.15 + dir[1] * 0.85;
    const startZ = orig[2] + rightZ * 0.22 + dir[2] * 0.85;

    // Dynamic world muzzle flash light
    this.dynamicLights.push({
      x: startX, y: startY, z: startZ,
      range: 9.0, r: 0.1, g: 0.9, b: 1.0, intensity: 2.2,
      life: 0.06, maxLife: 0.06,
    });

    // Eject spinning glowing energy casing out the right side!
    this._spawnShellCasing(
      orig[0] + rightX * 0.28 + dir[0] * 0.32,
      orig[1] - 0.12 + dir[1] * 0.32,
      orig[2] + rightZ * 0.28 + dir[2] * 0.32,
      rightX * randRange(2.4, 3.6) + p.vx * 0.4,
      randRange(1.4, 2.4),
      rightZ * randRange(2.4, 3.6) + p.vz * 0.4
    );

    // Raycast against arena & enemies
    const hit = this._raycastShot(orig, dir, false);
    const hitDist = hit ? hit.dist : 75;
    const endX = orig[0] + dir[0] * hitDist;
    const endY = orig[1] + dir[1] * hitDist;
    const endZ = orig[2] + dir[2] * hitDist;

    this._spawnLaserTracer(startX, startY, startZ, endX, endY, endZ);

    if (hit) {
      if (hit.type === 'enemy') {
        this._damageEnemy(hit.enemy, hit.isCrit ? 52 : 26, hit.isCrit, endX, endY, endZ);
        this._spawnParticleBurst(endX, endY, endZ, hit.isCrit ? [1.0, 0.92, 0.2] : [0.1, 0.95, 1.0], hit.isCrit ? 14 : 8, 5.5);
      } else {
        // Wall / floor spark burst
        this._spawnParticleBurst(endX, endY, endZ, [0.15, 0.95, 1.0], 7, 4.2);
      }
    }

    // Auto-reload seamlessly if last round fired
    if (gs.ammo <= 0) {
      this._startReload();
    }
  }

  _raycastShot(orig, dir, checkOnly = false) {
    let bestDist = 90;
    let bestHit = null;

    // 1. Arena colliders + floor
    if (dir[1] < -1e-4) {
      const tFloor = -orig[1] / dir[1];
      if (tFloor > 0 && tFloor < bestDist) {
        bestDist = tFloor;
        bestHit = { type: 'world', dist: tFloor };
      }
    }
    for (const c of this.arena.colliders) {
      const t = rayIntersectAABB(orig, dir, c.minX, c.minY, c.minZ, c.maxX, c.maxY, c.maxZ);
      if (t > 0 && t < bestDist) {
        bestDist = t;
        bestHit = { type: 'world', dist: t };
      }
    }

    // 2. Enemies (generous, responsive hitboxes for touch play + dedicated headshot sphere!)
    const assistPad = this.controls.isTouchDevice && !checkOnly ? 0.12 : 0.04;
    for (const e of this.enemies) {
      if (e.hp <= 0 || e.spawnProgress < 0.4) continue;

      // Critical head / eye sphere check first
      const headWorldY = e.type === 'drone' ? (e.y + e.headY) : (e.y + e.headY);
      const tHead = rayIntersectSphere(orig, dir, e.x, headWorldY, e.z, e.headR + assistPad);
      if (tHead > 0 && tHead < bestDist) {
        bestDist = tHead;
        bestHit = { type: 'enemy', enemy: e, isCrit: true, dist: tHead };
        continue;
      }

      // Body cylinder/sphere check
      let tBody = -1;
      if (e.type === 'drone') {
        tBody = rayIntersectSphere(orig, dir, e.x, e.y, e.z, e.radius + assistPad);
      } else {
        tBody = rayIntersectCylinderY(orig, dir, e.x, e.z, e.y, e.y + e.height, e.radius + assistPad);
      }
      if (tBody > 0 && tBody < bestDist) {
        bestDist = tBody;
        bestHit = { type: 'enemy', enemy: e, isCrit: false, dist: tBody };
      }
    }

    return bestHit;
  }

  _damageEnemy(enemy, dmg, isCrit, hx, hy, hz) {
    enemy.hp -= dmg;
    enemy.hitFlash = 1.0;
    enemy.flinch = 1.0;

    this.ui.triggerHitmarker(isCrit, enemy.hp <= 0);
    this._spawnFloatingDamage(hx, hy + 0.2, hz, dmg, isCrit);

    if (enemy.hp <= 0) {
      this._killEnemy(enemy, isCrit);
    } else {
      this.audio.playHit(isCrit);
    }
  }

  _killEnemy(enemy, wasHeadshot) {
    this.audio.playKill();
    this.kills++;
    if (wasHeadshot) this.headshots++;
    this.combo++;
    this.comboTimer = 4.5;
    const mult = 1 + Math.min(4, Math.floor((this.combo - 1) / 2)) * 0.25;
    this.score += Math.round(enemy.scoreVal * (wasHeadshot ? 1.5 : 1) * mult);

    const cx = enemy.x;
    const cy = enemy.type === 'drone' ? enemy.y : enemy.y + enemy.height * 0.55;
    const cz = enemy.z;

    // Dramatic shatter explosion!
    this._spawnParticleBurst(cx, cy, cz, enemy.color, 30, 8.8);
    this._spawnParticleBurst(cx, cy, cz, [1.0, 0.95, 0.85], 12, 5.5);
    this._spawnShockwave(cx, cy, cz, enemy.color, enemy.type === 'juggernaut' ? 5.2 : 3.4);
    this.dynamicLights.push({
      x: cx, y: cy, z: cz,
      range: 14, r: enemy.color[0], g: enemy.color[1], b: enemy.color[2], intensity: 3.6,
      life: 0.35, maxLife: 0.35,
    });

    // Spawn spinning metallic/neon 3D debris chunks!
    const chunkCount = enemy.type === 'juggernaut' ? 14 : 9;
    for (let i = 0; i < chunkCount; i++) {
      const node = new SceneNode('debris');
      node.mesh = i % 3 === 0 ? this.models.meshes.chamfer : this.models.meshes.box;
      node.material = i % 2 === 0 ? enemy.model.coreMat : enemy.model.materials[0];
      const sc = randRange(0.14, enemy.type === 'juggernaut' ? 0.42 : 0.28);
      node.setScale(sc, sc * randRange(0.6, 1.4), sc);
      node.setPos(cx + randRange(-0.3, 0.3), cy + randRange(-0.3, 0.3), cz + randRange(-0.3, 0.3));
      this.vfxNode.add(node);
      const ang = Math.random() * Math.PI * 2;
      const spd = randRange(3.0, 8.5);
      this.debris.push({
        node,
        vx: Math.cos(ang) * spd,
        vy: randRange(2.5, 7.5),
        vz: Math.sin(ang) * spd,
        rx: randRange(-10, 10),
        ry: randRange(-10, 10),
        rz: randRange(-10, 10),
        life: randRange(0.85, 1.45),
        maxLife: 1.45,
      });
    }

    // Remove enemy node
    this.enemiesNode.remove(enemy.model.root);
    const idx = this.enemies.indexOf(enemy);
    if (idx >= 0) this.enemies.splice(idx, 1);
  }

  // =========================================================================
  // WAVE DIRECTOR & ENEMY AI
  // =========================================================================
  _updateWaveDirector(dt) {
    if (this.waveState === 'active') {
      const maxSimultaneous = Math.min(10, 4 + this.wave);
      if (this.spawnQueue.length > 0 && this.enemies.length < maxSimultaneous) {
        this.spawnTimer -= dt;
        if (this.spawnTimer <= 0) {
          const type = this.spawnQueue.shift();
          const pt = this._pickSpawnPoint();
          this._createEnemy(type, pt.x, pt.z, false);
          this.spawnTimer = Math.max(0.65, 1.55 - this.wave * 0.08);
        }
      }

      if (this.spawnQueue.length === 0 && this.enemies.length === 0) {
        // Wave cleared!
        this.waveState = 'intermission';
        this.waveTimer = 3.2;
        this.score += this.wave * 250;
        // Restore shield fully + +25 HP reward
        this.player.shield = this.player.maxShield;
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + 25);
        this.audio.playWaveClear();
        this.ui.showBanner(`WAVE ${String(this.wave).padStart(2, '0')} CLEARED`, `SHIELD RESTORED • +25 HP`, 'gold');
      }
    } else if (this.waveState === 'intermission') {
      this.waveTimer -= dt;
      if (this.waveTimer <= 0) {
        this._beginWave(this.wave + 1);
      }
    }
  }

  _updateEnemies(dt) {
    const px = this.player.x;
    const py = this.player.y + PLAYER_EYE_HEIGHT;
    const pz = this.player.z;

    for (const e of this.enemies) {
      // Spawn teleport-in materialization animation
      if (e.spawnProgress < 1) {
        e.spawnProgress = Math.min(1, e.spawnProgress + dt * 1.9);
        const s = 0.2 + 0.8 * e.spawnProgress;
        e.model.root.setScale(s, s, s);
      } else {
        e.model.root.setScale(1, 1, 1);
      }

      // Hit flash & flinch decay
      if (e.hitFlash > 0) {
        e.hitFlash = Math.max(0, e.hitFlash - dt * 7.5);
        for (const m of e.model.materials) m.hitFlash = e.hitFlash;
      }
      if (e.flinch > 0) e.flinch = Math.max(0, e.flinch - dt * 6.0);

      const dx = px - e.x;
      const dz = pz - e.z;
      const dist = Math.hypot(dx, dz) || 0.001;
      const toPlayerX = dx / dist;
      const toPlayerZ = dz / dist;

      // Smoothly turn to face player (+Z is model front)
      const desiredYaw = Math.atan2(dx, dz);
      let dYaw = desiredYaw - e.yaw;
      while (dYaw > Math.PI) dYaw -= Math.PI * 2;
      while (dYaw < -Math.PI) dYaw += Math.PI * 2;
      e.yaw += dYaw * Math.min(1, dt * 7.0);

      // Strafe cadence
      e.strafeTimer -= dt;
      if (e.strafeTimer <= 0) {
        e.strafeDir *= -1;
        e.strafeTimer = randRange(1.4, 3.2);
      }

      // Desired movement vector
      let moveX = 0, moveZ = 0;
      const prefDist = e.type === 'drone' ? 12.0 : e.type === 'juggernaut' ? 9.5 : 4.2;

      if (e.spawnProgress >= 0.85) {
        if (dist > prefDist + 1.5) {
          moveX += toPlayerX;
          moveZ += toPlayerZ;
        } else if (dist < prefDist - 2.0 && e.type !== 'stalker') {
          moveX -= toPlayerX * 0.7;
          moveZ -= toPlayerZ * 0.7;
        }
        // Tactical strafe
        const strafeWeight = e.type === 'drone' ? 0.85 : e.type === 'stalker' ? 0.48 : 0.25;
        moveX += (-toPlayerZ) * e.strafeDir * strafeWeight;
        moveZ += ( toPlayerX) * e.strafeDir * strafeWeight;

        // Soft separation from other enemies so they fan out cleanly
        for (const other of this.enemies) {
          if (other === e) continue;
          const ox = e.x - other.x;
          const oz = e.z - other.z;
          const od2 = ox * ox + oz * oz;
          const minSep = e.radius + other.radius + 1.0;
          if (od2 < minSep * minSep && od2 > 1e-4) {
            const od = Math.sqrt(od2);
            const push = (minSep - od) / minSep;
            moveX += (ox / od) * push * 1.4;
            moveZ += (oz / od) * push * 1.4;
          }
        }

        const ml = Math.hypot(moveX, moveZ);
        if (ml > 0.05) {
          const spd = e.speed * (1 - e.flinch * 0.35);
          e.x += (moveX / ml) * spd * dt;
          e.z += (moveZ / ml) * spd * dt;
        }
        if (e.type !== 'drone') {
          this._resolveCollisionsXZ(e, e.radius);
        } else {
          const h = this.arena.arenaHalf - 1.5;
          e.x = clamp(e.x, -h, h);
          e.z = clamp(e.z, -h, h);
        }
      }

      // ---- Procedural Articulated Limb & Chassis Animations ----
      const moving = e.spawnProgress >= 0.85;
      e.animPhase += dt * (e.type === 'stalker' ? 9.5 : e.type === 'juggernaut' ? 5.6 : 4.2);

      if (e.type === 'stalker') {
        const p = e.model.parts;
        const s = Math.sin(e.animPhase);
        const c = Math.cos(e.animPhase);
        const stride = moving ? 0.62 : 0.1;
        p.pelvis.position[1] = 1.0 + Math.abs(c) * 0.08 * (moving ? 1 : 0);
        p.torso.rotation[0] = (moving ? 0.18 : 0.04) - e.flinch * 0.25;
        p.torso.rotation[1] = s * 0.12;
        p.leftLeg.hip.rotation[0] = s * stride;
        p.leftLeg.shin.rotation[0] = Math.max(0, -c * 0.75);
        p.rightLeg.hip.rotation[0] = -s * stride;
        p.rightLeg.shin.rotation[0] = Math.max(0, c * 0.75);

        // Arms swing or raise to fire when telegraphing!
        const aimRaise = e.telegraphTimer > 0 ? 1.0 : 0.0;
        p.leftArm.rotation[0] = -s * 0.55 - 0.25;
        p.rightArm.rotation[0] = lerp(s * 0.5 - 0.3, -1.25, aimRaise);
        p.rightForearm.rotation[0] = lerp(-0.35, -0.15, aimRaise);
      } else if (e.type === 'drone') {
        const p = e.model.parts;
        e.y = e.baseHoverY + Math.sin(e.animPhase) * 0.34;
        p.gyroRing.rotation[1] += dt * 4.5;
        p.gyroRing.rotation[0] = Math.sin(e.animPhase * 0.7) * 0.3;
        p.body.rotation[2] = damp(p.body.rotation[2], -e.strafeDir * 0.24, 6, dt);
        p.body.rotation[0] = 0.12 - e.flinch * 0.28;
        const thScale = 0.85 + Math.sin(this.time * 26) * 0.22;
        p.thruster.setScale(0.28, 0.34 * thScale, 0.28);
      } else if (e.type === 'juggernaut') {
        const p = e.model.parts;
        const s = Math.sin(e.animPhase);
        const c = Math.cos(e.animPhase);
        p.pelvis.position[1] = 1.25 + Math.abs(c) * 0.07;
        p.torso.rotation[0] = 0.08 - e.flinch * 0.12;
        p.torso.rotation[2] = s * 0.05;
        p.leftLeg.hip.rotation[0] = s * 0.42;
        p.leftLeg.shin.rotation[0] = Math.max(0, -c * 0.45);
        p.rightLeg.hip.rotation[0] = -s * 0.42;
        p.rightLeg.shin.rotation[0] = Math.max(0, c * 0.45);
        p.leftArm.rotation[0] = -0.35 + s * 0.12;
        p.rightArm.rotation[0] = e.telegraphTimer > 0 || e.burstRemaining > 0 ? -1.15 : -0.55;
        // Spin rotary plasma cannon fast when telegraphing / firing!
        const spinSpd = (e.telegraphTimer > 0 || e.burstRemaining > 0) ? 16.0 : 2.5;
        p.cannonBarrel.rotation[2] += dt * spinSpd;
      }

      e.model.root.setPos(e.x, e.y, e.z);
      e.model.root.setRot(0, e.yaw, 0);

      // ---- Enemy Attacks (Telegraphed Ranged Plasma Bolts + Close Melee Strike) ----
      if (e.spawnProgress < 1) continue;

      // Stalker melee energy-blade strike if right on top of player
      if (e.type === 'stalker' && dist < 2.2) {
        e.fireTimer -= dt * 1.8;
        if (e.fireTimer <= 0) {
          e.fireTimer = 1.15;
          this._damagePlayer(14, e.x, e.z);
          this._spawnParticleBurst(e.x + toPlayerX * 0.7, 1.3, e.z + toPlayerZ * 0.7, e.color, 12, 4.5);
        }
        continue;
      }

      // Telegraph glow charge before firing
      if (e.telegraphTimer > 0) {
        e.telegraphTimer -= dt;
        e.model.coreMat.emissiveStrength = 2.4 + (1 - e.telegraphTimer / 0.45) * 3.0;
        if (e.telegraphTimer <= 0) {
          e.model.coreMat.emissiveStrength = 2.4;
          if (e.type === 'juggernaut') {
            e.burstRemaining = 3;
            e.burstDelay = 0;
          } else {
            this._fireEnemyProjectile(e, px, py - 0.15, pz);
          }
        }
      } else if (e.burstRemaining > 0) {
        e.burstDelay -= dt;
        if (e.burstDelay <= 0) {
          this._fireEnemyProjectile(e, px, py - 0.15, pz);
          e.burstRemaining--;
          e.burstDelay = 0.16;
        }
      } else {
        e.fireTimer -= dt;
        if (e.fireTimer <= 0 && dist < 34) {
          e.fireTimer = e.fireRate * randRange(0.85, 1.2);
          e.telegraphTimer = 0.42;
        }
      }
    }
  }

  _fireEnemyProjectile(enemy, tx, ty, tz) {
    const startX = enemy.x + Math.sin(enemy.yaw) * 0.65;
    const startY = enemy.type === 'drone' ? enemy.y - 0.08 : enemy.y + (enemy.type === 'juggernaut' ? 1.65 : 1.38);
    const startZ = enemy.z + Math.cos(enemy.yaw) * 0.65;

    let dx = tx - startX + randRange(-0.5, 0.5);
    let dy = ty - startY + randRange(-0.2, 0.2);
    let dz = tz - startZ + randRange(-0.5, 0.5);
    const len = Math.hypot(dx, dy, dz) || 1;
    dx /= len; dy /= len; dz /= len;

    const speed = enemy.type === 'drone' ? 19.5 : enemy.type === 'juggernaut' ? 16.5 : 17.5;
    const dmg = enemy.type === 'juggernaut' ? 16 : enemy.type === 'drone' ? 11 : 12;

    const node = new SceneNode('enemyBolt');
    node.mesh = this.models.meshes.sphereLow;
    node.material = enemy.type === 'drone'
      ? this.matEnemyBoltAmber
      : enemy.type === 'juggernaut'
        ? this.matEnemyBoltViolet
        : this.matEnemyBolt;
    const rad = enemy.type === 'juggernaut' ? 0.34 : 0.24;
    node.setScale(rad, rad, rad);
    node.setPos(startX, startY, startZ);
    this.vfxNode.add(node);

    this.projectiles.push({
      node,
      x: startX, y: startY, z: startZ,
      vx: dx * speed, vy: dy * speed, vz: dz * speed,
      dmg,
      color: enemy.color,
      originX: enemy.x, originZ: enemy.z,
      life: 3.5,
    });
    this.audio.playEnemyFire();
  }

  _updateProjectiles(dt) {
    const px = this.player.x;
    const py = this.player.y + 1.15;
    const pz = this.player.z;

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.life -= dt;
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      pr.z += pr.vz * dt;
      pr.node.setPos(pr.x, pr.y, pr.z);

      // Trail sparkle
      if (Math.random() < 0.65) {
        this.particles.push({
          x: pr.x, y: pr.y, z: pr.z,
          vx: randRange(-0.5, 0.5), vy: randRange(-0.5, 0.5), vz: randRange(-0.5, 0.5),
          r: pr.color[0], g: pr.color[1], b: pr.color[2], a: 0.85,
          size: 0.24, life: 0.18, maxLife: 0.18,
        });
      }

      // Check player hit
      const dPlayer = Math.hypot(pr.x - px, (pr.y - py) * 0.75, pr.z - pz);
      let remove = pr.life <= 0 || pr.y < 0.15;
      if (dPlayer < 0.82) {
        this._damagePlayer(pr.dmg, pr.originX, pr.originZ);
        this._spawnParticleBurst(pr.x, pr.y, pr.z, pr.color, 10, 4.0);
        remove = true;
      } else if (!remove && this._collidesAny(pr.x, pr.z, 0.15)) {
        // Check vertical height of cover barriers (projectiles can fly OVER waist-high cover!)
        for (const c of this.arena.colliders) {
          if (pr.x >= c.minX && pr.x <= c.maxX && pr.y >= c.minY && pr.y <= c.maxY && pr.z >= c.minZ && pr.z <= c.maxZ) {
            this._spawnParticleBurst(pr.x, pr.y, pr.z, pr.color, 8, 3.8);
            remove = true;
            break;
          }
        }
      }

      if (remove) {
        this.vfxNode.remove(pr.node);
        this.projectiles.splice(i, 1);
      }
    }
  }

  _damagePlayer(amount, sourceX, sourceZ) {
    if (this.state !== 'playing') return;
    const p = this.player;
    // Brief i-frames during dash!
    if (p.dashTimer > 0.04) return;

    p.timeSinceHit = 0;
    const hadShield = p.shield > 0;

    let remaining = amount;
    if (p.shield > 0) {
      const absorbed = Math.min(p.shield, remaining);
      p.shield -= absorbed;
      remaining -= absorbed;
    }
    if (remaining > 0) {
      p.hp = Math.max(0, p.hp - remaining);
    }

    this.renderer.damageFlash = Math.min(1, this.renderer.damageFlash + 0.72);
    this.audio.playPlayerHit(hadShield);

    // Directional hit indicator angle relative to player facing
    const dx = sourceX - p.x;
    const dz = sourceZ - p.z;
    const worldAng = Math.atan2(dx, -dz); // 0 = -Z forward
    const relAng = worldAng - p.yaw;
    this.damageIndicators.push({ angle: relAng, alpha: 1.0 });

    if (p.hp <= 0) {
      this.state = 'gameover';
      this.controls.setEnabled(false);
      if (document.pointerLockElement) document.exitPointerLock?.();
      this.ui.showGameOver({
        wave: this.wave,
        score: this.score,
        kills: this.kills,
        headshots: this.headshots,
      });
    }
  }

  // =========================================================================
  // VFX HELPERS (Laser Tracers, Shell Casings, Particles, Shockwaves)
  // =========================================================================
  _spawnLaserTracer(x0, y0, z0, x1, y1, z1) {
    const mx = (x0 + x1) * 0.5;
    const my = (y0 + y1) * 0.5;
    const mz = (z0 + z1) * 0.5;
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
    const len = Math.hypot(dx, dy, dz);
    if (len < 0.05) return;

    const yaw = Math.atan2(dx, dz);
    const pitch = -Math.asin(clamp(dy / len, -1, 1));

    const node = new SceneNode('tracer');
    node.mesh = this.models.meshes.box;
    node.material = this.matLaserPlayer;
    node.setPos(mx, my, mz);
    node.setRot(pitch, yaw, 0);
    node.setScale(0.036, 0.036, len);
    this.vfxNode.add(node);

    this.tracers.push({ node, life: 0.075, maxLife: 0.075, len });
  }

  _spawnShellCasing(x, y, z, vx, vy, vz) {
    const node = new SceneNode('shell');
    node.mesh = this.models.meshes.cyl8;
    node.material = this.matShell;
    node.setPos(x, y, z);
    node.setScale(0.025, 0.07, 0.025);
    this.vfxNode.add(node);
    this.debris.push({
      node, vx, vy, vz,
      rx: randRange(-14, 14), ry: randRange(-14, 14), rz: randRange(-14, 14),
      life: 0.55, maxLife: 0.55,
    });
  }

  _spawnShockwave(x, y, z, color, maxRadius) {
    const node = new SceneNode('shockwave');
    node.mesh = this.models.meshes.torus;
    node.material = createMaterial({
      color,
      emissive: color,
      emissiveStrength: 2.8,
      additive: true, transparent: true, depthWrite: false, unlit: true, alpha: 0.9,
    });
    node.setPos(x, y, z);
    node.setScale(0.3, 0.3, 0.3);
    this.vfxNode.add(node);
    this.shockwaves.push({ node, life: 0.42, maxLife: 0.42, maxRadius });
  }

  _spawnParticleBurst(x, y, z, color, count, speed) {
    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = randRange(-0.8, 1.1);
      const spd = randRange(speed * 0.35, speed);
      const life = randRange(0.25, 0.72);
      this.particles.push({
        x, y, z,
        vx: Math.cos(theta) * Math.cos(phi) * spd,
        vy: Math.sin(phi) * spd + 1.5,
        vz: Math.sin(theta) * Math.cos(phi) * spd,
        r: color[0], g: color[1], b: color[2], a: 1.0,
        size: randRange(0.22, 0.52),
        life, maxLife: life,
      });
    }
  }

  _spawnFloatingDamage(x, y, z, dmg, isCrit) {
    const el = this.ui.createFloatingNumber(dmg, isCrit);
    this.damageNumbers.push({ x, y, z, vy: 1.35, life: 0.72, maxLife: 0.72, el });
  }

  _updateAmbientParticles(dt) {
    for (const m of this.ambientMotes) {
      m.y += m.speed * dt;
      if (m.y > 10.0) m.y = 0.3;
    }
  }

  _updateVFX(dt) {
    this._updateAmbientParticles(dt);

    // Tracers
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i];
      tr.life -= dt;
      if (tr.life <= 0) {
        this.vfxNode.remove(tr.node);
        this.tracers.splice(i, 1);
      } else {
        const k = tr.life / tr.maxLife;
        tr.node.setScale(0.038 * k, 0.038 * k, tr.len);
      }
    }

    // 3D debris chunks & casings
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.life -= dt;
      if (d.life <= 0) {
        this.vfxNode.remove(d.node);
        this.debris.splice(i, 1);
        continue;
      }
      d.vy -= 17.0 * dt;
      d.node.position[0] += d.vx * dt;
      d.node.position[1] += d.vy * dt;
      d.node.position[2] += d.vz * dt;
      if (d.node.position[1] < 0.08) {
        d.node.position[1] = 0.08;
        d.vy = -d.vy * 0.42;
        d.vx *= 0.72;
        d.vz *= 0.72;
      }
      d.node.rotation[0] += d.rx * dt;
      d.node.rotation[1] += d.ry * dt;
      d.node.rotation[2] += d.rz * dt;
      if (d.life < 0.28) {
        const fade = d.life / 0.28;
        d.node.scale[0] *= 0.94 + 0.06 * fade;
        d.node.scale[1] *= 0.94 + 0.06 * fade;
        d.node.scale[2] *= 0.94 + 0.06 * fade;
      }
    }

    // Shockwave rings
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.vfxNode.remove(s.node);
        this.shockwaves.splice(i, 1);
      } else {
        const t = 1 - s.life / s.maxLife;
        const r = 0.4 + Math.pow(t, 0.65) * s.maxRadius;
        s.node.setScale(r, r * 0.3, r);
        s.node.material.alpha = (1 - t) * 0.9;
      }
    }

    // Glowing spark particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy -= 10.5 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < 0.05) { p.y = 0.05; p.vy = -p.vy * 0.35; }
      p.a = p.life / p.maxLife;
    }

    // Dynamic lights decay
    for (let i = this.dynamicLights.length - 1; i >= 0; i--) {
      const l = this.dynamicLights[i];
      l.life -= dt;
      if (l.life <= 0) this.dynamicLights.splice(i, 1);
    }

    // Directional hit indicators decay
    for (let i = this.damageIndicators.length - 1; i >= 0; i--) {
      this.damageIndicators[i].alpha -= dt * 1.4;
      if (this.damageIndicators[i].alpha <= 0) this.damageIndicators.splice(i, 1);
    }
  }

  _updateHUD(dt) {
    const totalLeft = this.enemies.length + this.spawnQueue.length;
    this.ui.updateHUD({
      hp: Math.ceil(this.player.hp),
      maxHp: this.player.maxHp,
      shield: Math.ceil(this.player.shield),
      maxShield: this.player.maxShield,
      ammo: this.gunState.ammo,
      maxAmmo: MAX_AMMO,
      reloading: this.gunState.reloading,
      reloadProgress: this.gunState.reloading ? clamp(this.gunState.reloadTimer / RELOAD_TIME, 0, 1) : 0,
      wave: this.wave,
      enemiesRemaining: totalLeft,
      score: this.score,
      combo: this.combo,
      dashReady: this.player.dashCooldown <= 0,
      dashProgress: clamp(1 - this.player.dashCooldown / 2.4, 0, 1),
      crosshairSpread: this.gunState.crosshairSpread,
      damageIndicators: this.damageIndicators,
      playerX: this.player.x,
      playerZ: this.player.z,
      playerYaw: this.player.yaw,
      enemies: this.enemies,
      arenaHalf: this.arena.arenaHalf,
    });

    // Update 3D-projected floating damage numbers
    const vp = this.renderer.viewProj;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    for (let i = this.damageNumbers.length - 1; i >= 0; i--) {
      const dn = this.damageNumbers[i];
      dn.life -= dt;
      dn.y += dn.vy * dt;
      if (dn.life <= 0) {
        dn.el.remove();
        this.damageNumbers.splice(i, 1);
        continue;
      }
      const w = Mat4.projectPoint(this._projOut, vp, dn.x, dn.y, dn.z);
      if (w > 0.1) {
        const sx = (this._projOut[0] * 0.5 + 0.5) * vw;
        const sy = (-this._projOut[1] * 0.5 + 0.5) * vh;
        dn.el.style.display = 'block';
        dn.el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -50%)`;
        dn.el.style.opacity = clamp(dn.life / (dn.maxLife * 0.45), 0, 1).toFixed(2);
      } else {
        dn.el.style.display = 'none';
      }
    }
  }

  _buildRenderParticles() {
    const out = this.particles.slice();
    for (const m of this.ambientMotes) {
      out.push({
        x: m.x + Math.sin(this.time * 0.6 + m.phase) * 0.6,
        y: m.y,
        z: m.z + Math.cos(this.time * 0.5 + m.phase) * 0.6,
        r: m.cyan ? 0.1 : 1.0,
        g: m.cyan ? 0.9 : 0.25,
        b: m.cyan ? 1.0 : 0.75,
        a: 0.48,
        size: 0.22,
      });
    }
    return out;
  }

  _buildRenderLights() {
    const out = [];
    for (const l of this.dynamicLights) {
      out.push({
        x: l.x, y: l.y, z: l.z,
        range: l.range,
        r: l.r, g: l.g, b: l.b,
        intensity: l.intensity * (l.life / l.maxLife),
      });
    }
    // Add enemy projectile glow lights (up to remaining slots)
    for (const pr of this.projectiles) {
      if (out.length >= 6) break;
      out.push({
        x: pr.x, y: pr.y, z: pr.z,
        range: 6.5, r: pr.color[0], g: pr.color[1], b: pr.color[2], intensity: 1.5,
      });
    }
    // Fill remaining light slots with static arena corner pylon beacons
    for (const sl of this.arena.staticLights) {
      if (out.length >= 8) break;
      out.push(sl);
    }
    return out;
  }

  _renderTitleAttract() {
    const ang = this.time * 0.22;
    this._camPos[0] = Math.sin(ang) * 16.5;
    this._camPos[1] = 4.6 + Math.sin(this.time * 0.5) * 0.8;
    this._camPos[2] = Math.cos(ang) * 16.5;
    this._camTarget[0] = 0;
    this._camTarget[1] = 1.8;
    this._camTarget[2] = -3.0;

    this.renderer.render({
      sceneRoot: this.sceneRoot,
      viewmodelRoot: null,
      cameraPos: this._camPos,
      cameraTarget: this._camTarget,
      fovDeg: 68,
      lights: this.arena.staticLights,
      particles: this._buildRenderParticles(),
      time: this.time,
    });
  }

  _renderGameplay() {
    const p = this.player;
    const bobY = Math.sin(p.bobPhase * 2) * 0.042 * p.bobAmount;
    const cp = Math.cos(p.pitch);
    const fx = Math.sin(p.yaw) * cp;
    const fy = Math.sin(p.pitch);
    const fz = -Math.cos(p.yaw) * cp;

    this._camPos[0] = p.x;
    this._camPos[1] = p.y + PLAYER_EYE_HEIGHT + bobY;
    this._camPos[2] = p.z;
    this._camTarget[0] = this._camPos[0] + fx;
    this._camTarget[1] = this._camPos[1] + fy;
    this._camTarget[2] = this._camPos[2] + fz;

    this.renderer.render({
      sceneRoot: this.sceneRoot,
      viewmodelRoot: this.weapon.root,
      cameraPos: this._camPos,
      cameraTarget: this._camTarget,
      fovDeg: p.fov,
      lights: this._buildRenderLights(),
      particles: this._buildRenderParticles(),
      time: this.time,
    });
  }
}
