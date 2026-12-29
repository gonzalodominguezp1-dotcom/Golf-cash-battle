import { cards, stampLook, starCards } from './jewelKit.js';
import { MeshKit, add } from './meshKit.js';

// Taller común de Kintsugi Neón, Antimateria del Vacío y Criónova: losas partidas (GLSL y mallas), bloques de roca y púas de
// hielo. Cada cara lleva en `aLook` sus coordenadas baricéntricas (x, y, z: 0 en la arista de enfrente) y su material (w).

const TAU = Math.PI * 2;
/** Material de cada cara: `aLook.w`. */
export const SLAB = { rock: 0, glow: 1, ice: 2 };
/** Azar fijo 0..1 para modelar. */
export const rnd = (i, k = 0) => { const s = Math.sin(i * 127.1 + k * 311.7 + 1.3) * 43758.5453; return s - Math.floor(s); };

// ---------------------------------------------------------------- GLSL
/** Losas de Voronoi con la distancia exacta a la grieta más cercana. */
export const CRACK_GLSL = `
vec2 jig(vec2 i) { return i + 0.5 + 0.40 * (2.0 * vec2(h21(i), h21(i.yx + 17.3)) - 1.0); }
// p en losas. a: centro de la losa; b: centro de la vecina al otro lado de la grieta; devuelve la distancia a la grieta
float cells(vec2 p, out vec2 a, out vec2 b) {
  vec2 g = floor(p), ia = g;
  float best = 9.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 i = g + vec2(float(x), float(y)), c = jig(i), o = c - p;
    float d = dot(o, o);
    if (d < best) { best = d; a = c; ia = i; }
  }
  best = 9.0; b = a;
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
    vec2 i = ia + vec2(float(x), float(y));
    if (abs(i.x - ia.x) + abs(i.y - ia.y) < 0.5) continue;
    vec2 c = jig(i), s = c - a;
    float d = dot(0.5 * (a + c) - p, s) / max(length(s), 1e-4);
    if (d < best) { best = d; b = c; }
  }
  return best;
}
`;

/** Roca (y losa negra) iluminada, y hielo tallado. N y V en el mundo; e: 0 en la arista. */
export const ROCK_GLSL = `
const vec3 SUNDIR = vec3(-0.41, 0.82, 0.40);
vec3 rockLit(vec3 c, vec3 N, vec3 V, vec3 at, float edge) {
  float d = max(dot(N, SUNDIR), 0.0), grain = vn(at.xz * 34.0 + at.y * 21.0) * 0.6 + vn(at.zx * 85.0 + at.y * 60.0) * 0.4;
  vec3 col = c * (0.34 + 0.26 * (0.5 + 0.5 * N.y) + 0.80 * d) * (0.74 + 0.52 * grain);
  col += (c * 0.8 + 0.035) * edge * (0.25 + 0.75 * d);            // canto desconchado, más claro
  return col + vec3(0.10, 0.10, 0.12) * pow(max(dot(reflect(-V, N), SUNDIR), 0.0), 9.0);
}
// tip: 0 base .. 1 punta
vec3 iceLit(vec3 N, vec3 V, float tip, float edge, float seed) {
  float ndv = clamp(abs(dot(N, V)), 0.0, 1.0), d = dot(N, SUNDIR) * 0.5 + 0.5;
  vec3 R = reflect(-V, N);
  float f = 0.5 + 0.5 * sin(dot(R, vec3(4.0, 6.0, 3.0)) + seed * 21.0);
  float g = clamp(0.62 * d + 0.38 * f, 0.0, 1.0);
  vec3 col = mix(sc(0.20, 0.46, 0.66), sc(0.50, 0.80, 0.92), smoothstep(0.12, 0.55, g));
  col = mix(col, sc(0.86, 0.97, 1.0), smoothstep(0.55, 0.92, g));
  col = mix(col, sc(0.93, 0.99, 1.0), 0.42 * smoothstep(0.55, 1.0, tip));
  col = mix(col, vec3(1.0), edge * 0.72);
  return col + vec3(1.0) * (pow(max(dot(R, SUNDIR), 0.0), 26.0) * 0.6 + pow(1.0 - ndv, 3.0) * 0.12);
}
float baryEdge(vec3 b, float w) { float m = min(b.x, min(b.y, b.z)); return 1.0 - smoothstep(w * 0.35, w + fwidth(m) * 1.2, m); }
`;

// ---------------------------------------------------------------- mallas
const BARY = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
/** Cara plana; `hide`: aristas que no se marcan (la de enfrente del vértice 0, 1 o 2). `tips`: 0..1 por vértice, en `color.x`. */
export function face(kit, a, b, c, inside, mat, rig, { hide = [], tips = [0, 0, 0], tone = 1, tag = 0 } = {}) {
  kit.facet(a, b, c, inside, (i) => {
    const l = [...BARY[i]];
    for (const h of hide) l[h] = 1;
    return { color: [tips[i], tone, tag], look: [...l, mat], rig };
  });
}
export function quad(kit, a, b, c, d, inside, mat, rig, o = {}) {
  const t = o.tips ?? [0, 0, 0, 0];
  face(kit, a, b, c, inside, mat, rig, { ...o, hide: [1], tips: [t[0], t[1], t[2]] });
  face(kit, a, c, d, inside, mat, rig, { ...o, hide: [2], tips: [t[0], t[2], t[3]] });
}

/** Losa: polígono `top` (en orden) extruido hacia `down`, con el canto biselado. */
export function slab(kit, top, down, bevel, mat, rig, o = {}) {
  const n = top.length, mid = top.reduce((s, p) => add(s, p, 1 / n), [0, 0, 0]);
  const inside = add(mid, down, 0.5), up = add([0, 0, 0], down, -bevel / Math.hypot(...down));
  const lid = top.map((p) => add(add(p, [mid[0] - p[0], mid[1] - p[1], mid[2] - p[2]], 0.16), up)), hub = add(mid, up);
  for (let i = 0; i < n; i++) {
    const k = (i + 1) % n;
    face(kit, lid[i], lid[k], hub, inside, mat, rig, { ...o, hide: [0, 1] });
    quad(kit, top[i], top[k], lid[k], lid[i], inside, mat, rig, { ...o });
    quad(kit, add(top[i], down), add(top[k], down), top[k], top[i], inside, mat, rig, { ...o, tone: (o.tone ?? 1) * 0.62 });
  }
}

/** Bloque irregular de pie: `r` radio, `h` alto (desde y = -sink), con la tapa inclinada; `skew`: echado hacia +x. */
export function block(kit, o, r, h, seed, mat, rig, { sides = 5, sink = 0.03, lean = 0.3, tone = 1, tag = 0, close = false, skew = 0 } = {}) {
  const down = [-(h + sink) * skew, -(h + sink), 0];
  const top = Array.from({ length: sides }, (_, j) => {
    const a = ((j + 0.55 * (rnd(seed, j) - 0.5)) / sides) * TAU, q = r * (0.80 + 0.38 * rnd(seed, j + 9));
    const x = Math.cos(a) * q, z = Math.sin(a) * q;
    return [o[0] + x, o[1] + h * (1 + lean * ((x / r) * (rnd(seed, 31) - 0.5) + (z / r) * (rnd(seed, 32) - 0.5))), o[2] + z];
  });
  slab(kit, top, down, r * 0.14, mat, rig, { tone, tag });
  if (close) for (let j = 1; j < sides - 1; j++) { const d = (p) => add(p, down); face(kit, d(top[0]), d(top[j]), d(top[j + 1]), o, mat, rig, { hide: [0, 1, 2], tone: tone * 0.5, tag }); }
}

/** Púa de hielo de `base` a `tip`: sección irregular de `sides` caras y cintura a `waist` de la base. */
export function icicle(kit, base, tip, r, seed, rig, { sides = 5, waist = 0.18, flat = 1, tag = 0, mat = SLAB.ice } = {}) {
  const d = [tip[0] - base[0], tip[1] - base[1], tip[2] - base[2]], l = Math.hypot(...d) || 1, ax = d.map((v) => v / l);
  const ref = Math.abs(ax[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  let s = [ax[1] * ref[2] - ax[2] * ref[1], ax[2] * ref[0] - ax[0] * ref[2], ax[0] * ref[1] - ax[1] * ref[0]];
  const sl = Math.hypot(...s); s = s.map((v) => v / sl);
  const t = [ax[1] * s[2] - ax[2] * s[1], ax[2] * s[0] - ax[0] * s[2], ax[0] * s[1] - ax[1] * s[0]];
  const ring = (k, q) => Array.from({ length: sides }, (_, j) => {
    const a = ((j + 0.5 * (rnd(seed, j) - 0.5)) / sides) * TAU;
    return add(add(add(base, d, k), s, Math.cos(a) * r * q), t, Math.sin(a) * r * q * flat);
  });
  const low = ring(0, 0.62), mid = ring(waist, 1), inside = add(base, d, 0.35);
  for (let j = 0; j < sides; j++) {
    const k = (j + 1) % sides;
    quad(kit, low[j], low[k], mid[k], mid[j], inside, mat, rig, { tips: [0, 0, waist, waist], tag, tone: rnd(seed, j + 40) });
    face(kit, mid[j], mid[k], tip, inside, mat, rig, { tips: [waist, waist, 1], tag, tone: rnd(seed, j + 40) });
  }
}

/**
 * Corona de losas alrededor del hoyo: `rows` filas { r0, r1, h0, h1 } de `n` losas de seis esquinas, encajadas al
 * tresbolillo, y debajo un lecho encendido que asoma por las juntas. `lift(ángulo)`: escala del alto. `rig` = [retraso 0..1, azar].
 */
export function crater(kit, { rows, n, gap, thick, lift, mat = SLAB.rock, heave = 0.02, bed = 0.022 }) {
  const N = n * 2;
  rows.forEach((row, i) => {
    const pt = (b, k) => {
      // la misma esquina para las losas que la comparten
      const r = b ? row.r1 : row.r0, h = b ? row.h1 : row.h0, q = ((k % N) + N) % N, key = row.key * 7 + b;
      const own = (q + i) % 2 ? 1 : -1, a = ((q + 0.62 * (rnd(q, key) - 0.5)) / N) * TAU;
      const rr = r + (b ? (row.out ?? 0.03) : i ? 0.02 : 0.008) * (own * 0.5 + 1.2 * (rnd(q, key + 3) - 0.5));
      return [Math.cos(a) * rr, h * lift(a) * (1 + (b ? row.rag ?? 0 : 0) * (rnd(q, key + 5) - 0.5)), Math.sin(a) * rr];
    };
    for (let j = 0; j < n; j++) {
      const k0 = j * 2 + (i % 2), P = [pt(0, k0), pt(0, k0 + 1), pt(0, k0 + 2), pt(1, k0 + 2), pt(1, k0 + 1), pt(1, k0)];
      // cada losa acaba a su altura
      const id = j + i * 17, own = 1 + (row.free ?? 0) * (rnd(id, 11) - 0.45);
      for (let q = 3; q < 6; q++) P[q] = add(P[5 - q], [P[q][0] - P[5 - q][0], P[q][1] - P[5 - q][1], P[q][2] - P[5 - q][2]], own);
      const c = P.reduce((s, p) => add(s, p, 1 / 6), [0, 0, 0]), up = heave * rnd(id, 2), rig = [Math.min(1, (i + 0.7 * rnd(id, 7)) / rows.length), rnd(id, 5)];
      const top = P.map((p) => { const d = [c[0] - p[0], c[1] - p[1], c[2] - p[2]], l = Math.hypot(...d); return add(add(p, d, gap / l), [0, 1, 0], up); });
      // el grueso va hacia abajo y hacia fuera: las losas de pie enseñan el canto
      const a = Math.atan2(c[2], c[0]), tilt = Math.min(1, ((row.h1 - row.h0) * lift(a)) / (row.r1 - row.r0));
      slab(kit, top, [Math.cos(a) * thick * tilt * 0.8, -thick, Math.sin(a) * thick * tilt * 0.8], gap * 0.35, mat, rig, { tone: 0.72 + 0.5 * rnd(id, 1) });
      // lecho encendido
      const low = P.map((p) => add(p, [Math.cos(a) * bed * tilt, -bed, Math.sin(a) * bed * tilt])), hub = low.reduce((s, p) => add(s, p, 1 / 6), [0, 0, 0]);
      for (let q = 0; q < 6; q++) face(kit, low[q], low[(q + 1) % 6], hub, add(hub, [0, -1, 0]), SLAB.glow, rig, { hide: [0, 1, 2] });
    }
  });
}

/** Material del hoyo con losas o cristales: `move` y `paint` (color de `col` según vLook.w). */
export function rockSolid({ geometry, uniforms = '', move, funcs = '', paint }) {
  return {
    geometry,
    vert: `
attribute vec3 color;
attribute vec4 aLook;
attribute vec2 aRig;
${uniforms}
varying vec4 vLook;
varying vec3 vTint;
varying vec3 vN;
varying vec3 vW;
varying vec3 vO;
varying vec3 vAt;
flat varying vec2 vRig;
${move}
void main() {
  vec3 p = position, n = normal;
  piece(p, n);
  vLook = aLook; vTint = color; vRig = aRig; vAt = position; vO = p;
  vec4 w = modelMatrix * vec4(p, 1.0);
  vW = w.xyz;
  vN = mat3(modelMatrix) * n;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
    frag: `
${uniforms}
varying vec4 vLook;
varying vec3 vTint;
varying vec3 vN;
varying vec3 vW;
varying vec3 vO;
varying vec3 vAt;
flat varying vec2 vRig;
${ROCK_GLSL}${funcs}
void main() {
  if (vO.y < -0.38) discard; // el fondo del hoyo
  vec3 N = normalize(vN), V = normalize(cameraPosition - vW), col = vec3(0.0), glow = vec3(0.0);
  if (dot(N, V) < 0.0) N = -N;
  float mat = floor(vLook.w + 0.5);
  ${paint}
  gl_FragColor = compose(col, 1.0, glow);
}`,
  };
}

/** Dibujo del choque: las piezas usan estos materiales en vez de los de joyería. Va al principio de `mark`. */
export const STAMP_HEAD = `${CRACK_GLSL}${ROCK_GLSL}
// vista dentro del plano de la marca: para que lo hundido parezca hondo
vec3 slantOf() {
  vec3 N = normalize(vN), T = normalize(vT - N * dot(vT, N)), V = normalize(cameraPosition - vW);
  return vec3(dot(V, T), dot(V, cross(N, T)), dot(V, N));
}
`;

/** Trae el vértice `by` metros hacia la cámara sin moverlo en pantalla: el rastro, que escribe profundidad, no lo tapa. */
export const NUDGE = `
void nudge(vec3 view, float by) { vec4 q = projectionMatrix * vec4(view.xy, view.z + by, 1.0); gl_Position.z = q.z / max(q.w, 1e-4) * gl_Position.w; }
`;
/** Las piezas clavadas menguan si no les queda muro: `x`, su sitio; `need`, lo que ocupan hacia fuera. */
const END = `
float endOf(float x, float need) { return aSize.w > 0.5 ? clamp(((x < 0.0 ? aFit.z : aFit.w) - abs(x)) / max(need, 0.02), 0.0, 1.0) : 1.0; }`;
/** `stampLook` para estas bolas: la marca queda por encima del rastro del suelo. */
export function slabStamp(o) {
  const look = stampLook({ ...o, move: END + o.move });
  return { ...look, vert: (base) => look.vert(base).replace('void fold() {', `${NUDGE}\nvoid fold() {`).replace('fold();\n', 'fold();\n    nudge((viewMatrix * vec4(vW, 1.0)).xyz, 0.03);\n') };
}

/** Une varias mallas de MeshKit en una. */
export const build = (make) => { const kit = new MeshKit(); make(kit); return kit.build(); };

/** Transparencias del hoyo: un disco en el suelo de semiancho `r` (tipo 0) y `n` motas que suben (tipo 1); `more`: otras. */
export const discAndSparks = (n, r, more = []) => cards([{ at: [0, 0, 0], kind: 0, size: [r, r] }, ...more, ...starCards(n, 1, 0.16, 0.50, 0.30)]);
/** `extra`: GLSL para los tipos de más, que acaba en `return`. */
export const discVert = (extra = '', funcs = '') => `
attribute vec4 aCard;
attribute vec2 aSize;
varying vec4 vK;
varying float vA;
${NUDGE}${funcs}
void main() {
  vK = aCard; vA = 1.0;
  if (aCard.z < 0.5) { vec4 e = modelViewMatrix * vec4(aCard.x * aSize.x, 0.007, aCard.y * aSize.y, 1.0); gl_Position = projectionMatrix * e; nudge(e.xyz, 0.02); return; }
  ${extra}
  float h = h21(vec2(aCard.w, 2.0)), born = 0.15 + 1.0 * h21(vec2(aCard.w, 5.0)), age = uStill > 0.5 ? 0.5 : (uT - born) / (0.45 + 0.30 * h);
  vA = age > 0.0 && age < 1.0 ? sin(age * 3.1416) : 0.0;
  if (uStill > 0.5) vA *= step(0.6, h);
  vec3 p = position;
  p.y += max(uT - born, 0.0) * (0.25 + 0.35 * h) * (1.0 - uStill);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  mv.xy += aCard.xy * (0.016 + 0.030 * h * h) * vA * length(modelMatrix[0].xyz);
  gl_Position = projectionMatrix * mv;
}`;
export const DISC_VERT = discVert();
