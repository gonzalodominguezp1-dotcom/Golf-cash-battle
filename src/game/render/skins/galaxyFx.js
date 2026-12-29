import { RIBBON_HEAD } from './mythicGlsl.js';

// Galaxia: estela y choque. El polvo estelar lleva debajo una noche azul oscura casi opaca: sin ella, sobre césped claro,
// las estrellas y los hilos no se verían.

/** Ancho de la cinta para `fx.trail.width` (RibbonTrail lo multiplica por 0,12 para el semiancho). */
export const GALAXY_WIDTH = 2.35;

export const STARS_GLSL = `
// estrellas redondas repartidas en una rejilla: una por celda como mucho
float stars(vec2 g, float seed, float many) {
  vec2 id = floor(g), f = fract(g) - 0.5; float h = h21(id + seed);
  vec2 o = (vec2(h21(id + seed + 3.7), h21(id - seed + 8.1)) - 0.5) * 0.6;
  float r = 0.06 + 0.13 * sq(h21(id + seed * 2.0 + 1.3));
  return step(1.0 - many, h) * fall(r * 0.35, r, length(f - o));
}
// destello de cuatro puntas en q (1 = largo de la punta)
float glint(vec2 q) {
  vec2 a = abs(q); float d = max(a.x, a.y);
  if (d > 1.0) return 0.0;
  float ray = max(fall(0.0, 0.055 * (1.0 - a.x) + 0.004, a.y) * sq(1.0 - a.x), fall(0.0, 0.055 * (1.0 - a.y) + 0.004, a.x) * sq(1.0 - a.y));
  return clamp(ray + exp(-dot(q, q) * 60.0) * 1.1 + exp(-dot(q, q) * 9.0) * 0.16, 0.0, 1.0);
}
`;

export const GALAXY_RIBBON = `${RIBBON_HEAD}
${STARS_GLSL}
uniform float uHead;
const float HALF_W = ${(GALAXY_WIDTH * 0.12).toFixed(4)};
void main() {
  float x = max(vUv.x, 0.0), m = (vUv.y * 2.0 - 1.0) * HALF_W, d = vDist, b = max(uHead - d, 0.0), t = uTime;
  // el brazo serpentea y se afina hasta la punta
  float mid = 0.066 * smoothstep(0.12, 0.8, b) * (1.0 - 0.3 * x) * sin(d * 4.0 + t * 1.2), y = m - mid;
  float w = mix(0.185, 0.030, pow(x, 0.85)) * mix(0.60, 1.0, smoothstep(0.0, 0.30, b)), q = y / w;
  float flow = vn(vec2(d * 2.6 - t * 0.5, q * 2.2)) * 0.6 + vn(vec2(d * 7.0 - t * 0.8, q * 5.0 + 3.0)) * 0.4;
  float body = fall(0.30, 1.12, abs(q) + (flow - 0.5) * 0.75);
  float grain = vn(vec2(d, m) * 74.0) * 0.6 + vn(vec2(d, m) * 150.0) * 0.4; // polvo fino
  // color: ámbar en el nervio, violeta alrededor y azul en los bordes, a vetas largas
  float vein = vn(vec2(d * 1.9 + 4.0, q * 2.8 + sin(d * 3.0) * 0.5));
  vec3 blue = sc(0.22, 0.50, 1.0), vio = sc(0.62, 0.38, 0.98), amb = sc(1.0, 0.72, 0.40);
  vec3 hue = mix(vio, blue, smoothstep(0.30, 0.95, abs(q) + (vein - 0.5) * 0.9));
  hue = mix(hue, amb, fall(0.0, 0.42, abs(q - 0.30 * sin(d * 3.1 + 1.0))) * smoothstep(0.30, 0.62, vein) * (1.0 - 0.6 * x));
  vec3 base = mix(sc(0.11, 0.09, 0.32), hue * 0.86, clamp(smoothstep(0.20, 0.72, flow) * 0.72 + (grain - 0.5) * 0.7, 0.0, 1.0));
  float a = body * mix(0.90, 0.66, x);
  vec3 glow = hue * body * (smoothstep(0.35, 0.90, flow) * 0.24 + smoothstep(0.62, 0.85, grain) * 0.25);

  // hilos de seda: siguen el brazo, se separan y dos se abren junto a la bola
  for (int i = 0; i < 7; i++) {
    float f = float(i), h = h21(vec2(f, 5.0)), open = f < 1.5 ? 1.0 : 0.0, sd = f < 0.5 ? -1.0 : 1.0;
    float amp = w * (0.35 + 0.85 * h), c = mid + amp * sin(d * (2.6 + 1.8 * h) + f * 2.1 - t * (0.5 + 0.5 * h));
    c = mix(c, sd * (0.100 + 0.075 * smoothstep(0.05, 0.75, b)) + 0.012 * sin(d * 5.0 + f), open);
    float lw = mix(0.0048, 0.0026, x) * (open > 0.5 ? 1.15 : 0.6 + 0.7 * h), v = exp(-sq((m - c) / lw)), soft = exp(-sq((m - c) / (lw * 3.6)));
    float on = mix(0.35 + 0.65 * sq(vn(vec2(d * 2.3, f * 9.0))), smoothstep(0.04, 0.16, b) * fall(0.45, 0.95, b), open);
    vec3 k = f < 1.5 ? sc(0.40, 0.66, 1.0) : mod(f, 3.0) < 0.5 ? sc(1.0, 0.80, 0.52) : mod(f, 3.0) < 1.5 ? sc(0.42, 0.74, 1.0) : sc(0.80, 0.60, 1.0);
    base = mix(base, k, clamp((v * 0.62 + soft * 0.34) * on, 0.0, 1.0)); a = max(a, (v * 0.80 + soft * 0.42) * on);
    glow += k * (v * 0.13 + soft * 0.07) * on;
  }
  // corazón cálido que sale de la bola
  float heart = exp(-sq((m - mid * 0.6 - 0.010 * sin(d * 9.0)) / (0.055 * (1.0 - 0.75 * smoothstep(0.0, 0.7, b))))) * fall(0.12, 0.70, b);
  base = mix(base, sc(1.0, 0.92, 0.76), heart * 0.90); a = max(a, heart * 0.95); glow += sc(1.0, 0.80, 0.55) * heart * 0.20;

  // polvo: tres tamaños de estrella, dentro del brazo y alrededor
  float zone = fall(0.7, 1.9, abs(q)), out1 = fall(0.55, 1.0, abs(m) / HALF_W) * fall(0.70, 1.0, x);
  float s1 = stars(vec2(d, m) * 62.0, 1.0, 0.34) * zone, s2 = stars(vec2(d, m) * 34.0, 5.0, 0.24) * max(zone, out1 * 0.8), s3 = stars(vec2(d, m) * 17.0, 9.0, 0.15) * out1;
  float st = clamp(s1 * 0.85 + s2 + s3, 0.0, 1.0);
  vec3 sk = mix(sc(0.78, 0.88, 1.0), sc(1.0, 0.90, 0.72), step(0.5, h21(floor(vec2(d, m) * 17.0))));
  base = mix(base, sk, st); a = max(a, st * 0.95); glow += sk * st * 0.25;

  // destellos dorados, quietos en el aire: respiran despacio
  float cell = 0.34, ci = floor(d / cell);
  for (int k = -1; k <= 1; k++) {
    float i = ci + float(k), h = h21(vec2(i, 71.0)), sd = mod(i, 2.0) * 2.0 - 1.0;
    vec2 c = vec2((i + 0.2 + 0.6 * h) * cell, sd * (0.075 + 0.115 * h21(vec2(i, 73.0))));
    float g = glint((vec2(d, m) - c) / ((0.045 + 0.045 * h) * (0.86 + 0.14 * sin(t * 2.2 + i * 1.9)))) * step(0.25, h) * fall(0.75, 1.0, x) * smoothstep(0.10, 0.22, b);
    base = mix(base, sc(1.0, 0.90, 0.62), g); a = max(a, g); glow += sc(1.0, 0.72, 0.36) * g * 0.35;
  }

  // estrellas fugaces: salen de la bola por los lados y se quedan atrás, con la cabeza encendida
  for (int i = 0; i < 3; i++) {
    float f = float(i), k = fract(t / 1.7 + 0.42 + f * 0.37), sd = mod(f, 2.0) * 2.0 - 1.0, at = 0.18 + 1.45 * k, len = 0.42 * smoothstep(0.0, 0.3, k) + 0.05;
    float u = (at - b) / len; // 0 en la cabeza, 1 en la cola
    float c = sd * (0.085 + 0.135 * pow(clamp(b / 1.6, 0.0, 1.0), 0.7) + 0.014 * f), on = smoothstep(0.0, 0.12, k) * fall(0.78, 1.0, k);
    float tail = step(0.0, u) * step(u, 1.0) * fall(0.25, 1.0, abs(m - c) / (0.0105 * pow(1.0 - clamp(u, 0.0, 1.0), 0.8) + 0.0012)) * on;
    float head = exp(-dot(vec2(b - at, m - c), vec2(b - at, m - c)) / 0.00016) * on, hz = exp(-dot(vec2(b - at, m - c), vec2(b - at, m - c)) / 0.0011) * on;
    vec3 k1 = mix(sc(1.0, 0.86, 0.60), sc(0.50, 0.72, 1.0), smoothstep(0.05, 0.6, u));
    base = mix(base, k1, tail * (1.0 - 0.55 * clamp(u, 0.0, 1.0))); a = max(a, tail * (1.0 - 0.65 * clamp(u, 0.0, 1.0)));
    base = mix(base, sc(1.0, 0.95, 0.82), clamp(head * 1.4, 0.0, 1.0)); a = max(a, clamp(head * 1.4 + hz * 0.45, 0.0, 1.0));
    glow += sc(1.0, 0.62, 0.28) * hz * 0.45;
  }
  float life = vColor.a * uFade * fall(0.90, 1.0, x) * fall(0.90, 1.0, abs(m) / HALF_W);
  gl_FragColor = compose(base, clamp(a, 0.0, 0.97) * life, glow * life);
}`;

/** Choque: una ventana al espacio sobre la cara del muro, con nebulosa y estrellas; en el suelo, solo polvo (`mark`). */
export const NEBULA_STAMP = `${STARS_GLSL}
float fbm(vec2 p) { return vn(p) * 0.5 + vn(p * 2.1 + 4.7) * 0.27 + vn(p * 4.4 - 2.3) * 0.15 + vn(p * 9.0 + 8.0) * 0.08; }
vec4 mark(vec2 p, float k, float seed, float quiet, vec3 V, vec3 N, vec3 T) {
  float s = k * 1.6, t = uTime * (1.0 - uStill), ground = smoothstep(0.5, 0.9, N.y) * vWall * step(p.y, 0.0);
  vec2 q = p * vec2(1.22, 1.0);
  float r = length(q), an = atan(q.y, q.x);
  float open = mix(1.0 - exp(-s * 7.5), 1.0, uStill), shut = mix(smoothstep(0.60, 1.0, k), smoothstep(0.8, 1.0, k), uStill);
  vec2 drift = q * (1.0 - 0.22 * open) + seed; // el gas se expande desde el golpe
  vec2 warp = vec2(fbm(drift * 1.7 + t * 0.10), fbm(drift * 1.7 + 9.0 - t * 0.08)) - 0.5;
  float gas = fbm(drift * 2.2 + warp * 1.7), fine = fbm(drift * 5.0 - warp * 2.4 + 3.0);
  // borde roto de la ventana
  float edge = 1.05 * open * (1.0 - 0.75 * shut) - r - (gas - 0.5) * 0.70 - (fine - 0.5) * 0.22;
  float body = smoothstep(0.0, 0.30, edge);
  // nebulosa: ámbar en el centro, violeta y magenta alrededor, lenguas azules fuera
  vec3 col = sc(0.055, 0.050, 0.17);
  col = mix(col, sc(0.16, 0.26, 0.72), smoothstep(0.42, 0.78, gas + 0.10 * sin(an * 3.0 + seed)) * 0.95);
  col = mix(col, sc(0.52, 0.26, 0.74), smoothstep(0.44, 0.74, fine * 0.55 + gas * 0.45 + 0.15 * fall(0.1, 0.7, r)) * 0.85);
  col = mix(col, sc(0.96, 0.56, 0.42), fall(0.08, 0.55, r + (fine - 0.5) * 0.8) * 0.66);
  col = mix(col, sc(0.30, 0.62, 0.92), smoothstep(0.62, 0.82, fbm(drift * 2.7 + 20.0)) * 0.55 * smoothstep(0.25, 0.6, r));
  col *= 0.48 + 0.80 * smoothstep(0.25, 0.75, fine);
  // rayos de polvo que salen del golpe
  float ray = pow(vn(vec2(an * 3.4 + seed, 1.0)) * 0.6 + vn(vec2(an * 9.0 - seed, 3.0)) * 0.4, 2.6) * 1.7 * smoothstep(0.02, 0.15, r) * fall(0.15, 0.90 * open, r);
  vec3 rk = mix(sc(1.0, 0.82, 0.66), sc(0.56, 0.66, 1.0), smoothstep(0.15, 0.7, r));
  col = mix(col, rk, clamp(ray * 0.42, 0.0, 0.55));
  float heart = exp(-r * r * 48.0) * mix(1.0 - 0.8 * shut, 0.8, uStill) * (1.0 - 0.75 * quiet); // único fogonazo, limitado por SkinFX
  col = mix(col, sc(1.0, 0.93, 0.80), clamp(heart * 1.1, 0.0, 1.0));
  // estrellas: se quedan un poco más que el gas
  vec2 g = drift * 1.0;
  float st = clamp(stars(g * 26.0, 2.0, 0.36) * 0.8 + stars(g * 14.0, 6.0, 0.30) + stars(g * 7.0, 11.0, 0.18), 0.0, 1.0) * smoothstep(-0.12, 0.06, edge);
  col = mix(col, mix(sc(0.80, 0.90, 1.0), sc(1.0, 0.88, 0.70), h21(floor(g * 7.0))), st);
  // seis destellos dorados
  float gl = 0.0;
  for (int i = 0; i < 6; i++) {
    float f = float(i), h = h21(vec2(f, seed)), a = f * 1.047 + 0.8 * h, on = mix(smoothstep(0.05 + 0.05 * f, 0.12 + 0.05 * f, s), 1.0, uStill) * (1.0 - shut);
    vec2 c = vec2(cos(a) * (0.52 + 0.42 * h21(vec2(seed, f))), sin(a) * (0.30 + 0.16 * h));
    gl = max(gl, glint((q - c) / ((0.10 + 0.10 * h) * (0.90 + 0.10 * sin(t * 2.4 + f * 2.0)) * on + 0.001)) * on);
  }
  col = mix(col, sc(1.0, 0.90, 0.64), gl);
  float a = max(body * 0.96, st * 0.95);
  // en el césped no hay ventana: solo abanico de polvo translúcido y estrellas
  float dust = smoothstep(0.0, 0.7, edge) * (0.10 + 0.85 * clamp(ray * 1.5, 0.0, 1.0)) * fall(0.25, 0.95, r);
  col = mix(col, mix(rk, col, 0.25), ground * (1.0 - st) * 0.75);
  a = mix(a, max(dust, st * 0.90), ground);
  a = max(a, gl);
  float lim = smoothstep(0.0, 0.05, edgeOf()) * fall(0.86, 1.0, max(abs(p.x), abs(p.y))) * fall(0.88, 1.0, k);
  vec3 glow = (sc(1.0, 0.70, 0.45) * heart * 0.25 + rk * clamp(ray, 0.0, 1.0) * body * 0.06 + vec3(0.9, 0.95, 1.0) * st * 0.25 + sc(1.0, 0.74, 0.36) * gl * 0.35 + sc(0.36, 0.34, 1.0) * smoothstep(-0.10, 0.10, edge) * (1.0 - body) * 0.05 * (1.0 - ground)) * (1.0 - 0.6 * shut);
  return compose(col, clamp(a, 0.0, 1.0) * lim, glow * lim);
}`;
