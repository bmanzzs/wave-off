// Procedural 3D geometry primitives & Canvas2D PBR/emissive textures for WAVE-FPS-NEON

// Geometry format: { positions: Float32Array, normals: Float32Array, uvs: Float32Array, indices: Uint16Array | Uint32Array }

export function createBox(w = 1, h = 1, d = 1) {
  const hw = w * 0.5, hh = h * 0.5, hd = d * 0.5;
  const positions = [
    // +Z front
    -hw, -hh,  hd,   hw, -hh,  hd,   hw,  hh,  hd,  -hw,  hh,  hd,
    // -Z back
     hw, -hh, -hd,  -hw, -hh, -hd,  -hw,  hh, -hd,   hw,  hh, -hd,
    // +Y top
    -hw,  hh,  hd,   hw,  hh,  hd,   hw,  hh, -hd,  -hw,  hh, -hd,
    // -Y bottom
    -hw, -hh, -hd,   hw, -hh, -hd,   hw, -hh,  hd,  -hw, -hh,  hd,
    // +X right
     hw, -hh,  hd,   hw, -hh, -hd,   hw,  hh, -hd,   hw,  hh,  hd,
    // -X left
    -hw, -hh, -hd,  -hw, -hh,  hd,  -hw,  hh,  hd,  -hw,  hh, -hd,
  ];
  const normals = [
     0,  0,  1,   0,  0,  1,   0,  0,  1,   0,  0,  1,
     0,  0, -1,   0,  0, -1,   0,  0, -1,   0,  0, -1,
     0,  1,  0,   0,  1,  0,   0,  1,  0,   0,  1,  0,
     0, -1,  0,   0, -1,  0,   0, -1,  0,   0, -1,  0,
     1,  0,  0,   1,  0,  0,   1,  0,  0,   1,  0,  0,
    -1,  0,  0,  -1,  0,  0,  -1,  0,  0,  -1,  0,  0,
  ];
  const uvs = [
    0, 0,  1, 0,  1, 1,  0, 1,
    0, 0,  1, 0,  1, 1,  0, 1,
    0, 0,  1, 0,  1, 1,  0, 1,
    0, 0,  1, 0,  1, 1,  0, 1,
    0, 0,  1, 0,  1, 1,  0, 1,
    0, 0,  1, 0,  1, 1,  0, 1,
  ];
  const indices = [];
  for (let i = 0; i < 6; i++) {
    const o = i * 4;
    indices.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    indices: new Uint16Array(indices),
  };
}

// Chamfered / beveled prism box along Z (looks super crisp for sci-fi gun receivers & armor plates)
export function createChamferBox(w = 1, h = 1, d = 1, bevel = 0.08) {
  const hw = w * 0.5, hh = h * 0.5, hd = d * 0.5;
  const bx = Math.min(bevel, hw * 0.45);
  const by = Math.min(bevel, hh * 0.45);
  // 8-point octagonal cross-section in XY extruded along Z from -hd to +hd
  const ring = [
    [-hw + bx,  hh],
    [ hw - bx,  hh],
    [ hw,       hh - by],
    [ hw,      -hh + by],
    [ hw - bx, -hh],
    [-hw + bx, -hh],
    [-hw,      -hh + by],
    [-hw,       hh - by],
  ];

  const pos = [];
  const norm = [];
  const uvs = [];
  const idx = [];
  let vCount = 0;

  const pushFace = (verts, nx, ny, nz) => {
    const start = vCount;
    for (let i = 0; i < verts.length; i++) {
      const [x, y, z, u, v] = verts[i];
      pos.push(x, y, z);
      norm.push(nx, ny, nz);
      uvs.push(u, v);
      vCount++;
    }
    for (let i = 1; i < verts.length - 1; i++) {
      idx.push(start, start + i, start + i + 1);
    }
  };

  // Side faces
  for (let i = 0; i < 8; i++) {
    const p0 = ring[i];
    const p1 = ring[(i + 1) % 8];
    const dx = p1[0] - p0[0];
    const dy = p1[1] - p0[1];
    // Outward normal for clockwise ring in XY
    let nx = -dy, ny = dx;
    const len = Math.hypot(nx, ny) || 1;
    nx /= len; ny /= len;
    // Check outward direction
    const mx = (p0[0] + p1[0]) * 0.5;
    const my = (p0[1] + p1[1]) * 0.5;
    if (nx * mx + ny * my < 0) { nx = -nx; ny = -ny; }
    // Ensure CCW winding viewed from outside
    pushFace([
      [p0[0], p0[1],  hd, 0, 1],
      [p0[0], p0[1], -hd, 0, 0],
      [p1[0], p1[1], -hd, 1, 0],
      [p1[0], p1[1],  hd, 1, 1],
    ], nx, ny, 0);
  }

  // Front cap (+Z)
  const frontVerts = [];
  for (let i = 7; i >= 0; i--) {
    const [x, y] = ring[i];
    frontVerts.push([x, y, hd, (x + hw) / w, (y + hh) / h]);
  }
  pushFace(frontVerts, 0, 0, 1);

  // Back cap (-Z)
  const backVerts = [];
  for (let i = 0; i < 8; i++) {
    const [x, y] = ring[i];
    backVerts.push([x, y, -hd, (x + hw) / w, (y + hh) / h]);
  }
  pushFace(backVerts, 0, 0, -1);

  return {
    positions: new Float32Array(pos),
    normals: new Float32Array(norm),
    uvs: new Float32Array(uvs),
    indices: new Uint16Array(idx),
  };
}

export function createCylinder(radiusTop = 0.5, radiusBottom = 0.5, height = 1, segs = 16, openEnded = false) {
  const pos = [];
  const norm = [];
  const uvs = [];
  const idx = [];
  const hh = height * 0.5;
  const slope = (radiusBottom - radiusTop) / height;

  // Side vertices
  for (let y = 0; y <= 1; y++) {
    const py = y === 0 ? -hh : hh;
    const r = y === 0 ? radiusBottom : radiusTop;
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const theta = u * Math.PI * 2;
      const c = Math.cos(theta);
      const s = Math.sin(theta);
      pos.push(c * r, py, s * r);
      const nl = Math.hypot(c, slope, s) || 1;
      norm.push(c / nl, slope / nl, s / nl);
      uvs.push(u, y);
    }
  }
  const stride = segs + 1;
  for (let i = 0; i < segs; i++) {
    const a = i;
    const b = i + 1;
    const c = stride + i;
    const d = stride + i + 1;
    idx.push(a, c, b, b, c, d);
  }

  if (!openEnded) {
    // Top cap
    if (radiusTop > 1e-5) {
      const centerIdx = pos.length / 3;
      pos.push(0, hh, 0); norm.push(0, 1, 0); uvs.push(0.5, 0.5);
      for (let i = 0; i <= segs; i++) {
        const theta = (i / segs) * Math.PI * 2;
        const c = Math.cos(theta), s = Math.sin(theta);
        pos.push(c * radiusTop, hh, s * radiusTop);
        norm.push(0, 1, 0);
        uvs.push(c * 0.5 + 0.5, s * 0.5 + 0.5);
      }
      for (let i = 0; i < segs; i++) {
        idx.push(centerIdx, centerIdx + 1 + i + 1, centerIdx + 1 + i);
      }
    }
    // Bottom cap
    if (radiusBottom > 1e-5) {
      const centerIdx = pos.length / 3;
      pos.push(0, -hh, 0); norm.push(0, -1, 0); uvs.push(0.5, 0.5);
      for (let i = 0; i <= segs; i++) {
        const theta = (i / segs) * Math.PI * 2;
        const c = Math.cos(theta), s = Math.sin(theta);
        pos.push(c * radiusBottom, -hh, s * radiusBottom);
        norm.push(0, -1, 0);
        uvs.push(c * 0.5 + 0.5, s * 0.5 + 0.5);
      }
      for (let i = 0; i < segs; i++) {
        idx.push(centerIdx, centerIdx + 1 + i, centerIdx + 1 + i + 1);
      }
    }
  }

  return {
    positions: new Float32Array(pos),
    normals: new Float32Array(norm),
    uvs: new Float32Array(uvs),
    indices: new Uint16Array(idx),
  };
}

export function createSphere(radius = 0.5, widthSegs = 16, heightSegs = 12) {
  const pos = [];
  const norm = [];
  const uvs = [];
  const idx = [];

  for (let y = 0; y <= heightSegs; y++) {
    const v = y / heightSegs;
    const phi = v * Math.PI;
    const sp = Math.sin(phi), cp = Math.cos(phi);
    for (let x = 0; x <= widthSegs; x++) {
      const u = x / widthSegs;
      const theta = u * Math.PI * 2;
      const ct = Math.cos(theta), st = Math.sin(theta);
      const nx = ct * sp;
      const ny = cp;
      const nz = st * sp;
      pos.push(nx * radius, ny * radius, nz * radius);
      norm.push(nx, ny, nz);
      uvs.push(u, 1 - v);
    }
  }

  const stride = widthSegs + 1;
  for (let y = 0; y < heightSegs; y++) {
    for (let x = 0; x < widthSegs; x++) {
      const a = y * stride + x;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      if (y !== 0) idx.push(a, b, c);
      if (y !== heightSegs - 1) idx.push(b, d, c);
    }
  }

  return {
    positions: new Float32Array(pos),
    normals: new Float32Array(norm),
    uvs: new Float32Array(uvs),
    indices: new Uint16Array(idx),
  };
}

export function createTorus(radius = 0.5, tube = 0.12, radialSegs = 10, tubularSegs = 24) {
  const pos = [];
  const norm = [];
  const uvs = [];
  const idx = [];

  for (let j = 0; j <= radialSegs; j++) {
    const v = (j / radialSegs) * Math.PI * 2;
    const cv = Math.cos(v), sv = Math.sin(v);
    for (let i = 0; i <= tubularSegs; i++) {
      const u = (i / tubularSegs) * Math.PI * 2;
      const cu = Math.cos(u), su = Math.sin(u);
      const r = radius + tube * cv;
      const x = r * cu;
      const y = tube * sv;
      const z = r * su;
      pos.push(x, y, z);
      norm.push(cv * cu, sv, cv * su);
      uvs.push(i / tubularSegs, j / radialSegs);
    }
  }

  const stride = tubularSegs + 1;
  for (let j = 0; j < radialSegs; j++) {
    for (let i = 0; i < tubularSegs; i++) {
      const a = j * stride + i;
      const b = a + stride;
      const c = b + 1;
      const d = a + 1;
      idx.push(a, b, d, b, c, d);
    }
  }

  return {
    positions: new Float32Array(pos),
    normals: new Float32Array(norm),
    uvs: new Float32Array(uvs),
    indices: new Uint16Array(idx),
  };
}

export function createPlane(w = 1, h = 1, uvScaleX = 1, uvScaleY = 1) {
  const hw = w * 0.5, hh = h * 0.5;
  return {
    positions: new Float32Array([
      -hw, 0,  hh,
       hw, 0,  hh,
       hw, 0, -hh,
      -hw, 0, -hh,
    ]),
    normals: new Float32Array([
      0, 1, 0,  0, 1, 0,  0, 1, 0,  0, 1, 0,
    ]),
    uvs: new Float32Array([
      0, 0,  uvScaleX, 0,  uvScaleX, uvScaleY,  0, uvScaleY,
    ]),
    indices: new Uint16Array([0, 1, 2, 0, 2, 3]),
  };
}

export function createQuadXY(w = 1, h = 1) {
  const hw = w * 0.5, hh = h * 0.5;
  return {
    positions: new Float32Array([
      -hw, -hh, 0,
       hw, -hh, 0,
       hw,  hh, 0,
      -hw,  hh, 0,
    ]),
    normals: new Float32Array([
      0, 0, 1,  0, 0, 1,  0, 0, 1,  0, 0, 1,
    ]),
    uvs: new Float32Array([
      0, 1,  1, 1,  1, 0,  0, 0,
    ]),
    indices: new Uint16Array([0, 1, 2, 0, 2, 3]),
  };
}

// ---------- Procedural Canvas2D Textures ----------

export function makeFloorTexture() {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d');

  // Deep brushed cyber-obsidian base
  ctx.fillStyle = '#090e1c';
  ctx.fillRect(0, 0, size, size);

  // Subtle diagonal micro-tread pattern
  ctx.strokeStyle = 'rgba(28, 44, 78, 0.35)';
  ctx.lineWidth = 2;
  for (let i = -size; i < size * 2; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + size, size);
    ctx.stroke();
  }

  // Metallic tile inset
  ctx.fillStyle = '#0d152a';
  ctx.fillRect(10, 10, size - 20, size - 20);
  ctx.strokeStyle = 'rgba(0, 220, 255, 0.25)';
  ctx.lineWidth = 2;
  ctx.strokeRect(24, 24, size - 48, size - 48);

  // Subtle sub-grid
  ctx.strokeStyle = 'rgba(30, 80, 140, 0.32)';
  ctx.lineWidth = 2;
  for (let g = 128; g < size; g += 128) {
    ctx.beginPath();
    ctx.moveTo(g, 0); ctx.lineTo(g, size);
    ctx.moveTo(0, g); ctx.lineTo(size, g);
    ctx.stroke();
  }

  // Primary bright neon cyan grid border
  ctx.strokeStyle = '#00e5ff';
  ctx.lineWidth = 5;
  ctx.shadowColor = '#00f0ff';
  ctx.shadowBlur = 12;
  ctx.strokeRect(2, 2, size - 4, size - 4);

  // Corner junction accent dots
  ctx.fillStyle = '#ff2a85';
  ctx.shadowColor = '#ff2a85';
  ctx.shadowBlur = 10;
  const pts = [[0, 0], [size, 0], [0, size], [size, size], [size / 2, size / 2]];
  for (const [x, y] of pts) {
    ctx.beginPath();
    ctx.arc(x, y, 7, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.shadowBlur = 0;

  return c;
}

export function makeWallPanelTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#11182c';
  ctx.fillRect(0, 0, size, size);

  // Horizontal armor plates
  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, '#1a2540');
  grad.addColorStop(0.5, '#0e1528');
  grad.addColorStop(1, '#19233d');
  ctx.fillStyle = grad;
  ctx.fillRect(8, 8, size - 16, size - 16);

  // Panel seams
  ctx.strokeStyle = '#060a14';
  ctx.lineWidth = 4;
  ctx.strokeRect(8, 8, size - 16, size - 16);
  ctx.beginPath();
  ctx.moveTo(8, size * 0.5); ctx.lineTo(size - 8, size * 0.5);
  ctx.moveTo(size * 0.5, 8); ctx.lineTo(size * 0.5, size - 8);
  ctx.stroke();

  // Glowing neon accent trim lines
  ctx.strokeStyle = 'rgba(0, 240, 255, 0.6)';
  ctx.lineWidth = 2;
  ctx.strokeRect(18, 18, size - 36, size - 36);

  // Tech bolts
  ctx.fillStyle = '#384f7a';
  for (const [x, y] of [[28, 28], [size - 28, 28], [28, size - 28], [size - 28, size - 28]]) {
    ctx.beginPath();
    ctx.arc(x, y, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  return c;
}

export function makeMetalTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#253048';
  ctx.fillRect(0, 0, size, size);

  // Brushed metal streaks
  for (let i = 0; i < 420; i++) {
    const y = Math.random() * size;
    const alpha = 0.03 + Math.random() * 0.08;
    ctx.fillStyle = Math.random() > 0.5
      ? `rgba(180,220,255,${alpha})`
      : `rgba(5,10,20,${alpha})`;
    ctx.fillRect(0, y, size, 1 + Math.random() * 2);
  }

  // Subtle grip / machined panel grooves
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.lineWidth = 2;
  ctx.strokeRect(6, 6, size - 12, size - 12);

  return c;
}

export function makeHoloSightTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d');

  ctx.clearRect(0, 0, size, size);

  // Faint cyan glass tint
  const g = ctx.createRadialGradient(128, 128, 10, 128, 128, 128);
  g.addColorStop(0, 'rgba(0, 240, 255, 0.14)');
  g.addColorStop(1, 'rgba(0, 120, 255, 0.06)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  // Glowing holo ring & ticks
  ctx.strokeStyle = '#00f6ff';
  ctx.shadowColor = '#00f6ff';
  ctx.shadowBlur = 12;
  ctx.lineWidth = 5;

  // Outer bracket arcs
  ctx.beginPath();
  ctx.arc(128, 128, 72, -0.65, 0.65);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(128, 128, 72, Math.PI - 0.65, Math.PI + 0.65);
  ctx.stroke();

  // Crosshair ticks
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(128, 28); ctx.lineTo(128, 62);
  ctx.moveTo(128, 194); ctx.lineTo(128, 228);
  ctx.moveTo(28, 128); ctx.lineTo(62, 128);
  ctx.moveTo(194, 128); ctx.lineTo(228, 128);
  ctx.stroke();

  // Center holographic dot
  ctx.fillStyle = '#ff2a85';
  ctx.shadowColor = '#ff2a85';
  ctx.shadowBlur = 14;
  ctx.beginPath();
  ctx.arc(128, 128, 9, 0, Math.PI * 2);
  ctx.fill();

  return c;
}

// Dynamic live ammo display mounted on the back of the pulse rifle!
export function createGunAmmoDisplay() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const ctx = c.getContext('2d');

  function update(ammo, maxAmmo, reloading, heat) {
    ctx.fillStyle = '#050b18';
    ctx.fillRect(0, 0, 256, 128);

    // Subtle border
    const low = ammo <= Math.ceil(maxAmmo * 0.25);
    const mainColor = reloading ? '#ffae00' : low ? '#ff2a6d' : '#00f6ff';

    ctx.strokeStyle = mainColor;
    ctx.lineWidth = 6;
    ctx.strokeRect(6, 6, 244, 116);

    // Header label
    ctx.fillStyle = 'rgba(180, 230, 255, 0.7)';
    ctx.font = 'bold 18px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(reloading ? 'RELOAD' : 'PULSE', 18, 32);

    // Big ammo digits
    ctx.fillStyle = mainColor;
    ctx.shadowColor = mainColor;
    ctx.shadowBlur = 14;
    ctx.font = 'bold 62px monospace';
    ctx.textAlign = 'right';
    const txt = reloading ? '--' : String(ammo).padStart(2, '0');
    ctx.fillText(txt, 236, 86);
    ctx.shadowBlur = 0;

    // Charge / heat bar along bottom
    const barW = 220;
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(18, 98, barW, 14);

    const ratio = reloading ? (0.5 + 0.5 * Math.sin(performance.now() * 0.015)) : (ammo / maxAmmo);
    ctx.fillStyle = heat > 0.7 ? '#ff3878' : mainColor;
    ctx.fillRect(18, 98, barW * Math.max(0, Math.min(1, ratio)), 14);
  }

  update(30, 30, false, 0);
  return { canvas: c, update };
}
