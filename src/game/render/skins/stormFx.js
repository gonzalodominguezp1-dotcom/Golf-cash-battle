import { BALL_R } from '../../physics.js';
import { RIBBON_HEAD } from './mythicGlsl.js';

// Tormenta Voltaica: estela y choque. Los rayos son líneas quebradas de verdad (distancia a segmentos): corazón blanco,
// funda violeta opaca que se ve sobre césped claro y halo. «Crepitan» sin parpadear: cada codo salta a otro sitio como
// mucho CRACKLE_HZ veces por segundo y el brillo no cambia.

/** Ancho de la cinta para `fx.trail.width` (RibbonTrail lo multiplica por 0,12 para el semiancho). */
export const STORM_WIDTH = 2.35;
/** Saltos por segundo de cada codo del rayo. */
export const CRACKLE_HZ = 2.4;

export const BOLT_GLSL = `
// distancia con signo a un tramo que se afina de ra a rb. >0 dentro
float seg(vec2 p, vec2 a, vec2 b, float ra, float rb) { vec2 d = b - a; float t = clamp(dot(p - a, d) / max(dot(d, d), 1e-6), 0.0, 1.0); return mix(ra, rb, t) - length(p - a - d * t); }
// azar -0,5..0,5 que cambia a saltos cortos, cada uno a su hora
float hop(float a, float b, float t) {
  float c = t * ${CRACKLE_HZ.toFixed(2)} + h21(vec2(a, b + 1.7)), n = floor(c);
  return mix(h21(vec2(a + n * 7.13, b)), h21(vec2(a + (n + 1.0) * 7.13, b)), smoothstep(0.80, 1.0, c - n)) - 0.5;
}
// v: distancia con signo; lum: fuerza del rayo
vec4 boltCol(float v, float lum, float halo) {
  float core = smoothstep(-0.0010, 0.0030, v), sheath = smoothstep(-0.0130, -0.0010, v), near = exp(min(v, 0.0) * halo);
  vec3 base = mix(sc(0.30, 0.10, 0.70), sc(0.56, 0.32, 0.98), sheath);
  base = mix(base, sc(0.99, 0.96, 1.0), core);
  float a = max(max(core * 0.99, sheath * 0.90), near * 0.62) * lum;
  return compose(base, a, (sc(0.46, 0.24, 1.0) * near * (1.0 - core) * 0.24 + sc(0.85, 0.75, 1.0) * core * 0.20) * lum);
}
`;

export const STORM_RIBBON = `${RIBBON_HEAD}
${BOLT_GLSL}
uniform float uHead;
const float HALF_W = ${(STORM_WIDTH * 0.12).toFixed(4)};
const float BALL = ${BALL_R.toFixed(3)};
const float STEP = 0.175; // metros entre codos
// codo i del rayo central: anclado al aire, recogido junto a la bola
vec2 elbow(float i) {
  float d = (i + 0.55 * (h21(vec2(i, 2.0)) - 0.5)) * STEP, b = uHead - d;
  float zig = mod(i, 2.0) * 2.0 - 1.0;
  return vec2(d, (zig * (0.022 + 0.034 * h21(vec2(i, 6.0))) + 0.052 * hop(i, 11.0, uTime)) * smoothstep(0.02, 0.34, b));
}
void main() {
  float x = vUv.x, m = (vUv.y * 2.0 - 1.0) * HALF_W, b = uHead - vDist, t = uTime;
  vec2 p = vec2(vDist, m);
  float thick = mix(1.0, 0.34, smoothstep(0.0, 0.95, x)), i0 = floor(p.x / STEP);
  float v = -1.0, thin = -1.0;
  // rayo central: grueso junto a la bola
  vec2 prev = elbow(i0 - 1.0);
  for (int k = 0; k < 4; k++) {
    vec2 q = elbow(i0 + float(k));
    v = max(v, seg(p, prev, q, 0.0165 * thick, 0.0165 * thick));
    prev = q;
  }
  // ramas: nacen en los codos, se abren hacia atrás y se bifurcan
  for (int k = 0; k < 4; k++) {
    float i = i0 + float(k), h = h21(vec2(i, 21.0)), side = mod(i, 2.0) < 0.5 ? 1.0 : -1.0;
    vec2 o = elbow(i);
    if (uHead - o.x < 0.10) continue;
    float reach = (0.115 + 0.095 * h) * mix(1.0, 0.62, x), back = 0.30 + 0.16 * h21(vec2(i, 23.0));
    vec2 a = o + vec2(-back * 0.26, side * reach * (0.52 + 0.5 * hop(i, 31.0, t)));
    vec2 c = o + vec2(-back * (0.58 + 0.10 * hop(i, 33.0, t)), side * reach * (0.58 + 0.45 * hop(i, 37.0, t)));
    vec2 e = o + vec2(-back, side * reach * (1.02 + 0.30 * hop(i, 41.0, t)));
    thin = max(thin, max(seg(p, o, a, 0.0082 * thick, 0.0066 * thick), max(seg(p, a, c, 0.0066 * thick, 0.0046 * thick), seg(p, c, e, 0.0046 * thick, 0.0008))));
    // horquilla
    vec2 f = a + vec2(-back * 0.24, side * reach * (0.52 + 0.30 * hop(i, 43.0, t)));
    thin = max(thin, max(seg(p, a, f, 0.0046 * thick, 0.0034 * thick), seg(p, f, f + vec2(-back * 0.17, side * reach * 0.08 * (1.0 + 4.0 * hop(i, 47.0, t))), 0.0034 * thick, 0.0005)));
    // ramilla del otro lado
    if (h > 0.35) {
      vec2 g = o + vec2(-back * 0.22, -side * reach * (0.45 + 0.25 * h)), j = g + vec2(-back * 0.24, -side * reach * (0.10 + 0.5 * hop(i, 53.0, t)));
      thin = max(thin, max(seg(p, o, g, 0.0056 * thick, 0.0040 * thick), seg(p, g, j, 0.0040 * thick, 0.0005)));
    }
  }
  // cuatro rayos cortos que salen de los costados de la bola y viajan con ella
  if (b < 0.80) for (int k = 0; k < 4; k++) {
    float f = float(k), side = mod(f, 2.0) * 2.0 - 1.0, wide = f < 1.5 ? 0.098 : 0.055, len = 0.46 + 0.26 * h21(vec2(f, 61.0));
    vec2 q = vec2(b, m), o = vec2(sqrt(BALL * BALL - wide * wide) * 0.9, side * wide);
    for (int j = 1; j < 5; j++) {
      float u = float(j) / 4.0;
      vec2 n = vec2(o.x + len / 4.0, side * (wide + (f < 1.5 ? 0.085 : 0.045) * u) + 0.062 * hop(f * 5.0 + float(j), 67.0, t));
      thin = max(thin, seg(q, o, n, 0.0078 * (1.0 - 0.8 * (u - 0.25)), 0.0078 * (1.0 - 0.8 * u) - 0.0010));
      o = n;
    }
  }
  float life = vColor.a * uFade * fall(0.86, 1.0, x) * fall(0.90, 1.0, abs(vUv.y * 2.0 - 1.0)) * step(0.0, b);
  // penumbra violeta: despega los rayos del césped
  float hz = exp(-sq(m / 0.085)) * (1.0 - 0.6 * x) * 0.30 * (0.6 + 0.8 * vn(vec2(vDist * 6.0, m * 14.0 + t)));
  vec4 big = boltCol(v, 1.0, 34.0), fine = boltCol(thin, 0.94, 75.0), haze = compose(sc(0.26, 0.08, 0.50), hz, sc(0.46, 0.25, 1.0) * hz * 0.10);
  vec4 o = fine + haze * (1.0 - fine.a);
  gl_FragColor = (big + o * (1.0 - big.a)) * life;
}`;

/** Choque: rayos que nacen en el punto de golpe y corren por la cara del muro, el canto y el suelo (`mark`). */
export const STORM_STAMP = `${BOLT_GLSL}
// codo j (0..4) del rayo c, en metros relativos
vec2 joint(float c, float n, float j, float len, float t, float seed) {
  float id = mod(c, n), u = j / 4.0, an = ((c + 0.5 + 0.62 * (h21(vec2(id, seed)) - 0.5)) / n - 0.5) * 6.2832;
  float zig = (mod(j + id, 2.0) * 2.0 - 1.0) * (0.030 + 0.045 * h21(vec2(id * 3.0 + j, seed)));
  vec2 d = vec2(cos(an), sin(an));
  return d * len * u + vec2(-d.y, d.x) * (zig + 0.085 * hop(id * 9.0 + j, seed, t)) * step(0.5, j) * (0.6 + 0.6 * u);
}
vec4 mark(vec2 p, float k, float seed, float quiet, vec3 V, vec3 N, vec3 T) {
  float t = uTime * (1.0 - uStill), s = k * 1.05;
  vec2 q = p * vec2(1.2, 1.0);
  float r = length(q), n = 10.0, c0 = floor((atan(q.y, q.x) / 6.2832 + 0.5) * n);
  float grow = mix(smoothstep(0.0, 0.085, s), 1.0, uStill), out1 = mix(smoothstep(0.42, 1.0, k), 0.0, uStill);
  float v = -1.0, w = mix(1.0, 0.45, out1);
  for (int i = -1; i <= 1; i++) {
    float c = c0 + float(i), id = mod(c, n), h = h21(vec2(id, seed + 3.0)), len = 0.50 + 0.52 * h, side = h > 0.5 ? 1.0 : -1.0;
    float live = grow * 4.2 * (1.0 - out1 * (0.55 + 0.45 * h)), r0 = 0.0190 * (0.62 + 0.5 * h) * w; // el rayo corre hacia fuera y se recoge
    vec2 a = joint(c, n, 0.0, len, t, seed);
    for (int j = 0; j < 4; j++) {
      float f = float(j), cut = clamp(live - f, 0.0, 1.0);
      if (cut <= 0.0) break;
      vec2 b = joint(c, n, f + 1.0, len, t, seed), e = mix(a, b, cut);
      v = max(v, seg(q, a, e, r0 * (1.0 - 0.22 * f), r0 * (1.0 - 0.22 * (f + cut)) - 0.0006));
      if (j == 1 || j == 2) {
        // ramas a un lado y a otro
        vec2 d = normalize(b - a), m = vec2(-d.y, d.x) * (j == 1 ? side : -side);
        float bl = (0.13 + 0.13 * h21(vec2(id, f + seed))) * cut;
        vec2 g = a + (d * 0.62 + m * (0.75 + 0.7 * hop(id + 40.0, f, t))) * bl, z = g + (d * 0.95 + m * (0.25 + 0.9 * hop(id + 60.0, f, t))) * bl;
        v = max(v, max(seg(q, a, g, r0 * 0.52, r0 * 0.38), seg(q, g, z, r0 * 0.38, 0.0004)));
      }
      a = b;
    }
  }
  float pop = mix(exp(-s * 8.0), 0.0, uStill) * (1.0 - 0.75 * quiet); // único fogonazo, limitado por SkinFX
  float end = fall(0.74, 1.0, k), lim = smoothstep(0.0, 0.05, edgeOf()) * fall(0.88, 1.0, max(abs(p.x), abs(p.y)));
  float lum = mix(1.0, 0.72, out1) * end;
  vec4 bolt = boltCol(v, lum, 26.0);
  // cristal violeta alrededor del golpe y núcleo blanco
  float grain = vn(q * 6.0 + seed), halo = exp(-r * 4.6) * (0.72 + 0.5 * grain) * fall(0.35, 0.85, r), heart = fall(0.02, 0.15 * grow + 0.02, r + (grain - 0.5) * 0.05) * mix(1.0 - out1, 0.8, uStill);
  float cover = clamp(halo * 0.85 * mix(1.0, 0.35, out1), 0.0, 0.80) * end;
  vec4 back = compose(mix(sc(0.13, 0.05, 0.30), sc(0.40, 0.18, 0.86), halo), cover, sc(0.46, 0.24, 1.0) * halo * (0.16 + 0.8 * pop) * end);
  vec4 hot = compose(sc(0.98, 0.94, 1.0), heart * end * 0.96, sc(0.75, 0.55, 1.0) * exp(-r * r * 16.0) * pop * 0.8);
  vec4 o = bolt + back * (1.0 - bolt.a);
  return (hot + o * (1.0 - hot.a)) * lim;
}`;
