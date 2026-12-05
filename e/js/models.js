// Detailed procedural 3D models for WAVE-FPS-NEON:
// - Articulated Sci-Fi Pulse Rifle viewmodel with live ammo screen & holo optic
// - 3 detailed articulated cyber-mech enemies (Stalker, Volt Drone, Aegis Juggernaut)
// - Rich Cyberpunk Neon Arena with cover, spinning energy pylons, overhead arches & distant skyline

import { SceneNode, createMaterial } from './renderer.js';
import {
  createBox,
  createChamferBox,
  createCylinder,
  createSphere,
  createTorus,
  createPlane,
  createQuadXY,
  makeFloorTexture,
  makeWallPanelTexture,
  makeMetalTexture,
  makeHoloSightTexture,
  createGunAmmoDisplay,
} from './geometry.js';

export class ModelLibrary {
  constructor(renderer) {
    this.renderer = renderer;

    // Shared GPU meshes (minimal VRAM, maximum smoothness)
    this.meshes = {
      box: renderer.createMesh(createBox(1, 1, 1)),
      chamfer: renderer.createMesh(createChamferBox(1, 1, 1, 0.14)),
      chamferSlim: renderer.createMesh(createChamferBox(1, 1, 1, 0.07)),
      cyl16: renderer.createMesh(createCylinder(0.5, 0.5, 1, 16)),
      cyl8: renderer.createMesh(createCylinder(0.5, 0.5, 1, 8)),
      cone8: renderer.createMesh(createCylinder(0.08, 0.5, 1, 8)),
      taperCyl: renderer.createMesh(createCylinder(0.34, 0.5, 1, 12)),
      sphere: renderer.createMesh(createSphere(0.5, 16, 12)),
      sphereLow: renderer.createMesh(createSphere(0.5, 10, 8)),
      torus: renderer.createMesh(createTorus(0.5, 0.08, 8, 24)),
      torusThick: renderer.createMesh(createTorus(0.5, 0.14, 10, 20)),
      plane: renderer.createMesh(createPlane(1, 1, 1, 1)),
      quad: renderer.createMesh(createQuadXY(1, 1)),
    };

    // Shared procedural textures
    this.textures = {
      floor: renderer.createTexture(makeFloorTexture(), { repeat: true }),
      wall: renderer.createTexture(makeWallPanelTexture(), { repeat: true }),
      metal: renderer.createTexture(makeMetalTexture(), { repeat: true }),
      holoSight: renderer.createTexture(makeHoloSightTexture(), { repeat: false, mipmap: false }),
    };
  }

  part(parent, meshKey, mat, pos = [0, 0, 0], scale = [1, 1, 1], rot = [0, 0, 0], name = '') {
    const n = new SceneNode(name);
    n.mesh = this.meshes[meshKey];
    n.material = mat;
    n.setPos(pos[0], pos[1], pos[2]);
    n.setScale(scale[0], scale[1], scale[2]);
    n.setRot(rot[0], rot[1], rot[2]);
    if (parent) parent.add(n);
    return n;
  }

  // =========================================================================
  // 1. DETAILED SCI-FI PULSE RIFLE VIEWMODEL ("VX-9 NEON PULSE")
  // =========================================================================
  createPulseRifle() {
    const root = new SceneNode('weaponRoot');
    root.muzzleLight = 0;

    // Pivot inside root for recoil, bob, sway, reload animations
    const gun = new SceneNode('gunBody');
    root.add(gun);

    const gunmetal = createMaterial({
      color: [0.22, 0.27, 0.36],
      roughness: 0.32,
      metalness: 0.78,
      rimColor: [0.0, 0.85, 1.0],
      rimPower: 0.42,
      texture: this.textures.metal,
      uvScale: [2, 2],
    });
    const darkCarbon = createMaterial({
      color: [0.10, 0.13, 0.19],
      roughness: 0.58,
      metalness: 0.42,
      rimColor: [0.2, 0.55, 0.9],
      rimPower: 0.22,
    });
    const chromeTrim = createMaterial({
      color: [0.58, 0.68, 0.82],
      roughness: 0.18,
      metalness: 0.92,
      rimColor: [0.5, 0.95, 1.0],
      rimPower: 0.48,
    });
    const cyanGlow = createMaterial({
      color: [0.1, 0.95, 1.0],
      emissive: [0.0, 0.95, 1.0],
      emissiveStrength: 1.9,
      roughness: 0.15,
      metalness: 0.1,
    });
    const magentaAccent = createMaterial({
      color: [1.0, 0.2, 0.58],
      emissive: [1.0, 0.16, 0.55],
      emissiveStrength: 1.7,
      roughness: 0.2,
    });
    // Dynamic heat coil material (transitions cyan -> molten orange-magenta as rapid fire heats it)
    const coilMat = createMaterial({
      color: [0.1, 0.92, 1.0],
      emissive: [0.05, 0.92, 1.0],
      emissiveStrength: 1.8,
      roughness: 0.15,
    });

    // Live rear ammo display
    const ammoDisplay = createGunAmmoDisplay();
    const ammoTex = this.renderer.createTexture(ammoDisplay.canvas, { repeat: false, mipmap: false });
    const ammoMat = createMaterial({
      color: [1, 1, 1],
      emissive: [0.25, 0.4, 0.5],
      emissiveStrength: 0.85,
      texture: ammoTex,
      unlit: true,
    });

    // Main sculpted upper receiver (pointing along -Z)
    this.part(gun, 'chamfer', gunmetal, [0, 0.015, -0.14], [0.095, 0.092, 0.46]);
    // Lower receiver & trigger housing
    this.part(gun, 'chamferSlim', darkCarbon, [0, -0.045, -0.08], [0.078, 0.058, 0.34]);
    // Angled sleek side armor cheeks (left & right)
    this.part(gun, 'chamferSlim', gunmetal, [-0.052, 0.005, -0.18], [0.018, 0.055, 0.36], [0, 0, 0.18]);
    this.part(gun, 'chamferSlim', gunmetal, [ 0.052, 0.005, -0.18], [0.018, 0.055, 0.36], [0, 0, -0.18]);
    // Glowing side energy strips
    this.part(gun, 'box', cyanGlow, [-0.056, 0.022, -0.22], [0.006, 0.010, 0.28]);
    this.part(gun, 'box', cyanGlow, [ 0.056, 0.022, -0.22], [0.006, 0.010, 0.28]);
    // Magenta rear status strip
    this.part(gun, 'box', magentaAccent, [-0.053, -0.015, 0.02], [0.007, 0.012, 0.06]);
    this.part(gun, 'box', magentaAccent, [ 0.053, -0.015, 0.02], [0.007, 0.012, 0.06]);

    // Rear cheek stock extending back toward player shoulder
    this.part(gun, 'chamfer', darkCarbon, [0, -0.01, 0.17], [0.074, 0.085, 0.22]);
    this.part(gun, 'box', gunmetal, [0, 0.036, 0.14], [0.066, 0.018, 0.15]);

    // Rear angled holographic ammo counter bezel + live screen
    const screenPivot = new SceneNode('ammoScreen');
    screenPivot.setPos(0, 0.052, 0.075);
    screenPivot.setRot(-0.34, 0, 0);
    gun.add(screenPivot);
    this.part(screenPivot, 'chamferSlim', darkCarbon, [0, 0, 0], [0.088, 0.052, 0.018]);
    this.part(screenPivot, 'quad', ammoMat, [0, 0, 0.011], [0.076, 0.040, 1]);

    // Ventilated forward barrel shroud
    this.part(gun, 'chamfer', darkCarbon, [0, 0.012, -0.49], [0.082, 0.080, 0.28]);
    // Shroud top vents (ribbed slats)
    for (let i = 0; i < 5; i++) {
      this.part(gun, 'box', gunmetal, [0, 0.054, -0.39 - i * 0.048], [0.062, 0.012, 0.022]);
    }
    // Glowing inner plasma cooling coils visible through the shroud sides & top!
    this.part(gun, 'cyl16', coilMat, [0, 0.022, -0.50], [0.044, 0.26, 0.044], [Math.PI * 0.5, 0, 0]);
    for (let i = 0; i < 4; i++) {
      this.part(gun, 'torus', coilMat, [0, 0.022, -0.41 - i * 0.055], [0.072, 0.072, 0.072], [Math.PI * 0.5, 0, 0]);
    }

    // Twin precision chrome inner barrels + heavy vented muzzle brake
    this.part(gun, 'cyl16', chromeTrim, [0, 0.024, -0.68], [0.026, 0.20, 0.026], [Math.PI * 0.5, 0, 0]);
    this.part(gun, 'cyl16', darkCarbon, [0, -0.014, -0.62], [0.020, 0.14, 0.020], [Math.PI * 0.5, 0, 0]);
    // Muzzle brake compensator
    this.part(gun, 'chamfer', gunmetal, [0, 0.024, -0.78], [0.046, 0.046, 0.085]);
    this.part(gun, 'box', cyanGlow, [0, 0.024, -0.822], [0.032, 0.032, 0.008]);

    // Tactical underbarrel foregrip & trigger guard
    this.part(gun, 'chamferSlim', darkCarbon, [0, -0.075, -0.42], [0.042, 0.095, 0.052], [0.28, 0, 0]);
    this.part(gun, 'chamferSlim', darkCarbon, [0, -0.115, 0.03], [0.048, 0.135, 0.062], [-0.26, 0, 0]);
    this.part(gun, 'box', darkCarbon, [0, -0.092, -0.05], [0.024, 0.012, 0.095]);

    // Left tactical laser module
    this.part(gun, 'chamferSlim', darkCarbon, [-0.064, 0.008, -0.48], [0.032, 0.034, 0.12]);
    this.part(gun, 'cyl8', magentaAccent, [-0.068, 0.012, -0.545], [0.012, 0.012, 0.012], [Math.PI * 0.5, 0, 0]);

    // Top Picatinny Rail
    this.part(gun, 'box', darkCarbon, [0, 0.066, -0.14], [0.044, 0.012, 0.36]);
    for (let i = 0; i < 8; i++) {
      this.part(gun, 'box', chromeTrim, [0, 0.073, -0.02 - i * 0.038], [0.046, 0.006, 0.016]);
    }

    // Holographic Reflex Optic Sight (housing + glowing lens!)
    const optic = new SceneNode('holoOptic');
    optic.setPos(0, 0.085, -0.14);
    gun.add(optic);
    // Base mount
    this.part(optic, 'chamferSlim', darkCarbon, [0, 0, 0], [0.062, 0.022, 0.11]);
    // Left & right armored optic pillars + top arch
    this.part(optic, 'box', gunmetal, [-0.030, 0.036, 0], [0.010, 0.064, 0.072], [0, 0, -0.08]);
    this.part(optic, 'box', gunmetal, [ 0.030, 0.036, 0], [0.010, 0.064, 0.072], [0, 0,  0.08]);
    this.part(optic, 'chamferSlim', gunmetal, [0, 0.068, 0], [0.062, 0.012, 0.074]);
    this.part(optic, 'box', cyanGlow, [0, 0.075, -0.01], [0.038, 0.005, 0.014]);
    // Transparent glowing holographic reticle glass inside sight!
    const holoGlassMat = createMaterial({
      color: [1, 1, 1],
      emissive: [0.15, 0.95, 1.0],
      emissiveStrength: 1.5,
      texture: this.textures.holoSight,
      transparent: true,
      additive: true,
      depthWrite: false,
      doubleSided: true,
      unlit: true,
      alpha: 0.92,
    });
    this.part(optic, 'quad', holoGlassMat, [0, 0.036, 0.005], [0.052, 0.052, 1]);

    // Reciprocating Charging Bolt Carrier (animates backward on every shot!)
    const boltNode = new SceneNode('boltCarrier');
    boltNode.setPos(0.052, 0.038, -0.12);
    gun.add(boltNode);
    this.part(boltNode, 'box', chromeTrim, [0, 0, 0], [0.024, 0.020, 0.095]);
    this.part(boltNode, 'cyl8', cyanGlow, [0.022, 0, 0.015], [0.014, 0.032, 0.014], [0, 0, Math.PI * 0.5]);

    // Detachable Energy-Cell Magazine (animates out/in during reload!)
    const magNode = new SceneNode('magazine');
    magNode.setPos(0, -0.095, -0.21);
    magNode.setRot(0.22, 0, 0);
    gun.add(magNode);
    this.part(magNode, 'chamferSlim', darkCarbon, [0, -0.04, 0], [0.054, 0.145, 0.078]);
    this.part(magNode, 'box', cyanGlow, [-0.028, -0.04, 0], [0.007, 0.10, 0.024]);
    this.part(magNode, 'box', cyanGlow, [ 0.028, -0.04, 0], [0.007, 0.10, 0.024]);
    this.part(magNode, 'box', gunmetal, [0, -0.115, 0], [0.062, 0.018, 0.088]);

    // Multi-plane additive glowing Muzzle Flash Star
    const muzzleFlashNode = new SceneNode('muzzleFlash');
    muzzleFlashNode.setPos(0, 0.024, -0.87);
    muzzleFlashNode.visible = false;
    gun.add(muzzleFlashNode);
    const flashMat = createMaterial({
      color: [0.65, 0.98, 1.0],
      emissive: [0.25, 0.95, 1.0],
      emissiveStrength: 3.2,
      additive: true,
      transparent: true,
      depthWrite: false,
      doubleSided: true,
      unlit: true,
      alpha: 0.92,
    });
    const flashCoreMat = createMaterial({
      color: [1.0, 1.0, 1.0],
      emissive: [1.0, 0.95, 0.8],
      emissiveStrength: 3.8,
      additive: true,
      transparent: true,
      depthWrite: false,
      unlit: true,
    });
    this.part(muzzleFlashNode, 'sphereLow', flashCoreMat, [0, 0, 0], [0.085, 0.085, 0.15]);
    this.part(muzzleFlashNode, 'box', flashMat, [0, 0, -0.04], [0.24, 0.028, 0.028]);
    this.part(muzzleFlashNode, 'box', flashMat, [0, 0, -0.04], [0.028, 0.24, 0.028]);
    this.part(muzzleFlashNode, 'box', flashMat, [0, 0, -0.04], [0.18, 0.022, 0.022], [0, 0, Math.PI * 0.25]);
    this.part(muzzleFlashNode, 'box', flashMat, [0, 0, -0.04], [0.18, 0.022, 0.022], [0, 0, -Math.PI * 0.25]);

    return {
      root,
      gun,
      boltNode,
      magNode,
      muzzleFlashNode,
      coilMat,
      ammoDisplay,
      ammoTex,
    };
  }

  // =========================================================================
  // 2A. ENEMY ARCHETYPE 1: NEON STALKER (Articulated Cyber-Assassin Mech)
  // =========================================================================
  createStalkerModel() {
    const root = new SceneNode('stalker');
    const materials = [];
    const track = (m) => { materials.push(m); return m; };

    const armorDark = track(createMaterial({
      color: [0.13, 0.14, 0.22],
      roughness: 0.34,
      metalness: 0.72,
      rimColor: [1.0, 0.18, 0.58],
      rimPower: 0.55,
      texture: this.textures.metal,
    }));
    const armorPlate = track(createMaterial({
      color: [0.24, 0.22, 0.34],
      roughness: 0.28,
      metalness: 0.82,
      rimColor: [1.0, 0.25, 0.65],
      rimPower: 0.65,
    }));
    const neonCore = track(createMaterial({
      color: [1.0, 0.15, 0.52],
      emissive: [1.0, 0.12, 0.52],
      emissiveStrength: 2.3,
      roughness: 0.15,
    }));
    const visorGlow = track(createMaterial({
      color: [1.0, 0.35, 0.45],
      emissive: [1.0, 0.18, 0.38],
      emissiveStrength: 2.8,
      roughness: 0.1,
    }));

    // Pelvis / Hip root (height ~1.0m)
    const pelvis = new SceneNode('pelvis');
    pelvis.setPos(0, 1.0, 0);
    root.add(pelvis);
    this.part(pelvis, 'chamfer', armorDark, [0, 0, 0], [0.42, 0.22, 0.28]);

    // Torso
    const torso = new SceneNode('torso');
    torso.setPos(0, 0.16, 0);
    pelvis.add(torso);
    this.part(torso, 'chamfer', armorPlate, [0, 0.26, 0], [0.56, 0.46, 0.34]);
    // Ribbed armored waist
    this.part(torso, 'cyl8', armorDark, [0, 0.02, 0], [0.34, 0.22, 0.26]);
    // Glowing chest reactor core (front & back!)
    this.part(torso, 'sphereLow', neonCore, [0, 0.28, 0.16], [0.20, 0.20, 0.12]);
    this.part(torso, 'torus', armorDark, [0, 0.28, 0.17], [0.24, 0.24, 0.24], [Math.PI * 0.5, 0, 0]);
    this.part(torso, 'box', neonCore, [0, 0.28, -0.17], [0.16, 0.24, 0.05]);
    // Swept dorsal cyber-wings / fins on back
    this.part(torso, 'chamferSlim', armorPlate, [-0.22, 0.44, -0.22], [0.06, 0.38, 0.16], [-0.45, 0, 0.28]);
    this.part(torso, 'chamferSlim', armorPlate, [ 0.22, 0.44, -0.22], [0.06, 0.38, 0.16], [-0.45, 0, -0.28]);
    this.part(torso, 'box', neonCore, [-0.24, 0.46, -0.24], [0.02, 0.32, 0.04], [-0.45, 0, 0.28]);
    this.part(torso, 'box', neonCore, [ 0.24, 0.46, -0.24], [0.02, 0.32, 0.04], [-0.45, 0, -0.28]);

    // Head (clear headshot target!)
    const head = new SceneNode('head');
    head.setPos(0, 0.58, 0.02);
    torso.add(head);
    this.part(head, 'cyl8', armorDark, [0, -0.06, 0], [0.14, 0.12, 0.14]);
    this.part(head, 'chamfer', armorPlate, [0, 0.10, 0], [0.30, 0.28, 0.34]);
    // Glowing wrap-around predator visor
    this.part(head, 'box', visorGlow, [0, 0.11, 0.155], [0.28, 0.075, 0.06]);
    // Swept cyber antennae
    this.part(head, 'box', armorDark, [-0.14, 0.24, -0.06], [0.03, 0.22, 0.04], [-0.45, 0, 0.22]);
    this.part(head, 'box', armorDark, [ 0.14, 0.24, -0.06], [0.03, 0.22, 0.04], [-0.45, 0, -0.22]);

    // Left Arm (Energy Blade Claw)
    const leftArm = new SceneNode('leftArm');
    leftArm.setPos(-0.37, 0.42, 0);
    torso.add(leftArm);
    this.part(leftArm, 'chamfer', armorPlate, [-0.04, 0.04, 0], [0.22, 0.18, 0.24], [0, 0, 0.25]);
    this.part(leftArm, 'cyl8', armorDark, [0, -0.18, 0], [0.12, 0.30, 0.12]);
    this.part(leftArm, 'sphereLow', neonCore, [0, -0.34, 0], [0.13, 0.13, 0.13]);
    const leftForearm = new SceneNode('leftForearm');
    leftForearm.setPos(0, -0.34, 0);
    leftArm.add(leftForearm);
    this.part(leftForearm, 'chamferSlim', armorPlate, [0, -0.18, 0.04], [0.13, 0.32, 0.15], [-0.2, 0, 0]);
    // Glowing forearm energy blade
    this.part(leftForearm, 'box', neonCore, [-0.06, -0.36, 0.18], [0.03, 0.09, 0.42], [0.25, 0, 0]);

    // Right Arm (Plasma Pulse Gauntlet)
    const rightArm = new SceneNode('rightArm');
    rightArm.setPos(0.37, 0.42, 0);
    torso.add(rightArm);
    this.part(rightArm, 'chamfer', armorPlate, [0.04, 0.04, 0], [0.22, 0.18, 0.24], [0, 0, -0.25]);
    this.part(rightArm, 'cyl8', armorDark, [0, -0.18, 0], [0.12, 0.30, 0.12]);
    this.part(rightArm, 'sphereLow', neonCore, [0, -0.34, 0], [0.13, 0.13, 0.13]);
    const rightForearm = new SceneNode('rightForearm');
    rightForearm.setPos(0, -0.34, 0);
    rightArm.add(rightForearm);
    this.part(rightForearm, 'chamferSlim', armorPlate, [0, -0.16, 0.08], [0.14, 0.30, 0.18], [-0.4, 0, 0]);
    this.part(rightForearm, 'cyl8', neonCore, [0, -0.24, 0.24], [0.09, 0.28, 0.09], [Math.PI * 0.5, 0, 0]);

    // Left & Right Articulated Legs
    const makeLeg = (xSign, name) => {
      const hip = new SceneNode(name);
      hip.setPos(xSign * 0.16, -0.05, 0);
      pelvis.add(hip);
      this.part(hip, 'chamferSlim', armorPlate, [0, -0.24, 0], [0.17, 0.44, 0.20]);
      this.part(hip, 'sphereLow', neonCore, [0, -0.47, 0.04], [0.14, 0.14, 0.14]);
      const shin = new SceneNode(name + 'Shin');
      shin.setPos(0, -0.47, 0);
      hip.add(shin);
      this.part(shin, 'chamferSlim', armorDark, [0, -0.24, -0.02], [0.14, 0.44, 0.17]);
      this.part(shin, 'box', neonCore, [xSign * 0.075, -0.24, 0], [0.02, 0.28, 0.04]);
      this.part(shin, 'chamferSlim', armorPlate, [0, -0.46, 0.06], [0.18, 0.11, 0.30]);
      return { hip, shin };
    };

    const leftLeg = makeLeg(-1, 'leftLeg');
    const rightLeg = makeLeg(1, 'rightLeg');

    return {
      root,
      materials,
      coreMat: neonCore,
      parts: { pelvis, torso, head, leftArm, leftForearm, rightArm, rightForearm, leftLeg, rightLeg },
    };
  }

  // =========================================================================
  // 2B. ENEMY ARCHETYPE 2: VOLT STRIKER (Hovering Cyber-Wasp Drone)
  // =========================================================================
  createDroneModel() {
    const root = new SceneNode('drone');
    const materials = [];
    const track = (m) => { materials.push(m); return m; };

    const hullMat = track(createMaterial({
      color: [0.16, 0.20, 0.30],
      roughness: 0.26,
      metalness: 0.85,
      rimColor: [1.0, 0.65, 0.08],
      rimPower: 0.62,
      texture: this.textures.metal,
    }));
    const darkMat = track(createMaterial({
      color: [0.08, 0.10, 0.16],
      roughness: 0.5,
      metalness: 0.55,
      rimColor: [1.0, 0.5, 0.1],
      rimPower: 0.35,
    }));
    const amberGlow = track(createMaterial({
      color: [1.0, 0.62, 0.08],
      emissive: [1.0, 0.52, 0.04],
      emissiveStrength: 2.5,
      roughness: 0.1,
    }));
    const eyeGlow = track(createMaterial({
      color: [1.0, 0.92, 0.35],
      emissive: [1.0, 0.45, 0.08],
      emissiveStrength: 3.1,
      roughness: 0.08,
    }));

    const body = new SceneNode('droneBody');
    root.add(body);

    // Armored central chassis + top crest
    this.part(body, 'sphere', hullMat, [0, 0, 0], [0.76, 0.58, 0.82]);
    this.part(body, 'chamfer', darkMat, [0, 0.24, -0.05], [0.46, 0.18, 0.68]);
    this.part(body, 'box', amberGlow, [0, 0.34, -0.05], [0.10, 0.04, 0.52]);

    // Glowing front cyclops eye lens (critical hit spot!)
    this.part(body, 'cyl16', darkMat, [0, 0.02, 0.38], [0.34, 0.10, 0.34], [Math.PI * 0.5, 0, 0]);
    this.part(body, 'sphereLow', eyeGlow, [0, 0.02, 0.41], [0.24, 0.24, 0.14]);

    // Spinning gyroscopic neon stabilizer ring around body
    const gyroRing = new SceneNode('gyroRing');
    body.add(gyroRing);
    this.part(gyroRing, 'torus', amberGlow, [0, 0, 0], [1.18, 1.18, 1.18]);
    this.part(gyroRing, 'box', hullMat, [0.58, 0, 0], [0.16, 0.10, 0.10]);
    this.part(gyroRing, 'box', hullMat, [-0.58, 0, 0], [0.16, 0.10, 0.10]);

    // Swept left & right hover wings
    const leftWing = new SceneNode('leftWing');
    leftWing.setPos(-0.48, 0.08, -0.06);
    body.add(leftWing);
    this.part(leftWing, 'chamferSlim', hullMat, [-0.36, 0.06, 0], [0.76, 0.09, 0.36], [0, 0.22, 0.24]);
    this.part(leftWing, 'box', amberGlow, [-0.42, 0.10, 0.16], [0.68, 0.03, 0.04], [0, 0.22, 0.24]);
    // Under-wing plasma cannon
    this.part(leftWing, 'cyl8', darkMat, [-0.26, -0.14, 0.22], [0.10, 0.42, 0.10], [Math.PI * 0.5, 0, 0]);
    this.part(leftWing, 'cyl8', amberGlow, [-0.26, -0.14, 0.44], [0.07, 0.06, 0.07], [Math.PI * 0.5, 0, 0]);

    const rightWing = new SceneNode('rightWing');
    rightWing.setPos(0.48, 0.08, -0.06);
    body.add(rightWing);
    this.part(rightWing, 'chamferSlim', hullMat, [0.36, 0.06, 0], [0.76, 0.09, 0.36], [0, -0.22, -0.24]);
    this.part(rightWing, 'box', amberGlow, [0.42, 0.10, 0.16], [0.68, 0.03, 0.04], [0, -0.22, -0.24]);
    this.part(rightWing, 'cyl8', darkMat, [0.26, -0.14, 0.22], [0.10, 0.42, 0.10], [Math.PI * 0.5, 0, 0]);
    this.part(rightWing, 'cyl8', amberGlow, [0.26, -0.14, 0.44], [0.07, 0.06, 0.07], [Math.PI * 0.5, 0, 0]);

    // Pulsing bottom hover jet cone
    const thruster = this.part(body, 'cone8', amberGlow, [0, -0.44, -0.04], [0.28, 0.34, 0.28], [Math.PI, 0, 0]);

    return {
      root,
      materials,
      coreMat: amberGlow,
      parts: { body, gyroRing, leftWing, rightWing, thruster },
    };
  }

  // =========================================================================
  // 2C. ENEMY ARCHETYPE 3: AEGIS JUGGERNAUT (Heavy Armored Enforcer Mech)
  // =========================================================================
  createJuggernautModel() {
    const root = new SceneNode('juggernaut');
    const materials = [];
    const track = (m) => { materials.push(m); return m; };

    const heavyArmor = track(createMaterial({
      color: [0.15, 0.13, 0.26],
      roughness: 0.30,
      metalness: 0.84,
      rimColor: [0.68, 0.22, 1.0],
      rimPower: 0.68,
      texture: this.textures.metal,
    }));
    const darkFrame = track(createMaterial({
      color: [0.08, 0.08, 0.14],
      roughness: 0.52,
      metalness: 0.60,
      rimColor: [0.55, 0.2, 1.0],
      rimPower: 0.35,
    }));
    const violetCore = track(createMaterial({
      color: [0.75, 0.2, 1.0],
      emissive: [0.72, 0.12, 1.0],
      emissiveStrength: 2.5,
      roughness: 0.12,
    }));
    const visorMat = track(createMaterial({
      color: [1.0, 0.2, 0.45],
      emissive: [1.0, 0.15, 0.35],
      emissiveStrength: 3.0,
    }));
    const holoShieldMat = track(createMaterial({
      color: [0.55, 0.2, 1.0],
      emissive: [0.62, 0.18, 1.0],
      emissiveStrength: 1.8,
      transparent: true,
      additive: true,
      depthWrite: false,
      doubleSided: true,
      alpha: 0.48,
    }));

    // Massive pelvis (height 1.25m, total height ~2.55m)
    const pelvis = new SceneNode('pelvis');
    pelvis.setPos(0, 1.25, 0);
    root.add(pelvis);
    this.part(pelvis, 'chamfer', darkFrame, [0, 0, 0], [0.72, 0.32, 0.48]);

    // Dreadnought Torso
    const torso = new SceneNode('torso');
    torso.setPos(0, 0.22, 0);
    pelvis.add(torso);
    this.part(torso, 'chamfer', heavyArmor, [0, 0.42, 0], [1.06, 0.78, 0.66]);
    // Chest reactor core + glowing grille
    this.part(torso, 'sphere', violetCore, [0, 0.42, 0.31], [0.34, 0.34, 0.18]);
    this.part(torso, 'torusThick', darkFrame, [0, 0.42, 0.32], [0.42, 0.42, 0.42], [Math.PI * 0.5, 0, 0]);
    // Back reactor exhaust stacks
    this.part(torso, 'cyl8', darkFrame, [-0.28, 0.68, -0.34], [0.18, 0.52, 0.18], [-0.2, 0, 0]);
    this.part(torso, 'cyl8', darkFrame, [ 0.28, 0.68, -0.34], [0.18, 0.52, 0.18], [-0.2, 0, 0]);
    this.part(torso, 'cyl8', violetCore, [-0.28, 0.94, -0.40], [0.14, 0.08, 0.14], [-0.2, 0, 0]);
    this.part(torso, 'cyl8', violetCore, [ 0.28, 0.94, -0.40], [0.14, 0.08, 0.14], [-0.2, 0, 0]);

    // Heavy Crested Helmet Head (critical weakpoint!)
    const head = new SceneNode('head');
    head.setPos(0, 0.86, 0.06);
    torso.add(head);
    this.part(head, 'chamfer', heavyArmor, [0, 0.14, 0], [0.42, 0.36, 0.44]);
    this.part(head, 'box', visorMat, [0, 0.15, 0.21], [0.34, 0.09, 0.07]);
    this.part(head, 'chamferSlim', heavyArmor, [0, 0.34, -0.02], [0.10, 0.14, 0.42]);

    // Left Arm + Glowing Holo Buckler Shield
    const leftArm = new SceneNode('leftArm');
    leftArm.setPos(-0.68, 0.62, 0);
    torso.add(leftArm);
    this.part(leftArm, 'chamfer', heavyArmor, [-0.08, 0.10, 0], [0.44, 0.34, 0.46], [0, 0, 0.18]);
    this.part(leftArm, 'box', violetCore, [-0.28, 0.12, 0], [0.05, 0.20, 0.32], [0, 0, 0.18]);
    this.part(leftArm, 'cyl8', darkFrame, [-0.04, -0.24, 0], [0.22, 0.42, 0.22]);
    const leftForearm = new SceneNode('leftForearm');
    leftForearm.setPos(-0.04, -0.46, 0);
    leftArm.add(leftForearm);
    this.part(leftForearm, 'chamfer', heavyArmor, [0, -0.18, 0.12], [0.26, 0.40, 0.28], [-0.45, 0, 0]);
    // Holographic energy buckler shield!
    this.part(leftForearm, 'chamferSlim', holoShieldMat, [-0.22, -0.18, 0.28], [0.06, 0.92, 0.62], [0, 0.25, 0]);
    this.part(leftForearm, 'box', violetCore, [-0.20, -0.18, 0.28], [0.08, 0.32, 0.16], [0, 0.25, 0]);

    // Right Arm + Heavy Spinning Rotary Plasma Cannon
    const rightArm = new SceneNode('rightArm');
    rightArm.setPos(0.68, 0.62, 0);
    torso.add(rightArm);
    this.part(rightArm, 'chamfer', heavyArmor, [0.08, 0.10, 0], [0.44, 0.34, 0.46], [0, 0, -0.18]);
    this.part(rightArm, 'box', violetCore, [0.28, 0.12, 0], [0.05, 0.20, 0.32], [0, 0, -0.18]);
    this.part(rightArm, 'cyl8', darkFrame, [0.04, -0.24, 0], [0.22, 0.42, 0.22]);
    const rightForearm = new SceneNode('rightForearm');
    rightForearm.setPos(0.04, -0.46, 0);
    rightArm.add(rightForearm);
    this.part(rightForearm, 'chamfer', heavyArmor, [0, -0.14, 0.14], [0.28, 0.34, 0.42]);
    // Spinning rotary barrel cluster
    const cannonBarrel = new SceneNode('cannonBarrel');
    cannonBarrel.setPos(0, -0.14, 0.56);
    rightForearm.add(cannonBarrel);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      this.part(cannonBarrel, 'cyl8', darkFrame, [Math.cos(a) * 0.08, Math.sin(a) * 0.08, 0], [0.065, 0.58, 0.065], [Math.PI * 0.5, 0, 0]);
    }
    this.part(cannonBarrel, 'cyl8', violetCore, [0, 0, 0.26], [0.16, 0.08, 0.16], [Math.PI * 0.5, 0, 0]);

    // Heavy Mech Legs
    const makeHeavyLeg = (xSign, name) => {
      const hip = new SceneNode(name);
      hip.setPos(xSign * 0.28, -0.06, 0);
      pelvis.add(hip);
      this.part(hip, 'chamfer', heavyArmor, [0, -0.32, 0], [0.30, 0.58, 0.34]);
      this.part(hip, 'box', violetCore, [xSign * 0.16, -0.32, 0.06], [0.04, 0.26, 0.10]);
      const shin = new SceneNode(name + 'Shin');
      shin.setPos(0, -0.60, 0);
      hip.add(shin);
      this.part(shin, 'chamfer', darkFrame, [0, -0.28, -0.02], [0.26, 0.54, 0.30]);
      this.part(shin, 'chamfer', heavyArmor, [0, -0.56, 0.08], [0.34, 0.18, 0.48]);
      return { hip, shin };
    };

    const leftLeg = makeHeavyLeg(-1, 'leftLeg');
    const rightLeg = makeHeavyLeg(1, 'rightLeg');

    return {
      root,
      materials,
      coreMat: violetCore,
      parts: { pelvis, torso, head, leftArm, leftForearm, rightArm, rightForearm, cannonBarrel, leftLeg, rightLeg },
    };
  }

  // =========================================================================
  // 3. CYBERPUNK NEON ARENA ENVIRONMENT
  // =========================================================================
  buildArena(sceneRoot) {
    const arenaNode = new SceneNode('arena');
    sceneRoot.add(arenaNode);

    const colliders = []; // { minX, minY, minZ, maxX, maxY, maxZ }
    const spinners = [];
    const staticLights = [];

    const addBoxCollider = (cx, cy, cz, w, h, d) => {
      colliders.push({
        minX: cx - w * 0.5, maxX: cx + w * 0.5,
        minY: cy - h * 0.5, maxY: cy + h * 0.5,
        minZ: cz - d * 0.5, maxZ: cz + d * 0.5,
      });
    };

    // Floor material (large gridded cyber floor)
    const ARENA_HALF = 24;
    const floorMat = createMaterial({
      color: [0.85, 0.92, 1.0],
      roughness: 0.28,
      metalness: 0.42,
      rimColor: [0.0, 0.7, 1.0],
      rimPower: 0.15,
      texture: this.textures.floor,
      uvScale: [16, 16],
    });
    this.part(arenaNode, 'plane', floorMat, [0, 0, 0], [ARENA_HALF * 2, 1, ARENA_HALF * 2]);

    // Central Arena Glowing Emblem Rings (recessed slightly above floor)
    const cyanNeon = createMaterial({
      color: [0.1, 0.95, 1.0],
      emissive: [0.0, 0.9, 1.0],
      emissiveStrength: 1.8,
      roughness: 0.15,
    });
    const magentaNeon = createMaterial({
      color: [1.0, 0.16, 0.58],
      emissive: [1.0, 0.14, 0.55],
      emissiveStrength: 1.85,
      roughness: 0.15,
    });
    const violetNeon = createMaterial({
      color: [0.65, 0.22, 1.0],
      emissive: [0.60, 0.18, 1.0],
      emissiveStrength: 1.7,
      roughness: 0.15,
    });

    this.part(arenaNode, 'torus', cyanNeon, [0, 0.04, 0], [7.5, 0.5, 7.5]);
    this.part(arenaNode, 'torus', magentaNeon, [0, 0.04, 0], [16.0, 0.35, 16.0]);

    // Wall & pillar armor materials
    const wallMat = createMaterial({
      color: [0.65, 0.72, 0.88],
      roughness: 0.42,
      metalness: 0.55,
      rimColor: [0.0, 0.65, 1.0],
      rimPower: 0.22,
      texture: this.textures.wall,
      uvScale: [12, 2],
    });
    const pillarMat = createMaterial({
      color: [0.60, 0.68, 0.85],
      roughness: 0.34,
      metalness: 0.65,
      rimColor: [0.0, 0.85, 1.0],
      rimPower: 0.34,
      texture: this.textures.wall,
      uvScale: [1, 3],
    });
    const coverMat = createMaterial({
      color: [0.22, 0.28, 0.42],
      roughness: 0.38,
      metalness: 0.62,
      rimColor: [0.0, 0.85, 1.0],
      rimPower: 0.38,
      texture: this.textures.wall,
      uvScale: [2, 1],
    });
    const skylineMat = createMaterial({
      color: [0.06, 0.08, 0.16],
      roughness: 0.65,
      metalness: 0.3,
      rimColor: [0.35, 0.18, 0.65],
      rimPower: 0.22,
    });

    // Perimeter Monolith Walls (N, S, E, W)
    const wallH = 6.2;
    const wallThick = 1.6;
    const wallLen = ARENA_HALF * 2 + wallThick;

    const perimeters = [
      { pos: [0, wallH * 0.5, -ARENA_HALF - wallThick * 0.5], size: [wallLen, wallH, wallThick], strip: [0, 3.6, -ARENA_HALF + 0.06], stripSize: [wallLen - 2, 0.18, 0.12], neon: cyanNeon },
      { pos: [0, wallH * 0.5,  ARENA_HALF + wallThick * 0.5], size: [wallLen, wallH, wallThick], strip: [0, 3.6,  ARENA_HALF - 0.06], stripSize: [wallLen - 2, 0.18, 0.12], neon: magentaNeon },
      { pos: [-ARENA_HALF - wallThick * 0.5, wallH * 0.5, 0], size: [wallThick, wallH, wallLen], strip: [-ARENA_HALF + 0.06, 3.6, 0], stripSize: [0.12, 0.18, wallLen - 2], neon: violetNeon },
      { pos: [ ARENA_HALF + wallThick * 0.5, wallH * 0.5, 0], size: [wallThick, wallH, wallLen], strip: [ ARENA_HALF - 0.06, 3.6, 0], stripSize: [0.12, 0.18, wallLen - 2], neon: cyanNeon },
    ];
    for (const w of perimeters) {
      this.part(arenaNode, 'box', wallMat, w.pos, w.size);
      this.part(arenaNode, 'box', w.neon, w.strip, w.stripSize);
      // Lower glowing baseboard trim
      this.part(arenaNode, 'box', w.neon, [w.strip[0], 0.16, w.strip[2]], w.stripSize);
      addBoxCollider(w.pos[0], w.pos[1], w.pos[2], w.size[0], w.size[1], w.size[2]);
    }

    // 4 Corner Energy Pylons with Spinning Levitating Neon Rings
    const corners = [
      [-18.5, -18.5, cyanNeon,    [0.0, 0.85, 1.0]],
      [ 18.5, -18.5, magentaNeon, [1.0, 0.15, 0.55]],
      [-18.5,  18.5, magentaNeon, [1.0, 0.15, 0.55]],
      [ 18.5,  18.5, cyanNeon,    [0.0, 0.85, 1.0]],
    ];
    for (let i = 0; i < corners.length; i++) {
      const [cx, cz, neon, lCol] = corners[i];
      this.part(arenaNode, 'chamfer', pillarMat, [cx, 4.8, cz], [2.4, 9.6, 2.4]);
      this.part(arenaNode, 'box', neon, [cx, 4.8, cz], [2.52, 8.8, 0.24]);
      this.part(arenaNode, 'box', neon, [cx, 4.8, cz], [0.24, 8.8, 2.52]);

      const ring1 = this.part(arenaNode, 'torus', neon, [cx, 8.6, cz], [4.2, 4.2, 4.2], [0.3, 0, 0]);
      const ring2 = this.part(arenaNode, 'torus', violetNeon, [cx, 8.6, cz], [3.2, 3.2, 3.2], [-0.4, 0, 0.3]);
      spinners.push({ node: ring1, speedY: 0.9 * (i % 2 ? 1 : -1), speedX: 0.35 });
      spinners.push({ node: ring2, speedY: -1.3 * (i % 2 ? 1 : -1), speedX: -0.45 });

      addBoxCollider(cx, 4.8, cz, 2.4, 9.6, 2.4);
      staticLights.push({ x: cx * 0.85, y: 5.2, z: cz * 0.85, range: 22, r: lCol[0], g: lCol[1], b: lCol[2], intensity: 1.25 });
    }

    // 4 Inner Tactical Chamfered Pillars (create clean sightlines & flanking routes)
    const innerPillars = [
      [-9.5, -9.5, cyanNeon],
      [ 9.5, -9.5, magentaNeon],
      [-9.5,  9.5, magentaNeon],
      [ 9.5,  9.5, cyanNeon],
    ];
    for (const [px, pz, neon] of innerPillars) {
      this.part(arenaNode, 'chamfer', pillarMat, [px, 3.1, pz], [2.2, 6.2, 2.2]);
      // Base & crown collars
      this.part(arenaNode, 'chamfer', coverMat, [px, 0.32, pz], [2.6, 0.64, 2.6]);
      this.part(arenaNode, 'chamfer', coverMat, [px, 6.1, pz], [2.6, 0.45, 2.6]);
      // Vertical glowing neon channels on all 4 sides
      this.part(arenaNode, 'box', neon, [px, 3.2, pz], [2.28, 4.9, 0.16]);
      this.part(arenaNode, 'box', neon, [px, 3.2, pz], [0.16, 4.9, 2.28]);
      addBoxCollider(px, 3.1, pz, 2.35, 6.2, 2.35);
    }

    // 4 Low Tactical Cover Barriers (mid-lanes, waist-high so you can shoot over or duck behind!)
    const barriers = [
      { pos: [0, 0.65, -11.5], size: [5.4, 1.3, 1.1], neon: cyanNeon },
      { pos: [0, 0.65,  11.5], size: [5.4, 1.3, 1.1], neon: magentaNeon },
      { pos: [-11.5, 0.65, 0], size: [1.1, 1.3, 5.4], neon: violetNeon },
      { pos: [ 11.5, 0.65, 0], size: [1.1, 1.3, 5.4], neon: cyanNeon },
    ];
    for (const b of barriers) {
      this.part(arenaNode, 'chamferSlim', coverMat, b.pos, b.size);
      // Glowing top lip
      this.part(arenaNode, 'box', b.neon, [b.pos[0], b.pos[1] + 0.66, b.pos[2]], [b.size[0] * 0.96, 0.08, b.size[2] * 0.96]);
      addBoxCollider(b.pos[0], b.pos[1], b.pos[2], b.size[0], b.size[1], b.size[2]);
    }

    // 2 Dramatic Overhead Cyber Energy Arches crossing high above the arena
    for (const zOff of [-9.5, 9.5]) {
      this.part(arenaNode, 'chamferSlim', coverMat, [0, 10.6, zOff], [22.0, 0.65, 0.9]);
      this.part(arenaNode, 'box', zOff < 0 ? cyanNeon : magentaNeon, [0, 10.22, zOff], [21.2, 0.14, 0.3]);
      // Diagonal struts down to inner pillars
      this.part(arenaNode, 'box', coverMat, [-10.2, 8.3, zOff], [0.65, 4.8, 0.7], [0, 0, -0.26]);
      this.part(arenaNode, 'box', coverMat, [ 10.2, 8.3, zOff], [0.65, 4.8, 0.7], [0, 0,  0.26]);
    }

    // Distant Cyberpunk City Skyline Silhouettes outside the arena (pure atmosphere, zero collision cost)
    const skylineCount = 26;
    for (let i = 0; i < skylineCount; i++) {
      const angle = (i / skylineCount) * Math.PI * 2 + 0.12;
      const dist = 48 + (i % 4) * 14;
      const bx = Math.cos(angle) * dist;
      const bz = Math.sin(angle) * dist;
      const bw = 6 + ((i * 7) % 8);
      const bd = 6 + ((i * 5) % 7);
      const bh = 18 + ((i * 13) % 34);
      this.part(arenaNode, 'box', skylineMat, [bx, bh * 0.5 - 2, bz], [bw, bh, bd]);
      // Glowing skyline roof & vertical neon beacon strips
      const stripNeon = i % 3 === 0 ? cyanNeon : i % 3 === 1 ? magentaNeon : violetNeon;
      this.part(arenaNode, 'box', stripNeon, [bx, bh - 2.2, bz], [bw + 0.25, 0.35, bd + 0.25]);
      if (i % 2 === 0) {
        const towardX = -Math.cos(angle) * (bw * 0.5 + 0.15);
        const towardZ = -Math.sin(angle) * (bd * 0.5 + 0.15);
        this.part(arenaNode, 'box', stripNeon, [bx + towardX * 0.85, bh * 0.55, bz + towardZ * 0.85], [0.32, bh * 0.65, 0.32]);
      }
    }

    return {
      arenaNode,
      colliders,
      spinners,
      staticLights,
      arenaHalf: ARENA_HALF,
    };
  }
}
