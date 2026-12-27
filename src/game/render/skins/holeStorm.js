import * as THREE from 'three';
import { CUP_R } from '../../physics.js';
import { MeshKit } from './meshKit.js';

// Tormenta Voltaica, hoyo: una nube de volumen se amontona sobre el hoyo y le caen dos rayos, uno tras otro, hasta el
// fondo. La nube se ilumina por dentro con cada uno.

const LIFE = 1.76;
const BASE = 0.70; // altura del vientre de la nube
const DEEP = -0.33; // donde muere el rayo, dentro del hoyo
/** Segundos en los que cae cada rayo: los dos únicos fogonazos. */
export const STRIKES = [0.44, 1.06];

// azar fijo: la nube y los rayos son siempre los mismos
function random(seed) {
  let s = seed;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

// ---------------------------------------------------------------- nube
/** Bolas de la nube, [x, y, z, radio, achatado, hora de nacer]: vientre ancho, cuerpo, cima y bultos pequeños. */
function puffs() {
  const out = [], rnd = random(7);
  const puff = (x, y, z, r, flat = 0.86) => {
    out.push([x, y, z, r, flat, Math.min(1, Math.min(1, Math.hypot(x, z) / 0.42) * 0.55 + y * 0.9 + rnd() * 0.12)]);
  };
  puff(0, 0.075, 0, 0.215, 0.62);
  for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2 + 0.2, r = 0.255 + 0.035 * rnd(); puff(Math.cos(a) * r * 1.12, 0.055 + 0.02 * rnd(), Math.sin(a) * r, 0.098 + 0.026 * rnd(), 0.66); }
  for (const s of [-1, 1]) { puff(0.02 * s, 0.045, s * 0.375, 0.075, 0.55); puff(-0.02, 0.036, s * 0.445, 0.046, 0.5); } // alas que se afinan a los lados
  for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2 + 0.7, r = 0.175 + 0.03 * rnd(); puff(Math.cos(a) * r, 0.150 + 0.03 * rnd(), Math.sin(a) * r * 1.15, 0.100 + 0.026 * rnd()); }
  for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + 0.3; puff(Math.cos(a) * 0.085, 0.235 + 0.03 * rnd(), Math.sin(a) * 0.105, 0.098 + 0.016 * rnd()); }
  puff(0.0, 0.305, 0.012, 0.098);
  // bultos pequeños entre las grandes: contorno de coliflor
  for (let i = 0; i < 16; i++) { const a = i * 2.39996, k = (i + 0.5) / 16, r = 0.315 - 0.21 * k; puff(Math.cos(a) * r, 0.080 + 0.205 * k + 0.02 * rnd(), Math.sin(a) * r * 1.1, 0.074 + 0.022 * rnd(), 0.95); }
  return out;
}

/** Bolas suaves en una sola malla. aLook: centro y hora de nacer. */
function cloudGeometry() {
  const kit = new MeshKit();
  for (const [x, y, z, r, flat, born] of puffs()) kit.ball([x, y, z], [r, r * flat, r], r > 0.09 ? 13 : 9, r > 0.09 ? 8 : 6, { color: [1, 1, 1], look: [x, y, z, born] });
  return kit.build();
}

const SHARED = `
uniform vec4 uStorm; // nube 0..1, nube que se va 0..1, fuerza del rayo 1, fuerza del rayo 2
uniform vec2 uFall;  // recorrido 0..1 de cada rayo
// tamaño 0..1 de la bola que nace en «born» y sitio de su centro
float puffSize(vec3 c, float born) {
  float t = uT * (1.0 - uStill), on = smoothstep(0.0, 1.0, clamp(uStorm.x * 2.0 - born, 0.0, 1.0));
  return on * (1.0 - smoothstep(0.0, 1.0, clamp(uStorm.y * 2.0 - (1.0 - born), 0.0, 1.0))) * (1.0 + 0.045 * sin(t * 3.2 + c.x * 17.0 + c.z * 11.0));
}
vec3 puffAt(vec3 c) { float k = 0.55 + 0.45 * uStorm.x + 0.25 * uStorm.y; return c * vec3(k, 1.0, k); }
`;

const solid = {
  geometry: cloudGeometry,
  vert: `
attribute vec4 aLook;
${SHARED}
varying vec3 vN;
varying vec3 vW;
varying vec3 vP;
varying float vIn;
varying vec3 vD; // dentro de su bola: de abajo a arriba
void main() {
  float size = puffSize(aLook.xyz, aLook.w);
  vec3 c = puffAt(aLook.xyz), d = position - aLook.xyz;
  // cada bola lleva bultos
  float lump = vn(normalize(d + 1e-5).xy * 3.0 + aLook.xz * 31.0) + vn(normalize(d + 1e-5).yz * 3.4 + aLook.zy * 23.0) - 1.0;
  vec3 p = c + d * size * (1.0 + 0.06 * lump);
  vD = normalize(d + 1e-5);
  p.y = max(p.y, 0.012 + 0.020 * sin(p.x * 21.0) * cos(p.z * 19.0)); // vientre plano
  vP = p; vN = mat3(modelMatrix) * normal;
  vIn = length(p * vec3(1.0, 1.35, 1.0) - vec3(0.0, 0.10, 0.0));
  vec4 w = modelMatrix * vec4(p + vec3(0.0, ${BASE.toFixed(2)}, 0.0), 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
  frag: `
${SHARED}
varying vec3 vN;
varying vec3 vW;
varying vec3 vP;
varying float vIn;
varying vec3 vD; // dentro de su bola: de abajo a arriba
void main() {
  float t = uT * (1.0 - uStill);
  vec3 N = normalize(vN), V = normalize(cameraPosition - vW);
  float a = vn(vP.xy * 26.0 + t * 0.4) + vn(vP.zy * 24.0 + 9.0), b = vn(vP.xz * 25.0 + 4.0) + vn(vP.zx * 52.0) * 0.6;
  // la normal de cada bola se mezcla con la de la nube entera: los pliegues quedan mullidos, no de piedra
  vec3 whole = normalize(vP * vec3(1.0, 1.6, 0.8) - vec3(0.0, 0.10, 0.0));
  N = normalize(mix(N, whole, 0.30) + vec3(a - 1.0, b - 0.8, a - b) * 0.07);
  float sun = dot(N, normalize(SUN)), light = smoothstep(-0.55, 1.15, sun * 0.62 + vD.y * 0.50 + (a - 1.0) * 0.12);
  // pliegues entre bolas: cuanto más dentro, más oscuro
  float deep = smoothstep(0.10, 0.30, vIn), low = smoothstep(0.0, 0.20, vP.y);
  vec3 c = mix(sc(0.17, 0.18, 0.25), sc(0.44, 0.46, 0.54), light);
  c = mix(c, sc(0.68, 0.70, 0.77), smoothstep(0.66, 1.0, light) * 0.65);
  c *= mix(0.50, 1.0, deep) * mix(0.66, 1.0, low) * mix(0.66, 1.0, smoothstep(-0.9, 0.35, vD.y));
  // luz violeta del vientre y resplandor interior con cada rayo
  float hit = max(uStorm.z, uStorm.w), under = smoothstep(0.35, -0.9, N.y) * (1.0 - low * 0.7);
  c += sc(0.58, 0.26, 0.98) * under * (0.40 + 1.0 * hit);
  c += sc(0.62, 0.42, 1.0) * exp(-sq(length(vP.xz) / 0.21)) * (1.0 - low) * (0.35 + 0.9 * hit);
  c += sc(0.55, 0.40, 0.95) * hit * 0.34 * smoothstep(0.55, 0.95, vn(vP.xy * 7.0 + 3.0) * 0.6 + vn(vP.zy * 9.0) * 0.5);
  c += sc(0.66, 0.60, 0.88) * pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0) * 0.16;
  gl_FragColor = compose(c, 1.0, vec3(0.0));
}`,
};

// ---------------------------------------------------------------- rayos
/** Tiras quebradas. aBolt: lado, recorrido 0..1, rayo (0 o 1), 0 = rayo · 1 = resplandor del fondo · 2 = luz en el césped · 3 = jirón. */
function boltGeometry() {
  const pos = [], dir = [], bolt = [], idx = [];
  const line = (pts, w0, w1, q0, q1, set) => {
    const o = pos.length / 3, n = pts.length - 1;
    for (let i = 0; i <= n; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n, i + 1)], d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1;
      const k = i / n, w = (w0 + (w1 - w0) * k);
      for (const s of [-1, 1]) { pos.push(...pts[i]); dir.push(d[0] / l * w, d[1] / l * w, d[2] / l * w); bolt.push(s, q0 + (q1 - q0) * k, set, 0); }
      if (i < n) { const e = o + i * 2; idx.push(e, e + 1, e + 2, e + 1, e + 3, e + 2); }
    }
  };
  // quebrada de `a` a `b` con codos vivos
  const zig = (a, b, n, amp, rnd) => Array.from({ length: n + 1 }, (_, i) => {
    const k = i / n, j = i === 0 || i === n ? 0 : amp, z = i % 2 ? 1 : -1;
    return [a[0] + (b[0] - a[0]) * k + (rnd() - 0.5) * j, a[1] + (b[1] - a[1]) * (k + (i && i < n ? (rnd() - 0.5) * 0.5 / n : 0)), a[2] + (b[2] - a[2]) * k + z * j * (0.45 + 0.5 * rnd())];
  });
  for (let set = 0; set < 2; set++) {
    const rnd = random(set ? 91 : 23), top = [0, BASE + 0.05, set ? 0.035 : -0.02], main = zig(top, [0.02, DEEP, set ? -0.02 : 0.01], 7, 0.085, rnd);
    line(main, 0.0200, 0.0135, 0, 1, set);
    // ramas del rayo: salen de los codos y caen hacia los lados
    for (let i = 1; i < 6; i++) {
      const p = main[i], s = i % 2 ? 1 : -1, len = 0.17 + 0.13 * rnd(), q = i / 7;
      if (p[1] < 0.06) continue; // dentro del hoyo no hay sitio
      const e = [p[0] + (rnd() - 0.4) * 0.14, Math.max(0.03, p[1] - len * 1.15), p[2] + s * len * (0.75 + 0.4 * rnd())], b = zig(p, e, 4, 0.05, rnd);
      line(b, 0.0085, 0.0022, q, q + 0.35, set);
      line(zig(b[2], [b[2][0], Math.max(0.03, b[2][1] - 0.13), b[2][2] + s * 0.02], 2, 0.03, rnd), 0.0048, 0.0014, q + 0.18, q + 0.4, set);
    }
    // rayos sueltos del vientre, a los lados
    for (const s of [-1, 1]) {
      const p = [0.04, BASE + 0.03, s * (0.19 + 0.05 * rnd())];
      line(zig(p, [0.08, BASE - 0.30 - 0.08 * rnd(), s * (0.36 + 0.06 * rnd())], 5, 0.055, rnd), 0.0092, 0.0020, 0.05, 0.6, set);
    }
    // chispas que trepan del fondo al borde del hoyo y salen al césped
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3 + set * 0.5, c = Math.cos(a), sn = Math.sin(a), r = CUP_R * 0.86, far = CUP_R * (1.25 + 0.35 * rnd());
      const wall = zig([0.02, DEEP + 0.02, 0], [c * r, -0.02, sn * r], 4, 0.05, rnd);
      line([...wall, [c * CUP_R * 1.0, 0.035 + 0.03 * rnd(), sn * CUP_R], [c * far, 0.02 + 0.07 * rnd(), sn * far]], 0.0090, 0.0018, 0.9, 1.5, set);
    }
  }
  const card = (kind) => {
    const o = pos.length / 3;
    for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { pos.push(0, kind === 1 ? DEEP + 0.08 : 0.008, 0); dir.push(x, y, 0); bolt.push(x, y, 0, kind); }
    idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
  };
  card(2);
  card(1);
  // jirones: una tarjeta de humo por bola, a media altura; ablandan contorno y pliegues. Van primero: los rayos, encima
  const smoke = [];
  for (const [x, y, z, r, flat, born] of puffs()) {
    const o = pos.length / 3;
    for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { pos.push(x, y, z); dir.push(r, r * Math.max(0.72, flat), born); bolt.push(i, j, x * 7 + z * 13 + y * 5, 3); }
    smoke.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
  }
  idx.unshift(...smoke);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('aDir', new THREE.BufferAttribute(new Float32Array(dir), 3));
  g.setAttribute('aBolt', new THREE.BufferAttribute(new Float32Array(bolt), 4));
  g.setIndex(idx);
  return g;
}

const GLOW = 0.40, POOL = 0.62; // semiancho del resplandor del fondo y de la luz del césped

const fx = {
  geometry: boltGeometry,
  vert: `
attribute vec3 aDir;
attribute vec4 aBolt;
${SHARED}
varying vec4 vB;
varying vec2 vS; // fuerza del rayo, recorrido visible
void main() {
  vB = aBolt;
  float hit = max(uStorm.z, uStorm.w);
  vS = aBolt.w > 0.5 ? vec2(hit, 1.0) : aBolt.z < 0.5 ? vec2(uStorm.z, uFall.x) : vec2(uStorm.w, uFall.y);
  if (aBolt.w > 2.5) {
    float size = puffSize(position, aDir.z);
    vec4 mv = modelViewMatrix * vec4(puffAt(position) + vec3(0.0, ${BASE.toFixed(2)}, 0.0), 1.0);
    mv.xyz += vec3(aBolt.xy * aDir.xy * 1.62, aDir.x * 1.12) * size;
    vS = vec2(hit, position.y);
    gl_Position = projectionMatrix * mv;
    return;
  }
  if (aBolt.w > 1.5) {
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position + vec3(aBolt.x, 0.0, aBolt.y) * ${POOL.toFixed(2)}, 1.0);
    return;
  }
  if (aBolt.w > 0.5) {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    mv.xy += aBolt.xy * ${GLOW.toFixed(2)};
    gl_Position = projectionMatrix * mv;
    return;
  }
  float w = length(aDir), k = length(modelMatrix[0].xyz);
  vec3 p = (modelMatrix * vec4(position, 1.0)).xyz, V = normalize(cameraPosition - p), sd = cross(normalize(mat3(modelMatrix) * aDir), V);
  sd /= max(length(sd), 0.2);
  // la tira es mucho más ancha que el rayo: dentro caben la funda y el halo
  gl_Position = projectionMatrix * viewMatrix * vec4(p + sd * aBolt.x * (w * 1.5 + min(0.034, w * 2.6)) * k * (0.6 + 0.4 * vS.x), 1.0);
  vB.w = -(w * 1.5 + min(0.034, w * 2.6)) / w; // semiancho de la tira en gruesos de rayo
}`,
  frag: `
${SHARED}
varying vec4 vB;
varying vec2 vS;
void main() {
  if (vB.w > 2.5) {
    // humo: se deshilacha hacia fuera
    float r = length(vB.xy), t = uT * (1.0 - uStill), n = vn(vB.xy * 2.6 + vB.z * 9.0 + t * 0.5) * 0.6 + vn(vB.xy * 6.0 - vB.z * 5.0 - t * 0.7) * 0.4;
    float a = fall(0.30, 0.98, r + (n - 0.5) * 0.60) * 0.50, up = clamp(vB.y * 0.5 + 0.5 + vS.y, 0.0, 1.0);
    vec3 c = mix(sc(0.15, 0.16, 0.23), sc(0.58, 0.60, 0.68), smoothstep(0.15, 1.0, up + (n - 0.5) * 0.5));
    c += sc(0.50, 0.26, 0.95) * (0.10 + 0.5 * vS.x) * (1.0 - up);
    gl_FragColor = compose(c, a, vec3(0.0));
    return;
  }
  if (vS.x < 0.004) discard;
  if (vB.w > 1.5) {
    // charco de luz violeta en el césped, fuera del hoyo
    float r = length(vB.xy) * ${POOL.toFixed(2)}, a = smoothstep(${(CUP_R * 0.98).toFixed(3)}, ${(CUP_R * 1.06).toFixed(3)}, r) * fall(0.22, 0.60, r) * vS.x;
    gl_FragColor = compose(sc(0.42, 0.24, 0.84), a * 0.40, sc(0.50, 0.32, 1.0) * a * 0.20);
    return;
  }
  if (vB.w > 0.5) {
    float r = length(vB.xy), a = exp(-r * r * 7.0) * fall(0.7, 1.0, r) * vS.x, c = exp(-r * r * 70.0) * vS.x;
    gl_FragColor = compose(mix(sc(0.52, 0.24, 0.94), sc(1.0, 0.98, 1.0), clamp(c * 1.6, 0.0, 1.0)), clamp(a * 0.62 + c, 0.0, 1.0), sc(0.62, 0.34, 1.0) * a * 0.40);
    return;
  }
  float d = abs(vB.x) * -vB.w; // en gruesos de rayo
  float on = fall(vS.y - 0.06, vS.y + 0.02, vB.y) * smoothstep(0.0, 0.40, vS.x);
  float core = fall(0.62, 1.0, d), sheath = fall(1.0, 1.75, d), near = pow(max(0.0, 1.0 - abs(vB.x)), 2.4);
  vec3 base = mix(mix(sc(0.30, 0.10, 0.72), sc(0.56, 0.32, 0.98), sheath), sc(0.99, 0.97, 1.0), core);
  float a = max(max(core, sheath * 0.88), near * 0.50) * on;
  gl_FragColor = compose(base, a, (sc(0.46, 0.24, 1.0) * near * (1.0 - core) * 0.24 + sc(0.85, 0.75, 1.0) * core * 0.2) * on);
}`,
};

const smooth = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
const strike = (b) => (b < 0 ? 0 : smooth(0, 0.025, b) * (1 - smooth(0.16, 0.50, b)));

export const STORM_PROP = {
  life: LIFE,
  solid,
  fx,
  /** Fuerza de los fogonazos (0..1): los tests cuentan sus flancos. */
  flash: (u) => Math.max(u.uStorm.value.z, u.uStorm.value.w),
  uniforms: () => ({ uStorm: { value: new THREE.Vector4() }, uFall: { value: new THREE.Vector2() } }),
  pose(u, t, life, still) {
    if (still) {
      u.uStorm.value.set(1, 0, 0.8, 0);
      u.uFall.value.set(2, 0);
      return;
    }
    const a = t - STRIKES[0], b = t - STRIKES[1];
    u.uStorm.value.set(smooth(0, 0.42, t), smooth(life - 0.36, life - 0.01, t), strike(a), strike(b));
    u.uFall.value.set(Math.max(0, a / 0.055) * 1.0, Math.max(0, b / 0.055));
  },
};
