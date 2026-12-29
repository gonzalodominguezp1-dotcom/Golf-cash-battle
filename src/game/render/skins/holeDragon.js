import * as THREE from 'three';
import { MeshKit, add, mix3, rgb } from './meshKit.js';

// Dragón Carmesí, hoyo: cabeza y cuello de dragón en 3D de pocos polígonos que salen del hoyo entre llamas, rugen con la
// boca abierta y se vuelven a hundir.
//
// Rig: el cuello es una cadena de huesos en el plano x (adelante) / y (arriba) que recorre una curva que sale del hoyo; la
// cabeza va rígida en el último hueso y la mandíbula gira sobre su bisagra. Todo se dobla en el shader de vértices.

const BONES = 14; // cuello: 0 junto al cráneo, 13 en el fondo
const HEAD = BONES; // hueso de la cabeza
const NECK_LEN = 1.3; // metros de cuello, con lo que queda bajo el césped
const HEIGHT = 0.80; // recorrido del cuello fuera del hoyo
const S = 0.43; // largo del cráneo en metros
const HINGE = [0.10 * S, -0.09 * S];
const LIFE = 1.75;

// materiales (aLook.z)
const SKIN = 0, BELLY = 1, HORN = 2, GLOW = 3, TOOTH = 4;

const C = {
  dark: rgb('#4a0610'), red: rgb('#a5121c'), bright: rgb('#d92a1c'), orange: rgb('#ff6a14'), gold: rgb('#ffc62e'), belly: rgb('#e8a75c'), bellyDark: rgb('#a8481f'),
  bone: rgb('#fff0cf'), root: rgb('#b8401a'), fire: rgb('#ffb02e'), hot: rgb('#ffc648'), mouth: rgb('#c2260c'), eye: rgb('#ffc832'),
};
const TAU = Math.PI * 2;
const lerp = (a, b, k) => a + (b - a) * k;
const smooth = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };

/** Radio del cuello a `s` metros del cráneo. */
const neckR = (s) => lerp(0.098, 0.150, smooth(0, 0.55, s));

function neck(kit) {
  const rows = 26, cols = 16, P = [], mid = [];
  for (let i = 0; i <= rows; i++) {
    const s = (i / rows) * NECK_LEN, r = neckR(s);
    mid.push([0, -s, 0]);
    P.push(Array.from({ length: cols }, (_, j) => { const a = (j / cols) * TAU; return [Math.cos(a) * r * 1.06, -s, Math.sin(a) * r * 0.92]; }));
  }
  // las normales se calculan con el cuello estirado; después cada anillo vuelve a su hueso
  const k2 = new MeshKit();
  k2.grid(P, mid, true, (i, j) => {
    const a = ((j % cols) / cols) * TAU, front = Math.cos(a), s = (i / rows) * NECK_LEN;
    const belly = front > 0.62;
    // u a lo ancho en metros, v a lo largo
    const c = belly ? mix3(C.bellyDark, C.belly, smooth(0.6, 0.95, front)) : mix3(C.red, C.dark, smooth(0.1, -0.95, front) * 0.55);
    return { color: c, look: [(j / cols) * TAU * 0.135, s, belly ? BELLY : SKIN, 0], rig: [Math.min(BONES - 1.001, (s / NECK_LEN) * (BONES - 1)), 0] };
  });
  for (let v = 0; v < k2.p.length; v += 3) k2.p[v + 1] = 0;
  for (const k of ['p', 'n', 'c', 'l', 'r']) for (const x of k2[k]) kit[k].push(x);
}

/** Púa del cráneo en unidades de cráneo (1 = del cuello al hocico). */
function blade(kit, base, tip, wide, thick, { low = C.red, high = C.gold, glow = 0.95, mat = HORN, rig = [HEAD, 0] } = {}) {
  const m = (v) => [v[0] * S, v[1] * S, v[2] * S];
  kit.spike(m(base), m(tip), m(wide), m(thick), { color: low, look: [0, 0, mat, 0], rig }, { color: high, look: [0, 1, mat, glow], rig });
}

/** Cráneo o mandíbula: secciones [x, arriba, abajo, medio ancho arriba, medio ancho abajo]. */
function loft(kit, sections, cols, style, rig) {
  const mid = [];
  const P = sections.map(([x, top, bot, wt, wb]) => {
    const cy = (top + bot) / 2, h = (top - bot) / 2;
    mid.push([x * S, cy * S, 0]);
    return Array.from({ length: cols }, (_, j) => {
      const a = (j / cols) * TAU, c = Math.cos(a), s = Math.sin(a);
      const sq = (v, p) => Math.sign(v) * Math.abs(v) ** p;
      const y = sq(s, 0.75), w = lerp(wb, wt, y * 0.5 + 0.5);
      return [x * S, (cy + y * h) * S, sq(c, 0.8) * w * S];
    });
  });
  // tapas: el primer y el último anillo se cierran en su centro
  const first = P[0].map(() => mid[0]), last = P[P.length - 1].map(() => add(mid[mid.length - 1], [0.02 * S, 0, 0]));
  const Q = [first, ...P, last], M = [mid[1], ...mid, mid[mid.length - 2]];
  kit.grid(Q, M, true, (i, j) => {
    const a = ((j % cols) / cols) * TAU, k = Math.min(sections.length - 1, Math.max(0, i - 1));
    return { ...style(sections[k][0], Math.sin(a), Math.cos(a), a), rig };
  });
}

function horn(kit, pts, r0, sides, rig, low = C.root) {
  const m = pts.map((p) => p.map((v) => v * S));
  // curva suave por los puntos dados
  const curve = new THREE.CatmullRomCurve3(m.map((p) => new THREE.Vector3(...p)));
  const n = 9, line = curve.getPoints(n).map((v) => v.toArray());
  kit.tube(line, line.map((_, i) => Math.max(0.0008, r0 * S * (1 - i / n) ** 0.8)), sides, (k) => ({ color: mix3(mix3(C.dark, low, smooth(0, 0.35, k)), C.gold, smooth(0.35, 0.95, k)), look: [0, 1.02 + k * 7, HORN, smooth(0.3, 1, k) * 0.9], rig }));
}

function head(kit) {
  const H = [HEAD, 0], J = [HEAD, 1];
  const skull = [
    [-0.24, 0.17, -0.20, 0.17, 0.16], [-0.10, 0.27, -0.19, 0.22, 0.23], [0.04, 0.33, -0.13, 0.23, 0.275], [0.17, 0.345, -0.06, 0.20, 0.27],
    [0.29, 0.29, -0.02, 0.155, 0.225], [0.42, 0.205, 0.0, 0.11, 0.175], [0.56, 0.165, 0.0, 0.085, 0.145], [0.70, 0.17, 0.0, 0.085, 0.14],
    [0.82, 0.205, -0.01, 0.095, 0.145], [0.91, 0.19, -0.035, 0.08, 0.125], [0.985, 0.115, -0.055, 0.05, 0.085],
  ];
  loft(kit, skull, 18, (x, up, side, a) => {
    const under = up < -0.55; // paladar encendido
    const c = under ? mix3(C.mouth, C.fire, smooth(0.75, 0.05, x)) : mix3(mix3(C.dark, C.red, smooth(-0.6, 0.15, up)), C.bright, smooth(0.55, 1, up) * 0.55);
    return { color: c, look: [a * 0.11, x * S, under ? GLOW : SKIN, under ? 0.35 + 0.5 * smooth(0.8, 0.1, x) : 0] };
  }, H);
  const jaw = [
    [-0.06, -0.02, -0.21, 0.17, 0.12], [0.08, -0.055, -0.235, 0.215, 0.13], [0.24, -0.07, -0.215, 0.185, 0.11], [0.42, -0.075, -0.19, 0.14, 0.085],
    [0.60, -0.07, -0.175, 0.115, 0.07], [0.76, -0.055, -0.175, 0.105, 0.065], [0.86, -0.03, -0.16, 0.085, 0.05], [0.93, -0.02, -0.12, 0.05, 0.03],
  ];
  loft(kit, jaw, 14, (x, up, side, a) => {
    const inside = up > 0.55;
    const c = inside ? mix3(C.mouth, C.fire, smooth(0.7, 0.05, x)) : mix3(C.red, C.bellyDark, smooth(0.1, -0.9, up));
    return { color: c, look: [a * 0.09, x * S, inside ? GLOW : SKIN, inside ? 0.35 + 0.55 * smooth(0.75, 0.1, x) : 0] };
  }, J);
  // garganta: el horno del que sale el fuego, y la lengua
  kit.ball([0.10 * S, -0.07 * S, 0], [0.16 * S, 0.12 * S, 0.17 * S], 10, 6, { color: C.hot, look: [0, 0, GLOW, 1], rig: [HEAD, 0.45] });
  const tongue = [[0.12, -0.05, 0], [0.32, -0.02, 0], [0.50, 0.005, 0], [0.64, 0.06, 0]].map((p) => p.map((v) => v * S));
  kit.tube(tongue, [0.05, 0.055, 0.04, 0.004].map((v) => v * S), 6, (k) => ({ color: mix3(C.fire, C.orange, k), look: [0, 0, GLOW, 0.75 - 0.25 * k], rig: [HEAD, 0.82] }), 1.7);

  for (const z of [1, -1]) {
    // dientes: dos colmillos y el resto más cortos hacia atrás
    const tooth = (x, y, w, len, rig, lean = 0) => blade(kit, [x, y, w * z], [x + lean, y + len, w * z * 1.02], [0.026 + Math.abs(len) * 0.09, 0, 0], [0, 0, 0.024], { low: C.bone, high: C.bone, glow: 0.12, mat: TOOTH, rig });
    [[0.93, -0.03, 0.070, -0.12], [0.84, -0.005, 0.118, -0.19], [0.72, 0.012, 0.122, -0.09], [0.62, 0.012, 0.124, -0.10], [0.52, 0.012, 0.134, -0.085], [0.43, 0.012, 0.15, -0.09], [0.35, 0.01, 0.17, -0.065]].forEach(([x, y, w, l]) => tooth(x, y, w, l, H, -0.025));
    [[0.88, -0.045, 0.058, 0.13], [0.79, -0.065, 0.086, 0.17], [0.67, -0.08, 0.094, 0.075], [0.57, -0.085, 0.100, 0.085], [0.47, -0.085, 0.112, 0.07], [0.38, -0.08, 0.13, 0.06]].forEach(([x, y, w, l]) => tooth(x, y, w, l, J, -0.015));
    // ojo encendido, almendrado, hundido bajo una ceja en cuña que baja hacia el hocico
    const eye = (o, half, high, out, color, glow) => {
      // dos triángulos altos y dos bajos alrededor del centro: rombo rasgado que sube hacia atrás
      const c = [0.285, 0.150, o], pt = (dx, dy, dz) => [(c[0] + dx) * S, (c[1] + dy) * S, (c[2] + dz) * z * S];
      const back = pt(-half, half * 0.42, 0.012), front = pt(half, -half * 0.30, -0.030), top = pt(-half * 0.05, high, -0.012), low = pt(half * 0.05, -high, 0.004), mid = pt(0, 0, out);
      const st = { color, look: [0, 0, GLOW, glow], rig: H }, inn = [0.285 * S, 0.15 * S, 0];
      for (const [p, q] of [[back, top], [top, front], [front, low], [low, back]]) kit.facet(p, q, mid, inn, st);
    };
    eye(0.212, 0.105, 0.060, 0.020, rgb('#2a0204'), 0);
    eye(0.220, 0.082, 0.040, 0.024, C.eye, 1);
    eye(0.240, 0.012, 0.034, 0.010, rgb('#6a0d00'), 0);
    blade(kit, [0.10, 0.285, 0.215 * z], [0.47, 0.135, 0.180 * z], [0.03, 0.062, 0.01 * z], [0, 0.02, 0.060 * z], { low: C.red, high: C.bright, glow: 0, mat: SKIN });
    blade(kit, [0.15, 0.070, 0.245 * z], [0.45, 0.085, 0.175 * z], [0, 0.03, 0], [0, 0, 0.028 * z], { low: C.red, high: C.bright, glow: 0, mat: SKIN });
    // cejas hacia atrás: el gesto de enfado
    blade(kit, [0.16, 0.30, 0.17 * z], [-0.16, 0.52, 0.25 * z], [0.075, 0.02, 0], [0, 0, 0.03]);
    // ollares: aletas del morro y su hueco encendido
    kit.ball([0.86 * S, 0.165 * S, 0.075 * S * z], [0.085 * S, 0.052 * S, 0.046 * S], 8, 5, { color: C.red, look: [0, 0, SKIN, 0], rig: H });
    kit.ball([0.915 * S, 0.172 * S, 0.105 * S * z], [0.026 * S, 0.013 * S, 0.014 * S], 6, 4, { color: C.orange, look: [0, 0, GLOW, 0.8], rig: H });
    // cuernos: el grande, largo y con la punta hacia arriba; el segundo, detrás de la ceja
    horn(kit, [[-0.02, 0.27, 0.13 * z], [-0.24, 0.42, 0.22 * z], [-0.52, 0.49, 0.32 * z], [-0.78, 0.66, 0.37 * z], [-0.90, 0.92, 0.34 * z]], 0.095, 8, H);
    horn(kit, [[-0.08, 0.17, 0.20 * z], [-0.27, 0.24, 0.31 * z], [-0.45, 0.24, 0.39 * z], [-0.60, 0.33, 0.43 * z]], 0.055, 6, H);
    // gorguera de hojas detrás de la mejilla
    [[-0.05, 0.05, 0.25, -0.50, 0.08, 0.47, 0.085], [-0.04, -0.05, 0.26, -0.44, -0.10, 0.47, 0.080], [-0.01, -0.13, 0.23, -0.33, -0.28, 0.40, 0.070]].forEach(([x, y, w, tx, ty, tw, k]) => blade(kit, [x, y, w * z], [tx, ty, tw * z], [0.02, k, 0], [0.01, 0, 0.032 * z]));
    // púas de la mandíbula
    [[0.02, -0.16, 0.17, -0.26, -0.33, 0.30, 0.06], [0.20, -0.19, 0.13, 0.02, -0.37, 0.20, 0.05], [0.42, -0.17, 0.09, 0.28, -0.32, 0.13, 0.04], [0.74, -0.155, 0.055, 0.66, -0.31, 0.08, 0.045]].forEach(([x, y, w, tx, ty, tw, k]) => blade(kit, [x, y, w * z], [tx, ty, tw * z], [k, 0.01, 0], [0, 0, 0.026 * z], { rig: J }));
    // hocico: púa del morro
    blade(kit, [0.80, 0.19, 0.05 * z], [0.68, 0.30, 0.075 * z], [0.045, 0, 0], [0, 0, 0.022]);
  }
  blade(kit, [0.88, -0.14, 0], [0.86, -0.32, 0], [0.05, 0, 0], [0, 0, 0.03], { rig: J });
  // cresta del cráneo
  [[0.40, 0.20, 0.30, 0.32, 0.05], [0.25, 0.30, 0.08, 0.47, 0.07], [0.08, 0.33, -0.16, 0.56, 0.085], [-0.09, 0.27, -0.36, 0.47, 0.085]].forEach(([x, y, tx, ty, k]) => blade(kit, [x, y, 0], [tx, ty, 0], [k, 0.01, 0], [0, 0, 0.028]));
}

/** Cresta de fuego por el lomo del cuello: hojas curvas que apuntan hacia atrás y arriba. */
function crest(kit) {
  for (let i = 0; i < 10; i++) {
    const s = 0.06 + i * 0.092, r = neckR(s), b = (s / NECK_LEN) * (BONES - 1), h = 0.17 + 0.045 * Math.sin(i * 2.1 + 1);
    const low = { color: C.red, look: [0, 0, HORN, 0], rig: [b, 0] }, high = { color: C.gold, look: [0, 1, HORN, 0.8], rig: [b, 0] };
    kit.spike([-r * 0.92, 0, 0], [-r - h, 0.085, 0], [0.012, 0.070, 0], [0, 0, 0.022], low, high);
    for (const z of [1, -1]) kit.spike([-r * 0.78, 0.01, r * 0.50 * z], [-r * 0.95 - h * 0.55, 0.06, r * 1.05 * z], [0.01, 0.045, 0], [0, 0, 0.014], low, { ...high, look: [0, 1, HORN, 0.55] });
  }
}

export function dragonGeometry() {
  const kit = new MeshKit();
  neck(kit);
  crest(kit);
  head(kit);
  return kit.build();
}

const RIG = `
uniform vec3 uBone[${BONES + 1}]; // x, y, giro; la última, la cabeza
uniform float uJaw;
attribute vec2 aRig;
vec2 rot(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(v.x * c + v.y * s, v.y * c - v.x * s); }
// p en el hueso (x adelante, y a lo largo) -> objeto. La mandíbula gira antes sobre su bisagra.
vec3 onBone(vec3 p, inout vec3 n) {
  vec2 hinge = vec2(${HINGE[0].toFixed(4)}, ${HINGE[1].toFixed(4)});
  float j = uJaw * aRig.y;
  p.xy = hinge + rot(p.xy - hinge, j);
  n.xy = rot(n.xy, j);
  int i = int(aRig.x);
  vec3 b = mix(uBone[i], uBone[min(i + 1, ${BONES})], aRig.x < ${BONES - 1}.0 ? fract(aRig.x) : 0.0);
  n.xy = rot(n.xy, b.z);
  return vec3(b.xy + rot(p.xy, b.z), p.z);
}
`;

const solid = {
  geometry: dragonGeometry,
  vert: `
attribute vec3 color;
attribute vec4 aLook;
varying vec3 vC;
varying vec4 vL;
varying vec3 vN;
varying vec3 vW;
varying float vY;
${RIG}
void main() {
  vec3 n = normal, p = onBone(position, n);
  vC = color; vL = aLook; vY = p.y;
  vec4 w = modelMatrix * vec4(p, 1.0);
  vW = w.xyz;
  vN = mat3(modelMatrix) * n;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
  frag: `
varying vec3 vC;
varying vec4 vL;
varying vec3 vN;
varying vec3 vW;
varying float vY;
// escamas en tejas: x, relieve; y, filo de la escama; z, azar de cada una
vec3 scales(vec2 uv) {
  vec3 o = vec3(0.0); float best = -1.0;
  for (int k = 0; k < 2; k++) {
    float row = floor(uv.y) + float(k), odd = mod(row, 2.0) * 0.5;
    vec2 id = vec2(floor(uv.x + odd), row), f = vec2(fract(uv.x + odd) - 0.5, uv.y - row);
    float d = length(vec2(f.x * 1.02, f.y * 0.62 + 0.10)); // teja que cuelga hacia abajo y tapa la fila siguiente
    float in1 = step(d, 0.56) * step(-0.95, f.y);
    if (in1 * (2.0 - float(k)) > best && in1 > 0.5) { best = in1 * (2.0 - float(k)); o = vec3(1.0 - d / 0.56, smoothstep(0.40, 0.53, d), h21(id)); }
  }
  return o;
}
void main() {
  vec3 N = normalize(vN), V = normalize(cameraPosition - vW);
  if (dot(N, V) < 0.0 && !gl_FrontFacing) N = -N;
  float mat = floor(vL.z + 0.5);
  vec3 col = vC;
  float line = 0.0, gloss = 0.35;
  if (mat < 0.5) {
    vec3 s = scales(vL.xy * vec2(30.0, 24.0));
    col *= 0.62 + 0.75 * s.x + 0.22 * (s.z - 0.5);
    col = mix(col, vC * 0.22, s.y * 0.85);
    line = s.y * (0.5 + 0.5 * s.z);
    gloss = 0.35 + 0.65 * s.x;
  } else if (mat < 1.5) {
    // placas del vientre
    float f = fract(vL.y * 15.0);
    col *= 0.70 + 0.42 * f;
    col = mix(col, vC * vec3(0.32, 0.16, 0.10), smoothstep(0.86, 0.97, f) + fall(0.0, 0.05, f));
  } else if (mat < 2.5) {
    col *= vL.y > 1.01 ? 0.82 + 0.18 * sin(vL.y * 9.0) : 1.0;
  }
  vec3 L = normalize(vec3(-0.41, 0.82, 0.40));
  float dif = max(dot(N, L), 0.0), sky = 0.5 + 0.5 * N.y;
  float heat = exp(-max(vY, 0.0) * 3.0) * (0.75 + 0.25 * vn(vec2(uT * 9.0 * (1.0 - uStill), 1.0))); // luz del fuego desde abajo
  vec3 lit = col * (0.42 + 0.95 * dif + 0.30 * sky) + col * sc(1.0, 0.55, 0.18) * (heat * (1.15 - 0.6 * N.y) + 0.35 * max(-N.y, 0.0));
  vec3 R = reflect(-V, N);
  lit += sc(1.0, 0.80, 0.60) * pow(max(dot(R, L), 0.0), 26.0) * 0.35 * gloss;
  // canto encendido, como en la lámina
  float rim = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0);
  lit += sc(1.0, 0.48, 0.12) * rim * (mat > 1.5 ? 1.5 : 0.95 + 0.8 * heat);
  lit += sc(1.0, 0.36, 0.05) * line * heat * 0.8; // brasas entre escamas, cerca del fuego
  lit = mix(lit, vC * (0.95 + 0.55 * vL.w) + sc(1.0, 0.55, 0.10) * vL.w * 0.25, clamp(mat > 2.5 && mat < 3.5 ? 0.35 + vL.w : vL.w * 0.85, 0.0, 1.0));
  if (vY < -0.36) discard; // el fondo del hoyo
  gl_FragColor = compose(lit, 1.0, vec3(0.0));
}`,
};

// ---------------------------------------------------------------- llamas
const TONGUES = 26, STEPS = 8;

/** Lenguas de fuego en corro (aRig.x < 0: sin hueso) y el aliento, tres tiras que nacen en la garganta. */
function flameGeometry() {
  const pos = [], card = [], rig = [], idx = [];
  const strip = (base, side, seed, kind, bone) => {
    const o = pos.length / 3;
    for (let i = 0; i <= STEPS; i++) for (const s of [-1, 1]) {
      pos.push(...base);
      card.push(s * side[0], i / STEPS, seed, kind);
      rig.push(...bone);
      if (i < STEPS && s < 0) { const a = o + i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
  };
  for (let i = 0; i < TONGUES; i++) {
    const a = (i / TONGUES) * TAU + (i % 3) * 0.09, r = [0.235, 0.185, 0.215][i % 3];
    strip([Math.cos(a) * r, 0, Math.sin(a) * r], [[0.070, 0.105, 0.085][i % 3]], (i * 0.618) % 1, 0, [0, 0]);
  }
  for (let i = 0; i < 3; i++) strip([0.30 * S, -0.10 * S, 0], [0.10], 0.13 + i * 0.31, 1, [HEAD, 0.5]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('aCard', new THREE.BufferAttribute(new Float32Array(card), 4));
  g.setAttribute('aRig', new THREE.BufferAttribute(new Float32Array(rig), 2));
  g.setIndex(idx);
  return g;
}

const fx = {
  geometry: flameGeometry,
  vert: `
attribute vec4 aCard; // lado (m), avance 0..1, semilla, 1 = aliento
uniform float uFire;
uniform float uBreath;
varying vec4 vF;
${RIG}
void main() {
  float q = aCard.y, seed = aCard.z, t = uT * (1.0 - uStill);
  vec3 n = vec3(0.0, 1.0, 0.0), w, axis;
  float side = aCard.x;
  if (aCard.w < 0.5) {
    // lengua: sale del hoyo, se abre un poco y ondea
    float h = (0.19 + 0.42 * sq(h21(vec2(seed, 3.0)))) * uFire * (0.86 + 0.28 * vn(vec2(t * 5.0, seed * 17.0)));
    vec3 p = position;
    p.xz *= 1.0 + 0.55 * q * q;
    p.y = -0.05 + q * h;
    p.xz += vec2(sin(t * 9.0 + seed * 31.0 + q * 3.5), cos(t * 8.0 + seed * 23.0 + q * 3.1)) * 0.05 * q;
    w = (modelMatrix * vec4(p, 1.0)).xyz;
    axis = vec3(0.0, 1.0, 0.0);
    side *= mix(0.5, 1.0, uFire);
  } else {
    // aliento: desde la garganta hacia delante, siguiendo la cabeza
    float len = 0.40 * uBreath;
    vec3 a = onBone(position + vec3(q * len, q * len * (seed - 0.44) * 0.32, 0.0), n);
    n = vec3(1.0, 0.0, 0.0);
    onBone(position, n);
    a.z += (seed - 0.44) * 0.20 * q * uBreath;
    w = (modelMatrix * vec4(a, 1.0)).xyz;
    axis = normalize(mat3(modelMatrix) * n);
    side *= (0.35 + 1.0 * q) * smoothstep(0.0, 0.25, uBreath);
  }
  vec3 V = normalize(cameraPosition - w), sd = cross(axis, V);
  sd /= max(length(sd), 0.2);
  float k = length(modelMatrix[0].xyz);
  vF = vec4(sign(aCard.x), q, seed, aCard.w);
  gl_Position = projectionMatrix * viewMatrix * vec4(w + sd * side * k, 1.0);
}`,
  frag: `
uniform float uFire;
uniform float uBreath;
varying vec4 vF;
void main() {
  float q = vF.y, x = vF.x, t = uT * (1.0 - uStill), s = vF.z * 37.0;
  float n = vn(vec2(x * 1.3 + s, q * 2.6 - t * 5.0)) * 0.6 + vn(vec2(x * 3.4 - s, q * 6.5 - t * 9.0)) * 0.4;
  float breath = vF.w;
  // lengua: base ancha, cintura que ondea y punta fina
  x += sin(q * 5.0 - t * 7.0 + s) * 0.30 * q + (n - 0.5) * 0.7 * q;
  float wide = mix(0.86 * pow(max(0.0, 1.0 - q), 0.85) * smoothstep(-0.35, 0.18, q), 0.85 * (1.0 - q * q), breath);
  float body = wide - abs(x) - (n - 0.38) * 0.45 * smoothstep(0.0, 0.8, q);
  float a = smoothstep(0.0, 0.16, body) * smoothstep(0.0, 0.06, q + breath);
  if (a < 0.01) discard;
  float heat = clamp(body * 1.15 + (0.55 - q) * 0.62 + (n - 0.5) * 0.35, 0.0, 1.0);
  vec3 c = mix(sc(0.66, 0.05, 0.02), sc(0.96, 0.25, 0.04), smoothstep(0.0, 0.30, heat));
  c = mix(c, sc(1.0, 0.55, 0.09), smoothstep(0.30, 0.62, heat));
  c = mix(c, sc(1.0, 0.86, 0.36), smoothstep(0.62, 1.0, heat));
  float on = mix(smoothstep(0.0, 0.12, uFire), smoothstep(0.02, 0.2, uBreath) * (1.0 - 0.45 * q), breath);
  gl_FragColor = compose(c, a * on * mix(0.88, 0.70, smoothstep(0.5, 1.0, q)), c * a * on * 0.10);
}`,
};

// ---------------------------------------------------------------- movimiento
const ease = (x) => 1 - (1 - x) ** 3;
const back = (x) => { const k = x - 1; return 1 + 2.2 * k * k * k + 1.2 * k * k; };

export const DRAGON_PROP = {
  life: LIFE,
  face: 0.95,
  solid,
  fx,
  uniforms: () => ({ uBone: { value: Array.from({ length: BONES + 1 }, () => new THREE.Vector3()) }, uJaw: { value: 0 }, uFire: { value: 0 }, uBreath: { value: 0 } }),
  pose(u, t, life, still) {
    const out = still ? 1 : back(Math.min(1, Math.max(0, (t - 0.05) / 0.42))) * (1 - smooth(life - 0.42, life - 0.04, t) * 1.0);
    const roar = still ? 0.8 : smooth(0.30, 0.48, t) * (1 - smooth(1.18, 1.42, t));
    const sway = still ? 0 : Math.sin(t * 4.2) * 0.07;
    const lunge = still ? 0.5 : smooth(0.36, 0.56, t) * (1 - smooth(0.95, 1.35, t));
    const top = lerp(-0.42, HEIGHT, out); // hasta dónde llega el cráneo por la curva
    const B = u.uBone.value;
    // del fondo a la cabeza: se integra la curva hueso a hueso
    let x = 0, y = 0, at = 0;
    for (let i = BONES - 1; i >= 0; i--) {
      const goal = top - (i / (BONES - 1)) * NECK_LEN;
      if (goal <= 0) { B[i].set(0, goal, 0); continue; }
      const d = (goal - at) / 4;
      for (let k = 0; k < 4; k++) {
        const a = this.bend(at + d * (k + 0.5), sway, lunge);
        x += Math.sin(a) * d; y += Math.cos(a) * d;
      }
      at = goal;
      B[i].set(x, y, this.bend(goal, sway, lunge));
    }
    const shake = still ? 0 : roar * Math.sin(t * 46) * 0.018;
    // la cabeza mira al frente y echa el hocico arriba al rugir
    B[HEAD].copy(B[0]);
    B[HEAD].z = lerp(-0.75, 0.02 - 0.20 * roar + 0.10 * lunge, smooth(0.35, 1, out)) + shake;
    u.uJaw.value = 0.10 + 0.62 * roar + shake * 1.5;
    u.uFire.value = still ? 0.9 : ease(Math.min(1, t / 0.16)) * (1 - smooth(life - 0.32, life, t)) * (1 + 0.25 * Math.exp(-t * 6));
    u.uBreath.value = still ? 0 : smooth(0.42, 0.62, t) * (1 - smooth(1.0, 1.28, t));
  },
  /** Inclinación del cuello a `s` metros sobre el hoyo: primero hacia atrás y arriba hacia delante, como una S. */
  bend(s, sway, lunge) {
    const q = Math.max(0, s) / HEIGHT;
    return -0.62 * Math.sin(Math.min(1, q / 0.62) * Math.PI) + (1.15 + 0.2 * lunge) * smooth(0.5, 1.05, q) + sway * q;
  },
};
