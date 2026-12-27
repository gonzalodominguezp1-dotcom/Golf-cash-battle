import * as THREE from 'three';
import { STARS_GLSL } from './galaxyFx.js';

// Galaxia, hoyo: una galaxia espiral inclinada que se desenrolla desde el hoyo, gira encima y se la vuelve a tragar.
// Todo en una sola malla transparente (una llamada): los asteroides (RockTrail) ya gastan la suya.

const TAU = Math.PI * 2;
const LIFE = 1.78;
const R = 0.60; // radio del disco
const HEIGHT = 0.46;
const RINGS = 14, SIDES = 56, DUST = 84, GLINTS = 9;

/** Disco (0), bulbo (1), estrellas (2) y destellos (3). aCard: esquina x, y, semilla, tipo. */
function galaxyGeometry() {
  const pos = [], card = [], idx = [];
  for (let i = 0; i <= RINGS; i++) for (let j = 0; j <= SIDES; j++) {
    const r = i / RINGS, a = (j / SIDES) * TAU, o = pos.length / 3;
    pos.push(Math.cos(a) * r, 0, Math.sin(a) * r);
    card.push(0, 0, 0, 0);
    if (i < RINGS && j < SIDES) idx.push(o, o + 1, o + SIDES + 1, o + 1, o + SIDES + 2, o + SIDES + 1);
  }
  const quad = (x, y, z, seed, kind) => {
    const o = pos.length / 3;
    for (const [u, v] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { pos.push(x, y, z); card.push(u, v, seed, kind); }
    idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
  };
  quad(0, 0.02, 0, 0, 1);
  for (let i = 0; i < DUST; i++) {
    const r = 0.18 + 1.05 * Math.sqrt((i + 0.5) / DUST), a = i * 2.39996, y = (((i * 0.7549) % 1) - 0.5) * 0.42;
    quad(Math.cos(a) * r, y, Math.sin(a) * r, (i * 0.618) % 1, 2);
  }
  for (let i = 0; i < GLINTS; i++) {
    const r = 0.62 + 0.55 * ((i * 0.5698) % 1), a = i * 2.39996 + 0.9, y = (((i * 0.7549 + 0.3) % 1) - 0.4) * 0.7;
    quad(Math.cos(a) * r, y, Math.sin(a) * r, (i + 0.5) / GLINTS, 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('aCard', new THREE.BufferAttribute(new Float32Array(card), 4));
  g.setIndex(idx);
  return g;
}

const SHARED = `
uniform vec4 uGal; // altura, tamaño 0..1, giro, enrollado (0 abierta, 1 recogida)
uniform float uOn;
`;

const fx = {
  geometry: galaxyGeometry,
  vert: `
attribute vec4 aCard;
${SHARED}
varying vec4 vF;
varying vec2 vQ;
varying float vA;
// inclinada hacia la cámara y ladeada, como en la lámina
vec3 tilt(vec3 p) {
  float c = cos(-0.16), s = sin(-0.16);
  p.xy = vec2(p.x * c - p.y * s, p.y * c + p.x * s);
  c = cos(0.24); s = sin(0.24);
  p.yz = vec2(p.y * c - p.z * s, p.z * c + p.y * s);
  return p;
}
void main() {
  vF = aCard; vQ = position.xz; vA = uOn;
  float t = uT * (1.0 - uStill), S = ${R.toFixed(2)} * uGal.y, r = length(position.xz);
  vec3 p = position;
  if (aCard.w < 0.5) p.y = 0.085 * exp(-r * r * 9.0); // el centro abulta
  else {
    float a = uGal.z * mix(1.0, 0.72, clamp(r, 0.0, 1.0)) + uGal.w * 2.5, c = cos(a), s = sin(a); // giran con el disco, más despacio las de fuera
    p.xz = vec2(p.x * c - p.z * s, p.z * c + p.x * s);
  }
  p = tilt(p) * S;
  p.y = max(p.y + uGal.x, uGal.x < 0.12 ? -1.0 : 0.02);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  if (aCard.w > 0.5) {
    float size = aCard.w < 1.5 ? 0.25 * uGal.y : aCard.w < 2.5 ? (0.0042 + 0.0060 * sq(aCard.z)) : (0.055 + 0.060 * aCard.z) * (0.88 + 0.12 * sin(t * 2.6 + aCard.z * 40.0));
    if (aCard.w > 1.5) size *= smoothstep(0.1, 0.7, uGal.y);
    mv.xy += aCard.xy * size;
  }
  gl_Position = projectionMatrix * mv;
}`,
  frag: `
${SHARED}
${STARS_GLSL}
varying vec4 vF;
varying vec2 vQ;
varying float vA;
void main() {
  float t = uT * (1.0 - uStill);
  if (vF.w > 2.5) {
    float g = glint(vF.xy) * vA;
    if (g < 0.004) discard;
    gl_FragColor = compose(sc(1.0, 0.88, 0.60), g, sc(1.0, 0.70, 0.34) * g * 0.40);
    return;
  }
  if (vF.w > 1.5) {
    float r = length(vF.xy), g = fall(0.35, 1.0, r) * vA;
    vec3 c = mix(sc(0.72, 0.84, 1.0), sc(1.0, 0.86, 0.68), step(0.6, fract(vF.z * 7.0)));
    gl_FragColor = compose(mix(c, vec3(1.0), 0.45), g * 0.95, c * g * 0.25);
    return;
  }
  if (vF.w > 0.5) {
    float r = length(vF.xy), g = exp(-r * r * 7.5) * fall(0.75, 1.0, r) * vA, c = exp(-r * r * 40.0) * vA;
    gl_FragColor = compose(mix(sc(1.0, 0.72, 0.42), sc(1.0, 0.97, 0.88), clamp(c * 1.3, 0.0, 1.0)), clamp(g * 0.42 + c * 0.7, 0.0, 1.0), sc(1.0, 0.66, 0.32) * g * 0.22);
    return;
  }
  float r = length(vQ), lr = log(max(r, 0.02));
  if (r > 0.998) discard;
  // coordenadas que giran con el brazo: dentro va más enrollado
  float a = atan(vQ.y, vQ.x) - uGal.z - uGal.w * 2.5, ph = a - lr * 2.75;
  vec2 dir = vec2(cos(ph), sin(ph)); // sin costura en +-pi
  float n1 = vn(dir * 2.6 + lr * 3.0 + 7.0) * 0.6 + vn(dir * 6.0 - lr * 7.0) * 0.4;
  vec2 rot = vec2(cos(a), sin(a)) * r;
  float grit = vn(rot * 17.0 + 3.0) * 0.55 + vn(rot * 41.0) * 0.45;
  float wob = (n1 - 0.5) * 1.1;
  float two = 0.5 + 0.5 * cos(ph * 2.0 + wob), four = 0.5 + 0.5 * cos(ph * 4.0 + 1.3 - wob * 1.4);
  float arm = pow(two, 3.6) + pow(four, 5.0) * 0.42 * smoothstep(0.16, 0.42, r);
  float lane = pow(0.5 + 0.5 * cos(ph * 2.0 + 1.15 + wob), 12.0) * smoothstep(0.12, 0.3, r); // carril oscuro en el canto del brazo
  float out1 = fall(0.62, 0.99, r + (n1 - 0.5) * 0.30), bulge = exp(-r * r * 42.0);
  float dens = clamp((arm * (0.30 + 1.10 * grit) * mix(0.78, 1.0, smoothstep(0.1, 0.4, r)) + bulge * 1.2 + 0.12) * out1, 0.0, 1.0);
  // ámbar dentro, rosa y violeta en medio, azul fuera
  vec3 hue = mix(sc(1.0, 0.76, 0.46), sc(0.86, 0.54, 0.74), smoothstep(0.12, 0.40, r));
  hue = mix(hue, sc(0.48, 0.52, 1.0), smoothstep(0.34, 0.62, r + (n1 - 0.5) * 0.2));
  hue = mix(hue, sc(0.30, 0.62, 1.0), smoothstep(0.60, 0.92, r));
  vec3 base = mix(sc(0.07, 0.06, 0.22), hue, smoothstep(0.10, 0.80, dens));
  base = mix(base, sc(0.10, 0.05, 0.16), lane * 0.62 * (1.0 - bulge));
  float cover = out1 * clamp(0.46 * fall(0.35, 1.0, r) + dens * 1.05, 0.0, 0.97);
  // cúmulos: estrellas finas en los brazos y regiones rosas
  float st = clamp(stars(rot * 34.0, 3.0, 0.42) * 0.8 + stars(rot * 19.0, 8.0, 0.26), 0.0, 1.0) * out1 * (0.35 + 0.65 * smoothstep(0.15, 0.5, arm));
  float knot = stars(rot * 9.0, 14.0, 0.26) * smoothstep(0.35, 0.8, arm) * smoothstep(0.25, 0.4, r) * out1;
  base = mix(base, sc(1.0, 0.52, 0.72), knot * 0.60);
  base = mix(base, sc(0.94, 0.96, 1.0), st);
  float core = exp(-r * r * 120.0);
  base = mix(base, sc(1.0, 0.96, 0.84), clamp(core * 1.2, 0.0, 1.0));
  vec3 glow = hue * dens * dens * 0.16 + sc(1.0, 0.70, 0.36) * bulge * 0.14 + vec3(0.9, 0.95, 1.0) * st * 0.25;
  gl_FragColor = compose(base, max(cover, st * 0.95) * vA, glow * vA);
}`,
};

const smooth = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };

export const GALAXY_PROP = {
  life: LIFE,
  fx,
  uniforms: () => ({ uGal: { value: new THREE.Vector4() }, uOn: { value: 0 } }),
  pose(u, t, life, still) {
    if (still) {
      u.uGal.value.set(HEIGHT, 1, 0.5, 0);
      u.uOn.value = 1;
      return;
    }
    const up = 1 - (1 - Math.min(1, t / 0.60)) ** 3, back = smooth(life - 0.46, life - 0.02, t); // sale girando y el hoyo se la traga
    u.uGal.value.set(-0.10 + (HEIGHT + 0.10) * up * (1 - back) - 0.06 * back, Math.max(0.001, up * (1 - back) * (1 + 0.05 * Math.sin(Math.min(1, t / 0.9) * Math.PI))), 0.5 - t * 1.5, -(1 - up) * 1.4 - back * 1.8);
    u.uOn.value = smooth(0, 0.10, t) * (1 - smooth(life - 0.12, life - 0.01, t));
  },
};
