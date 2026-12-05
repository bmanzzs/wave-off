// Zero-dependency WebGL2 3D Engine with PBR-stylized shading, dynamic point lights,
// neon sky dome, viewmodel pass, additive VFX, and real-time HDR-like Bloom post-processing.

import { Mat4, clamp } from './math.js';

export class SceneNode {
  constructor(name = '') {
    this.name = name;
    this.position = new Float32Array([0, 0, 0]);
    this.rotation = new Float32Array([0, 0, 0]); // [pitchX, yawY, rollZ] applied YXZ
    this.scale = new Float32Array([1, 1, 1]);
    this.localMatrix = Mat4.create();
    this.worldMatrix = Mat4.create();
    this.children = [];
    this.parent = null;
    this.visible = true;

    // Optional renderable attachment
    this.mesh = null;
    this.material = null;
  }

  add(child) {
    if (child.parent) child.parent.remove(child);
    child.parent = this;
    this.children.push(child);
    return child;
  }

  remove(child) {
    const i = this.children.indexOf(child);
    if (i >= 0) {
      this.children.splice(i, 1);
      child.parent = null;
    }
    return this;
  }

  setPos(x, y, z) {
    this.position[0] = x; this.position[1] = y; this.position[2] = z;
    return this;
  }

  setRot(rx, ry, rz) {
    this.rotation[0] = rx; this.rotation[1] = ry; this.rotation[2] = rz;
    return this;
  }

  setScale(sx, sy = sx, sz = sx) {
    this.scale[0] = sx; this.scale[1] = sy; this.scale[2] = sz;
    return this;
  }

  updateWorldMatrix(parentWorld = null) {
    Mat4.composeYXZ(this.localMatrix, this.position, this.rotation, this.scale);
    if (parentWorld) {
      Mat4.multiply(this.worldMatrix, parentWorld, this.localMatrix);
    } else {
      Mat4.copy(this.worldMatrix, this.localMatrix);
    }
    for (let i = 0; i < this.children.length; i++) {
      this.children[i].updateWorldMatrix(this.worldMatrix);
    }
  }
}

export function createMaterial(opts = {}) {
  return {
    color: opts.color || [0.7, 0.75, 0.85],
    emissive: opts.emissive || [0, 0, 0],
    emissiveStrength: opts.emissiveStrength ?? 1.0,
    roughness: opts.roughness ?? 0.45,
    metalness: opts.metalness ?? 0.35,
    rimColor: opts.rimColor || [0.0, 0.75, 1.0],
    rimPower: opts.rimPower ?? 0.28,
    alpha: opts.alpha ?? 1.0,
    texture: opts.texture || null,
    uvScale: opts.uvScale || [1, 1],
    transparent: opts.transparent ?? false,
    additive: opts.additive ?? false,
    depthWrite: opts.depthWrite ?? !(opts.transparent || opts.additive),
    doubleSided: opts.doubleSided ?? false,
    unlit: opts.unlit ?? false,
    hitFlash: 0, // 0..1 flash override when enemy takes damage
  };
}

// ---------- Shaders ----------

const SCENE_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUv;

uniform mat4 uModel;
uniform mat4 uViewProj;
uniform mat3 uNormalMat;
uniform vec2 uUvScale;

out vec3 vWorldPos;
out vec3 vNormal;
out vec2 vUv;

void main() {
  vec4 wp = uModel * vec4(aPosition, 1.0);
  vWorldPos = wp.xyz;
  vNormal = normalize(uNormalMat * aNormal);
  vUv = aUv * uUvScale;
  gl_Position = uViewProj * wp;
}
`;

const SCENE_FS = `#version 300 es
precision highp float;

#define MAX_LIGHTS 8

in vec3 vWorldPos;
in vec3 vNormal;
in vec2 vUv;

uniform vec3 uCamPos;
uniform vec3 uColor;
uniform vec3 uEmissive;
uniform float uEmissiveStrength;
uniform float uRoughness;
uniform float uMetalness;
uniform vec3 uRimColor;
uniform float uRimPower;
uniform float uAlpha;
uniform float uHitFlash;
uniform int uHasTexture;
uniform int uUnlit;
uniform int uFogEnabled;
uniform sampler2D uTex;

uniform vec3 uDirLightDir;
uniform vec3 uDirLightColor;
uniform vec3 uFogColor;
uniform float uFogDensity;

uniform int uLightCount;
uniform vec4 uLightPosRange[MAX_LIGHTS]; // xyz = pos, w = range
uniform vec4 uLightColorInt[MAX_LIGHTS]; // rgb = color, w = intensity

out vec4 fragColor;

void main() {
  vec4 texSample = (uHasTexture == 1) ? texture(uTex, vUv) : vec4(1.0);
  float alpha = uAlpha * texSample.a;
  if (alpha < 0.01) discard;

  vec3 albedo = uColor * texSample.rgb;

  if (uUnlit == 1) {
    vec3 col = albedo + uEmissive * uEmissiveStrength;
    col = mix(col, vec3(1.5, 1.8, 2.0), uHitFlash);
    fragColor = vec4(col, alpha);
    return;
  }

  vec3 N = normalize(vNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(uCamPos - vWorldPos);
  float NdotV = max(dot(N, V), 0.001);

  // Hemisphere cyber ambient (cool indigo zenith, subtle cyan-violet bounce from floor)
  float hemi = N.y * 0.5 + 0.5;
  vec3 ambient = mix(vec3(0.05, 0.10, 0.19), vec3(0.16, 0.21, 0.36), hemi) * albedo;

  // Specular controls from roughness/metalness
  float shininess = mix(128.0, 12.0, clamp(uRoughness, 0.05, 1.0));
  vec3 F0 = mix(vec3(0.06), albedo, uMetalness);
  float fresnel = pow(1.0 - NdotV, 4.0);
  vec3 specTint = F0 + (1.0 - F0) * fresnel;
  vec3 diffuseColor = albedo * (1.0 - uMetalness * 0.65);

  // Key directional light
  vec3 Ldir = normalize(uDirLightDir);
  float ndl = max(dot(N, Ldir), 0.0);
  vec3 Hdir = normalize(Ldir + V);
  float spec = pow(max(dot(N, Hdir), 0.0), shininess) * (0.35 + (1.0 - uRoughness) * 1.15);
  vec3 lit = ambient + (diffuseColor * ndl + specTint * spec) * uDirLightColor;

  // Subtle magenta rim fill from opposite side for rich cyberpunk silhouette
  vec3 Lfill = normalize(vec3(-0.55, 0.35, -0.75));
  float ndlFill = max(dot(N, Lfill), 0.0);
  lit += diffuseColor * ndlFill * vec3(0.24, 0.08, 0.26);

  // Dynamic point lights (muzzle flash, arena beacons, plasma orbs, explosions)
  for (int i = 0; i < MAX_LIGHTS; i++) {
    if (i >= uLightCount) break;
    vec3 lPos = uLightPosRange[i].xyz;
    float range = uLightPosRange[i].w;
    vec3 toL = lPos - vWorldPos;
    float d = length(toL);
    if (d < range) {
      vec3 L = toL / max(d, 0.001);
      float att = clamp(1.0 - d / range, 0.0, 1.0);
      att = att * att;
      float pNdl = max(dot(N, L), 0.0);
      vec3 H = normalize(L + V);
      float pSpec = pow(max(dot(N, H), 0.0), shininess) * (0.4 + (1.0 - uRoughness));
      vec3 lCol = uLightColorInt[i].rgb * uLightColorInt[i].w * att;
      lit += (diffuseColor * pNdl + specTint * pSpec) * lCol;
    }
  }

  // Rim Fresnel highlight (gives detailed gun & mech silhouettes crisp neon edge gleam)
  float rim = pow(1.0 - NdotV, 2.8) * uRimPower;
  lit += uRimColor * rim;

  // Emissive channel (textures with bright cyan/magenta lines also glow slightly)
  vec3 emissive = uEmissive * uEmissiveStrength;
  if (uHasTexture == 1) {
    float texLum = max(texSample.r, max(texSample.g, texSample.b));
    if (texLum > 0.75) {
      emissive += texSample.rgb * (texLum - 0.72) * 1.4;
    }
  }
  lit += emissive;

  // Enemy damage flash
  lit = mix(lit, vec3(1.8, 2.2, 2.5), uHitFlash);

  // Exponential distance fog (world pass only, not viewmodel)
  if (uFogEnabled == 1) {
    float dist = length(uCamPos - vWorldPos);
    float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 1.65));
    lit = mix(lit, uFogColor, clamp(fogFactor, 0.0, 0.92));
  }

  fragColor = vec4(lit, alpha);
}
`;

const SKY_VS = `#version 300 es
precision highp float;
const vec2 POS[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
out vec2 vNdc;
void main() {
  vNdc = POS[gl_VertexID];
  gl_Position = vec4(vNdc, 0.9999, 1.0);
}
`;

const SKY_FS = `#version 300 es
precision highp float;
in vec2 vNdc;
uniform mat4 uInvViewProj;
uniform vec3 uCamPos;
uniform float uTime;
out vec4 fragColor;

float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

void main() {
  vec4 wp = uInvViewProj * vec4(vNdc, 1.0, 1.0);
  vec3 dir = normalize(wp.xyz / wp.w - uCamPos);

  float y = clamp(dir.y, -0.2, 1.0);
  // Cyberpunk night sky gradient: deep midnight zenith -> violet-indigo -> glowing cyan/magenta horizon
  vec3 zenith = vec3(0.015, 0.02, 0.07);
  vec3 mid = vec3(0.06, 0.04, 0.17);
  vec3 horizon = vec3(0.14, 0.07, 0.28);

  vec3 col = mix(horizon, mid, smoothstep(0.0, 0.28, y));
  col = mix(col, zenith, smoothstep(0.22, 0.85, y));

  // Synthwave neon horizon band
  float horizGlow = exp(-abs(dir.y - 0.02) * 14.0);
  float az = atan(dir.x, -dir.z);
  vec3 bandCol = mix(vec3(0.0, 0.72, 1.0), vec3(1.0, 0.16, 0.55), 0.5 + 0.5 * sin(az * 1.5));
  col += bandCol * horizGlow * 0.42;

  // Stylized digital neon sun/moon behind the arena
  vec3 sunDir = normalize(vec3(0.18, 0.20, -0.96));
  float sunDot = dot(dir, sunDir);
  if (sunDot > 0.96) {
    float edge = smoothstep(0.965, 0.988, sunDot);
    float scan = smoothstep(0.0, 0.15, sin((dir.y - 0.11) * 180.0));
    float slice = mix(1.0, scan, smoothstep(0.21, 0.14, dir.y));
    vec3 sunCol = mix(vec3(1.0, 0.15, 0.58), vec3(1.0, 0.78, 0.25), clamp((dir.y - 0.12) * 6.0, 0.0, 1.0));
    col = mix(col, sunCol * 1.5, edge * slice);
  }
  col += vec3(1.0, 0.22, 0.6) * pow(max(sunDot, 0.0), 18.0) * 0.35;

  // Crisp stars in upper sky
  if (dir.y > 0.06) {
    vec2 starUv = vec2(az * 24.0, dir.y * 50.0);
    vec2 cell = floor(starUv);
    vec2 f = fract(starUv) - 0.5;
    float rnd = hash21(cell);
    if (rnd > 0.84) {
      float dist = length(f);
      float twinkle = 0.6 + 0.4 * sin(uTime * (2.0 + rnd * 4.0) + rnd * 40.0);
      float star = smoothstep(0.16, 0.02, dist) * twinkle * smoothstep(0.06, 0.22, dir.y);
      vec3 starTint = rnd > 0.93 ? vec3(0.5, 0.95, 1.0) : vec3(1.0, 0.85, 1.0);
      col += starTint * star * 1.2;
    }
  }

  fragColor = vec4(col, 1.0);
}
`;

const FULLSCREEN_VS = `#version 300 es
precision highp float;
const vec2 POS[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
out vec2 vUv;
void main() {
  vec2 p = POS[gl_VertexID];
  vUv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}
`;

const BRIGHT_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uScene;
uniform float uThreshold;
out vec4 fragColor;
void main() {
  vec3 c = texture(uScene, vUv).rgb;
  float lum = max(c.r, max(c.g, c.b));
  float contrib = max(0.0, lum - uThreshold) / max(lum, 0.001);
  // Boost saturated neon hues slightly into bloom
  fragColor = vec4(c * contrib * 1.35, 1.0);
}
`;

const BLUR_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uDir;
out vec4 fragColor;
void main() {
  vec3 sum = texture(uTex, vUv).rgb * 0.227027;
  sum += texture(uTex, vUv + uDir * 1.384615).rgb * 0.316216;
  sum += texture(uTex, vUv - uDir * 1.384615).rgb * 0.316216;
  sum += texture(uTex, vUv + uDir * 3.230769).rgb * 0.070270;
  sum += texture(uTex, vUv - uDir * 3.230769).rgb * 0.070270;
  fragColor = vec4(sum, 1.0);
}
`;

const COMPOSITE_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform float uBloomIntensity;
uniform float uDamageFlash;
uniform float uDashBoost;
out vec4 fragColor;

vec3 acesToneMap(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

void main() {
  vec2 centered = vUv - 0.5;
  float dist = length(centered);

  // Subtle radial chromatic aberration during damage or dash
  float ca = uDamageFlash * 0.008 + uDashBoost * 0.004;
  vec3 scene;
  if (ca > 0.0005) {
    vec2 dir = centered * ca;
    scene.r = texture(uScene, vUv + dir).r;
    scene.g = texture(uScene, vUv).g;
    scene.b = texture(uScene, vUv - dir).b;
  } else {
    scene = texture(uScene, vUv).rgb;
  }

  vec3 bloom = texture(uBloom, vUv).rgb * uBloomIntensity;
  vec3 col = scene + bloom;

  // ACES Filmic tone mapping + gamma
  col = acesToneMap(col * 1.12);
  col = pow(col, vec3(1.0 / 2.15));

  // Subtle dark cinema vignette
  float vig = smoothstep(0.95, 0.38, dist);
  col *= mix(0.68, 1.0, vig);

  // Red neon hit flash edge vignette
  if (uDamageFlash > 0.001) {
    float hitEdge = smoothstep(0.22, 0.78, dist) * uDamageFlash;
    col = mix(col, vec3(1.0, 0.08, 0.28), clamp(hitEdge * 0.72, 0.0, 0.75));
  }

  // Cyan dash speed tint along edges
  if (uDashBoost > 0.001) {
    float dashEdge = smoothstep(0.32, 0.85, dist) * uDashBoost;
    col += vec3(0.0, 0.45, 0.65) * dashEdge * 0.45;
  }

  fragColor = vec4(col, 1.0);
}
`;

// ---------- Particle / Beam Shader ----------

const PARTICLE_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec4 aColor;
layout(location = 2) in float aSize;

uniform mat4 uViewProj;
uniform float uPointScale;

out vec4 vColor;

void main() {
  vec4 clip = uViewProj * vec4(aPos, 1.0);
  gl_Position = clip;
  float dist = max(clip.w, 0.3);
  gl_PointSize = clamp((aSize * uPointScale) / dist, 2.0, 96.0);
  vColor = aColor;
}
`;

const PARTICLE_FS = `#version 300 es
precision highp float;
in vec4 vColor;
out vec4 fragColor;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(p, p);
  if (r2 > 1.0) discard;
  float core = exp(-r2 * 3.8);
  vec3 col = vColor.rgb * (0.85 + core * 1.4);
  fragColor = vec4(col, vColor.a * core);
}
`;

function compileShader(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(s);
    gl.deleteShader(s);
    throw new Error(`Shader compile error: ${log}`);
  }
  return s;
}

function createProgram(gl, vsSrc, fsSrc) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(prog);
    gl.deleteProgram(prog);
    throw new Error(`Program link error: ${log}`);
  }
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  return prog;
}

function invertMat4(out, m) {
  const a00 = m[0], a01 = m[1], a02 = m[2], a03 = m[3];
  const a10 = m[4], a11 = m[5], a12 = m[6], a13 = m[7];
  const a20 = m[8], a21 = m[9], a22 = m[10], a23 = m[11];
  const a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];

  const b00 = a00 * a11 - a01 * a10;
  const b01 = a00 * a12 - a02 * a10;
  const b02 = a00 * a13 - a03 * a10;
  const b03 = a01 * a12 - a02 * a11;
  const b04 = a01 * a13 - a03 * a11;
  const b05 = a02 * a13 - a03 * a12;
  const b06 = a20 * a31 - a21 * a30;
  const b07 = a20 * a32 - a22 * a30;
  const b08 = a20 * a33 - a23 * a30;
  const b09 = a21 * a32 - a22 * a31;
  const b10 = a21 * a33 - a23 * a31;
  const b11 = a22 * a33 - a23 * a32;

  let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  if (Math.abs(det) < 1e-8) return Mat4.identity(out);
  det = 1.0 / det;

  out[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det;
  out[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
  out[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det;
  out[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
  out[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det;
  out[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
  out[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det;
  out[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
  out[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det;
  out[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
  out[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det;
  out[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
  out[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det;
  out[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
  out[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det;
  out[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
  return out;
}

export class NeonRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      desynchronized: true,
    });
    if (!gl) {
      throw new Error('WebGL2 is required for WAVE-FPS-NEON.');
    }
    this.gl = gl;

    // Check optional half-float render target for richer HDR bloom
    this.hasHalfFloatFBO = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float');

    this.width = 1;
    this.height = 1;
    this.quality = 'high'; // 'high' | 'smooth'
    this.bloomEnabled = true;

    // Compile programs
    this.sceneProg = createProgram(gl, SCENE_VS, SCENE_FS);
    this.skyProg = createProgram(gl, SKY_VS, SKY_FS);
    this.brightProg = createProgram(gl, FULLSCREEN_VS, BRIGHT_FS);
    this.blurProg = createProgram(gl, FULLSCREEN_VS, BLUR_FS);
    this.compProg = createProgram(gl, FULLSCREEN_VS, COMPOSITE_FS);
    this.particleProg = createProgram(gl, PARTICLE_VS, PARTICLE_FS);

    this.uScene = this._cacheUniforms(this.sceneProg, [
      'uModel', 'uViewProj', 'uNormalMat', 'uUvScale', 'uCamPos',
      'uColor', 'uEmissive', 'uEmissiveStrength', 'uRoughness', 'uMetalness',
      'uRimColor', 'uRimPower', 'uAlpha', 'uHitFlash', 'uHasTexture', 'uUnlit',
      'uFogEnabled', 'uTex', 'uDirLightDir', 'uDirLightColor', 'uFogColor',
      'uFogDensity', 'uLightCount', 'uLightPosRange', 'uLightColorInt',
    ]);
    this.uSky = this._cacheUniforms(this.skyProg, ['uInvViewProj', 'uCamPos', 'uTime']);
    this.uBright = this._cacheUniforms(this.brightProg, ['uScene', 'uThreshold']);
    this.uBlur = this._cacheUniforms(this.blurProg, ['uTex', 'uDir']);
    this.uComp = this._cacheUniforms(this.compProg, ['uScene', 'uBloom', 'uBloomIntensity', 'uDamageFlash', 'uDashBoost']);
    this.uPart = this._cacheUniforms(this.particleProg, ['uViewProj', 'uPointScale']);

    this.emptyVao = gl.createVertexArray();

    // Particle dynamic buffer (up to 1200 glowing sparks/motes)
    this.maxParticles = 1200;
    this.particleData = new Float32Array(this.maxParticles * 8); // x,y,z, r,g,b,a, size
    this.particleVao = gl.createVertexArray();
    this.particleVbo = gl.createBuffer();
    gl.bindVertexArray(this.particleVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.particleVbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.particleData.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 32, 28);
    gl.bindVertexArray(null);

    // Scratch matrices & draw queues
    this.viewMat = Mat4.create();
    this.projMat = Mat4.create();
    this.viewProj = Mat4.create();
    this.invViewProj = Mat4.create();
    this.vmProj = Mat4.create();
    this.normalMat = new Float32Array(9);
    this.lightPosBuf = new Float32Array(8 * 4);
    this.lightColBuf = new Float32Array(8 * 4);

    this.opaqueQueue = [];
    this.transQueue = [];

    // Framebuffers for bloom
    this.sceneFbo = null;
    this.sceneColorTex = null;
    this.sceneDepthRb = null;
    this.bloomFbos = [null, null];
    this.bloomTexs = [null, null];
    this.bloomW = 1;
    this.bloomH = 1;

    // Post-FX state
    this.damageFlash = 0;
    this.dashBoost = 0;
    this.time = 0;

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
  }

  _cacheUniforms(prog, names) {
    const out = {};
    for (const n of names) {
      out[n] = this.gl.getUniformLocation(prog, n);
    }
    return out;
  }

  createMesh(geom) {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    const posBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, geom.positions, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

    const normBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
    gl.bufferData(gl.ARRAY_BUFFER, geom.normals, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);

    const uvBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
    gl.bufferData(gl.ARRAY_BUFFER, geom.uvs, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 0, 0);

    const idxBuf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geom.indices, gl.STATIC_DRAW);

    gl.bindVertexArray(null);
    return {
      vao,
      count: geom.indices.length,
      indexType: geom.indices instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT,
    };
  }

  createTexture(source, opts = {}) {
    const gl = this.gl;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    const repeat = opts.repeat ?? true;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    if (opts.mipmap !== false) {
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    } else {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return tex;
  }

  updateTexture(tex, source) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  setQuality(mode) {
    this.quality = mode;
    this.bloomEnabled = mode !== 'minimal';
    this.resize(window.innerWidth, window.innerHeight);
  }

  resize(cssWidth, cssHeight) {
    // Smart DPR cap for S24+ (DPR ~3.5-4.0) so WebGL stays buttery 60fps while HTML UI stays ultra sharp
    const maxDpr = this.quality === 'high' ? 1.75 : 1.2;
    const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    const w = Math.max(1, Math.floor(cssWidth * dpr));
    const h = Math.max(1, Math.floor(cssHeight * dpr));
    if (w === this.width && h === this.height && this.sceneFbo) return;

    this.width = w;
    this.height = h;
    this.canvas.width = w;
    this.canvas.height = h;
    this._rebuildFramebuffers();
  }

  _rebuildFramebuffers() {
    const gl = this.gl;
    if (this.sceneFbo) {
      gl.deleteFramebuffer(this.sceneFbo);
      gl.deleteTexture(this.sceneColorTex);
      gl.deleteRenderbuffer(this.sceneDepthRb);
      for (let i = 0; i < 2; i++) {
        gl.deleteFramebuffer(this.bloomFbos[i]);
        gl.deleteTexture(this.bloomTexs[i]);
      }
    }

    const internalFmt = this.hasHalfFloatFBO ? gl.RGBA16F : gl.RGBA8;
    const texType = this.hasHalfFloatFBO ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;

    const makeColorTex = (w, h) => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, internalFmt, w, h, 0, gl.RGBA, texType, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    };

    // Main scene FBO
    this.sceneFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFbo);
    this.sceneColorTex = makeColorTex(this.width, this.height);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.sceneColorTex, 0);

    this.sceneDepthRb = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, this.sceneDepthRb);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, this.width, this.height);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.sceneDepthRb);

    // Check completeness; fallback to RGBA8 if half-float wasn't color-renderable
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE && this.hasHalfFloatFBO) {
      this.hasHalfFloatFBO = false;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return this._rebuildFramebuffers();
    }

    // Quarter-res ping-pong bloom FBOs (fast + lush wide neon glow)
    this.bloomW = Math.max(1, Math.floor(this.width / 3));
    this.bloomH = Math.max(1, Math.floor(this.height / 3));
    for (let i = 0; i < 2; i++) {
      this.bloomFbos[i] = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomFbos[i]);
      this.bloomTexs[i] = makeColorTex(this.bloomW, this.bloomH);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.bloomTexs[i], 0);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  _collectNodes(node, opaque, trans) {
    if (!node.visible) return;
    if (node.mesh && node.material) {
      if (node.material.transparent || node.material.additive) {
        trans.push(node);
      } else {
        opaque.push(node);
      }
    }
    const ch = node.children;
    for (let i = 0; i < ch.length; i++) {
      this._collectNodes(ch[i], opaque, trans);
    }
  }

  _bindLights(lights) {
    const gl = this.gl;
    const count = Math.min(lights.length, 8);
    for (let i = 0; i < count; i++) {
      const l = lights[i];
      const o = i * 4;
      this.lightPosBuf[o] = l.x;
      this.lightPosBuf[o + 1] = l.y;
      this.lightPosBuf[o + 2] = l.z;
      this.lightPosBuf[o + 3] = l.range;
      this.lightColBuf[o] = l.r;
      this.lightColBuf[o + 1] = l.g;
      this.lightColBuf[o + 2] = l.b;
      this.lightColBuf[o + 3] = l.intensity;
    }
    gl.uniform1i(this.uScene.uLightCount, count);
    if (count > 0) {
      gl.uniform4fv(this.uScene.uLightPosRange, this.lightPosBuf);
      gl.uniform4fv(this.uScene.uLightColorInt, this.lightColBuf);
    }
  }

  _drawNodeList(list) {
    const gl = this.gl;
    const u = this.uScene;
    for (let i = 0; i < list.length; i++) {
      const node = list[i];
      const mat = node.material;
      const mesh = node.mesh;

      if (mat.doubleSided) gl.disable(gl.CULL_FACE);
      else gl.enable(gl.CULL_FACE);

      if (mat.additive) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      } else if (mat.transparent) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      } else {
        gl.disable(gl.BLEND);
      }
      gl.depthMask(mat.depthWrite);

      gl.uniformMatrix4fv(u.uModel, false, node.worldMatrix);
      Mat4.normalFromMat4(this.normalMat, node.worldMatrix);
      gl.uniformMatrix3fv(u.uNormalMat, false, this.normalMat);

      gl.uniform3fv(u.uColor, mat.color);
      gl.uniform3fv(u.uEmissive, mat.emissive);
      gl.uniform1f(u.uEmissiveStrength, mat.emissiveStrength);
      gl.uniform1f(u.uRoughness, mat.roughness);
      gl.uniform1f(u.uMetalness, mat.metalness);
      gl.uniform3fv(u.uRimColor, mat.rimColor);
      gl.uniform1f(u.uRimPower, mat.rimPower);
      gl.uniform1f(u.uAlpha, mat.alpha);
      gl.uniform1f(u.uHitFlash, mat.hitFlash || 0);
      gl.uniform1i(u.uUnlit, mat.unlit ? 1 : 0);
      gl.uniform2fv(u.uUvScale, mat.uvScale);

      if (mat.texture) {
        gl.uniform1i(u.uHasTexture, 1);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, mat.texture);
      } else {
        gl.uniform1i(u.uHasTexture, 0);
      }

      gl.bindVertexArray(mesh.vao);
      gl.drawElements(gl.TRIANGLES, mesh.count, mesh.indexType, 0);
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.enable(gl.CULL_FACE);
  }

  render({
    sceneRoot,
    viewmodelRoot,
    cameraPos,
    cameraTarget,
    fovDeg = 72,
    lights = [],
    particles = [],
    time = 0,
  }) {
    const gl = this.gl;
    this.time = time;
    const aspect = this.width / Math.max(1, this.height);

    // Camera matrices
    Mat4.perspective(this.projMat, (fovDeg * Math.PI) / 180, aspect, 0.08, 220);
    Mat4.lookAt(this.viewMat, cameraPos, cameraTarget, [0, 1, 0]);
    Mat4.multiply(this.viewProj, this.projMat, this.viewMat);
    invertMat4(this.invViewProj, this.viewProj);

    // Update scene graph
    sceneRoot.updateWorldMatrix(null);

    // Bind main HDR/offscreen FBO
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFbo);
    gl.viewport(0, 0, this.width, this.height);
    gl.clearColor(0.02, 0.025, 0.07, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // 1. Sky dome pass
    gl.depthMask(false);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.useProgram(this.skyProg);
    gl.uniformMatrix4fv(this.uSky.uInvViewProj, false, this.invViewProj);
    gl.uniform3fv(this.uSky.uCamPos, cameraPos);
    gl.uniform1f(this.uSky.uTime, time);
    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);

    // 2. World 3D scene pass
    this.opaqueQueue.length = 0;
    this.transQueue.length = 0;
    this._collectNodes(sceneRoot, this.opaqueQueue, this.transQueue);

    gl.useProgram(this.sceneProg);
    gl.uniformMatrix4fv(this.uScene.uViewProj, false, this.viewProj);
    gl.uniform3fv(this.uScene.uCamPos, cameraPos);
    gl.uniform3f(this.uScene.uDirLightDir, 0.35, 0.85, 0.42);
    gl.uniform3f(this.uScene.uDirLightColor, 0.92, 0.96, 1.15);
    gl.uniform3f(this.uScene.uFogColor, 0.045, 0.04, 0.11);
    gl.uniform1f(this.uScene.uFogDensity, 0.0155);
    gl.uniform1i(this.uScene.uFogEnabled, 1);
    gl.uniform1i(this.uScene.uTex, 0);
    this._bindLights(lights);

    this._drawNodeList(this.opaqueQueue);
    this._drawNodeList(this.transQueue);

    // 3. Glowing additive 3D particles pass
    if (particles.length > 0) {
      const count = Math.min(particles.length, this.maxParticles);
      for (let i = 0; i < count; i++) {
        const p = particles[i];
        const o = i * 8;
        this.particleData[o] = p.x;
        this.particleData[o + 1] = p.y;
        this.particleData[o + 2] = p.z;
        this.particleData[o + 3] = p.r;
        this.particleData[o + 4] = p.g;
        this.particleData[o + 5] = p.b;
        this.particleData[o + 6] = p.a;
        this.particleData[o + 7] = p.size;
      }
      gl.useProgram(this.particleProg);
      gl.uniformMatrix4fv(this.uPart.uViewProj, false, this.viewProj);
      gl.uniform1f(this.uPart.uPointScale, this.height * 0.45);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.depthMask(false);
      gl.bindVertexArray(this.particleVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.particleVbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.particleData.subarray(0, count * 8));
      gl.drawArrays(gl.POINTS, 0, count);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    // 4. First-person detailed Viewmodel pass (depth cleared so weapon never clips walls!)
    if (viewmodelRoot && viewmodelRoot.visible) {
      gl.clear(gl.DEPTH_BUFFER_BIT);
      viewmodelRoot.updateWorldMatrix(null);

      // Dedicated comfortable viewmodel projection FOV (adapts cleanly for narrow portrait phones too!)
      const vmFov = aspect < 1.0 ? 68 : 56;
      Mat4.perspective(this.vmProj, (vmFov * Math.PI) / 180, aspect, 0.02, 20);

      this.opaqueQueue.length = 0;
      this.transQueue.length = 0;
      this._collectNodes(viewmodelRoot, this.opaqueQueue, this.transQueue);

      gl.useProgram(this.sceneProg);
      gl.uniformMatrix4fv(this.uScene.uViewProj, false, this.vmProj);
      gl.uniform3f(this.uScene.uCamPos, 0, 0, 0);
      gl.uniform3f(this.uScene.uDirLightDir, 0.4, 0.9, 0.6);
      gl.uniform3f(this.uScene.uDirLightColor, 1.05, 1.1, 1.25);
      gl.uniform1i(this.uScene.uFogEnabled, 0);
      gl.uniform1i(this.uScene.uTex, 0);

      // Viewmodel local lights: subtle cyan underglow + muzzle flash light if firing
      const vmLights = [
        { x: -0.45, y: 0.35, z: -0.25, range: 2.5, r: 0.15, g: 0.78, b: 1.0, intensity: 0.8 },
        { x: 0.4, y: -0.2, z: -0.4, range: 2.0, r: 0.9, g: 0.18, b: 0.65, intensity: 0.5 },
      ];
      if (viewmodelRoot.muzzleLight > 0.01) {
        vmLights.push({
          x: 0.14, y: -0.05, z: -0.95, range: 2.6,
          r: 0.15, g: 0.92, b: 1.0, intensity: viewmodelRoot.muzzleLight * 3.8,
        });
      }
      this._bindLights(vmLights);

      this._drawNodeList(this.opaqueQueue);
      this._drawNodeList(this.transQueue);
    }

    // 5. Real-time Bloom Post-Processing Pipeline
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(this.emptyVao);

    if (this.bloomEnabled) {
      // Bright extract -> bloomFbo[0]
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomFbos[0]);
      gl.viewport(0, 0, this.bloomW, this.bloomH);
      gl.useProgram(this.brightProg);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.sceneColorTex);
      gl.uniform1i(this.uBright.uScene, 0);
      gl.uniform1f(this.uBright.uThreshold, this.hasHalfFloatFBO ? 0.78 : 0.62);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // Separable Gaussian blur ping-pong (2 iterations for lush soft neon glow)
      gl.useProgram(this.blurProg);
      gl.uniform1i(this.uBlur.uTex, 0);
      const passes = this.quality === 'high' ? 2 : 1;
      for (let p = 0; p < passes; p++) {
        // Horizontal: 0 -> 1
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomFbos[1]);
        gl.bindTexture(gl.TEXTURE_2D, this.bloomTexs[0]);
        gl.uniform2f(this.uBlur.uDir, (1.4 + p * 0.8) / this.bloomW, 0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        // Vertical: 1 -> 0
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomFbos[0]);
        gl.bindTexture(gl.TEXTURE_2D, this.bloomTexs[1]);
        gl.uniform2f(this.uBlur.uDir, 0, (1.4 + p * 0.8) / this.bloomH);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
    }

    // 6. Final ACES Tone-Mapped Composite to Screen
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.width, this.height);
    gl.useProgram(this.compProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.sceneColorTex);
    gl.uniform1i(this.uComp.uScene, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.bloomTexs[0]);
    gl.uniform1i(this.uComp.uBloom, 1);
    gl.uniform1f(this.uComp.uBloomIntensity, this.bloomEnabled ? (this.hasHalfFloatFBO ? 0.85 : 0.65) : 0.0);
    gl.uniform1f(this.uComp.uDamageFlash, clamp(this.damageFlash, 0, 1));
    gl.uniform1f(this.uComp.uDashBoost, clamp(this.dashBoost, 0, 1));
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.bindVertexArray(null);
  }
}
