import * as THREE from 'three';
import { MeshKit, add, mix3, rgb } from './meshKit.js';

// Rey del Mes, hoyo: corona de oro en 3D con rubíes y perlas que baja girando, encaja alrededor del hoyo con dos botes,
// brilla y se deshace en polvo de oro de abajo arriba.

const LIFE = 1.75;
const TAU = Math.PI * 2;
const POINTS = 8; // picos
const R0 = 0.288; // radio por fuera a ras de suelo: abraza el hoyo (0,24)
const BAND = 0.150; // alto del aro
const VALLEY = 0.185, TIP = 0.405;
const THICK = 0.016;
const LAND = 0.46; // segundo en el que toca el césped

const GOLD = 0, RUBY = 1, PEARL = 2;
const C = { gold: rgb('#ffffff'), inner: rgb('#d8b070'), ruby: rgb('#d4062a'), rubyDeep: rgb('#6d0014'), pearl: rgb('#fff6ea') };

/** Radio por fuera a la altura `y`: se abre hacia arriba. */
const radius = (y) => R0 + 0.062 * (Math.max(0, y) / 0.4) ** 1.5;
/** Alto del borde en el ángulo `a`: valles redondos y picos afilados. */
const rimY = (a) => {
  const f = ((a / TAU) * POINTS) % 1, q = Math.abs(2 * f - 1); // 1 en el pico
  return VALLEY + (TIP - VALLEY) * (0.25 * q + 0.75 * q ** 2.6);
};
const at = (a, r, y) => [Math.cos(a) * r, y, Math.sin(a) * r];

function wall(kit) {
  const cols = POINTS * 8, rows = 8;
  for (const inner of [false, true]) {
    const P = [], mid = [];
    for (let i = 0; i <= rows; i++) {
      mid.push([0, 0, 0]);
      P.push(Array.from({ length: cols }, (_, j) => {
        const a = (j / cols) * TAU, y = (i / rows) * rimY(a);
        return at(a, radius(y) - (inner ? THICK : 0), y);
      }));
    }
    const k = new MeshKit();
    k.grid(P, mid, true, (i, j) => ({ color: inner ? C.inner : C.gold, look: [(j / cols) * TAU, (i / rows) * rimY((j / cols) * TAU), GOLD, inner ? 1 : 0] }));
    if (inner) for (let v = 0; v < k.n.length; v++) k.n[v] = -k.n[v]; // la cara de dentro mira al centro
    for (const x of ['p', 'n', 'c', 'l', 'r']) for (const v of k[x]) kit[x].push(v);
  }
  // canto: une las dos caras y dibuja el filo de los picos
  const line = Array.from({ length: cols * 2 + 1 }, (_, j) => { const a = (j / (cols * 2)) * TAU, y = rimY(a); return at(a, radius(y) - THICK / 2, y); });
  kit.tube(line, line.map(() => THICK * 0.72), 5, () => ({ color: C.gold, look: [0, -1, GOLD, 0] }));
}

/** Anillo macizo: molduras del aro. */
function ring(kit, y, r, out = 0) {
  const n = 48, line = Array.from({ length: n + 1 }, (_, j) => at((j / n) * TAU, radius(y) + out, y));
  kit.tube(line, line.map(() => r), 6, () => ({ color: C.gold, look: [0, -1, GOLD, 0] }));
}

/** Rubí tallado engastado en la pared: `w` y `h` semiejes; `long`: almendra. */
function ruby(kit, a, y, w, h, long) {
  const r = radius(y), c = at(a, r + 0.004, y), out = [Math.cos(a), 0, Math.sin(a)], side = [-Math.sin(a), 0, Math.cos(a)], up = [0, 1, 0], n = long ? 8 : 10;
  const ringAt = (k, d) => Array.from({ length: n }, (_, j) => {
    const b = (j / n) * TAU, x = Math.cos(b), s = Math.sin(b), pinch = long ? 1 - 0.45 * Math.abs(s) ** 1.5 : 1;
    return add(add(add(c, side, x * w * k * pinch), up, s * h * k), out, d);
  });
  // engaste de oro y talla en tres escalones: cintura, corona y mesa
  const bez = ringAt(1.32, 0.004), lip = ringAt(1.12, 0.017), gird = ringAt(1.0, 0.012), crown = ringAt(0.62, 0.029);
  const table = add(c, out, 0.031), inside = add(c, out, -0.05), g = { color: C.gold, look: [0, -1, GOLD, 0] };
  for (let j = 0; j < n; j++) {
    const k = (j + 1) % n, gem = (q) => ({ color: mix3(C.rubyDeep, C.ruby, q), look: [a, j * 0.37, RUBY, 0] });
    kit.facet(bez[j], bez[k], lip[j], inside, g); kit.facet(bez[k], lip[k], lip[j], inside, g);
    kit.facet(gird[j], gird[k], crown[j], inside, gem(0.35 + 0.3 * (j % 2))); kit.facet(gird[k], crown[k], crown[j], inside, gem(0.55 + 0.35 * (j % 2)));
    kit.facet(crown[j], crown[k], table, inside, gem(1));
  }
}

function pearl(kit, a, y, r) {
  const c = at(a, radius(y) + r * 0.55, y);
  kit.ball(c, [r, r, r], 8, 5, { color: C.pearl, look: [a, 0, PEARL, 0] });
}

export function crownGeometry() {
  const kit = new MeshKit();
  wall(kit);
  ring(kit, 0.012, 0.015, 0.002);
  ring(kit, BAND, 0.012, 0.002);
  for (let i = 0; i < POINTS; i++) {
    const tip = ((i + 0) / POINTS) * TAU, valley = ((i + 0.5) / POINTS) * TAU; // q = 1 en f = 0
    ruby(kit, tip, 0.080, 0.036, 0.036, false);
    ruby(kit, tip, 0.232, 0.024, 0.044, true);
    pearl(kit, valley, 0.080, 0.022);
    kit.ball(at(tip, radius(TIP) - THICK / 2, TIP + 0.020), [0.034, 0.034, 0.034], 12, 7, { color: C.gold, look: [0, -1, GOLD, 0] });
    ring8(kit, tip);
  }
  return kit.build();
}

/** Collarín bajo la bola de cada pico. */
function ring8(kit, a) {
  const c = at(a, radius(TIP) - THICK / 2, TIP - 0.012), n = 8;
  const line = Array.from({ length: n + 1 }, (_, j) => add(c, [Math.cos((j / n) * TAU) * 0.017, 0, Math.sin((j / n) * TAU) * 0.017]));
  kit.tube(line, line.map(() => 0.006), 4, () => ({ color: C.gold, look: [0, -1, GOLD, 0] }));
}

const POSE = `
uniform vec4 uPose; // giro, inclinación x, altura, inclinación z
uniform vec2 uSquash; // ancho, alto
uniform float uGone; // 0 entera, 1 deshecha
vec3 turn(vec3 p) {
  float c = cos(uPose.x), s = sin(uPose.x);
  p.xz = vec2(p.x * c + p.z * s, p.z * c - p.x * s);
  c = cos(uPose.y); s = sin(uPose.y);
  p.yz = vec2(p.y * c - p.z * s, p.z * c + p.y * s);
  c = cos(uPose.w); s = sin(uPose.w);
  p.xy = vec2(p.x * c - p.y * s, p.y * c + p.x * s);
  return p;
}
`;

const solid = {
  geometry: crownGeometry,
  vert: `
attribute vec3 color;
attribute vec4 aLook;
varying vec3 vC;
varying vec4 vL;
varying vec3 vN;
varying vec3 vW;
varying vec3 vP;
${POSE}
void main() {
  vC = color; vL = aLook; vP = position;
  vec3 p = turn(position * vec3(uSquash.x, uSquash.y, uSquash.x));
  p.y += uPose.z;
  vec4 w = modelMatrix * vec4(p, 1.0);
  vW = w.xyz;
  vN = mat3(modelMatrix) * turn(normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
  frag: `
uniform float uGone;
uniform float uGlint;
varying vec3 vC;
varying vec4 vL;
varying vec3 vN;
varying vec3 vW;
varying vec3 vP;
void main() {
  // se deshace de abajo arriba con un borde incandescente
  float ang = atan(vP.z, vP.x);
  float grain = vn(vec2(ang * 9.0, vP.y * 26.0)) * 0.6 + vn(vec2(ang * 26.0, vP.y * 70.0)) * 0.4;
  float cut = vP.y / 0.46 + (grain - 0.5) * 0.45 - (uGone * 1.55 - 0.28);
  if (uGone > 0.0 && cut < 0.0) discard;
  vec3 N = normalize(vN), V = normalize(cameraPosition - vW), L = normalize(SUN);
  vec3 R = reflect(-V, N), col;
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  if (vL.z < 0.5) {
    float inner = vL.w, y = vL.y, occ = mix(1.0, 0.62 + 0.38 * smoothstep(0.0, 0.34, vP.y), inner);
    vec3 n = normalize(N + vec3(0.0, inner > 0.5 ? 0.1 : 0.50, 0.0)); // recoge el cielo: vista desde arriba no refleja el suelo
    if (y >= 0.0 && inner < 0.5) {
      // cincelado: roleos en el aro y nervio en cada pico
      float band = step(y, 0.148) * step(0.026, y);
      float u = ang * 8.0, w = sin(u * 2.0 + sin(y * 60.0) * 0.9) * sin(y * 85.0);
      float e = smoothstep(0.35, 0.6, abs(w)) * band;
      occ *= 1.0 - 0.20 * e;
      n = normalize(n + vec3(0.0, 0.22, 0.0) * (e - 0.5) * band);
    }
    col = goldLit(n, V, occ) * vC;
    col += sc(1.0, 0.88, 0.50) * uGlint * pow(max(0.0, 1.0 - abs(vP.y * 2.2 - 0.05 - uGlint * 1.0)), 6.0) * 0.5 * (1.0 - inner);
  } else if (vL.z < 1.5) {
    // rubí: cara tallada, fondo que se enciende y reflejo blanco
    float f = 0.5 + 0.5 * sin(dot(R, vec3(7.0, 9.0, 5.0)) + vL.y * 9.0);
    col = vC * (0.55 + 0.9 * f) + sc(1.0, 0.10, 0.22) * pow(1.0 - ndv, 2.0) * 0.45;
    col += sc(1.0, 0.45, 0.50) * pow(f, 6.0) * 0.45 + vec3(1.0) * pow(max(dot(R, L), 0.0), 40.0) * 0.9 + sc(1.0, 0.15, 0.25) * uGlint * 0.35;
  } else {
    float d = max(dot(N, L), 0.0);
    col = vC * (0.52 + 0.45 * d + 0.16 * N.y) + (0.5 + 0.5 * cos(6.2832 * (ndv * 0.9 + vec3(0.0, 0.33, 0.67)))) * 0.07 + vec3(1.0) * pow(max(dot(R, L), 0.0), 50.0) * 0.8;
  }
  if (uGone > 0.0) col = mix(sc(1.0, 0.86, 0.42) * 1.5, col, smoothstep(0.0, 0.16, cut));
  gl_FragColor = compose(col, 1.0, vec3(0.0));
}`,
};

// ---------------------------------------------------------------- luz y destellos
const STARS = 26;

/** Columna de luz del hoyo (aStar.w = 1) y estrellas de cuatro puntas (aStar: esquina x, y, semilla, 0). */
function lightGeometry() {
  const pos = [], star = [], idx = [];
  const n = 28;
  for (let j = 0; j <= n; j++) for (const y of [0, 1]) { const a = (j / n) * TAU; pos.push(Math.cos(a), y, Math.sin(a)); star.push(a, y, 0, 1); }
  for (let j = 0; j < n; j++) { const a = j * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  for (let i = 0; i < STARS; i++) {
    const a = i * 2.39996, up = (i * 0.7549) % 1, r = 0.22 + 0.26 * ((i * 0.5698) % 1), o = pos.length / 3;
    for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { pos.push(Math.cos(a) * r, 0.02 + up * 0.55, Math.sin(a) * r); star.push(x, y, (i + 0.5) / STARS, 0); }
    idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('aStar', new THREE.BufferAttribute(new Float32Array(star), 4));
  g.setIndex(idx);
  return g;
}

const fx = {
  geometry: lightGeometry,
  vert: `
attribute vec4 aStar;
uniform float uGone;
varying vec4 vS;
varying float vA;
void main() {
  vS = aStar;
  float k = length(modelMatrix[0].xyz);
  if (aStar.w > 0.5) {
    float h = aStar.y * 0.75;
    vec4 e = modelViewMatrix * vec4(position.x * (0.20 + 0.10 * aStar.y), h, position.z * (0.20 + 0.10 * aStar.y), 1.0);
    vA = abs(dot(normalize(mat3(modelViewMatrix) * vec3(position.x, 0.0, position.z)), normalize(e.xyz))); // de canto se apaga: sin borde de cono
    gl_Position = projectionMatrix * e;
    return;
  }
  // cada estrella nace y se apaga una sola vez, a su hora; al deshacerse la corona suben con el polvo
  float born = mix(0.40 + 1.0 * h21(vec2(aStar.z, 5.0)), 0.0, uStill), age = uStill > 0.5 ? 0.5 : (uT - born) / (0.42 + 0.25 * h21(vec2(aStar.z, 9.0)));
  vA = age > 0.0 && age < 1.0 ? sin(age * 3.1416) : 0.0;
  vec3 p = position;
  p.y += (uT - born) * (0.10 + 0.35 * uGone) * (1.0 - uStill);
  if (uStill > 0.5) vA *= step(0.55, h21(vec2(aStar.z, 7.0)));
  float size = (0.030 + 0.060 * sq(h21(vec2(aStar.z, 2.0)))) * vA * k;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  mv.xy += aStar.xy * size;
  gl_Position = projectionMatrix * mv;
}`,
  frag: `
uniform float uBeam;
varying vec4 vS;
varying float vA;
void main() {
  if (vS.w > 0.5) {
    float y = vS.y, rays = 0.5 + 0.5 * vn(vec2(vS.x * 5.0, uT * 1.2 * (1.0 - uStill)));
    float b = pow(max(0.0, 1.0 - y), 1.8) * smoothstep(0.0, 0.03, y) * rays * uBeam * smoothstep(0.05, 0.85, vA);
    gl_FragColor = compose(sc(0.92, 0.62, 0.14), b * 0.16, sc(1.0, 0.76, 0.28) * b * 0.22);
    return;
  }
  vec2 q = abs(vS.xy);
  float s = pow(max(0.0, 1.0 - pow(q.x, 0.55) - pow(q.y, 0.55) + 0.0), 1.0) * 2.6 + exp(-dot(q, q) * 26.0) * 0.9;
  s = clamp(s, 0.0, 1.0) * vA;
  if (s < 0.01) discard;
  gl_FragColor = compose(mix(sc(0.95, 0.62, 0.12), sc(1.0, 0.97, 0.80), s), s * 0.9, sc(1.0, 0.86, 0.45) * s * 0.35);
}`,
};

const smooth = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };

export const CROWN_PROP = {
  life: LIFE,
  solid,
  fx,
  uniforms: () => ({ uPose: { value: new THREE.Vector4() }, uSquash: { value: new THREE.Vector2(1, 1) }, uGone: { value: 0 }, uGlint: { value: 0 }, uBeam: { value: 0 } }),
  pose(u, t, life, still) {
    const p = u.uPose.value, q = u.uSquash.value;
    if (still) {
      p.set(0.2, 0, 0.004, 0);
      q.set(1, 1);
      u.uGone.value = u.uGlint.value = 0;
      u.uBeam.value = 0.6;
      return;
    }
    // caída con gravedad; al tocar, dos botes cortos y un aplastamiento que se apaga
    const f = Math.min(1, t / LAND), b = t - LAND;
    const hop = b < 0 ? 0 : b < 0.20 ? 0.075 * Math.sin((b / 0.20) * Math.PI) : b < 0.32 ? 0.018 * Math.sin(((b - 0.20) / 0.12) * Math.PI) : 0;
    const wob = b < 0 ? 1 : Math.exp(-b * 7);
    const y = b < 0 ? 0.95 * (1 - f * f) : hop;
    p.set(0.2 + 4.6 * (1 - Math.exp(-t * 2.4)) + t * 0.25, 0.30 * wob * Math.cos(t * 11), y + 0.004 + 0.05 * wob * (b < 0 ? 0 : 1), 0.30 * wob * Math.sin(t * 11));
    const sq = b < 0 ? 0 : 0.16 * Math.exp(-b * 9) * Math.cos(b * 34), born = smooth(0, 0.14, t);
    q.set(born * (1 + sq * 0.5), born * (1 - sq));
    u.uGlint.value = b < 0 ? 0 : smooth(0.02, 0.12, b) * (1 - smooth(0.12, 0.60, b));
    u.uBeam.value = smooth(0.05, 0.4, t) * (1 - smooth(life - 0.45, life - 0.05, t));
    u.uGone.value = smooth(life - 0.48, life - 0.02, t);
  },
};
