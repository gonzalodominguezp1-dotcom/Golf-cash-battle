import { CUP_R } from '../../physics.js';
import { MeshKit, add, cross, unit } from './meshKit.js';
import { cards, holeSolid, smooth, stampLook } from './jewelKit.js';
import { dice, overTrail } from './esmeralda.js';

// Cima Mensual (rank_mensual). Rastro: dos filas de picos nevados con una veta violeta entre ellos. Choque: nieve y rocas
// que saltan con rayos violeta. Hoyo: anillo de cumbres nevadas con rayos violeta desde el hoyo.

const TAU = Math.PI * 2;
// `aLook.w`: 0 montaña (color = posición en la montaña, -1..1), 1 nieve, 2 roca suelta con nieve encima, 3 rayo de luz
const PEAK = 0, SNOW = 1, ROCK = 2, RAY = 3;

/** Montaña con aristas y barrancos: `rx`, `rz` semiejes del pie, `h` alto. */
function peak(kit, c, [rx, rz], h, { rnd, cols = 11, rows = 4, rig = [0, 0], lean = [0, 0] } = {}) {
  const turn = rnd() * TAU, rib = Array.from({ length: cols }, (_, j) => (j % 2 ? 0.60 + 0.16 * rnd() : 0.92 + 0.08 * rnd())), drop = Array.from({ length: cols }, () => rnd());
  const at = (i, j) => {
    const t = i / rows, a = turn + (j / cols) * TAU, k = t * (t < 1 ? 0.45 + 0.55 * rib[j] : rib[j]) * (0.94 + 0.12 * ((drop[j] * (i + 1) * 7.3) % 1));
    // la ladera cae rápido junto a la cumbre y se tiende al llegar al pie
    const y = Math.pow(1 - t, 1.22) * (1 - 0.16 * (1 - rib[j]) * (t > 0 && t < 1 ? 1 : 0)) + (t > 0 && t < 1 ? (((drop[j] * (i + 2) * 5.1) % 1) - 0.5) * 0.09 : 0);
    const x = Math.cos(a) * k, z = Math.sin(a) * k;
    return { p: [c[0] + x * rx + lean[0] * h * (1 - t), c[1] + y * h - (i === rows ? 0.012 : 0), c[2] + z * rz + lean[1] * h * (1 - t)], l: [x, y, z] };
  };
  const P = Array.from({ length: rows + 1 }, (_, i) => Array.from({ length: cols }, (_, j) => at(i, j))), inside = add(c, [0, -h, 0]), seed = rnd();
  const tri = (a, b, d) => { const q = rnd(); kit.facet(a.p, b.p, d.p, inside, (i) => ({ color: [a, b, d][i].l, look: [seed, 0, q, PEAK], rig })); };
  for (let j = 0; j < cols; j++) {
    const n = (j + 1) % cols;
    tri(P[0][j], P[1][j], P[1][n]);
    for (let i = 1; i < rows; i++) { tri(P[i][j], P[i][n], P[i + 1][j]); tri(P[i][n], P[i + 1][n], P[i + 1][j]); }
  }
}

/** Luz de montaña: nieve con sombra azulada que baja por las aristas, y roca parda con estratos. */
const SUMMIT_GLSL = `
vec3 snowLit(vec3 N, float rough) {
  float d = dot(N, normalize(SUN)) * 0.5 + 0.5;
  vec3 c = mix(sc(0.52, 0.60, 0.84), sc(0.80, 0.87, 0.98), smoothstep(0.30, 0.62, d + rough * 0.10));
  return mix(c, sc(0.99, 0.99, 1.0), smoothstep(0.60, 0.88, d + rough * 0.12));
}
vec3 rockLit(vec3 N, vec3 p, float rnd) {
  float d = dot(N, normalize(SUN)) * 0.5 + 0.5, n = vn(p.xz * 6.0 + p.y * 9.0 + rnd * 9.0) * 0.6 + vn(vec2(p.y * 22.0, p.x * 5.0 + p.z * 5.0)) * 0.4;
  vec3 c = mix(sc(0.21, 0.17, 0.18), sc(0.57, 0.49, 0.43), smoothstep(0.25, 0.85, d * 0.85 + rnd * 0.22));
  return c * (0.72 + 0.50 * n);
}
// p: sitio en la montaña (y: 0 pie, 1 cumbre)
vec3 peakLit(vec3 p, vec4 l, vec3 N, float cap) {
  vec2 q = p.xz * 5.0 + l.x * 40.0;
  float n = vn(q) * 0.62 + vn(q * 2.9) * 0.38, r = length(p.xz);
  // manto de la cumbre con lenguas que bajan; al pie, nieve otra vez
  float top = p.y + (n - 0.5) * 0.62 + (l.z - 0.5) * 0.18 + 0.12 * N.y, soft = clamp(fwidth(top), 0.02, 0.25);
  float snow = smoothstep(cap - soft, cap + soft, top), foot = smoothstep(0.80, 0.92, r + (n - 0.5) * 0.5);
  float rough = n - 0.5;
  vec3 rock = rockLit(N, p, l.z);
  rock *= 1.0 - 0.45 * smoothstep(cap - 0.16, cap - 0.01, top); // sombra bajo el borde del manto
  return mix(rock, snowLit(N, rough), max(snow, foot * step(0.35, n) * 0.92));
}
// veta de rayo: distancia al eje, en metros
float veinX(float v) { return 0.034 * sin(v * 9.4 + 0.8 * sin(v * 3.1)) + 0.016 * sin(v * 21.0 + 1.3) + 0.012 * (vn(vec2(v * 34.0, 3.0)) - 0.5); }
`;

// ---------------------------------------------------------------- rastro
const OFFSET = 0.172;

function range(list, seed, rich) {
  const kit = new MeshKit(), rnd = dice(seed);
  for (const [x, z, rx, rz, h] of rich ? list : list.slice(0, 1)) peak(kit, [x, 0, z], [rx, rz], h, { rnd, cols: rich ? 11 : 8, rows: rich ? 4 : 3 });
  return kit;
}

export const SUMMIT_TRAIL = {
  offset: OFFSET,
  radius: 0.150,
  sway: 0.10,
  variants: (rich) => [
    range([[0.000, 0.000, 0.108, 0.140, 0.118], [-0.030, 0.080, 0.060, 0.064, 0.058], [0.036, -0.076, 0.062, 0.066, 0.066]], 17, rich),
    range([[0.004, 0.010, 0.102, 0.130, 0.102], [0.020, 0.086, 0.070, 0.058, 0.070], [-0.036, -0.070, 0.056, 0.064, 0.052]], 53, rich),
    range([[-0.004, -0.016, 0.106, 0.134, 0.112], [0.030, 0.078, 0.066, 0.066, 0.076]], 71, rich),
  ],
  head: SUMMIT_GLSL,
  lit: `
    col = peakLit(vC, vL, N, 0.53);
    // la veta enciende las laderas que miran al valle
    float near = exp(-distance(vP.xz, uBall) * 1.1) * (1.0 - uStill);
    glow = sc(0.62, 0.24, 1.0) * near * 0.035 * fall(0.0, 0.6, vC.y);`,
  strip: `
  float am = abs(m), rag = (vn(vec2(v * 5.0, sign(m) * 7.0)) - 0.5) * 0.08 + (vn(vec2(v * 17.0 + 3.0, sign(m) * 3.0 + m * 9.0)) - 0.5) * 0.05;
  float s = 0.222 + rag - am, n = vn(vec2(m * 13.0, v * 9.0)) * 0.6 + vn(vec2(m * 37.0, v * 31.0)) * 0.4;
  // valle de tierra helada entre dos mantos de nieve
  vec3 dirt = mix(sc(0.20, 0.14, 0.15), sc(0.46, 0.36, 0.33), n);
  float valley = fall(0.055, 0.080, am + (vn(vec2(v * 8.0, sign(m) * 4.0 + 20.0)) - 0.5) * 0.09);
  vec2 q = vec2(m, v), e = vec2(0.30, 0.35);
  float relief = (vn(q * 15.0) - vn(q * 15.0 + e)) * 0.7 + (vn(q * 43.0) - vn(q * 43.0 + e)) * 0.45; // ventisqueros con luz de lado
  vec3 snow = mix(sc(0.62, 0.70, 0.88), sc(0.97, 0.98, 1.0), smoothstep(-0.28, 0.16, relief));
  dirt *= 1.0 + relief * 0.9;
  col = mix(snow, dirt, valley * smoothstep(0.22, 0.42, n + 0.18));
  float x = m - veinX(v), slope = (veinX(v + 0.01) - veinX(v - 0.01)) / 0.02, d = abs(x) / sqrt(1.0 + slope * slope), w = max(0.0025, fwidth(m) * 0.70);
  col = mix(col, sc(0.24, 0.06, 0.40), exp(-sq(d / 0.020)) * 0.85); // cauce oscuro: la veta se lee de día
  float run = 0.5 + 0.5 * sin(v * 4.6 + uTime * 4.0 * (1.0 - uStill)), live = fall(0.45, 0.95, k), core = fall(w, w * 1.9, d);
  col = mix(col, mix(sc(0.72, 0.36, 1.0), sc(1.0, 0.90, 1.0), run * 0.7 + 0.3), core);
  glow = (sc(0.62, 0.22, 1.0) * exp(-d * 46.0) * (0.36 + 0.32 * run) + sc(0.95, 0.72, 1.0) * core * (0.20 + 0.30 * run)) * live;
  #ifdef RICH
    // hilos que se escapan de la veta
    float c0 = floor(v / 0.21), h = h21(vec2(c0, 5.0)), u = fract(v / 0.21), sd = h > 0.5 ? 1.0 : -1.0, bx = veinX(c0 * 0.21 + 0.05) + sd * (u * 0.075 + 0.006 * sin(u * 23.0 + h * 9.0));
    float bd = abs(m - bx) * 0.92, bw = w * 0.75 * (1.0 - u), br = fall(bw, bw * 2.0 + 0.0005, bd) * fall(0.70, 0.95, u) * step(0.35, fract(h * 7.0));
    col = mix(col, sc(0.80, 0.50, 1.0), br * 0.9);
    glow += sc(0.62, 0.22, 1.0) * (br * 0.35 + exp(-bd * 60.0) * 0.16 * (1.0 - u) * step(0.35, fract(h * 7.0))) * live;
  #endif
  float back = smoothstep(0.62, 1.0, k), grain = vn(vec2(v * 9.0, m * 9.0)) * 0.6 + vn(vec2(v * 27.0, m * 27.0)) * 0.4;
  a = smoothstep(0.0, rim, s - back * 0.10) * smoothstep(0.0, 0.10, grain * 0.82 + 0.12 - back * 1.05) * fall(0.94, 1.0, k);`,
};

// ---------------------------------------------------------------- choque
const STAMP_LIFE = 1.35;
/** Rayos: [ángulo, largo, semiancho, separación de la cara]. */
const RAYS = [[60, 0.70, 0.040, 0.30], [120, 0.66, 0.044, 0.26], [84, 0.52, 0.022, 0.16], [37, 0.46, 0.020, 0.36], [152, 0.62, 0.028, 0.30], [15, 0.64, 0.032, 0.24], [178, 0.56, 0.026, 0.34], [-24, 0.58, 0.036, 0.60], [206, 0.62, 0.038, 0.60], [102, 0.42, 0.016, 0.50], [136, 0.44, 0.018, 0.14]];

const PUFFS = 17;
function blizzard() {
  const kit = new MeshKit(), rnd = dice(411);
  // bola de nieve amontonada: suave, con bultos que pinta el shader
  const lump = (r, rig) => {
    const A = Array.from({ length: 7 }, () => unit([rnd() - 0.5, rnd() - 0.5, rnd() - 0.5])), R = 7, C = 10, c = [rnd(), rnd(), rnd()], id = rnd();
    // copos apelmazados: la esfera se hincha alrededor de unos cuantos bultos
    const at = (i, j) => { const a = (i / R) * Math.PI, b = (j / C) * TAU, d = [Math.cos(b) * Math.sin(a), Math.cos(a), Math.sin(b) * Math.sin(a)]; const k = Math.max(...A.map((x) => Math.max(0, x[0] * d[0] + x[1] * d[1] + x[2] * d[2]) ** 4)); return d.map((x) => x * r * (0.86 + 0.20 * k)); };
    const P = Array.from({ length: R + 1 }, (_, i) => Array.from({ length: C }, (_, j) => at(i, j)));
    kit.grid(P, P.map(() => [0, 0, 0]), true, (i, j) => ({ color: c, look: [id, Math.hypot(...P[i][j % C]) / r, 0, SNOW], rig }));
  };
  for (let i = 0; i < PUFFS; i++) lump(0.040 + 0.040 * rnd(), [i, rnd()]); // cúmulo pegado al muro
  for (let i = 0; i < 9; i++) { // rocas con su gorro de nieve
    const r = 0.022 + 0.017 * rnd(), rig = [20 + i, rnd()], q = rnd();
    const P = [[0.72, -0.62], [1, 0.0], [0.70, 0.62]].map(([k, h], n) => Array.from({ length: 6 }, (_, j) => { const a = ((j + n * 0.5) / 6) * TAU, z = 0.82 + 0.36 * rnd(); return [Math.cos(a) * r * k * z, r * h, Math.sin(a) * r * k * z]; }));
    const tri = (a, b, c) => kit.facet(a, b, c, [0, 0, 0], (j) => ({ color: [a, b, c][j].map((x) => x / r), look: [q, 0, rnd(), ROCK], rig }));
    for (let j = 0; j < 6; j++) {
      const n = (j + 1) % 6;
      tri(P[0][j], P[0][n], [0, -r * 0.8, 0]); tri(P[2][j], P[2][n], [0, r * 0.95, 0]);
      for (let k = 0; k < 2; k++) { tri(P[k][j], P[k][n], P[k + 1][j]); tri(P[k][n], P[k + 1][n], P[k + 1][j]); }
    }
  }
  for (let i = 0; i < 13; i++) kit.ball([0, 0, 0], [0.007 + 0.010 * rnd(), 0.007 + 0.009 * rnd(), 0.010], 5, 3, { color: [rnd(), rnd(), rnd()], look: [rnd(), 1, rnd(), SNOW], rig: [40 + i, rnd()] }); // bolitas
  RAYS.forEach(([deg, len, w, out], i) => {
    const a = (deg / 180) * Math.PI, d = unit([Math.cos(a), Math.sin(a), out]), s = unit(cross(d, [0, 0, 1])), rig = [60 + i, rnd()], st = (u, v) => ({ color: [a / TAU, d[0] * len, 0], look: [u, v, 0, RAY], rig });
    const p = (v, u) => add(add([0, 0, 0], d, 0.13 + v * len), s, u * w * (1 - 0.86 * v)), far = [0, 0, -9];
    kit.facet(p(0, -1), p(0, 1), p(1, -1), far, (n) => [st(-1, 0), st(1, 0), st(-1, 1)][n]);
    kit.facet(p(0, 1), p(1, 1), p(1, -1), far, (n) => [st(1, 0), st(1, 1), st(-1, 1)][n]);
  });
  return kit.build();
}

export const SUMMIT_STAMP = overTrail(stampLook({
  life: STAMP_LIFE,
  pieces: blizzard,
  move: `
void piece(inout vec3 p, inout vec3 n) {
  float t = aInfo.y * LIFE, on = 1.0 - uStill, flatK = 1.0 - aSize.w, i = aRig.x, h = h21(vec2(i, 3.0)), h2 = h21(vec2(i, 8.0));
  float end = smoothstep(0.60, 1.0, aInfo.y);
  if (i < 19.5) {
    // cúmulo: revienta hacia fuera, se posa y encoge
    float a = 6.28318 * (i * 0.618 + 0.08 * h), R = (0.025 + 0.200 * sqrt((i + 0.5) / ${PUFFS}.0)), g = mix(1.0 - exp(-max(t - 0.05 * h2, 0.0) * 15.0), 1.0, uStill);
    float puff = 1.0 + 0.22 * exp(-t * 7.0) * on;
    vec3 o = vec3(cos(a) * R * 1.22, sin(a) * R * 0.95, 0.030 + 0.045 * h) * mix(0.35, 1.0, g) * puff;
    if (flatK < 0.5) {
      o.y = max(o.y, 0.03 - aFit.x) - 0.10 * smoothstep(0.25, 1.0, aInfo.y) * h2; // lo de abajo queda sobre el césped
      o.y = min(o.y, aFit.y - 0.010);
      o.x = clamp(o.x, 0.05 - aFit.z, aFit.w - 0.05); // dentro del muro
    }
    p = p * g * puff * (1.0 - end) + o;
  } else if (i < 59.5) {
    float big = step(i, 39.5), a = 6.28318 * (i * 0.618 + 0.1 * h), q = mix(t, 0.17, uStill);
    mat3 M = rotX(q * (3.0 + 7.0 * h) * big + h * 0.7 * big) * rotZ(q * (2.0 + 6.0 * h2) * (h > 0.5 ? 1.0 : -1.0) * big);
    vec3 dir = flatK > 0.5 ? vec3(cos(a), sin(a), 0.9 + 0.9 * h) : vec3(cos(a) * 1.1, sin(a) * 0.75 + 0.62, 0.45 + 0.7 * h);
    vec3 o = dir * (0.12 + (0.62 + 0.95 * h2) * q * exp(-q * 0.8)), down = flatK > 0.5 ? vec3(0.0, 0.0, -1.0) : vec3(0.0, -1.0, 0.0);
    p = M * p * smoothstep(0.0, 0.03, t + uStill) * fall(0.62, 0.95, aInfo.y) + o + down * 1.55 * q * q;
    n = M * n;
  } else {
    float a = color.r * 6.28318, g = mix(1.0 - exp(-t * 20.0), 1.0, uStill);
    if (flatK > 0.5) { mat3 M = rotZ((a - 1.5708) * 1.55 + 1.5708) * rotY(-0.35) * rotZ(-a); p = M * p; n = M * n; }
    else p *= clamp((color.g < 0.0 ? aFit.z : aFit.w) / max(abs(color.g), 0.01) + 0.25, 0.3, 1.0); // hacia la punta del muro, más corto
    p *= g * (0.92 + 0.30 * aInfo.y * on);
  }
}`,
  mark: `${SUMMIT_GLSL}
vec4 mark(vec2 p, float t, float k, float seed) {
  float on = 1.0 - uStill, r = length(p), a = atan(p.y, p.x), end = fall(0.62, 1.0, k) * smoothstep(0.0, 0.05, edgeOf());
  float g = mix(1.0 - exp(-t * 12.0), 1.0, uStill), heat = mix(exp(-t * 2.6), 0.45, uStill) * (1.0 - 0.55 * vI.w);
  // nieve estampada: borde de salpicadura y polvo alrededor
  float n = vn(p * 7.0 + seed) * 0.6 + vn(p * 19.0 - seed) * 0.4, spl = vn(vec2(a * 3.0 + seed, 2.0)) * 0.20 + vn(vec2(a * 8.0, seed)) * 0.09;
  float s = (0.36 + spl) * g - r + (n - 0.5) * 0.14, body = smoothstep(0.0, 0.025, s), dust = fall(0.15, 0.85 * g + 0.05, r + (n - 0.5) * 0.5) * 0.45;
  float fleck = step(0.80, h21(floor(p * 15.0) + seed)) * fall(0.10, 0.30, length(fract(p * 15.0) - 0.5)) * fall(0.45, 0.92 * g, r);
  vec3 snow = mix(sc(0.66, 0.74, 0.94), sc(0.98, 0.99, 1.0), smoothstep(0.02, 0.22, s + (n - 0.5) * 0.25));
  // resplandor violeta detrás de la nieve
  float halo = exp(-r * r * 4.5) * heat;
  float burst = exp(-r * r * 7.0) * exp(-t * 8.0) * on * (1.0 - vI.w);
  vec3 base = mix(mix(sc(0.80, 0.78, 0.98), sc(0.52, 0.24, 0.92), 0.45 * heat), snow, max(body, fleck));
  float cover = max(max(body * 0.97, fleck * 0.9), max(dust, halo * 0.35));
  return compose(base, cover * end, (sc(0.60, 0.20, 1.0) * halo * (1.0 - body * 0.8) * 0.85 + sc(0.95, 0.85, 1.0) * burst * 0.6) * end);
}`,
  lit: `
  float kind = vL.w;
  if (kind < 1.5) {
    float b = vn(N.xy * 4.0 + vC.xy * 20.0) * 0.6 + vn(N.yz * 9.0 + vC.z * 30.0) * 0.4; // bultos
    vec3 n1 = normalize(N + (vec3(b, vn(N.zx * 5.0 + vC.x * 9.0), vn(N.xy * 7.0 + vC.y * 9.0)) - 0.5) * 1.0);
    if (vn(N.xy * 11.0 + vC.xy * 30.0) * 0.6 + vn(N.zy * 23.0 + vC.z * 30.0) * 0.4 > 0.35 + 2.2 * abs(dot(N, V))) discard; // borde deshecho
    col = snowLit(n1, b - 0.5);
    col = mix(col, sc(0.56, 0.60, 0.86), fall(0.87, 0.97, vL.y) * 0.30); // hueco entre bultos
    col = mix(col, sc(0.70, 0.62, 0.96), pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.0) * 0.30); // canto en sombra violeta
  } else if (kind < 2.5) {
    float cap = smoothstep(0.05, 0.16, vC.y + 0.30 * (vn(vC.xz * 3.0 + vL.x * 20.0) - 0.5));
    col = mix(rockLit(N, vC, vL.z), snowLit(normalize(N + vec3(0.0, 0.5, 0.0)), 0.2), cap);
  } else {
    // rayo: hilo blanco dentro de un haz violeta que se afina en las dos puntas
    float x = abs(vL.x), y = vL.y, w = smoothstep(0.0, 0.10, y) * fall(0.45, 1.0, y), show = mix(smoothstep(0.0, 0.05, t) * fall(0.22, 0.75, t), 0.7 * smoothstep(0.0, 0.25, k) * fall(0.60, 1.0, k), uStill) * (1.0 - 0.6 * vI.w);
    float core = fall(0.05, 0.40, x) * w, beam = fall(0.10, 1.0, x) * w;
    a = (beam * 0.80 + core * 0.2) * show;
    if (a < 0.02) discard;
    col = mix(sc(0.60, 0.24, 0.97), sc(0.96, 0.80, 1.0), core);
    glow = (sc(0.62, 0.26, 1.0) * beam * 0.18 + sc(0.9, 0.7, 1.0) * core * 0.10) * show;
  }`,
}));

// ---------------------------------------------------------------- hoyo
const LIFE = 1.78;
/** Cumbres: [ángulo (0 = hacia la cámara), distancia, semieje, alto]. Las altas, detrás; delante dejan ver el hoyo. */
const RING = [
  [152, 0.420, 0.185, 0.335], [196, 0.430, 0.165, 0.240], [232, 0.420, 0.175, 0.285], [110, 0.430, 0.170, 0.215], [270, 0.430, 0.165, 0.225],
  [70, 0.430, 0.165, 0.165], [308, 0.425, 0.165, 0.175], [28, 0.420, 0.150, 0.130], [348, 0.425, 0.150, 0.115],
];

function summits() {
  const kit = new MeshKit(), rnd = dice(733);
  RING.forEach(([deg, R, r, h], i) => {
    const a = (deg / 180) * Math.PI, rig = [((i * 0.618) % 1), a];
    // el pie no invade el hoyo
    peak(kit, [Math.cos(a) * R, 0, Math.sin(a) * R], [r, r], h, { rnd, cols: 13, rows: 6, rig });
    const b = a + (rnd() > 0.5 ? 0.30 : -0.30);
    peak(kit, [Math.cos(b) * (R + 0.075), 0, Math.sin(b) * (R + 0.075)], [r * 0.62, r * 0.62], h * 0.50, { rnd, cols: 9, rows: 4, rig });
  });
  return kit.build();
}

const BEAMS = 11;
export const SUMMIT_PROP = {
  life: LIFE,
  solid: holeSolid({
    geometry: summits,
    uniforms: 'uniform float uGrow;\nuniform float uDown;\nuniform float uLight;',
    move: `
void piece(inout vec3 p, inout vec3 n) {
  float x = clamp((uGrow - aRig.x * 0.40) / 0.60, 0.0, 1.0) - 1.0, g = 1.0 + 2.2 * x * x * x + 1.2 * x * x;
  p.y = p.y * max(g, 1.0) - (1.0 - min(g, 1.0)) * 0.38 - uDown * 0.42;
}`,
    lit: `
  if (!gl_FrontFacing) discard;
  if (vY < -0.02) discard;
  vec2 inward = -(vW.xz - modelXZ());
  if (dot(inward, inward) < ${(CUP_R * CUP_R).toFixed(4)}) discard; // nada sobre el hoyo
  col = peakLit(vC, vL, normalize(vN), 0.50);
  col += sc(0.60, 0.24, 1.0) * uLight * 0.28 * clamp(dot(normalize(vN).xz, normalize(inward)) + 0.15, 0.0, 1.0) * fall(0.05, 0.30, vY);`,
  }),
  fx: {
    geometry: () => cards([
      { at: [0, 0.007, 0], kind: 0, size: [0.74, 0.74] },
      { at: [0, -0.075, 0], kind: 1, size: [CUP_R, CUP_R] },
      ...Array.from({ length: BEAMS }, (_, i) => ({ at: [Math.cos((i / BEAMS) * TAU + 0.3) * 0.15, 0, Math.sin((i / BEAMS) * TAU + 0.3) * 0.15], kind: 2, seed: ((i * 0.618) % 1), size: [0.040 + 0.030 * ((i * 0.37) % 1), 0.80 + 0.35 * ((i * 0.77) % 1)] })),
      { at: [-0.03, 0, 0], kind: 3, size: [0.17, 0.95] },
      ...Array.from({ length: 22 }, (_, i) => { const a = i * 2.39996, r = 0.12 + 0.34 * ((i * 0.5698) % 1); return { at: [Math.cos(a) * r, 0, Math.sin(a) * r], kind: 4, seed: (i + 0.5) / 22, size: [0.011, 0.011] }; }),
    ]),
    vert: `
attribute vec4 aCard;
attribute vec2 aSize;
uniform float uLight;
varying vec4 vK;
varying vec2 vQ;
void main() {
  vK = aCard; vQ = aCard.xy;
  float K = length(modelMatrix[0].xyz), t = uT * (1.0 - uStill);
  if (aCard.z < 1.5) {
    vQ = aCard.xy * aSize;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position.x + vQ.x, position.y, position.z + vQ.y, 1.0);
    if (aCard.z < 0.5) gl_Position.z -= gl_Position.w * 2e-4; // sobre el rastro que llega al hoyo
    return;
  }
  if (aCard.z > 3.5) { // copos que se levantan girando
    float h = h21(vec2(aCard.w, 3.0)), age = clamp((mix(uT, 0.7, uStill) - 0.10 - 0.5 * aCard.w) / (0.9 + 0.5 * h), 0.0, 1.0), r = age * 2.2;
    vec3 c = vec3(position.x * cos(r) - position.z * sin(r), 0.0, position.x * sin(r) + position.z * cos(r)) * (1.0 + 0.5 * age);
    c.y = (0.42 + 0.35 * h) * sin(age * 2.2);
    vec4 mv = modelViewMatrix * vec4(c, 1.0);
    mv.xy += aCard.xy * aSize * (0.6 + 0.8 * h) * sin(3.14159 * age) * K;
    gl_Position = projectionMatrix * mv;
    return;
  }
  // haces: nacen en el fondo del hoyo y se abren; el ancho, siempre de cara a la cámara
  vec3 root = vec3(position.x, -0.07, position.z), dir = normalize(vec3(position.x * 3.3, 1.0, position.z * 3.3));
  float y = aCard.y * 0.5 + 0.5, L = aSize.y * uLight * (1.0 + 0.05 * sin(t * 4.0 + aCard.w * 20.0));
  vec3 a = (modelViewMatrix * vec4(root, 1.0)).xyz, b = (modelViewMatrix * vec4(root + dir * L, 1.0)).xyz;
  vec3 at = mix(a, b, y), side = normalize(cross(b - a, -at) + vec3(1e-5, 0.0, 0.0));
  at += side * aCard.x * aSize.x * (0.38 + 0.95 * y) * K;
  gl_Position = projectionMatrix * vec4(at, 1.0);
}`,
    frag: `
uniform float uGrow;
uniform float uLight;
uniform float uDown;
varying vec4 vK;
varying vec2 vQ;
${SUMMIT_GLSL}
void main() {
  float t = uT * (1.0 - uStill), kind = vK.z;
  vec3 g = sc(0.60, 0.24, 1.0);
  if (kind < 0.5) {
    // manto de nieve con el borde a pinceladas
    float r = length(vQ), a = atan(vQ.y, vQ.x), n = vn(vQ * 9.0 + 4.0) * 0.6 + vn(vQ * 27.0) * 0.4;
    if (r < ${CUP_R.toFixed(3)} - 0.004) discard;
    float f = mix(vn(vec2(a * 2.6 + 20.0, 2.0)) * 0.13 + vn(vec2(a * 8.0 + 60.0, 7.0)) * 0.05, 0.09, smoothstep(2.6, 3.14, abs(a)));
    float lim = mix(0.25, 0.52 + f, clamp(uGrow * 1.5, 0.0, 1.0) * (1.0 - uDown)), s = lim - r + (n - 0.5) * 0.09;
    vec3 c = mix(sc(0.66, 0.75, 0.94), sc(0.98, 0.99, 1.0), smoothstep(0.02, 0.13, s + (n - 0.5) * 0.12));
    float al = smoothstep(0.0, 0.028, s) * fall(0.8, 1.0, uDown) * 0.97;
    gl_FragColor = compose(c, al, g * uLight * exp(-(r - 0.24) * 14.0) * 0.30 * al);
  } else if (kind < 1.5) {
    float r = length(vQ) / ${CUP_R.toFixed(3)};
    if (r > 1.0) discard;
    float n = vn(vQ * 8.0 + vec2(t * 0.8, -t)) * 0.6 + vn(vQ * 17.0 - t) * 0.4;
    vec3 c = mix(sc(0.72, 0.42, 1.0), sc(0.24, 0.06, 0.46), smoothstep(0.15, 1.0, r + (n - 0.5) * 0.5));
    gl_FragColor = compose(c, uLight, g * uLight * (0.16 * (1.0 - r) + 0.10 * n));
  } else if (kind < 2.5) {
    float y = vK.y * 0.5 + 0.5, x = abs(vK.x), core = fall(0.0, 0.42, x), beam = fall(0.25, 1.0, x), fade = pow(1.0 - y, 1.15) * smoothstep(0.0, 0.05, y) * uLight;
    gl_FragColor = compose(mix(sc(0.66, 0.34, 0.98), sc(0.97, 0.82, 1.0), core * (1.0 - 0.85 * y)), (beam * 0.74 + core * 0.16) * fade, (g * beam * 0.12 + sc(0.9, 0.7, 1.0) * core * 0.10) * fade);
  } else if (kind < 3.5) {
    // columna ancha de polvo de luz
    float y = vK.y * 0.5 + 0.5, x = abs(vK.x), dust = 0.55 + 0.45 * vn(vec2(vK.x * 11.0, y * 16.0 - t * 1.4)), b = fall(0.55, 1.0, x) * pow(1.0 - y, 0.9) * smoothstep(0.0, 0.08, y) * uLight * dust;
    gl_FragColor = compose(sc(0.80, 0.56, 1.0), b * 0.50, g * b * 0.10);
  } else {
    float d = length(vK.xy);
    if (d > 1.0) discard;
    gl_FragColor = compose(sc(0.97, 0.98, 1.0), fall(0.45, 1.0, d) * 0.95, vec3(0.0));
  }
}`,
  },
  uniforms: () => ({ uGrow: { value: 0 }, uDown: { value: 0 }, uLight: { value: 0 } }),
  pose(u, t, life, still) {
    u.uGrow.value = still ? 1 : Math.min(1, Math.max(0, (t - 0.04) / 0.52));
    u.uDown.value = still ? 0 : smooth(life - 0.36, life - 0.03, t);
    u.uLight.value = still ? 0.85 : smooth(0.08, 0.46, t) * (1 - smooth(life - 0.44, life - 0.08, t));
  },
};
SUMMIT_PROP.solid.frag = SUMMIT_PROP.solid.frag.replace('void main() {', `uniform mat4 modelMatrix;\nvec2 modelXZ() { return modelMatrix[3].xz; }\n${SUMMIT_GLSL}\nvoid main() {`);
