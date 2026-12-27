import { MeshKit } from './meshKit.js';
import { RIBBON_HEAD } from './mythicGlsl.js';
import { SHINE_GLSL, cards, crystal, holeSolid, ribbonFrame, smooth, spring, stampLook, starCards } from './jewelKit.js';

// Diamante (diamond). Estela: haz de facetas transparentes con destellos de arcoíris. Choque: estrella blanca, muro
// facetado y esquirlas talladas. Hoyo: anillo de rombos de cristal que flota sobre un haz de arcoíris.

// ---------------------------------------------------------------- estela
/** Ancho de la cinta para `fx.trail.width`. */
export const DIAMANTE_WIDTH = 2.35;

/** Facetas: franjas de cuadros de esquinas desplazadas, partidos en cuatro triángulos. Todas las aristas son rectas. */
const FACETS = `
float jog(vec2 i, float seed) { return 0.62 * (h21(i + seed) - 0.5); }
// p en celdas. x, w: azar del triángulo; y: distancia a la arista más cercana; z: sombra de la cara
vec4 facets(vec2 p, float seed) {
  float i = floor(p.x), fx = p.x - i, j = floor(p.y);
  // fila: sus bordes van inclinados de una columna a otra
  float y0 = j + mix(jog(vec2(i, j), seed), jog(vec2(i + 1.0, j), seed), fx);
  if (p.y < y0) j -= 1.0;
  else if (p.y >= j + 1.0 + mix(jog(vec2(i, j + 1.0), seed), jog(vec2(i + 1.0, j + 1.0), seed), fx)) j += 1.0;
  vec2 id = vec2(i, j), k[4];
  k[0] = vec2(0.0, jog(id, seed)); k[1] = vec2(1.0, jog(id + vec2(1.0, 0.0), seed));
  k[2] = vec2(1.0, 1.0 + jog(id + 1.0, seed)); k[3] = vec2(0.0, 1.0 + jog(id + vec2(0.0, 1.0), seed));
  vec2 c = 0.25 * (k[0] + k[1] + k[2] + k[3]) + 0.42 * (vec2(h21(id + seed + 3.0), h21(id.yx + seed + 7.0)) - 0.5), q = p - id - c;
  float e = 1.0, tri = 0.0;
  for (int n = 0; n < 4; n++) {
    vec2 a = k[n] - c, b = k[n == 3 ? 0 : n + 1] - c, o = q - a, s = b - a;
    if (a.x * q.y - a.y * q.x >= 0.0 && b.x * q.y - b.y * q.x < 0.0) tri = float(n) + 1.0;
    e = min(e, length(q - a * clamp(dot(q, a) / dot(a, a), 0.0, 1.0)));
    e = min(e, length(o - s * clamp(dot(o, s) / dot(s, s), 0.0, 1.0)));
  }
  return vec4(h21(id * 1.7 + tri * 3.3 + seed), e, mod(tri + i + j, 2.0), h21(id + tri * 9.1 - seed));
}
`;

export const DIAMANTE_RIBBON = `${RIBBON_HEAD}${ribbonFrame(DIAMANTE_WIDTH)}
${FACETS}
void over(inout vec3 c, inout float a, vec3 k, float m) { c = mix(c, k, m); a = max(a, m); }
void main() {
  float x = vUv.x, m = (vUv.y * 2.0 - 1.0) * HALF_W, d = vDist, b = max(uHead - vDist, 0.0);
  float px = max(fwidth(m), 0.0012), pd = fwidth(d), t = uTime;
  float hw = mix(0.105, 0.190, smoothstep(0.0, 0.85, x)), w = m / hw, aw = abs(w); // el haz se abre
  float beam = smoothstep(-px, px, hw - abs(m));
  // facetas grandes con otras más finas detrás
  vec2 tilt = vec2(m * 0.86 + d * 0.38, d * 0.86 - m * 0.50); // la talla va al sesgo
  vec4 f = facets(tilt / vec2(0.115, 0.150), 3.0), g = facets(tilt.yx / vec2(0.095, 0.070) + 0.3, 11.0);
  // cada cara se enciende y se apaga despacio al cambiar el ángulo
  float lit = 0.5 + 0.5 * sin(f.x * 6.2832 + d * 1.3 + t * 1.6), lit2 = 0.5 + 0.5 * sin(g.x * 6.2832 - t * 1.2);
  float tone = clamp(0.62 * smoothstep(0.15, 0.85, lit) + 0.24 * f.z + 0.24 * lit2 + 0.06, 0.0, 1.0);
  vec3 col = mix(sc(0.46, 0.55, 0.72), sc(0.97, 0.99, 1.0), tone);
  float irid = step(0.56, f.w); // solo algunas caras parten la luz
  vec3 hue = rainbow(dot(vec2(m, d), vec2(5.0, 2.2)) + f.x);
  col = mix(col, mix(hue, vec3(1.0), 0.22), irid * (0.30 + 0.34 * (1.0 - tone)));
  float fine = fall(0.02, 0.06, max(pd, px));
  float edge = fall(0.006, 0.030 + px * 5.0, f.y), edge2 = fall(0.0, 0.05, g.y) * fine;
  col = mix(col, vec3(1.0), edge * 0.62 + edge2 * 0.16);
  col = mix(col, sc(0.36, 0.45, 0.62), fall(0.03, 0.10, f.y) * (1.0 - edge) * 0.25 * fine); // relieve junto a la arista
  float rim = beam * smoothstep(1.0 - (0.010 + px) / hw, 1.0, aw);
  col = mix(col, vec3(1.0), rim * 0.9);
  // transparente: más cristal junto a la bola, más aire al final
  float a = beam * (mix(0.95, 0.58, smoothstep(0.0, 0.75, x)) * (0.72 + 0.28 * tone) + 0.18 * edge + 0.3 * rim);
  a = max(a, fall(1.0, 1.45, aw) * 0.20); // sombra
  col = mix(sc(0.16, 0.24, 0.26), col, beam);
  vec3 glow = vec3(0.0);

  // abanicos de arcoíris que se escapan por los lados
  float sd = sign(m), sp = 0.62, off = sd > 0.0 ? 0.1 : 0.6, id = floor(d / sp + off), h = h21(vec2(id, sd));
  vec2 q = vec2((d / sp + off - id - 0.5) * sp, abs(m) - hw * 0.55);
  float along = q.y * 0.80 - q.x * 0.60, across = q.x * 0.80 + q.y * 0.60;
  float fan = fall(0.015, 0.034 + 0.10 * max(along, 0.0), abs(across)) * smoothstep(0.0, 0.05, along) * fall(0.07, 0.20, along) * step(0.25, h) * smoothstep(0.15, 0.4, b);
  vec3 band = mix(rainbow(across / (0.055 + 0.16 * max(along, 0.0)) * 0.8 + 0.45), vec3(1.0), 0.22);
  col = mix(col, band, fan * 0.75 * (1.0 - 0.5 * beam)); a = max(a, fan * 0.62);
  glow += band * fan * 0.10;

  // cristales sueltos: rombos tallados que acompañan al haz
  sp = 0.37; off = sd > 0.0 ? 0.35 : 0.85; id = floor(d / sp + off); h = h21(vec2(id + 5.0, sd)); float h2 = h21(vec2(sd, id - 5.0));
  q = vec2((d / sp + off - id - 0.5 - (h2 - 0.5) * 0.4) * sp, m - sd * (0.205 + 0.035 * h + 0.008 * sin(t * 2.0 + id)));
  float an = (h - 0.5) * 1.9 + 0.25 * sin(t * 1.3 + id), ca = cos(an), sa = sin(an);
  q = vec2(q.x * ca - q.y * sa, q.y * ca + q.x * sa) / (0.034 + 0.026 * h2);
  float gemD = 1.0 - (abs(q.x) + abs(q.y) * 1.75), ps = px / 0.045, body = smoothstep(-ps, ps, gemD) * step(0.22, h) * smoothstep(0.14, 0.3, b);
  float core = step(abs(q.x) + abs(q.y) * 1.75, 0.46);
  float face = mix(0.35 + 0.30 * step(0.0, q.x) + 0.35 * step(0.0, q.y), 0.92, core);
  vec3 gc = mix(sc(0.50, 0.60, 0.76), vec3(1.0), face);
  gc = mix(gc, rainbow(q.x * 0.5 + q.y * 0.6 + h), 0.26);
  gc = mix(gc, vec3(1.0), fall(0.0, 0.10, abs(gemD - 0.54)) * 0.6);
  gc = mix(gc, sc(0.52, 0.62, 0.80), fall(0.0, 0.10 + ps, gemD) * 0.6);
  over(col, a, gc, body);

  // destellos blancos en los vértices, lentos y a destiempo
  vec2 gd = vec2(d / 0.150, m / 0.120 + 0.5), ic = floor(gd);
  h = h21(ic + 3.0); h2 = h21(ic.yx + 9.0);
  float tw = pow(0.5 + 0.5 * sin(t * (2.0 + 2.5 * h) + h2 * 6.2832), 2.0) * 0.75 + 0.25;
  vec2 q2 = (fract(gd) - 0.5 - 0.26 * (vec2(h, h2) - 0.5)) * vec2(0.150 * 0.62, 0.120) / (0.026 + 0.040 * h2 * h2);
  float st = star4(q2) * step(0.40, h) * tw * smoothstep(0.10, 0.25, b);
  over(col, a, vec3(1.0), st);
  glow += sc(0.85, 0.94, 1.0) * st * 0.30;

  float life = vColor.a * uFade * fall(0.62, 1.0, x) * fall(0.95, 1.0, abs(vUv.y * 2.0 - 1.0));
  gl_FragColor = compose(col, clamp(a, 0.0, 0.97) * life, glow * life);
}`;

// ---------------------------------------------------------------- choque
const STAMP_LIFE = 1.3, SHARDS = 13;

/** Esquirlas: cada una es una pieza con su azar; el vuelo lo calcula el shader. */
function shards() {
  const kit = new MeshKit();
  for (let i = 0; i < SHARDS; i++) {
    const s = [1.35, 0.70, 1.05, 0.55, 0.85][i % 5];
    crystal(kit, [0, 0, 0], [0.032 * s, 0.076 * s, 0.017 * s], [i, (i * 0.618 + 0.21) % 1], (i * 0.37) % 1, 0.016 * s);
  }
  return kit.build();
}

export const DIAMANTE_STAMP = stampLook({
  life: STAMP_LIFE,
  pieces: shards,
  move: `
void piece(inout vec3 p, inout vec3 n) {
  float t = aInfo.y * LIFE, on = 1.0 - uStill, i = aRig.x, h = aRig.y, h2 = h21(vec2(i, 4.0)), h3 = h21(vec2(i, 9.0 + floor(aInfo.z)));
  float a = 0.30 + i * 2.39996, born = mix(smoothstep(0.0, 0.07, t), 1.0, uStill), gone = smoothstep(0.80, 1.0, aInfo.y);
  // sale disparada del punto de choque, se frena en el aire y cae
  float go = (1.0 - exp(-t * 5.5)) * (0.24 + 0.26 * h), fly = mix(go, 0.24 + 0.15 * h, uStill);
  vec3 o = vec3(cos(a) * fly * 1.15, sin(a) * fly * 0.85 + 0.09, 0.05 + (0.12 + 0.34 * h2) * (1.0 - exp(-t * 4.0) * on)) * roomy();
  float drop = 0.62 * t * t * on;
  if (aSize.w > 0.5) o.y = max(o.y - drop, -aFit.x + 0.018); else { o.xy *= 1.15; o.z = max(o.z + 0.16 - drop, 0.018); }
  float still = aSize.w > 0.5 ? step(o.y, -aFit.x + 0.02) : step(o.z, 0.02);
  float spin = (1.0 - exp(-t * 2.6)) * (3.0 + 5.0 * h3) * on;
  mat3 M = rotZ(a - 1.5708 + 0.35 * spin * (h2 - 0.5)) * rotY(0.5 + spin) * rotX((h3 - 0.5) * 0.9 + 0.3 * spin * h);
  p = M * p * born * (1.0 - gone) * mix(1.0, 0.8, still) * aSize.y / 0.86 + o;
  n = M * n;
}`,
  mark: `
${FACETS}
vec4 mark(vec2 p, float t, float k, float seed) {
  float r = length(p), a = atan(p.y, p.x), on = 1.0 - uStill, lim = smoothstep(0.0, 0.05, edgeOf());
  // el muro queda facetado alrededor del golpe, como cristal, y las caras se apagan de fuera adentro
  vec2 cell = vec2(p.x * 0.86 + p.y * 0.38, p.y * 0.86 - p.x * 0.50) / vec2(0.27, 0.30) + 40.0;
  vec4 f = facets(cell, floor(seed));
  float grow = mix(1.0 - exp(-t * 14.0), 1.0, uStill), out1 = (0.62 + 0.30 * h21(vec2(floor(a * 3.0), 2.0))) * grow;
  float keep = fall(out1 - 0.05, out1, r + 0.34 * (f.x - 0.5)) * fall(0.55, 0.95, k + 0.35 * r * (1.0 - uStill) + 0.12 * f.w - 0.10);
  float tone = clamp(0.30 * f.z + 0.35 + 0.35 * sin(f.x * 6.2832 + t * 2.0 * on), 0.0, 1.0), ed = fall(0.01, 0.045, f.y);
  vec3 hue = rainbow(f.x + p.x * 0.4 - p.y * 0.3);
  vec3 base = mix(mix(sc(0.46, 0.55, 0.70), sc(0.96, 0.98, 1.0), tone), hue, step(0.55, f.w) * 0.34);
  base = mix(base, vec3(1.0), ed * 0.85);
  float cover = keep * (0.42 + 0.22 * tone + 0.35 * ed);
  // estrella: núcleo blanco y rayos largos con el canto partido en colores. Un solo destello
  float pop = mix(1.0 - exp(-t * 26.0), 0.0, uStill), fade = exp(-max(t - 0.12, 0.0) * 4.6) * pop * (1.0 - 0.75 * vI.w), ray = 0.0;
  vec3 split = vec3(0.0);
  for (int j = 0; j < 2; j++) {
    float n = j == 0 ? 9.0 : 17.0, u = (a / 6.2832 + 0.5) * n + float(j) * 0.35, id = floor(u), h = h21(vec2(mod(id, n), seed + float(j) * 5.0));
    float da = (fract(u) - 0.5 + (h - 0.5) * 0.45) / n * 6.2832 * r, L = (j == 0 ? 0.62 + 0.42 * h : 0.28 + 0.34 * h) * (0.55 + 0.45 * pop);
    float wide = (j == 0 ? 0.075 : 0.045) * pow(max(0.0, 1.0 - r / L), 1.25);
    ray = max(ray, fall(wide * 0.35, wide + 0.004, abs(da)) * step(r, L));
    float halo = fall(wide, wide * 2.4 + 0.022, abs(da)) * fall(L * 0.55, L * 1.05, r) * smoothstep(0.10, 0.35, r);
    split = max(split, rainbow(da / (wide * 2.4 + 0.03) * 0.55 + 0.5) * halo);
  }
  float core = exp(-r * r * 60.0) * 1.5 + exp(-r * r * 12.0) * 0.22;
  float burst = clamp(ray + core, 0.0, 1.0) * fade, fan = max(split.r, max(split.g, split.b)) * fade;
  base = mix(base, split / max(fan / max(fade, 1e-3), 0.05), clamp(fan * 1.2, 0.0, 1.0));
  base = mix(base, vec3(1.0), burst);
  cover = max(max(cover, burst), fan * 0.85);
  float shade = fall(0.30, 1.0, r) * 0.28 * (1.0 - k) * grow; // apaga un poco el muro: el blanco se lee de día
  base = mix(sc(0.20, 0.25, 0.34), base, clamp(cover / max(max(cover, shade), 1e-3), 0.0, 1.0));
  cover = max(cover, shade);
  float end = lim * fall(0.86, 1.0, k) * fall(0.88, 1.04, max(abs(p.x), abs(p.y)));
  return compose(base, min(cover, 1.0) * end, (vec3(0.85, 0.94, 1.0) * burst * 0.25 + split * fade * 0.12) * end);
}`,
  lit: `
  glow += vec3(0.9, 0.96, 1.0) * exp(-t * 10.0) * 0.5 * (1.0 - uStill);`,
});

// ---------------------------------------------------------------- hoyo
const LIFE = 1.78, BIG = 12;

/** Rombos: `aRig.x`, su sitio en el anillo (0..1); `aRig.y`, 0 grande o 1 pequeño. */
function diamondRing() {
  const kit = new MeshKit();
  for (let i = 0; i < BIG; i++) {
    const s = [1.0, 0.74, 0.86, 0.70][i % 4];
    // grande: tallado en ocho caras por lado, con cintura
    crystal(kit, [0, 0, 0], [0.026, 0.104 * s, 0.070 * s], [i / BIG, 0], i * 0.37, 0.0, 4);
    crystal(kit, [0, 0, 0], [0.036, 0.056 * s, 0.036 * s], [i / BIG, 0], i * 0.37 + 0.4, 0.0, 4); // mesa que sobresale por delante y por detrás
    const q = 0.40 + 0.12 * (i % 3);
    crystal(kit, [0, 0, 0], [0.016, 0.090 * q, 0.056 * q], [(i + 0.5) / BIG, 1], i * 0.53, 0.0, 4);
  }
  return kit.build();
}

export const DIAMANTE_PROP = {
  life: LIFE,
  solid: holeSolid({
    geometry: diamondRing,
    uniforms: 'uniform float uRise;\nuniform float uWide;\nuniform float uTurn;\nuniform float uGone;\nuniform float uFlash;',
    move: `
void piece(inout vec3 p, inout vec3 n) {
  float at = aRig.x, small = aRig.y;
  // salen del hoyo uno tras otro en espiral y flotan en anillo
  float k = clamp(uRise * 1.9 - at * 0.9, 0.0, 1.0); k = 1.0 - pow(1.0 - k, 3.0);
  float a = at * 6.2832 + uTurn + (1.0 - k) * 2.6, bob = sin(at * 18.85 + uTurn * 3.2);
  float R = mix(0.10, 0.385 - 0.030 * small, k) * uWide;
  mat3 M = rotY(-a) * rotZ(0.10 * bob) * rotY((1.0 - k) * 5.0 + 0.30 * bob);
  p = M * p * smoothstep(0.02, 0.35, k) * (1.0 - uGone);
  n = M * n;
  p += vec3(cos(a) * R, mix(-0.34, 0.160 - 0.030 * small + 0.016 * bob, k) + 0.34 * uGone * (0.6 + 0.4 * bob), sin(a) * R);
}`,
    lit: `
  col = mix(col, vec3(1.0), uGone * 0.7) + rainbow(vL.x + vY * 2.0) * uFlash * 0.30;
  col *= mix(0.72, 1.0, smoothstep(0.02, 0.30, abs(dot(N, V)))); // canto en sombra: se recorta sobre el césped`,
  }),
  fx: {
    geometry: () => cards([
      { at: [0, 0, 0], kind: 0.4, size: [0.62, 0.62] },
      { at: [0, 0, 0], kind: 0, size: [0.34, 0.74], cols: 10 },
      ...starCards(24, 2, 0.26, 0.52, 0.42),
    ]),
    vert: `
attribute vec4 aCard;
attribute vec2 aSize;
varying vec4 vK;
varying float vA;
void main() {
  vK = aCard; vA = 1.0;
  float K = length(modelMatrix[0].xyz);
  if (aCard.z > 1.5) {
    float h = h21(vec2(aCard.w, 2.0)), born = 0.12 + 1.05 * h21(vec2(aCard.w, 5.0)), age = uStill > 0.5 ? 0.5 : (uT - born) / (0.40 + 0.25 * h);
    vA = age > 0.0 && age < 1.0 ? sin(age * 3.1416) : 0.0;
    if (uStill > 0.5) vA *= step(0.6, h);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    mv.xy += aCard.xy * (0.024 + 0.060 * h * h) * vA * K;
    gl_Position = projectionMatrix * mv;
    return;
  }
  if (aCard.z > 0.2) { gl_Position = projectionMatrix * modelViewMatrix * vec4(aCard.x * aSize.x, 0.007, aCard.y * aSize.y, 1.0); return; }
  float y = aCard.y * 0.5 + 0.5;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(-0.02 - 0.10 * y, y * aSize.y - 0.01, aCard.x * mix(0.225, aSize.x, y), 1.0);
}`,
    frag: `
uniform float uBeam;
uniform float uRise;
uniform float uWide;
uniform float uTurn;
uniform float uGone;
varying vec4 vK;
varying float vA;
${SHINE_GLSL}
// arcoíris de izquierda a derecha: rojo, ámbar, verde, cian, violeta
vec3 prism(float x) {
  vec3 c = mix(sc(0.98, 0.42, 0.46), sc(1.0, 0.84, 0.36), smoothstep(0.05, 0.30, x));
  c = mix(c, sc(0.46, 0.92, 0.50), smoothstep(0.30, 0.50, x));
  c = mix(c, sc(0.40, 0.84, 0.98), smoothstep(0.50, 0.70, x));
  return mix(c, sc(0.82, 0.50, 0.98), smoothstep(0.72, 0.95, x));
}
void main() {
  float t = uT * (1.0 - uStill);
  if (vK.z > 1.5) {
    float s = star4(vK.xy) * vA;
    if (s < 0.01) discard;
    gl_FragColor = compose(mix(sc(0.70, 0.84, 1.0), vec3(1.0), s), s * 0.95, sc(0.85, 0.94, 1.0) * s * 0.30);
  } else if (vK.z > 0.2) {
    // suelo: hoyo encendido, sombra del anillo y haces de arcoíris que se abren hacia fuera
    float r = length(vK.xy) * 0.62, a = atan(vK.y, -vK.x) / 6.2832 + 0.5;
    float disc = fall(0.215, 0.238, r) * uBeam;
    vec3 inside = mix(vec3(1.0), prism(clamp(0.5 - vK.y * 0.62 / 0.44, 0.0, 1.0)), 0.35 + 0.45 * smoothstep(0.0, 0.2, r));
    float n = 11.0, u = a * n, id = floor(u), h = h21(vec2(id, 6.0)), da = (fract(u) - 0.5) / n * 6.2832 * r;
    float w = 0.010 + 0.040 * smoothstep(0.30, 0.60, r), len = 0.45 + 0.16 * h;
    float ray = fall(w * 0.6, w, abs(da)) * smoothstep(0.40, 0.46, r) * fall(len - 0.04, len + 0.05, r) * step(0.35, h) * uBeam;
    float spot = 0.5 + 0.5 * cos((atan(vK.y, vK.x) - uTurn) * 12.0);
    float sh = fall(0.02, 0.075, abs(r - 0.395 * uWide - 0.01)) * (0.10 + 0.34 * smoothstep(0.25, 0.9, spot)) * smoothstep(0.4, 0.9, uRise) * step(0.24, r) * (1.0 - uGone);
    vec3 c = mix(sc(0.04, 0.10, 0.05), mix(prism(da / w * 0.5 + 0.5), vec3(1.0), 0.12), clamp(ray * 1.6, 0.0, 1.0));
    c = mix(c, inside, disc);
    float al = max(max(sh, ray * 0.75), disc * 0.88);
    if (al < 0.01) discard;
    gl_FragColor = compose(c, al, inside * disc * 0.03);
  } else {
    float y = vK.y * 0.5 + 0.5, x = vK.x;
    float rays = vn(vec2(x * 6.0 + 3.0, t * 0.7)) * 0.6 + vn(vec2(x * 15.0, t * 0.9 + 5.0)) * 0.4;
    float b = fall(0.62, 1.0, abs(x)) * pow(1.0 - y, 1.15) * smoothstep(0.0, 0.16, y) * (0.55 + 0.95 * smoothstep(0.2, 0.8, rays)) * uBeam;
    vec3 c = mix(prism(0.5 - x * 0.62), vec3(1.0), 0.14 + 0.45 * fall(0.0, 0.40, y));
    gl_FragColor = compose(c, min(0.88, b * 0.98), c * b * 0.05);
  }
}`,
  },
  uniforms: () => ({ uRise: { value: 0 }, uWide: { value: 1 }, uTurn: { value: 0 }, uGone: { value: 0 }, uFlash: { value: 0 }, uBeam: { value: 0 } }),
  pose(u, t, life, still) {
    if (still) {
      u.uRise.value = 1; u.uWide.value = 1; u.uTurn.value = 0.2; u.uGone.value = u.uFlash.value = 0; u.uBeam.value = 0.8;
      return;
    }
    const out = smooth(life - 0.36, life - 0.03, t);
    u.uRise.value = Math.min(1, t / 0.72);
    u.uWide.value = 0.82 + 0.18 * spring((t - 0.45) / 0.4) + 0.10 * out;
    u.uTurn.value = 1.6 * (1 - Math.exp(-t * 2.4)) + 0.55 * t;
    u.uGone.value = out;
    u.uFlash.value = smooth(0.62, 0.74, t) * (1 - smooth(0.74, 1.15, t)) + out;
    u.uBeam.value = smooth(0.0, 0.25, t) * (1 - smooth(life - 0.34, life - 0.03, t));
  },
};
