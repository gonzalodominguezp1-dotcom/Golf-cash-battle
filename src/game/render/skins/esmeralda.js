import { CUP_R } from '../../physics.js';
import { MeshKit, add, cross, unit } from './meshKit.js';
import { cards, holeSolid, smooth, stampLook } from './jewelKit.js';

// Esmeralda Real (emerald). Rastro: racimos de cristales que brotan a los lados sobre tierra oscura con lajas verdes. Choque:
// racimo que sale del muro. Hoyo: anillo de cristales con luz y humo verde desde dentro.
// Cada cristal lleva su contorno oscuro (una copia algo mayor vista por dentro): se recorta sobre el césped, también verde.

const TAU = Math.PI * 2;
/** Azar fijo para modelar: siempre la misma malla. */
export const dice = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

// `aLook`: x a lo ancho de la cara, y a lo largo (0 pie, 1 punta), z azar de la cara, w: 0 cara, 1 punta, 2 contorno, 3 canto rodado
const FACE = 0, TIP = 1, INK = 2, STONE = 3;

/** Prisma acabado en punta, de `base` hacia `dir`. `ink`: grosor del contorno (0, sin él). `rig`, `color`: datos para el shader. */
function gemCrystal(kit, base, dir, len, r, { sides = 6, ink = 0, rnd, rig = [0, 0], color = [1, 1, 1], turn = rnd() * TAU } = {}) {
  const u = unit(dir), s = unit(cross(u, Math.abs(u[1]) > 0.8 ? [1, 0, 0] : [0, 1, 0])), w = cross(u, s), tipLen = Math.min(len * 0.42, r * (1.5 + 0.5 * rnd()));
  const off = [(rnd() - 0.5) * 0.7, (rnd() - 0.5) * 0.7], cut = Array.from({ length: sides }, () => (rnd() - 0.5) * 0.35 * tipLen);
  const make = (grow, mat, flip) => {
    const at = (j, k, h) => { const a = turn + (j / sides) * TAU, q = r * k + grow; return add(add(add(base, u, h), s, Math.cos(a) * q), w, Math.sin(a) * q); };
    const low = Array.from({ length: sides }, (_, j) => at(j, 0.74, -0.012)), top = Array.from({ length: sides }, (_, j) => at(j, 1, len - tipLen + cut[j] + grow * 0.5));
    const tip = add(add(add(base, u, len + grow * 1.6), s, off[0] * r), w, off[1] * r), mid = add(base, u, len * 0.5);
    for (let j = 0; j < sides; j++) {
      const n = (j + 1) % sides, q = rnd(), out = [(low[j][0] + top[n][0]) / 2, (low[j][1] + top[n][1]) / 2, (low[j][2] + top[n][2]) / 2];
      const inside = flip ? add(out, [out[0] - mid[0], out[1] - mid[1], out[2] - mid[2]], 2) : mid; // el contorno mira hacia dentro
      const st = (x, y, m) => ({ color, rig, look: [x, y, q, mat === INK ? INK : m] }), H = 1 - tipLen / len;
      const A = st(0, 0, FACE), B = st(1, 0, FACE), C = st(0, H, FACE), D = st(1, H, FACE);
      kit.facet(low[j], low[n], top[j], inside, (i) => [A, B, C][i]);
      kit.facet(low[n], top[n], top[j], inside, (i) => [B, D, C][i]);
      const E = st(0, 0, TIP), F = st(1, 0, TIP), G = st(0.5, 1, TIP);
      const roof = [0, 1, 2].map((q2) => (top[j][q2] + top[n][q2] + tip[q2]) / 3);
      kit.facet(top[j], top[n], tip, flip ? add(roof, [roof[0] - mid[0], roof[1] - mid[1], roof[2] - mid[2]], 2) : mid, (i) => [E, F, G][i]);
    }
  };
  make(0, FACE, false);
  if (ink) make(ink, INK, true);
}

/** Canto tallado: poliedro achatado con su contorno. */
function gemStone(kit, c, r, { ink = 0, rnd, rig = [0, 0], color = [1, 1, 1], cols = 6 } = {}) {
  const turn = rnd() * TAU, rows = [[0.55, -0.55], [1, 0.05], [0.62, 0.72]].map(([k, h]) => Array.from({ length: cols }, () => [k * (0.9 + 0.2 * rnd()), h + (rnd() - 0.5) * 0.16]));
  for (const flip of ink ? [false, true] : [false]) {
    const R = flip ? r + ink : r, P = rows.map((row, i) => row.map(([k, h], j) => { const a = turn + ((j + i * 0.5) / cols) * TAU; return [c[0] + Math.cos(a) * R * k, c[1] + R * h, c[2] + Math.sin(a) * R * k]; }));
    const cap = [c[0], c[1] + R * 0.86, c[2]];
    const tri = (a, b, d) => {
      const m = [(a[0] + b[0] + d[0]) / 3, (a[1] + b[1] + d[1]) / 3, (a[2] + b[2] + d[2]) / 3], q = rnd();
      kit.facet(a, b, d, flip ? add(m, [m[0] - c[0], m[1] - c[1], m[2] - c[2]], 2) : c, (i) => ({ color, rig, look: [i === 1 ? 1 : i === 2 ? 0.5 : 0, i === 2 ? 1 : 0, q, flip ? INK : STONE] }));
    };
    for (let j = 0; j < cols; j++) {
      const n = (j + 1) % cols;
      for (let i = 0; i < 2; i++) { tri(P[i][j], P[i][n], P[i + 1][j]); tri(P[i][n], P[i + 1][n], P[i + 1][j]); }
      tri(P[2][j], P[2][n], cap);
    }
  }
}

/** Luz del cristal: caras planas de verde hondo a menta, corazón encendido, aristas claras y brillo de cielo. */
const EMERALD_GLSL = `
vec3 emeraldLit(vec4 l, vec3 N, vec3 V, float heat) {
  if (l.w > 1.5 && l.w < 2.5) return sc(0.015, 0.17, 0.11);
  float d = dot(N, normalize(SUN)) * 0.5 + 0.5, f = d * 0.72 + l.z * 0.30;
  vec3 c = mix(sc(0.03, 0.33, 0.21), sc(0.12, 0.64, 0.39), smoothstep(0.24, 0.66, f));
  c = mix(c, sc(0.50, 0.95, 0.70), smoothstep(0.66, 1.08, f));
  float tip = 1.0 - step(0.5, abs(l.w - 1.0));
  c = mix(c, sc(0.66, 1.0, 0.82), tip * 0.38 * smoothstep(0.35, 0.8, f));
  // corazón: la luz se queda dentro, abajo
  float core = exp(-sq((l.x - 0.5) / 0.30)) * exp(-sq((l.y - 0.34) / 0.30)) * step(l.w, 0.5);
  c = mix(c, sc(0.24, 0.96, 0.44), core * (0.42 + 0.5 * heat));
  // veta interior y aristas pulidas
  float w = clamp(fwidth(l.x) * 1.3, 0.05, 0.30);
  c += sc(0.55, 1.0, 0.75) * exp(-sq((l.x - 0.28 - 0.2 * l.z) / 0.05)) * 0.20 * step(l.w, 0.5) * smoothstep(0.1, 0.6, l.y);
  float edge = l.w < 2.5 ? fall(w * 0.4, w, min(l.x, 1.0 - l.x)) : fall(w * 0.4, w, min(l.y, min(l.x, 1.0 - l.x)));
  c = mix(c, sc(0.74, 1.0, 0.86), edge * (0.25 + 0.45 * smoothstep(0.25, 0.8, d)));
  vec3 R = reflect(-V, N);
  c += sc(0.85, 1.0, 0.93) * (smoothstep(0.86, 0.97, dot(R, normalize(SUN))) * 0.75 + 0.10 * smoothstep(0.2, 0.9, R.y));
  return c;
}
float cell(vec2 p, out float id) { // distancia al borde de una celda y su número
  vec2 g = floor(p), f = fract(p), mr = vec2(0.0), mg = vec2(0.0); float d = 8.0, e = 8.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 o = vec2(float(i), float(j)), r = o + 0.15 + 0.7 * vec2(h21(g + o), h21(g + o + 41.0)) - f; float q = dot(r, r); if (q < d) { d = q; mr = r; mg = g + o; } }
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 o = vec2(float(i), float(j)), r = o + 0.15 + 0.7 * vec2(h21(g + o), h21(g + o + 41.0)) - f, q = r - mr; if (dot(q, q) > 1e-4) e = min(e, dot(0.5 * (mr + r), normalize(q))); }
  id = h21(mg + 7.0);
  return e;
}
vec3 soil(vec2 p) {
  float n = vn(p * 9.0) * 0.6 + vn(p * 31.0) * 0.4;
  return mix(sc(0.17, 0.11, 0.07), sc(0.47, 0.33, 0.22), n);
}
`;

// ---------------------------------------------------------------- rastro
const OFFSET = 0.172, INK_W = 0.0046;

/** Racimo: cristales [x, z, inclinación hacia fuera (x) y a lo largo (z), largo, radio]. El primero manda. */
function cluster(list, seed, rich) {
  const kit = new MeshKit(), rnd = dice(seed);
  for (const [i, [x, z, lx, lz, len, r]] of (rich ? list : list.slice(0, 2)).entries()) gemCrystal(kit, [x, 0, z], [lx, 1, lz], len, r, { sides: i < 2 ? 6 : 5, ink: rich || i < 1 ? INK_W * (i < 2 ? 1 : 0.7) : 0, rnd });
  return kit;
}

export const EMERALD_TRAIL = {
  offset: OFFSET,
  radius: 0.114,
  sway: 0.25,
  variants: (rich) => {
    const list = [
      cluster([[0.000, 0.000, 0.30, -0.30, 0.122, 0.0360], [0.018, 0.064, 0.42, 0.45, 0.090, 0.0250], [-0.036, -0.056, -0.45, -0.60, 0.064, 0.0185], [-0.046, 0.026, -0.70, 0.20, 0.050, 0.0165], [0.044, -0.052, 0.60, -0.60, 0.052, 0.0165]], 11, rich),
      cluster([[0.000, -0.010, 0.12, 0.36, 0.115, 0.0385], [0.016, -0.074, 0.30, -0.50, 0.086, 0.0240], [-0.040, 0.050, -0.55, 0.60, 0.068, 0.0195], [0.050, 0.044, 0.55, 0.60, 0.050, 0.0165]], 29, rich),
      cluster([[-0.008, 0.034, 0.05, 0.40, 0.110, 0.0325], [0.012, -0.038, 0.38, -0.28, 0.116, 0.0320], [-0.046, -0.044, -0.60, -0.45, 0.060, 0.0185], [0.054, 0.056, 0.50, 0.70, 0.046, 0.0160], [-0.042, 0.080, -0.50, 0.60, 0.044, 0.0145]], 47, rich),
    ];
    // cantos tallados con alguna esquirla
    const kit = new MeshKit(), rnd = dice(83);
    gemStone(kit, [0.000, 0.030, 0], 0.064, { ink: INK_W, rnd });
    if (rich) { gemStone(kit, [-0.050, 0.012, 0.074], 0.026, { ink: INK_W * 0.7, rnd, cols: 5 }); gemStone(kit, [0.050, 0.010, -0.074], 0.021, { ink: INK_W * 0.7, rnd, cols: 5 }); }
    return [list[0], list[1], list[2], list[1], kit];
  },
  head: EMERALD_GLSL,
  lit: `
    float hot = exp(-distance(vP.xz, uBall) * 2.2) * (1.0 - uStill); // recién brotados, encendidos
    col = emeraldLit(vL, N, V, hot);
    if (vL.w < 1.5 || vL.w > 2.5) glow = sc(0.16, 0.95, 0.45) * hot * 0.22;`,
  strip: `
  float rag = (vn(vec2(v * 6.0, m * 4.0 + sign(m) * 5.0)) - 0.5) * 0.085 + (vn(vec2(v * 23.0, sign(m) * 9.0)) - 0.5) * 0.045;
  float hw = 0.222 + rag, s = hw - abs(m);
  vec2 g = vec2(m, v);
  col = soil(g) * (1.0 + 1.1 * (vn(g * 21.0) - vn(g * 21.0 + vec2(0.35, 0.30)))); // terrones con luz de lado
  // surco hundido: borde de tierra levantada, más claro del lado del sol
  float lip = exp(-sq((s - 0.022) / 0.018));
  col = mix(col, sc(0.60, 0.44, 0.30), lip * 0.55) * mix(0.62, 1.0, smoothstep(0.0, 0.10, s));
  #ifdef RICH
    float id, e = cell(vec2(m * 15.0 + 3.0, v * 12.0) + 0.45 * vec2(vn(g * 14.0), vn(g.yx * 14.0)), id), e2, id2;
    // lajas verdes en el centro
    float slab = step(0.50, id) * fall(0.085, 0.100, abs(m) + (id - 0.5) * 0.06), face = smoothstep(0.05, 0.10, e) * slab;
    vec3 stone = mix(sc(0.07, 0.25, 0.17), sc(0.26, 0.52, 0.37), id * 0.7 - 0.25 + 0.7 * vn(g * 30.0));
    stone += sc(0.6, 1.0, 0.8) * exp(-sq((e - 0.13) / 0.035)) * 0.12;
    col = mix(col, sc(0.05, 0.10, 0.06), slab * 0.55 * fall(0.0, 0.08, e));
    col = mix(col, stone, face);
    // piedrecitas de tierra y de esmeralda
    e2 = cell(vec2(m * 26.0, v * 26.0 + 9.0), id2);
    float peb = step(0.80, id2) * smoothstep(0.10, 0.20, e2) * (1.0 - slab);
    col = mix(col, id2 > 0.93 ? sc(0.22, 0.86, 0.50) : sc(0.62, 0.48, 0.36), peb * 0.85);
  #endif
  col = mix(col, sc(0.12, 0.33, 0.20), 0.34 * fall(0.02, 0.17, abs(m) + 0.10 * (vn(g * 11.0) - 0.5))); // musgo
  // brota con luz verde y se apaga
  float fresh = exp(-max(uHead - v, 0.0) * 1.7) * (1.0 - uStill);
  glow = sc(0.16, 0.95, 0.45) * fresh * 0.12 * fall(0.03, 0.20, abs(m));
  // el césped se recupera desde los bordes, a manchas
  float back = smoothstep(0.62, 1.0, k), grain = vn(vec2(v * 9.0, m * 9.0)) * 0.6 + vn(vec2(v * 27.0, m * 27.0)) * 0.4;
  a = smoothstep(0.0, rim, s - back * 0.10) * smoothstep(0.0, 0.10, grain * 0.82 + 0.12 - back * 1.05) * fall(0.94, 1.0, k);`,
};

// ---------------------------------------------------------------- choque
const STAMP_LIFE = 1.45;
/** Abanico del muro: [ángulo, separación de la cara, largo, radio, retraso 0..1]. El ángulo 90° es hacia arriba. */
const FAN = [
  [86, 0.42, 0.262, 0.054, 0.0], [48, 0.60, 0.185, 0.036, 0.25], [20, 0.50, 0.275, 0.052, 0.1], [-10, 0.62, 0.225, 0.038, 0.35], [126, 0.52, 0.225, 0.043, 0.15],
  [160, 0.58, 0.205, 0.036, 0.3], [67, 1.00, 0.135, 0.027, 0.5], [106, 0.90, 0.150, 0.029, 0.55], [34, 1.15, 0.120, 0.025, 0.6], [143, 1.10, 0.125, 0.025, 0.7], [4, 1.20, 0.125, 0.024, 0.65],
  [-34, 0.80, 0.165, 0.029, 0.75], [190, 0.75, 0.150, 0.028, 0.8], [216, 0.85, 0.120, 0.022, 0.85],
];

function wallCluster() {
  const kit = new MeshKit(), rnd = dice(301);
  for (const [deg, out, len, r, late] of FAN) {
    const a = (deg / 180) * Math.PI, d = unit([Math.cos(a), Math.sin(a), out]);
    gemCrystal(kit, [Math.cos(a) * 0.058, Math.sin(a) * 0.052, -0.006], d, len, r, { ink: 0.0052, rnd, rig: [0, late], color: [a / TAU, d[0] * len + Math.sign(d[0]) * 0.07, 0] });
  }
  // esquirlas que saltan: modeladas en el origen, las mueve el shader
  for (let i = 0; i < 12; i++) gemStone(kit, [0, 0, 0], 0.012 + 0.010 * rnd(), { ink: 0.0032, rnd, rig: [1 + i, rnd()], cols: 4 });
  return kit.build();
}

/** Marca con cristales: la pared se agrieta en verde y el racimo sale de golpe. */
const LOOK = stampLook({
  life: STAMP_LIFE,
  pieces: wallCluster,
  move: `
void piece(inout vec3 p, inout vec3 n) {
  float t = aInfo.y * LIFE, on = 1.0 - uStill, flatK = 1.0 - aSize.w, end = smoothstep(0.76, 1.0, aInfo.y);
  if (aRig.x < 0.5) {
    float x = clamp((t - 0.07 * aRig.y) / 0.15, 0.0, 1.0) - 1.0, g = mix(1.0 + 2.6 * x * x * x + 1.6 * x * x, 1.0, uStill);
    float a = color.r * 6.28318;
    if (flatK > 0.5) {
      // en el suelo se abre en corona y más de pie
      mat3 M = rotZ((a - 1.5708) * 1.65 + 1.5708) * rotY(-0.45) * rotZ(-a);
      p = M * p; n = M * n;
      p.z -= 0.02;
    } else {
      p *= min(1.0, (aFit.y + 0.05) / 0.28); // muro bajo: cristales más cortos
      p *= clamp((color.g < 0.0 ? aFit.z : aFit.w) / max(abs(color.g), 0.01), 0.25, 1.0); // y los que miran a la punta del muro
    }
    p *= max(0.001, g) * (0.80 + 0.20 * clamp((aSize.x - 0.7) / 0.3, 0.0, 1.0));
    p *= 1.0 - end * 0.999; // vuelven a meterse en el muro
    p.z -= end * 0.02;
  } else {
    float h = h21(vec2(aRig.x, 3.0)), h2 = h21(vec2(aRig.x, 8.0)), a = 6.28318 * (aRig.x * 0.618 + 0.1 * h), q = t * on + 0.16 * uStill;
    mat3 M = rotX(q * (4.0 + 9.0 * h)) * rotY(q * (3.0 + 8.0 * h2) + h * 6.0);
    vec3 o = vec3(cos(a), abs(sin(a)) * 0.9 + 0.15, 0.55 + 0.7 * h) * (0.07 + (0.55 + 0.8 * h2) * q * exp(-q * 0.9));
    vec3 down = flatK > 0.5 ? vec3(0.0, 0.0, -1.0) : vec3(0.0, -1.0, 0.0);
    if (flatK > 0.5) o = vec3(cos(a), sin(a), 1.0 + h) * (0.07 + (0.55 + 0.7 * h2) * q * exp(-q * 0.9));
    p = M * p * fall(0.45, 0.75, aInfo.y) * smoothstep(0.0, 0.04, t + uStill) + o + down * 1.35 * q * q;
    n = M * n;
  }
}`,
  mark: `${EMERALD_GLSL}
vec4 mark(vec2 p, float t, float k, float seed) {
  float on = 1.0 - uStill, r = length(p), a = atan(p.y, p.x), end = fall(0.74, 1.0, k) * smoothstep(0.0, 0.05, edgeOf());
  float open = mix(smoothstep(0.0, 0.12, t), 1.0, uStill), heat = mix(exp(-t * 2.2), 0.3, uStill);
  // boca rota de la que salen los cristales
  float lim = (0.30 + 0.16 * vn(vec2(a * 2.2 + seed, seed)) + 0.07 * vn(vec2(a * 7.0, seed + 4.0))) * open, pit = fall(lim - 0.03, lim, r);
  // grietas quebradas
  float n = 9.0, x = a / 6.2832 * n + seed, id = floor(x), h = h21(vec2(mod(id, n), floor(seed))), L = (0.45 + 0.50 * h) * open;
  float bend = (vn(vec2(r * 9.0, id * 3.0)) - 0.5) * 0.55, dc = abs(fract(x) - 0.5 + bend) / n * 6.2832 * r, w = 0.030 * (1.0 - r / max(L, 0.01));
  float crack = smoothstep(0.0, 0.010, w - dc) * step(r, L), soft = exp(-max(dc - w, 0.0) * 26.0) * fall(L * 0.6, L, r) * step(0.05, L);
  float dust = fall(0.10, 0.75, r + 0.35 * (vn(p * 6.0 + seed) - 0.5)) * open;
  vec3 base = mix(sc(0.10, 0.25, 0.17), sc(0.02, 0.12, 0.08), max(pit, crack));
  float cover = max(max(pit, crack) * 0.96, max(dust * 0.30, soft * 0.55));
  vec3 g = sc(0.20, 1.0, 0.50);
  float ring = exp(-sq((r - lim) / 0.05)), burst = exp(-r * r * 9.0) * exp(-t * 7.0) * on * (1.0 - 0.8 * vI.w);
  vec3 glow = g * (soft * 0.12 + crack * 0.60 + ring * 0.22) * (0.25 + heat) + g * pit * 0.10 + mix(vec3(1.0), g, 0.55) * burst * 0.8;
  return compose(base, max(cover, burst * 0.6) * end, glow * end);
}`,
  lit: `
  col = emeraldLit(vL, N, V, exp(-t * 3.0) * (1.0 - uStill));
  if (vL.w < 1.5 || vL.w > 2.5) glow = sc(0.20, 1.0, 0.50) * exp(-t * 6.0) * (1.0 - uStill) * (0.28 - 0.2 * vI.w);`,
});
/** El rastro escribe profundidad bajo la marca: la marca se adelanta un poco más que las otras. */
export const overTrail = (look) => ({ ...look, vert: (base) => look.vert(base).replace('gl_Position.w * 3e-5', 'gl_Position.w * 1.2e-4') });
export const EMERALD_STAMP = overTrail(LOOK);

// ---------------------------------------------------------------- hoyo
const LIFE = 1.78;
/** Anillo: [ángulo (0 = hacia la cámara), distancia, largo, radio, inclinación, tipo]. Los altos, detrás; delante, bajos. */
const CROWN = [
  [152, 0.355, 0.285, 0.052, 0.30, 0], [208, 0.350, 0.300, 0.055, 0.34, 0], [178, 0.345, 0.150, 0.030, 0.18, 0], [126, 0.345, 0.125, 0.026, 0.30, 0], [232, 0.350, 0.135, 0.027, 0.30, 0],
  [105, 0.375, 0.215, 0.047, 0.55, 0], [255, 0.375, 0.205, 0.046, 0.55, 0], [78, 0.385, 0.200, 0.054, 0.75, 0], [282, 0.380, 0.195, 0.052, 0.72, 0],
  [48, 0.380, 0.125, 0.046, 0.55, 0], [314, 0.385, 0.150, 0.056, 0.70, 0], [14, 0.375, 0, 0.066, 0, 1], [346, 0.395, 0, 0.028, 0, 1], [62, 0.470, 0, 0.034, 0, 1], [300, 0.490, 0, 0.026, 0, 1], [140, 0.440, 0, 0.026, 0, 1], [222, 0.445, 0, 0.030, 0, 1],
];

function crownRing() {
  const kit = new MeshKit(), rnd = dice(907);
  CROWN.forEach(([deg, R, len, r, lean, kind], i) => {
    const a = (deg / 180) * Math.PI, o = [Math.cos(a), 0, Math.sin(a)], b = [o[0] * R, 0, o[2] * R], rig = [((i * 0.618) % 1), 0];
    if (kind) gemStone(kit, [b[0], r * 0.42, b[2]], r, { ink: 0.0058, rnd, rig });
    else {
      gemCrystal(kit, b, [o[0] * lean + (rnd() - 0.5) * 0.12, 1, o[2] * lean + (rnd() - 0.5) * 0.12], len, r, { ink: 0.0062, rnd, rig });
      if (len > 0.18) { const s = i % 2 ? 1 : -1, c = [b[0] - o[2] * 0.062 * s, 0, b[2] + o[0] * 0.062 * s]; gemCrystal(kit, c, [o[0] * 0.5 - o[2] * 0.5 * s, 1, o[2] * 0.5 + o[0] * 0.5 * s], len * 0.42, r * 0.50, { sides: 5, ink: 0.005, rnd, rig: [(rig[0] + 0.3) % 1, 0] }); }
    }
  });
  return kit.build();
}

const POOL_Y = -0.075;
export const EMERALD_PROP = {
  life: LIFE,
  solid: holeSolid({
    geometry: crownRing,
    uniforms: 'uniform float uGrow;\nuniform float uDown;\nuniform float uLight;',
    move: `
void piece(inout vec3 p, inout vec3 n) {
  // cada cristal sube a su tiempo y se pasa un poco
  float x = clamp((uGrow - aRig.x * 0.45) / 0.55, 0.0, 1.0) - 1.0, g = 1.0 + 2.4 * x * x * x + 1.4 * x * x;
  p.y = p.y * max(g, 1.0) - (1.0 - min(g, 1.0)) * 0.36 - uDown * 0.40;
}`,
    lit: `
  if (!gl_FrontFacing) discard;
  if (vY < -0.02) discard;
  col = emeraldLit(vL, normalize(vN), V, 0.3 + 0.7 * uLight);
  // la luz del hoyo les da por dentro
  if (vL.w < 1.5 || vL.w > 2.5) col += sc(0.20, 1.0, 0.45) * uLight * 0.40 * fall(0.02, 0.26, vY) * clamp(0.35 - dot(normalize(vN).xz, normalize(vW.xz - modelXZ())), 0.0, 1.0);`,
  }),
  fx: {
    geometry: () => cards([
      { at: [0, 0.007, 0], kind: 0, size: [0.66, 0.66] },
      { at: [0, POOL_Y, 0], kind: 1, size: [CUP_R, CUP_R] },
      { at: [0, 0, 0], kind: 2, seed: 0.13, size: [0.24, 0.86] }, { at: [0.06, 0, 0.11], kind: 2, seed: 0.55, size: [0.14, 0.50] }, { at: [-0.08, 0, -0.12], kind: 2, seed: 0.87, size: [0.15, 0.62] },
      { at: [-0.13, 0, 0], kind: 3, size: [0.17, 0.26] }, { at: [0.02, 0, 0], kind: 3, seed: 0.4, size: [0.24, 0.24] }, { at: [0.14, 0, 0], kind: 3, seed: 0.8, size: [0.16, 0.17] },
      ...Array.from({ length: 16 }, (_, i) => { const a = i * 2.39996, r = 0.06 + 0.20 * ((i * 0.5698) % 1); return { at: [Math.cos(a) * r, 0, Math.sin(a) * r], kind: 4, seed: (i + 0.5) / 16, size: [0.010, 0.017] }; }),
    ]),
    vert: `
attribute vec4 aCard;
attribute vec2 aSize;
uniform float uLight;
varying vec4 vK;
varying vec2 vQ;
void main() {
  vK = aCard; vQ = aCard.xy;
  float K = length(modelMatrix[0].xyz);
  if (aCard.z < 1.5) { // planos en el suelo
    vQ = aCard.xy * aSize;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position.x + vQ.x, position.y, position.z + vQ.y, 1.0);
    if (aCard.z < 0.5) gl_Position.z -= gl_Position.w * 2e-4; // sobre el rastro que llega al hoyo
    return;
  }
  vec3 c = position;
  if (aCard.z > 3.5) {
    // esquirlas de luz que suben flotando
    float h = h21(vec2(aCard.w, 3.0)), t = mix(uT, 0.6, uStill), life = 0.9 + 0.6 * h, age = clamp((t - 0.12 - 0.55 * aCard.w) / life, 0.0, 1.0);
    c += vec3(sin(age * 5.0 + h * 9.0) * 0.05 + position.x * age * 0.9, (0.50 + 0.38 * h) * age * (1.5 - 0.5 * age), cos(age * 4.0 + h * 7.0) * 0.05 + position.z * age * 0.9);
    vec4 mv = modelViewMatrix * vec4(c, 1.0);
    float s = sin(3.14159 * age) * uLight, r = h * 6.0 + age * 3.0;
    vec2 q = aCard.xy * aSize * s * (0.7 + 0.7 * h);
    mv.xy += vec2(q.x * cos(r) - q.y * sin(r), q.x * sin(r) + q.y * cos(r)) * K;
    gl_Position = projectionMatrix * mv;
    return;
  }
  // humo y resplandor: de pie, siempre de cara
  vec3 side = normalize(vec3(modelViewMatrix[0][0], modelViewMatrix[1][0], modelViewMatrix[2][0]));
  c += side * aCard.x * aSize.x + vec3(0.0, (aCard.y * 0.5 + 0.5) * aSize.y - 0.03, 0.0);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(c, 1.0);
}`,
    frag: `
uniform float uGrow;
uniform float uLight;
uniform float uDown;
varying vec4 vK;
varying vec2 vQ;
${EMERALD_GLSL}
void main() {
  float t = uT * (1.0 - uStill), kind = vK.z;
  vec3 g = sc(0.20, 1.0, 0.45);
  if (kind < 0.5) {
    // tierra abierta, con dedos que se alargan por el césped
    float r = length(vQ), a = atan(vQ.y, vQ.x), f = pow(vn(vec2(a * 3.1 + 20.0, 2.0)), 2.0) * 0.17 + vn(vec2(a * 9.0 + 60.0, 7.0)) * 0.05;
    f = mix(f, 0.08, smoothstep(2.6, 3.14, abs(a))); // sin costura
    float lim = mix(0.25, 0.43 + f, clamp(uGrow * 1.6, 0.0, 1.0) * (1.0 - uDown)), s = lim - r;
    if (r < ${CUP_R.toFixed(3)} - 0.004) discard;
    vec3 c = soil(vQ + 5.0);
    c = mix(c, sc(0.60, 0.44, 0.30), exp(-sq((s - 0.02) / 0.016)) * 0.5) * mix(0.55, 1.0, smoothstep(0.24, 0.34, r));
    float al = smoothstep(0.0, 0.020, s) * fall(0.8, 1.0, uDown) * 0.96;
    gl_FragColor = compose(c, al, g * uLight * exp(-(r - 0.24) * 22.0) * 0.30 * al);
  } else if (kind < 1.5) {
    // pozo de luz
    float r = length(vQ) / ${CUP_R.toFixed(3)};
    if (r > 1.0) discard;
    float n = vn(vQ * 9.0 + vec2(t * 0.9, -t * 1.3)) * 0.6 + vn(vQ * 19.0 - t * 1.1) * 0.4;
    vec3 c = mix(sc(0.80, 1.0, 0.66), sc(0.12, 0.60, 0.30), smoothstep(0.15, 1.0, r + (n - 0.5) * 0.6));
    gl_FragColor = compose(c, uLight, sc(0.35, 1.0, 0.35) * uLight * (0.16 * (1.0 - r) + 0.12 * n));
  } else if (kind < 2.5) {
    // humo: una cinta que serpentea, ancha abajo y deshilachada arriba
    float y = vK.y * 0.5 + 0.5, s = vK.w * 40.0, b = 0.0, lit = 0.0;
    for (int i = 0; i < 3; i++) {
      float f = float(i), q = y * (4.6 + f) - t * (1.9 + 0.3 * f) + s + f * 2.1;
      float x = vK.x - (0.34 * sin(q) + 0.13 * sin(q * 2.3 + f)) * smoothstep(0.02, 0.55, y) - (f - 1.0) * 0.16 * (1.0 - y);
      // cada hebra tiene un canto nítido y el otro difuso
      float w = 0.05 + 0.20 * y, side = 1.0 + 0.6 * cos(q * 0.7) * sign(x), h = exp(-sq(x / (w * side)));
      h *= 0.35 + 0.65 * vn(vec2(y * 7.0 - t * 2.4, f * 5.0 + s));
      b = max(b, h); lit += h * h * 0.5;
    }
    b *= smoothstep(0.0, 0.16, y) * pow(1.0 - y, 0.9) * smoothstep(y - 0.15, y + 0.25, uLight * 1.25) * uLight * fall(0.72, 1.0, abs(vK.x));
    gl_FragColor = compose(mix(sc(0.88, 1.0, 0.82), sc(0.50, 0.96, 0.58), y), min(1.0, b * 1.05), g * lit * b * 0.16);
  } else if (kind < 3.5) {
    // llamaradas de luz que rebosan del borde
    float y = vK.y * 0.5 + 0.5, x = vK.x, n = vn(vec2(x * 5.0 + 9.0 + vK.w * 30.0, y * 1.5 - t * 1.6)) * 0.55 + vn(vec2(x * 12.0, y * 2.6 - t * 2.4)) * 0.45;
    float tongue = smoothstep(0.02, 0.45, n * 1.35 - y * 1.05) * fall(0.55, 0.95, abs(x) + y * 0.12) * smoothstep(0.02, 0.38, y) * uLight;
    gl_FragColor = compose(mix(sc(0.82, 1.0, 0.86), sc(0.22, 0.92, 0.46), smoothstep(0.0, 0.7, y)), tongue * 0.55, g * tongue * 0.12);
  } else {
    float d = abs(vK.x) + abs(vK.y);
    if (d > 1.0) discard;
    gl_FragColor = compose(mix(sc(0.85, 1.0, 0.92), sc(0.10, 0.75, 0.42), step(0.0, vK.x) * 0.7 + 0.3 * d), 0.95, g * 0.18);
  }
}`,
  },
  uniforms: () => ({ uGrow: { value: 0 }, uDown: { value: 0 }, uLight: { value: 0 } }),
  pose(u, t, life, still) {
    u.uGrow.value = still ? 1 : Math.min(1, Math.max(0, (t - 0.04) / 0.50));
    u.uDown.value = still ? 0 : smooth(life - 0.36, life - 0.03, t);
    u.uLight.value = still ? 0.85 : smooth(0.05, 0.40, t) * (1 - smooth(life - 0.42, life - 0.08, t));
  },
};
// centro del hoyo en el mundo, para saber qué cara mira a la luz; y la luz del cristal
EMERALD_PROP.solid.frag = EMERALD_PROP.solid.frag.replace('void main() {', `uniform mat4 modelMatrix;\nvec2 modelXZ() { return modelMatrix[3].xz; }\n${EMERALD_GLSL}\nvoid main() {`);
