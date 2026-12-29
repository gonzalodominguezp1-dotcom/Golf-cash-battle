import { BALL_R } from '../../physics.js';
import { RIBBON_HEAD } from './mythicGlsl.js';

// Supernova Solar: estela y choque. La llamarada son lenguas opacas naranjas (se ven sobre césped claro) con el corazón
// blanco pegado a la bola, y dos protuberancias que nacen a los lados, se curvan y se cierran sobre la llama.

/** Ancho de la cinta para `fx.trail.width` (RibbonTrail lo multiplica por 0,12 para el semiancho). */
export const NOVA_WIDTH = 2.35;

/** Del rojo del borde al blanco del corazón. */
export const FIRE_GLSL = `
vec3 fireCol(float h) {
  vec3 c = mix(sc(0.80, 0.13, 0.02), sc(1.0, 0.40, 0.04), smoothstep(0.0, 0.34, h));
  c = mix(c, sc(1.0, 0.72, 0.16), smoothstep(0.30, 0.62, h));
  return mix(c, sc(1.0, 0.98, 0.84), smoothstep(0.62, 1.0, h));
}
`;

export const NOVA_RIBBON = `${RIBBON_HEAD}
${FIRE_GLSL}
uniform float uHead;
const float HALF_W = ${(NOVA_WIDTH * 0.12).toFixed(4)};
const float BALL = ${BALL_R.toFixed(3)};
// arco que nace en la llama, sale hacia fuera y vuelve a ella. q: x hacia atrás, y hacia fuera; k: vida 0..1. >0 dentro
float loopArc(vec2 q, float k, out float u) {
  vec2 r = vec2(0.135 + 0.045 * k, 0.074 + 0.012 * k);
  q.y -= r.y; q /= r;
  float a = atan(q.y, -q.x) + 0.95; // 0 en el pie, junto a la llama; crece hacia fuera y luego hacia atrás
  a = a < 0.0 ? a + 6.2832 : a;
  u = a / mix(1.6, 5.3, smoothstep(0.0, 0.55, k));
  if (u > 1.0) return -1.0;
  float w = 0.0245 * pow(sin(3.1416 * pow(u, 0.72)), 0.8);
  return w - abs(length(q) - 1.0 + 0.24 * u * u) * r.y * (1.0 + 0.5 * abs(cos(a - 0.95)));
}
void main() {
  float x = vUv.x, m = (vUv.y * 2.0 - 1.0) * HALF_W, b = max(uHead - vDist, 0.0), t = uTime;
  float taper = 1.0 - smoothstep(0.10, 0.96, x) * 0.72;
  // la llama entera serpentea, anclada al aire, y el calor la hace temblar
  float s0 = 0.062 * smoothstep(0.2, 1.0, b) * sin((uHead - b) * 4.4 + t * 1.7);
  float warp = (vn(vec2(b * 6.0 - t * 6.0, m * 8.0)) - 0.5) * 0.040 + (vn(vec2(b * 15.0 - t * 11.0, m * 22.0 + 5.0)) - 0.5) * 0.013;
  float y = m - s0 + warp * smoothstep(0.02, 0.2, b);

  // lenguas anchas que se despegan del tronco, se curvan hacia fuera y acaban en punta; entre ellas queda hueco
  float best = -1.0, heat = 0.0;
  for (int i = 0; i < 6; i++) {
    float f = float(i), way = mod(f, 2.0) * 2.0 - 1.0, h = h21(vec2(f, 3.0)), len = 0.46 + 0.22 * h, v = (b - t * (0.80 + 0.30 * h)) / len + f * 0.37;
    float id = floor(v), u = v - id, h2 = h21(vec2(id, f));
    float c = way * taper * (0.012 + 0.036 * h2 + (0.055 + 0.120 * h2) * u * u * (1.35 - 0.55 * u) + 0.022 * sin(u * 8.0 + h2 * 6.28) * u);
    float w = (0.040 + 0.024 * h2) * taper * pow(max(0.0, 1.0 - u), 0.62) * smoothstep(0.0, 0.34, u);
    float d = w - abs(y - c) * (1.0 - 0.25 * u) - 0.05 * (smoothstep(0.80, 1.0, u) + fall(0.0, 0.12, u));
    best = max(best, d);
    // un filo amarillo por dentro de cada lengua
    float vein = exp(-sq((y - c + way * w * 0.25) / (0.010 + 0.10 * w)));
    heat = max(heat, clamp(d / 0.050, 0.0, 1.0) * 0.34 + vein * smoothstep(0.0, 0.010, d) * (0.48 - 0.34 * u));
  }
  // tronco continuo con una veta que serpentea dentro
  float thick = 0.046 * taper * (0.62 + 0.42 * vn(vec2(b * 5.0 - t * 5.0, 2.0))) * smoothstep(1.0, 0.78, x), trunk = thick - abs(y);
  best = max(best, trunk);
  heat = max(heat, clamp(trunk / 0.05, 0.0, 1.0) * 0.30 + exp(-sq((y - thick * 0.55 * sin(b * 11.0 - t * 5.0)) / 0.016)) * smoothstep(0.0, 0.012, trunk) * mix(0.56, 0.22, x));
  // junto a la bola la abrazan llamas que se peinan hacia atrás
  float lick = vn(vec2(m * 30.0, b * 6.0 - t * 5.0)) * 0.65 + vn(vec2(m * 64.0, b * 15.0 - t * 8.0)) * 0.35;
  float collar = BALL * 1.16 * sqrt(max(0.0, 1.0 - sq(b / 0.46))) * (0.52 + 0.72 * lick) - abs(m);
  best = max(best, collar * 0.6); heat = max(heat, clamp(collar * 8.0, 0.0, 0.72));
  // corazón blanco: cuña que sale de la bola y se afila
  float core = 0.074 * pow(max(0.0, 1.0 - b / 0.62), 0.8) * (0.75 + 0.45 * vn(vec2(b * 9.0 - t * 9.0, 7.0))) - abs(y * 0.9);
  float white = smoothstep(-0.012, 0.030, core);
  heat = max(heat, white);

  // dos arcos que se cierran, uno a cada lado, desfasados
  float ring = -1.0, ringHeat = 0.0;
  for (int i = 0; i < 2; i++) {
    float f = float(i), k = fract(t / 1.5 + 0.34 + 0.5 * f), sd = f * 2.0 - 1.0, al;
    float at = 0.36 + 0.60 * k + 0.10 * f;
    float d = loopArc(vec2(b - at, (m - s0 * 0.7) * sd - 0.030), k, al);
    d -= 0.022 * (1.0 - smoothstep(0.0, 0.10, k) * fall(0.84, 1.0, k)); // nace y se apaga afinándose
    if (d > ring) { ring = d; ringHeat = 0.28 + 0.62 * smoothstep(0.0, 0.016, d) - 0.22 * al; }
  }

  // pavesas alargadas a los lados
  vec2 g = vec2((b - t * 0.9) * 5.5, m * 21.0), id = floor(g), fr = fract(g) - 0.5;
  float h3 = h21(id), fleck = step(0.80, h3) * (0.30 * (0.5 + 0.5 * h21(id + 9.0)) - length(vec2(fr.x * 0.9 + fr.y * 0.3, fr.y * 1.6 + (h3 - 0.9) * 2.0))) * smoothstep(0.12, 0.3, b);
  fleck *= step(0.05, abs(m)) * fall(0.85, 1.0, x);

  float flame = smoothstep(0.0, 0.007, best), arc = smoothstep(0.0, 0.004, ring), fl = smoothstep(0.0, 0.05, fleck);
  // capas: resplandor oscuro de contorno, llama, arcos y pavesas
  float near = exp(-max(-max(best, ring), 0.0) * 60.0) * smoothstep(0.02, 0.20, b); // sin canto recto donde empieza la cinta
  vec3 base = mix(sc(0.62, 0.12, 0.01), fireCol(heat), flame);
  float a = max(near * 0.42, flame * mix(0.96, 0.80, x));
  base = mix(base, fireCol(ringHeat), arc); a = max(a, arc * 0.96);
  base = mix(base, sc(1.0, 0.74, 0.20), fl); a = max(a, fl * 0.95);
  float life = vColor.a * uFade * fall(0.88, 1.0, x) * fall(0.80, 1.0, abs(vUv.y * 2.0 - 1.0));
  vec3 glow = sc(1.0, 0.42, 0.06) * near * 0.16 + fireCol(heat) * flame * 0.10 + sc(1.0, 0.70, 0.25) * arc * 0.16 + vec3(1.0, 0.92, 0.75) * white * flame * 0.35;
  gl_FragColor = compose(base, clamp(a, 0.0, 0.98) * life, glow * life);
}`;

/** Choque: fogonazo blanco con rayos y un anillo de fuego con púas que se abre pegado al muro (`mark`, impactStamp.js). */
export const NOVA_STAMP = `${FIRE_GLSL}
// púa curva: >0 dentro. a: ángulo desde su eje; r: radio; R: raíz; L: largo (negativo, hacia dentro)
float thorn(float a, float r, float R, float L, float w, float bend) {
  float u = (r - R) / L;
  if (u < 0.0 || u > 1.0) return -1.0;
  return w * pow(1.0 - max(u, 0.0), 1.35) - abs(a - bend * u * u) * r;
}
vec4 mark(vec2 p, float k, float seed, float quiet, vec3 V, vec3 N, vec3 T) {
  float t = k * 1.3, r = length(p), an = atan(p.y, p.x) / 6.2832 + 0.5;
  float grow = mix(1.0 - exp(-t * 13.0), 1.0, uStill), cool = mix(smoothstep(0.12, 0.85, k), 0.30, uStill);
  float R = 0.56 * grow + 0.05 * cool;
  float wob = vn(vec2(p.x * 5.0 + seed, p.y * 5.0 - uTime * 1.4)) - 0.5;
  float thin = mix(1.0, 0.35, smoothstep(0.45, 1.0, k));
  // anillo ondulado, más grueso por tramos
  float ring = (0.030 + 0.026 * vn(p * 4.0 + seed)) * thin - abs(r - R - wob * 0.055);
  // púas: largas hacia fuera, cortas hacia dentro
  float sp = -1.0;
  for (int j = -1; j <= 1; j++) {
    float n = 13.0, c = floor(an * n) + float(j), id = mod(c, n), h = h21(vec2(id, seed)), h2 = h21(vec2(seed, id + 4.0));
    float a = (an - (c + 0.5 + 0.55 * (h - 0.5)) / n) * 6.2832, burst = mix(smoothstep(0.0, 0.10, t - 0.02 * h), 1.0, uStill) * mix(1.0, 0.45, cool);
    sp = max(sp, thorn(a, r, R + wob * 0.055, (0.12 + 0.18 * h2 + 0.20 * step(0.62, h)) * burst, 0.052 * thin, 0.22 * (h2 - 0.5)));
    sp = max(sp, thorn(a + 0.06, r, R + wob * 0.055, -(0.07 + 0.10 * h2) * burst, 0.034 * thin, 0.10));
  }
  // fogonazo: rayos blancos desde el punto de choque, cortos y desiguales
  float ray = -1.0;
  for (int j = -1; j <= 1; j++) {
    float n = 17.0, c = floor(an * n) + float(j), id = mod(c, n), h = h21(vec2(id + 30.0, seed));
    float a = (an - (c + 0.5 + 0.5 * (h - 0.5)) / n) * 6.2832;
    ray = max(ray, thorn(a, r, 0.10 * grow, (0.14 + 0.34 * h * h) * grow, 0.045, 0.0));
  }
  float pop = mix(exp(-t * 5.5), 0.0, uStill) * (1.0 - 0.75 * quiet); // único fogonazo, limitado por SkinFX
  float hot = mix(exp(-t * 2.4), 0.5, uStill);
  ray = max(ray, 0.115 * grow - r);
  float star = smoothstep(0.0, 0.02, ray) * fall(0.35, 0.9, k), ball = fall(0.05, 0.34 * grow, r + wob * 0.05);
  // chapa quemada dentro del anillo: base opaca que se ve de día
  float disc = fall(R - 0.02, R + 0.02, r), grain = vn(p * 9.0 + seed) * 0.6 + vn(p * 23.0 - seed) * 0.4;
  float inner = disc * (0.34 + 0.30 * smoothstep(0.25 * R, R, r) + 0.22 * grain * fall(0.1, 0.6, r));
  float body = max(smoothstep(0.0, 0.012, ring), smoothstep(0.0, 0.010, sp));
  float depth = clamp(max(ring / 0.030, sp / 0.030), 0.0, 1.0), near = exp(min(ring, 0.0) * 15.0);
  // chispas que salen disparadas
  vec2 g = vec2(an * 34.0, (r - t * 0.9) * 5.0), gi = floor(g), gf = fract(g) - 0.5;
  float dart = step(0.80, h21(vec2(mod(gi.x, 34.0), gi.y) + seed)) * fall(0.12, 0.34, length(vec2(gf.x * 1.5, gf.y * 0.55))) * smoothstep(0.25, 0.45, r) * fall(0.80, 0.98, r) * fall(0.15, 0.42, k) * (1.0 - uStill);
  // se deshace en rescoldos
  float keep = mix(smoothstep(0.0, 0.10, grain - (smoothstep(0.55, 1.0, k) * 1.25 - 0.14)), fall(0.7, 1.0, k), uStill);
  float lim = smoothstep(0.0, 0.05, edgeOf()) * fall(0.90, 1.0, max(abs(p.x), abs(p.y)));

  vec3 base = mix(sc(0.30, 0.05, 0.02), sc(0.86, 0.30, 0.06), clamp(ball * hot + grain * 0.25 * hot, 0.0, 1.0));
  float a = max(inner * mix(0.95, 0.55, cool), near * 0.45);
  float heat = clamp(0.36 + 0.64 * depth - 0.42 * cool, 0.0, 1.0);
  base = mix(base, fireCol(heat), body); a = max(a, body * 0.97);
  float sh = max(clamp(ray / 0.035, 0.0, 1.0) * smoothstep(0.03, 0.14, r), 1.6 * fall(0.0, 0.15, r)); // el centro, el más blanco
  base = mix(base, fireCol(clamp(0.45 + 0.55 * sh - 0.5 * cool, 0.0, 1.0)), star); a = max(a, star * 0.95);
  float w = clamp(ball * (0.35 + pop) * hot * 1.3, 0.0, 1.0);
  base = mix(base, sc(1.0, 0.97, 0.84), w); a = max(a, w * 0.98);
  base = mix(base, sc(1.0, 0.80, 0.30), dart); a = max(a, dart * 0.9);
  vec3 glow = sc(1.0, 0.45, 0.07) * near * (0.42 - 0.30 * cool) + sc(1.0, 0.86, 0.60) * body * depth * 0.22 * (1.0 - cool)
    + sc(1.0, 0.80, 0.50) * exp(-r * r * 9.0) * pop * 0.9 + sc(1.0, 0.40, 0.05) * disc * grain * 0.22 * hot;
  return compose(base, clamp(a, 0.0, 1.0) * keep * lim, glow * keep * lim);
}`;
