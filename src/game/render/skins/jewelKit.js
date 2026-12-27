import * as THREE from 'three';
import { add, mix3, rgb } from './meshKit.js';
import { FX_GLSL, LIQUID_GLSL } from './mythicGlsl.js';

// Taller común de Aro de Oro, Damasco Imperial y Diamante: materiales (oro, gema, acero, cristal), destellos y la marca de
// choque con PIEZAS EN 3D. Las piezas van en la misma malla instanciada que la marca del muro: una sola llamada de dibujo.

const TAU = Math.PI * 2;
/** Material de cada vértice: `aLook.z`. */
export const MAT = { gold: 0, gem: 1, steel: 2, sun: 3, crystal: 4, dark: 5 };

// ---------------------------------------------------------------- GLSL
export const JEWEL_GLSL = `
mat3 rotX(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
mat3 rotY(float a) { float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
mat3 rotZ(float a) { float c = cos(a), s = sin(a); return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0); }
`;

export const SHINE_GLSL = `
vec3 rainbow(float x) { return 0.5 + 0.5 * cos(6.2832 * (x + vec3(0.0, 0.33, 0.67))); }
// estrella de cuatro puntas en q (-1..1)
float star4(vec2 q) {
  q = abs(q);
  return clamp(max(0.0, 1.0 - pow(q.x, 0.55) - pow(q.y, 0.55)) * 2.6 + exp(-dot(q, q) * 26.0) * 0.9, 0.0, 1.0);
}
// acero de Damasco: vetas que serpentean. x: 0 veta oscura, 1 clara; soft: anchura del borde
float damask(vec2 p, float soft) {
  float v = p.y * 0.42 + p.x * 0.30 + 2.9 * vn(p * vec2(0.62, 0.70)) + 1.0 * vn(p * vec2(1.5, 1.7) + 11.0);
  float s = sin(v * 9.0);
  return smoothstep(-0.42 - soft, -0.02 + soft, s);
}
vec3 steelLit(vec3 N, vec3 V, float vein) {
  vec3 R = reflect(-V, N);
  float up = R.y + 0.12 * sin(R.x * 7.0 + R.z * 5.0);
  vec3 c = mix(sc(0.30, 0.32, 0.36), sc(0.66, 0.68, 0.72), smoothstep(-0.5, 0.15, up));
  c = mix(c, sc(0.93, 0.95, 0.98), smoothstep(0.30, 0.85, up));
  c *= mix(0.30, 1.0, vein);
  return c + vec3(1.0) * pow(max(dot(R, normalize(SUN)), 0.0), 40.0) * 0.9;
}
// c: color; l: aLook (u a lo largo, v a lo ancho -1..1, material, grabado o brillo)
vec3 jewelLit(vec3 c, vec4 l, vec3 N, vec3 V) {
  if (dot(N, V) < 0.0) N = -N;
  float m = floor(l.z + 0.5), ndv = clamp(dot(N, V), 0.0, 1.0);
  vec3 L = normalize(SUN), R = reflect(-V, N), col;
  float ink = mix(0.42, 1.0, smoothstep(0.02, 0.38, ndv)); // perfil oscuro, como el trazo de la lámina
  if (m < 0.5) {
    float occ = 1.0;
    vec3 n = normalize(N + vec3(0.0, 0.42, 0.0));
    if (l.w > 0.5) {
      // cincelado: dos cordones que se cruzan entre dos filetes
      float w = l.y, a = 0.50 * sin(l.x), e = min(abs(w - a), abs(w + a)), g = fall(0.10, 0.22, e) * fall(0.62, 0.74, abs(w));
      g = max(g, fall(0.03, 0.09, abs(abs(w) - 0.80)));
      occ = 1.0 - 0.52 * g;
      n = normalize(n + vec3(0.0, 0.3, 0.0) * g);
    }
    return goldLit(n, V, occ) * c * ink;
  }
  if (m < 1.5) {
    float f = 0.5 + 0.5 * sin(dot(R, vec3(7.0, 9.0, 5.0)) + l.y * 9.0);
    col = c * (0.50 + 0.95 * f) + c * pow(1.0 - ndv, 2.0) * 0.4;
    return col + mix(c, vec3(1.0), 0.45) * pow(f, 6.0) * 0.5 + vec3(1.0) * pow(max(dot(R, L), 0.0), 40.0) * 0.9;
  }
  if (m < 2.5) return steelLit(normalize(N + vec3(0.0, 0.20, 0.0)), V, l.w > 0.5 ? mix(0.55, 1.0, damask(l.xy, 0.25)) : 1.0) * c * ink;
  if (m < 3.5) {
    // sol: oro bruñido que arde por dentro
    col = mix(sc(0.80, 0.42, 0.05), sc(1.0, 0.78, 0.24), smoothstep(-0.35, 0.80, dot(N, normalize(vec3(L.x, 0.8, L.z)))));
    col *= 0.90 + 0.20 * vn(N.xy * 5.0 + N.z * 4.0);
    col = mix(col, sc(1.0, 0.98, 0.80), pow(max(dot(N, normalize(L + V)), 0.0), 16.0) * 0.95);
    return col * c * mix(0.62, 1.0, smoothstep(0.0, 0.5, ndv));
  }
  if (m < 4.5) {
    // cristal tallado: cada cara devuelve cielo claro o fondo azulado, con un velo de arcoíris
    float f = 0.5 + 0.5 * sin(dot(R, vec3(5.0, 7.0, 4.0)) + l.x * 17.0 + l.y * 5.0);
    col = mix(sc(0.55, 0.66, 0.83), sc(0.96, 0.98, 1.0), smoothstep(0.05, 0.65, f));
    vec3 hue = rainbow(dot(N, vec3(0.6, 0.9, 0.4)) * 0.8 + ndv * 0.7 + l.x);
    col = mix(col, hue * hue, 0.20 + 0.16 * (1.0 - f));
    col += vec3(1.0) * (pow(max(dot(R, L), 0.0), 22.0) * 0.8 + pow(1.0 - ndv, 3.0) * 0.25);
    return col * c;
  }
  return c * (0.6 + 0.4 * N.y);
}
`;

// ---------------------------------------------------------------- piezas
export const COLORS = { gold: rgb('#ffffff'), ruby: rgb('#e00a30'), rubyDeep: rgb('#74001a'), emerald: rgb('#16c878'), emeraldDeep: rgb('#04683c'), white: [1, 1, 1] };

const gold = (rig, u = 0, v = 0, cut = 0) => ({ color: COLORS.gold, look: [u, v, MAT.gold, cut], rig });

/** Aro de radio `R` en el plano de `ax` y `ay`; tubo de alto `h` y ancho radial `w`. `cut`: grabado. */
export function hoop(kit, R, h, w, ax, ay, rig, { n = 48, sides = 8, cut = 0 } = {}) {
  const up = [ax[1] * ay[2] - ax[2] * ay[1], ax[2] * ay[0] - ax[0] * ay[2], ax[0] * ay[1] - ax[1] * ay[0]];
  // un tramo de más en cada punta: el cierre no deja costura
  const line = Array.from({ length: n + 2 }, (_, j) => { const a = ((j - 0.5) / n) * TAU; return add(add([0, 0, 0], ax, Math.cos(a) * R), ay, Math.sin(a) * R); });
  kit.tube(line, line.map(() => h), sides, (k, j) => gold(rig, ((k * (n + 1)) / n) * cut * TAU, Math.cos(j * TAU), cut ? 1 : 0), w / h, up);
}

/** Gema engastada en oro: `out`, `side`, `up` unitarios; `w`, `h` semiejes; `deep` y `lit`, colores. */
export function gem(kit, c, out, side, up, w, h, rig, deep, lit, n = 10, tall = 1) {
  const ring = (k, d) => Array.from({ length: n }, (_, j) => { const b = (j / n) * TAU; return add(add(add(c, side, Math.cos(b) * w * k), up, Math.sin(b) * h * k), out, d * w * tall); });
  const bez = ring(1.42, -0.15), lip = ring(1.16, 0.50), gird = ring(1.0, 0.36), crown = ring(0.62, 0.80);
  const table = add(c, out, 0.86 * w * tall), inside = add(c, out, -2 * w), g = gold(rig);
  for (let j = 0; j < n; j++) {
    const k = (j + 1) % n, face = (q) => ({ color: mix3(deep, lit, q), look: [0, j * 0.37, MAT.gem, 0], rig });
    kit.facet(bez[j], bez[k], lip[j], inside, g); kit.facet(bez[k], lip[k], lip[j], inside, g);
    kit.facet(gird[j], gird[k], crown[j], inside, face(0.30 + 0.3 * (j % 2))); kit.facet(gird[k], crown[k], crown[j], inside, face(0.55 + 0.35 * (j % 2)));
    kit.facet(crown[j], crown[k], table, inside, face(1));
  }
}

/** Cristal: dos pirámides de cuatro caras unidas por la cintura. `a`, `b`, `c`: semiejes en x, y, z. */
export function crystal(kit, o, [a, b, c], rig, seed, waist = 0, sides = 4) {
  const top = [o[0], o[1] + b, o[2]], low = [o[0], o[1] - b, o[2]];
  const eq = Array.from({ length: sides }, (_, j) => { const t = (j / sides) * TAU; return [o[0] + Math.cos(t) * a, o[1] + waist, o[2] + Math.sin(t) * c]; });
  for (let j = 0; j < sides; j++) {
    const k = (j + 1) % sides;
    kit.facet(eq[j], eq[k], top, o, { color: COLORS.white, look: [seed + j * 0.13, 0.2, MAT.crystal, 0], rig });
    kit.facet(eq[j], eq[k], low, o, { color: COLORS.white, look: [seed + j * 0.17 + 0.5, 0.7, MAT.crystal, 0], rig });
  }
}

// ---------------------------------------------------------------- marca de choque con piezas
/** Une la rejilla que se dobla sobre el muro (`aRig.x` = -1) con las piezas en 3D. */
function joinPieces(fold, pieces) {
  const f = fold.attributes.position.count, n = pieces.attributes.position.count, g = new THREE.BufferGeometry();
  for (const [name, k] of [['position', 3], ['normal', 3], ['color', 3], ['aLook', 4], ['aRig', 2]]) {
    const a = new Float32Array((f + n) * k);
    if (name === 'position') a.set(fold.attributes.position.array);
    if (name === 'aRig') a.fill(-1, 0, f * k);
    a.set(pieces.attributes[name].array, f * k);
    g.setAttribute(name, new THREE.BufferAttribute(a, k));
  }
  const idx = Array.from(fold.index.array);
  for (let i = 0; i < n; i++) idx.push(f + i);
  g.setIndex(idx);
  fold.dispose();
  pieces.dispose();
  return g;
}

const PIECE_MAIN = `
void main() {
  vL = aLook; vC = color; vRig = aRig;
  if (aRig.x < -0.5) {
    fold();
    gl_Position.z -= gl_Position.w * 3e-5 * (1.0 - aInfo.y); // dos marcas en el mismo muro: la nueva, delante
    return;
  }
  vec3 p = position, n = normal;
  vI = aInfo; vWall = aSize.w; vEnd = vec3(9.0); vP = vec2(0.0);
  piece(p, n);
  mat3 B = mat3(modelMatrix * instanceMatrix);
  vN = normalize(B * n);
  vT = vec3(1.0, 0.0, 0.0);
  vec4 wp = modelMatrix * instanceMatrix * vec4(p, 1.0);
  vW = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

/**
 * Marca propia de una bola para `ImpactStamp`. `pieces()`: geometría de MeshKit en metros (x a lo largo del muro, y hacia
 * arriba, z hacia fuera; `rig` = [pieza, azar]); `move`: GLSL con `void piece(inout vec3 p, inout vec3 n)`; `mark`: GLSL con
 * `vec4 mark(vec2 p, float t, float k, float seed)`, el dibujo del muro; `lit`: remate del color de las piezas (`col`, `glow`).
 */
export function stampLook({ life, pieces, move, mark, lit = '' }) {
  return {
    geometry: (fold) => joinPieces(fold, pieces()),
    vert: (base) => base.replace('void main() {', `
attribute vec3 color;
attribute vec4 aLook;
attribute vec2 aRig;
varying vec4 vL;
varying vec3 vC;
flat varying vec2 vRig;
const float LIFE = ${life.toFixed(3)};
${JEWEL_GLSL}
// cerca de la punta de un muro las piezas encogen: no asoman por el lado
float roomy() { return aSize.w > 0.5 ? clamp(min(aFit.z, aFit.w) / 0.34, 0.4, 1.0) : 1.0; }
${move}
void fold() {`) + PIECE_MAIN,
    frag: `
uniform float uTime;
uniform float uStill;
varying vec2 vP;
flat varying vec4 vI;
varying vec3 vEnd;
varying vec3 vN;
varying vec3 vT;
varying vec3 vW;
varying float vWall;
varying vec4 vL;
varying vec3 vC;
flat varying vec2 vRig;
const float LIFE = ${life.toFixed(3)};
${FX_GLSL}
${LIQUID_GLSL}
${SHINE_GLSL}
float edgeOf() { return min(min(vEnd.x, vEnd.y), vEnd.z); }
${mark}
void main() {
  float k = vI.y, t = k * LIFE;
  if (vRig.x < -0.5) {
    if (edgeOf() <= 0.0) discard;
    vec4 c = mark(vP, t, k, vI.z);
    if (c.a + c.r + c.g + c.b < 0.012) discard;
    gl_FragColor = c;
    return;
  }
  vec3 N = normalize(vN), V = normalize(cameraPosition - vW);
  if (!gl_FrontFacing) discard;
  vec3 col = jewelLit(vC, vL, N, V), glow = vec3(0.0);
  float a = 1.0;
  ${lit}
  gl_FragColor = compose(col, a, glow);
}`,
  };
}

// ---------------------------------------------------------------- objeto del hoyo
export const HOLE_VARYINGS = `
varying vec3 vC;
varying vec4 vL;
varying vec3 vN;
varying vec3 vW;
varying float vY;
`;

/** Parte sólida de un objeto del hoyo. `move`: GLSL con `void piece(inout vec3 p, inout vec3 n)`. */
export function holeSolid({ geometry, uniforms = '', move, lit = '' }) {
  return {
    geometry,
    vert: `
attribute vec3 color;
attribute vec4 aLook;
attribute vec2 aRig;
${uniforms}
${HOLE_VARYINGS}
${JEWEL_GLSL}
${move}
void main() {
  vec3 p = position, n = normal;
  piece(p, n);
  vC = color; vL = aLook; vY = p.y;
  vec4 w = modelMatrix * vec4(p, 1.0);
  vW = w.xyz;
  vN = mat3(modelMatrix) * n;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
    frag: `
${uniforms}
${HOLE_VARYINGS}
${SHINE_GLSL}
void main() {
  if (vY < -0.38) discard; // el fondo del hoyo
  vec3 N = normalize(vN), V = normalize(cameraPosition - vW);
  vec3 col = jewelLit(vC, vL, N, V);
  ${lit}
  gl_FragColor = compose(col, 1.0, vec3(0.0));
}`,
  };
}

/**
 * Tarjetas transparentes del hoyo en una sola geometría. Cada una: `at` [x, y, z], `kind`, `seed` y tamaño `size` [ancho,
 * alto]; el shader recibe `aCard` (esquina -1..1, tipo, azar) y `aSize`.
 */
export function cards(list) {
  const pos = [], card = [], size = [], idx = [];
  for (const { at, kind, seed = 0, size: s, cols = 1 } of list) {
    const o = pos.length / 3;
    for (let i = 0; i <= cols; i++) for (const y of [-1, 1]) { pos.push(...at); card.push((i / cols) * 2 - 1, y, kind, seed); size.push(...s); }
    for (let i = 0; i < cols; i++) { const a = o + i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('aCard', new THREE.BufferAttribute(new Float32Array(card), 4));
  g.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(size), 2));
  g.setIndex(idx);
  return g;
}

/** Estrellas repartidas en espiral: `n` tarjetas del tipo `kind`. */
export const starCards = (n, kind, r0, r1, h) => Array.from({ length: n }, (_, i) => {
  const a = i * 2.39996, r = r0 + (r1 - r0) * ((i * 0.5698) % 1);
  return { at: [Math.cos(a) * r, 0.03 + ((i * 0.7549) % 1) * h, Math.sin(a) * r], kind, seed: (i + 0.5) / n, size: [1, 1] };
});

export const smooth = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
/** Entrada con rebote: 0 -> 1 pasándose un poco. */
export const spring = (x) => { const k = Math.min(1, Math.max(0, x)) - 1; return 1 + 2.4 * k * k * k + 1.4 * k * k; };

/** GLSL común de la estela: medidas en metros. `W`: semiancho de la cinta. */
export const ribbonFrame = (width) => `
uniform float uHead;
const float HALF_W = ${(width * 0.12).toFixed(4)};
${LIQUID_GLSL}
${SHINE_GLSL}
// oro pintado: g 0 sombra .. 1 brillo
vec3 goldRamp(float g) {
  vec3 c = mix(sc(0.38, 0.21, 0.04), sc(0.76, 0.50, 0.13), smoothstep(0.0, 0.38, g));
  c = mix(c, sc(0.93, 0.70, 0.26), smoothstep(0.38, 0.72, g));
  return mix(c, sc(1.0, 0.95, 0.72), smoothstep(0.76, 1.0, g));
}
`;
