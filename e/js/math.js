// Lightweight, zero-allocation-friendly 3D math utilities for WAVE-FPS-NEON

export const DEG2RAD = Math.PI / 180;
export const RAD2DEG = 180 / Math.PI;

export function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function damp(a, b, lambda, dt) {
  return lerp(a, b, 1 - Math.exp(-lambda * dt));
}

export function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function randRange(min, max) {
  return min + Math.random() * (max - min);
}

export const Vec3 = {
  create(x = 0, y = 0, z = 0) {
    return new Float32Array([x, y, z]);
  },
  set(out, x, y, z) {
    out[0] = x;
    out[1] = y;
    out[2] = z;
    return out;
  },
  copy(out, a) {
    out[0] = a[0];
    out[1] = a[1];
    out[2] = a[2];
    return out;
  },
  add(out, a, b) {
    out[0] = a[0] + b[0];
    out[1] = a[1] + b[1];
    out[2] = a[2] + b[2];
    return out;
  },
  sub(out, a, b) {
    out[0] = a[0] - b[0];
    out[1] = a[1] - b[1];
    out[2] = a[2] - b[2];
    return out;
  },
  scale(out, a, s) {
    out[0] = a[0] * s;
    out[1] = a[1] * s;
    out[2] = a[2] * s;
    return out;
  },
  dot(a, b) {
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  },
  cross(out, a, b) {
    const ax = a[0], ay = a[1], az = a[2];
    const bx = b[0], by = b[1], bz = b[2];
    out[0] = ay * bz - az * by;
    out[1] = az * bx - ax * bz;
    out[2] = ax * by - ay * bx;
    return out;
  },
  len(a) {
    return Math.hypot(a[0], a[1], a[2]);
  },
  lenSq(a) {
    return a[0] * a[0] + a[1] * a[1] + a[2] * a[2];
  },
  dist(a, b) {
    return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  },
  normalize(out, a) {
    const l = Math.hypot(a[0], a[1], a[2]);
    if (l > 1e-6) {
      out[0] = a[0] / l;
      out[1] = a[1] / l;
      out[2] = a[2] / l;
    } else {
      out[0] = 0;
      out[1] = 0;
      out[2] = 0;
    }
    return out;
  },
};

export const Mat4 = {
  create() {
    const m = new Float32Array(16);
    m[0] = m[5] = m[10] = m[15] = 1;
    return m;
  },
  identity(out) {
    out.fill(0);
    out[0] = out[5] = out[10] = out[15] = 1;
    return out;
  },
  copy(out, a) {
    out.set(a);
    return out;
  },
  multiply(out, a, b) {
    const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3];
    const a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
    const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11];
    const a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];

    let b0 = b[0], b1 = b[1], b2 = b[2], b3 = b[3];
    out[0] = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
    out[1] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
    out[2] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
    out[3] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;

    b0 = b[4]; b1 = b[5]; b2 = b[6]; b3 = b[7];
    out[4] = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
    out[5] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
    out[6] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
    out[7] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;

    b0 = b[8]; b1 = b[9]; b2 = b[10]; b3 = b[11];
    out[8] = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
    out[9] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
    out[10] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
    out[11] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;

    b0 = b[12]; b1 = b[13]; b2 = b[14]; b3 = b[15];
    out[12] = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
    out[13] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
    out[14] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
    out[15] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;
    return out;
  },
  perspective(out, fovyRad, aspect, near, far) {
    const f = 1.0 / Math.tan(fovyRad / 2);
    const nf = 1 / (near - far);
    out.fill(0);
    out[0] = f / aspect;
    out[5] = f;
    out[10] = (far + near) * nf;
    out[11] = -1;
    out[14] = 2 * far * near * nf;
    return out;
  },
  lookAt(out, eye, center, up) {
    let zx = eye[0] - center[0];
    let zy = eye[1] - center[1];
    let zz = eye[2] - center[2];
    let len = Math.hypot(zx, zy, zz);
    if (len < 1e-6) {
      zz = 1;
    } else {
      zx /= len; zy /= len; zz /= len;
    }

    let xx = up[1] * zz - up[2] * zy;
    let xy = up[2] * zx - up[0] * zz;
    let xz = up[0] * zy - up[1] * zx;
    len = Math.hypot(xx, xy, xz);
    if (len < 1e-6) {
      xx = 1; xy = 0; xz = 0;
    } else {
      xx /= len; xy /= len; xz /= len;
    }

    const yx = zy * xz - zz * xy;
    const yy = zz * xx - zx * xz;
    const yz = zx * xy - zy * xx;

    out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
    out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
    out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
    out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
    out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
    out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
    out[15] = 1;
    return out;
  },
  // Compose matrix from position, Euler YXZ rotation (yaw, pitch, roll), and scale
  composeYXZ(out, pos, rot, scale) {
    const cx = Math.cos(rot[0]), sx = Math.sin(rot[0]);
    const cy = Math.cos(rot[1]), sy = Math.sin(rot[1]);
    const cz = Math.cos(rot[2]), sz = Math.sin(rot[2]);

    // R = Ry * Rx * Rz
    const r00 = cy * cz + sy * sx * sz;
    const r01 = cz * sy * sx - cy * sz;
    const r02 = cx * sy;

    const r10 = cx * sz;
    const r11 = cx * cz;
    const r12 = -sx;

    const r20 = cy * sx * sz - cz * sy;
    const r21 = cy * cz * sx + sy * sz;
    const r22 = cy * cx;

    const sxv = scale[0], syv = scale[1], szv = scale[2];

    out[0] = r00 * sxv;
    out[1] = r10 * sxv;
    out[2] = r20 * sxv;
    out[3] = 0;

    out[4] = r01 * syv;
    out[5] = r11 * syv;
    out[6] = r21 * syv;
    out[7] = 0;

    out[8] = r02 * szv;
    out[9] = r12 * szv;
    out[10] = r22 * szv;
    out[11] = 0;

    out[12] = pos[0];
    out[13] = pos[1];
    out[14] = pos[2];
    out[15] = 1;
    return out;
  },
  // Extract 3x3 normal matrix (inverse transpose of upper 3x3)
  normalFromMat4(out9, m) {
    const a00 = m[0], a01 = m[1], a02 = m[2];
    const a10 = m[4], a11 = m[5], a12 = m[6];
    const a20 = m[8], a21 = m[9], a22 = m[10];

    const b01 = a22 * a11 - a12 * a21;
    const b11 = -a22 * a10 + a12 * a20;
    const b21 = a21 * a10 - a11 * a20;

    let det = a00 * b01 + a01 * b11 + a02 * b21;
    if (Math.abs(det) < 1e-8) {
      out9[0] = 1; out9[1] = 0; out9[2] = 0;
      out9[3] = 0; out9[4] = 1; out9[5] = 0;
      out9[6] = 0; out9[7] = 0; out9[8] = 1;
      return out9;
    }
    det = 1.0 / det;

    out9[0] = b01 * det;
    out9[1] = (-a22 * a01 + a02 * a21) * det;
    out9[2] = (a12 * a01 - a02 * a11) * det;
    out9[3] = b11 * det;
    out9[4] = (a22 * a00 - a02 * a20) * det;
    out9[5] = (-a12 * a00 + a02 * a10) * det;
    out9[6] = b21 * det;
    out9[7] = (-a21 * a00 + a01 * a20) * det;
    out9[8] = (a11 * a00 - a01 * a10) * det;
    return out9;
  },
  transformPoint(out, m, v) {
    const x = v[0], y = v[1], z = v[2];
    const w = m[3] * x + m[7] * y + m[11] * z + m[15] || 1;
    out[0] = (m[0] * x + m[4] * y + m[8] * z + m[12]) / w;
    out[1] = (m[1] * x + m[5] * y + m[9] * z + m[13]) / w;
    out[2] = (m[2] * x + m[6] * y + m[10] * z + m[14]) / w;
    return out;
  },
  // Project 3D world point to Normalized Device Coordinates (-1..1), returns w (positive if in front)
  projectPoint(out, vp, x, y, z) {
    const cx = vp[0] * x + vp[4] * y + vp[8] * z + vp[12];
    const cy = vp[1] * x + vp[5] * y + vp[9] * z + vp[13];
    const cz = vp[2] * x + vp[6] * y + vp[10] * z + vp[14];
    const cw = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
    if (cw > 1e-4) {
      out[0] = cx / cw;
      out[1] = cy / cw;
      out[2] = cz / cw;
    }
    return cw;
  },
};

// Ray-AABB intersection, returns distance t >= 0 or -1
export function rayIntersectAABB(orig, dir, minX, minY, minZ, maxX, maxY, maxZ) {
  let tmin = -Infinity;
  let tmax = Infinity;

  if (Math.abs(dir[0]) > 1e-7) {
    const tx1 = (minX - orig[0]) / dir[0];
    const tx2 = (maxX - orig[0]) / dir[0];
    tmin = Math.max(tmin, Math.min(tx1, tx2));
    tmax = Math.min(tmax, Math.max(tx1, tx2));
  } else if (orig[0] < minX || orig[0] > maxX) {
    return -1;
  }

  if (Math.abs(dir[1]) > 1e-7) {
    const ty1 = (minY - orig[1]) / dir[1];
    const ty2 = (maxY - orig[1]) / dir[1];
    tmin = Math.max(tmin, Math.min(ty1, ty2));
    tmax = Math.min(tmax, Math.max(ty1, ty2));
  } else if (orig[1] < minY || orig[1] > maxY) {
    return -1;
  }

  if (Math.abs(dir[2]) > 1e-7) {
    const tz1 = (minZ - orig[2]) / dir[2];
    const tz2 = (maxZ - orig[2]) / dir[2];
    tmin = Math.max(tmin, Math.min(tz1, tz2));
    tmax = Math.min(tmax, Math.max(tz1, tz2));
  } else if (orig[2] < minZ || orig[2] > maxZ) {
    return -1;
  }

  if (tmax >= Math.max(0, tmin)) {
    return tmin >= 0 ? tmin : tmax;
  }
  return -1;
}

// Ray-Sphere intersection, returns distance t >= 0 or -1
export function rayIntersectSphere(orig, dir, cx, cy, cz, radius) {
  const ox = orig[0] - cx;
  const oy = orig[1] - cy;
  const oz = orig[2] - cz;
  const b = ox * dir[0] + oy * dir[1] + oz * dir[2];
  const c = ox * ox + oy * oy + oz * oz - radius * radius;
  const disc = b * b - c;
  if (disc < 0) return -1;
  const sqrtD = Math.sqrt(disc);
  const t1 = -b - sqrtD;
  if (t1 >= 0) return t1;
  const t2 = -b + sqrtD;
  return t2 >= 0 ? t2 : -1;
}

// Ray-vertical-cylinder intersection (centered at cx, cz, spanning y0..y1)
export function rayIntersectCylinderY(orig, dir, cx, cz, y0, y1, radius) {
  const ox = orig[0] - cx;
  const oz = orig[2] - cz;
  const a = dir[0] * dir[0] + dir[2] * dir[2];
  const b = 2 * (ox * dir[0] + oz * dir[2]);
  const c = ox * ox + oz * oz - radius * radius;
  if (a < 1e-7) return -1;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return -1;
  const sqrtD = Math.sqrt(disc);
  for (const t of [(-b - sqrtD) / (2 * a), (-b + sqrtD) / (2 * a)]) {
    if (t >= 0) {
      const y = orig[1] + dir[1] * t;
      if (y >= y0 && y <= y1) return t;
    }
  }
  return -1;
}
