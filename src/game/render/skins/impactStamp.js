import * as THREE from 'three';
import { fxMaterial } from '../finite.js';
import { FX_GLSL, LIQUID_GLSL, NOISE_GLSL } from './mythicGlsl.js';

// Marcas de choque y de hoyo: una sola malla instanciada (una llamada de dibujo). La marca de pared no es un plano: la
// malla se DOBLA sobre el muro (sube por la cara, gira en el canto y sigue por arriba; abajo se extiende por el suelo) y
// se recorta en sus extremos, así que siempre tiene el tamaño del muro. El oro, además, levanta la malla: tiene grosor.
// `update` no crea objetos.
// Las bolas con `look` traen su propia función `mark` y no cargan los dibujos de las demás (`ownFrag`).

export const MAX_STAMPS = 6;
/** Dibujo de cada marca. */
export const STAMP = { vortex: 0, gold: 1, beam: 2, hex: 3, water: 4, mist: 5, prism: 6, aura: 7, claws: 8, shield: 9, own: 20 };
Object.assign(STAMP, { astrolabe: 40, slashes: 41, cutStar: 42 }); // con malla y dibujo propios (stampLooks.js)
Object.assign(STAMP, { neonCracks: 60, crater: 61, iceCrown: 62 });
Object.assign(STAMP, { geode: 80, avalanche: 81 }); // Esmeralda y Cima, igual

const COLS = 30, ROWS = 8; // por tramo: suelo, cara y canto

const FIELD = `
// salpicadura: centro con brazos de punta redonda. >0 dentro (unidades de p)
float uni(float a, float b, float k) { float h = clamp(0.5 + 0.5 * (a - b) / k, 0.0, 1.0); return mix(b, a, h) + k * h * (1.0 - h); }
float goldField(vec2 p, float k, float seed, float onWall, float inner) {
  float t = k * 1.7; // segundos aproximados
  float g = mix(1.0 - exp(-t * 11.0), 1.0, uStill);
  if (inner > 0.0) g *= 1.0 - 0.92 * smoothstep(0.52, 0.97, k) * (1.0 - uStill); // se escurre dentro del hoyo
  g *= 1.0 + 0.10 * exp(-t * 9.0) * sin(t * 26.0); // rebote del líquido al pegarse
  float ang = atan(p.y, p.x);
  float s = (0.40 + 0.035 * sin(ang * 3.0 + seed) + 0.03 * sin(ang * 5.0 - seed * 2.0)) * g - length(p);
  for (int i = 0; i < 11; i++) {
    float f = float(i), h = h21(vec2(f, seed)), h2 = h21(vec2(seed, f + 3.0));
    float an = (f + 0.7 * (h - 0.5)) * 0.5712;
    vec2 dir = vec2(cos(an), sin(an));
    float len = (0.50 + 0.42 * h * h2 + 0.10 * step(0.6, h)) * g;
    vec2 tip = dir * len;
    // en la pared el oro pesa: los brazos de abajo se descuelgan y los de arriba ceden
    tip.y -= onWall * smoothstep(0.12, 1.3, t) * (dir.y < 0.1 ? 0.10 + 0.42 * h2 : 0.05);
    vec2 a = dir * 0.26 * g, ab = tip - a;
    float q = clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-4), 0.0, 1.0);
    float neck = mix(0.105, 0.030 + 0.018 * h, smoothstep(0.0, 0.75, q)); // se estrecha…
    neck += (0.026 + 0.030 * h2) * smoothstep(0.72, 1.0, q);              // …y acaba en gota
    s = uni(s, neck * min(g, 1.0) - length(p - a - ab * q), 0.055);
  }
  if (inner > 0.0) s = min(s, length(p) - inner);
  return s;
}
float relief(float s) { float q = clamp(s / 0.17, 0.0, 1.0); return sqrt(q * (2.0 - q)); }
// escudo heráldico: distancia al borde (>0 dentro), con tres picos arriba y punta abajo
float shieldEdge(vec2 p) {
  float t = clamp((0.05 - p.y) / 0.93, 0.0, 1.0);
  float side = 0.72 * pow(max(0.0, 1.0 - pow(t, 2.1)), 0.80) + 0.035 * smoothstep(0.35, 0.72, p.y);
  float slope = 0.72 * 1.7 * pow(t, 1.1) / max(pow(max(0.0, 1.0 - pow(t, 2.1)), 0.2), 0.35) / 0.93;
  float top = 0.64 + 0.085 * cos(p.x * 8.6);
  return min((side - abs(p.x)) / sqrt(1.0 + slope * slope), (top - p.y) * 0.86);
}
// al estamparse llega grande y se ajusta con un rebote
float slam(float k) { float t = k * 1.6; return mix(1.0 + 0.55 * exp(-t * 24.0) - 0.07 * exp(-t * 9.0) * sin(t * 30.0), 1.0, uStill); }
`;

const VERT = `
attribute vec4 aInfo; // tipo, edad 0..1, semilla, radio del hoyo
attribute vec4 aFit;  // muro: caída hasta el suelo, subida hasta el canto, libre a la izquierda y a la derecha
attribute vec4 aSize; // ancho, alto, fondo del muro, 1 = pared
uniform float uStill;
varying vec2 vP;
flat varying vec4 vI; // constante en toda la marca: interpolada, los redondeos cambiarían el azar en cada píxel
varying vec3 vEnd; // distancia a los extremos del muro (en p)
varying vec3 vN;
varying vec3 vT;
varying vec3 vW;
varying float vWall;
${NOISE_GLSL}
${FIELD}
void main() {
  float q = position.y, w = aSize.x, h = aSize.y;
  vI = aInfo;
  vWall = aSize.w;
  float x = position.x * w, y;
  vec3 P, N;
  vEnd = vec3(9.0);
  if (aSize.w > 0.5) {
    float gd = -aFit.x, tr = aFit.y;
    x = clamp(x, -aFit.z, aFit.w);
    vEnd.xy = vec2(x + aFit.z, aFit.w - x) / (w * 0.5);
    if (q <= 1.0) y = mix(min(-h * 0.5, gd - 0.01), gd, q);
    else if (q <= 2.0) y = mix(gd, tr, q - 1.0);
    else y = mix(tr, tr + clamp(h * 0.5 - tr, 0.02, aSize.z), q - 2.0);
    vEnd.z = (tr + aSize.z - y) / (h * 0.5); // canto de atrás
    float onG = step(q, 0.999), onT = step(2.001, q);
    P = vec3(x, clamp(y, gd, tr), 0.0);
    P.z += onG * (gd - y) - onT * (y - tr);
    N = onG + onT > 0.5 ? vec3(0.0, 1.0, 0.0) : vec3(0.0, 0.0, 1.0);
    if (abs(q - 1.0) < 0.001 || abs(q - 2.0) < 0.001) N = vec3(0.0, 0.7071, 0.7071);
  } else {
    y = (q / 3.0 - 0.5) * h;
    P = vec3(x, y, 0.0);
    N = vec3(0.0, 0.0, 1.0);
  }
  vP = vec2(x / w, y / h) * 2.0;
  float lift = 0.006;
  if (abs(aInfo.x - ${STAMP.gold}.0) < 0.5) {
    float s = min(goldField(vP, aInfo.y, aInfo.z, aSize.w, aInfo.w), min(min(vEnd.x, vEnd.y), vEnd.z));
    lift += relief(s) * 0.052 * (1.0 - 0.6 * smoothstep(0.5, 1.0, aInfo.y));
  }
  if (abs(aInfo.x - ${STAMP.shield}.0) < 0.5) {
    float s = min(shieldEdge(vP / slam(aInfo.y)), min(min(vEnd.x, vEnd.y), vEnd.z));
    lift += 0.018 * smoothstep(0.0, 0.14, s) * (1.0 + 2.5 * exp(-aInfo.y * 40.0) * (1.0 - uStill));
  }
  P += N * lift;
  mat3 B = mat3(modelMatrix * instanceMatrix);
  vN = normalize(B * N);
  vT = normalize(B * vec3(1.0, 0.0, 0.0));
  vec4 wp = modelMatrix * instanceMatrix * vec4(P, 1.0);
  vW = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const FRAG_HEAD = `
uniform float uTime;
uniform float uStill;
varying vec2 vP;
flat varying vec4 vI; // constante en toda la marca: interpolada, los redondeos cambiarían el azar en cada píxel
varying vec3 vEnd;
varying vec3 vN;
varying vec3 vT;
varying vec3 vW;
varying float vWall;
${FX_GLSL}
${LIQUID_GLSL}
${FIELD}
float edgeOf() { return min(min(vEnd.x, vEnd.y), vEnd.z); } // lo que falta hasta el final del muro
`;

const FRAG = `${FRAG_HEAD}
// ---- Horizonte: embudo con profundidad que se abre, gira hacia dentro y se cierra sobre sí mismo
vec4 vortex(vec2 p0, float k, vec3 V, float wall) {
  float open = mix(1.0 - exp(-k * 16.0), 1.0, uStill);
  float shut = mix(smoothstep(0.55, 0.93, k), 0.0, uStill); // absorción final
  shut *= shut;
  float scale = max(0.015, (0.2 + 0.8 * open) * (1.0 - shut));
  // el centro se hunde: se mira a través de la superficie
  vec2 slant = V.xy / max(V.z, 0.38);
  vec2 p = p0;
  for (int i = 0; i < 3; i++) p = p0 - slant * 0.42 * scale * sq(fall(0.0, 0.62, length(p) / scale));
  float r = length(p) / scale, a = atan(p.y, p.x);
  float lr = log(max(r, 0.03));
  float spin = uTime * 6.0 + shut * 14.0;
  float arms = 0.5 + 0.5 * sin(a * 2.0 + lr * 5.5 + spin);
  float fine = vn(vec2(a * 3.0 + lr * 9.0 + spin * 1.4, lr * 5.0)) ;
  fine = mix(fine, 0.5 + 0.5 * sin(a * 9.0 + lr * 21.0 + spin * 2.2), 0.45);
  float R = 0.44;
  float hole = fall(R - 0.10, R, r);
  float ring = exp(-sq((r - R - 0.02) / 0.040));
  float halo = smoothstep(R - 0.02, R + 0.05, r) * fall(0.55, 1.0, r);
  // surcos concéntricos que caen al centro: la pared o el césped parece hundirse
  float groove = pow(0.5 + 0.5 * sin(lr * 13.0 + uTime * 9.0 * (1.0 - uStill) + shut * 20.0), 3.0);
  vec3 glow = fireRamp(clamp((r - R) * 2.3 + 0.08, 0.0, 1.0)) * halo * (0.18 + 0.95 * arms * fine);
  glow += mix(sc(1.0, 0.88, 0.70), sc(0.66, 0.42, 1.0), shut) * ring * (0.8 + 0.5 * arms) * (1.0 + shut * 1.5);
  glow += fireRamp(0.75) * hole * fine * arms * smoothstep(0.24, 0.42, r) * 0.55; // solo el borde del embudo: el fondo es negro
  glow += sc(0.55, 0.32, 1.0) * groove * halo * 0.30;
  float cover = max(hole * 0.97, halo * (0.50 + 0.38 * arms + 0.15 * groove));
  float fade = mix(1.0, fall(0.7, 1.0, k), uStill) * fall(0.90, 1.0, length(p0)) * smoothstep(0.0, 0.16, edgeOf());
  // último destello: el punto en el que desaparece
  float r0 = length(p0);
  float pin = smoothstep(0.84, 0.92, k) * fall(0.93, 1.0, k) * (1.0 - uStill);
  vec3 spark = sc(0.85, 0.72, 1.0) * pin * (exp(-r0 * r0 * 260.0) * 1.6 + 0.0) + sc(0.60, 0.38, 1.0) * smoothstep(0.88, 0.91, k) * fall(0.90, 1.0, k) * (1.0 - uStill) * exp(-sq((r0 - (k - 0.86) * 4.2) * 11.0)) * 0.7; // único anillo, suave
  return compose(mix(sc(0.14, 0.04, 0.32), vec3(0.0), hole), cover * fade * (1.0 - smoothstep(0.90, 0.95, k) * (1.0 - uStill)), glow * fade * (1.0 - smoothstep(0.90, 0.95, k) * (1.0 - uStill)) + spark);
}
// ---- Midas: oro líquido con relieve
vec4 gold(vec2 p, float k, float seed, float inner, vec3 V, vec3 N, vec3 T) {
  float s = min(goldField(p, k, seed, vWall, inner), edgeOf());
  if (s < -0.06) discard;
  const float e = 0.018;
  float h = relief(s);
  float hx = relief(goldField(p + vec2(e, 0.0), k, seed, vWall, inner)) - h, hy = relief(goldField(p + vec2(0.0, e), k, seed, vWall, inner)) - h;
  float rip = vn(p * 9.0 + seed) - 0.5;
  vec3 Bt = cross(N, T);
  vec3 n = normalize(N - (T * hx + Bt * hy) * 5.5 + (T * rip + Bt * (vn(p.yx * 8.0 + seed) - 0.5)) * 0.22);
  float a = smoothstep(0.0, 0.014, s);
  float fade = fall(0.80, 1.0, k);
  // sombra de contacto alrededor, muy estrecha
  float sh = smoothstep(-0.055, 0.0, s) * 0.38;
  vec3 col = goldLit(n, V, 0.72 + 0.28 * h);
  return compose(mix(sc(0.10, 0.06, 0.02), col, a), max(a, sh) * fade, vec3(0.0));
}
// ---- luz que sale del hoyo (de pie, y: 0 suelo, 1 arriba)
vec4 beam(vec2 p, float k, float prism) {
  float y = p.y * 0.5 + 0.5, x = p.x;
  float up = smoothstep(0.0, 0.12, k) * fall(mix(0.40, 0.80, prism), mix(0.85, 1.0, prism), k);
  float spread = mix(0.16 + 0.50 * y, 0.40 + 0.16 * y, prism);
  float edge = fall(0.55, 1.0, abs(x) / spread);
  float rays = 0.45 + 0.55 * vn(vec2(x / spread * 6.0, uTime * 1.3 * (1.0 - uStill))) ;
  float b = edge * rays * pow(1.0 - y, mix(1.7, 0.9, prism)) * up;
  vec3 gold = sc(1.0, 0.78, 0.32);
  vec3 pr = mix(vec3(1.0), 0.55 + 0.45 * cos(6.2832 * (x / spread * 0.45 + y * 0.35 + vec3(0.0, 0.33, 0.67))), 0.55);
  return compose(mix(sc(0.85, 0.50, 0.10), sc(0.62, 0.86, 0.90), prism), b * 0.22, mix(gold, pr, prism) * b * mix(0.40, 0.30, prism));
}
// ---- Platino: escudo de hexágonos que se agrieta
vec4 hexes(vec2 p, float k, float seed) {
  vec2 g = p * 3.3, r = vec2(1.0, 1.732), hf = r * 0.5;
  vec2 a = mod(g, r) - hf, b = mod(g - hf, r) - hf;
  vec2 c = dot(a, a) < dot(b, b) ? a : b, id = floor((g - c) * 4.0 + 0.5) / 4.0; // redondeado: una sola identidad por celda
  float dc = length(id) / 3.3, rnd = h21(id + seed);
  vec2 ac = abs(c);
  float hx = max(dot(ac, vec2(0.5, 0.866)), ac.x) * 2.0; // 0 centro, 1 borde
  // se enciende desde el impacto hacia fuera y se rompe en el mismo orden
  float on = mix(smoothstep(dc * 0.22, dc * 0.22 + 0.05, k), 1.0, uStill);
  float off = fall(0.34 + dc * 0.30 + rnd * 0.12, 0.50 + dc * 0.32 + rnd * 0.14, k);
  float shrink = 0.94 - 0.35 * (1.0 - off);
  float inside = fall(shrink - 0.04, shrink, hx), line = inside * smoothstep(shrink - 0.17, shrink - 0.05, hx);
  // facetas y grietas que nacen en el centro del escudo
  float fac = floor((atan(c.y, c.x) + 3.1416) / 1.0472);
  float shade = 0.35 + 0.65 * h21(vec2(fac, rnd * 31.0));
  float ca = atan(p.y, p.x);
  float crack = fall(0.0, 0.05, abs(vn(vec2(ca * 3.5 + seed, length(p) * 5.0)) - 0.5)) * smoothstep(0.08, 0.22, k) * fall(0.35, 0.95, length(p));
  float edge = fall(0.72, 0.95, length(id) / 3.3 + rnd * 0.12);
  vec3 hue = 0.62 + 0.38 * cos(6.2832 * (rnd * 0.6 + p.x * 0.35 + p.y * 0.25 + vec3(0.0, 0.33, 0.67)));
  float al = on * off * edge * smoothstep(0.0, 0.05, edgeOf());
  vec3 base = mix(sc(0.42, 0.58, 0.72), hue * hue, 0.45) * (0.45 + 0.7 * shade);
  vec3 glow = (hue * line * 0.75 + vec3(1.0) * crack * inside * 0.7 + vec3(0.9, 1.0, 1.0) * exp(-k * 22.0) * inside * 0.6 * (1.0 - uStill)) * al;
  return compose(base, al * clamp(inside * 0.52 + line * 0.35, 0.0, 0.9), glow);
}
// ---- Marea: lámina de agua con ondas y espuma
vec4 water(vec2 p, float k, float seed, float inner, vec3 V, vec3 N, vec3 T) {
  float r = length(p), a = atan(p.y, p.x);
  float g = mix(1.0 - exp(-k * 7.0), 1.0, uStill);
  float lim = g * (0.80 + 0.10 * sin(a * 3.0 + seed) + 0.08 * sin(a * 7.0 - seed));
  if (inner > 0.0) lim = mix(lim, inner, smoothstep(0.55, 0.97, k) * (1.0 - uStill)); // vuelve al hoyo
  float s = min(lim - r, edgeOf());
  if (inner > 0.0) s = min(s, r - inner);
  float body = smoothstep(0.0, 0.03, s);
  float swirl = a * 2.0 * step(0.001, inner) - uTime * 3.0;
  float wv = sin(r * 26.0 + swirl), n1 = vn(p * 7.0 + seed + uTime * 0.6), n2 = vn(p.yx * 7.0 - uTime * 0.5);
  vec3 n = normalize(N + (T * (n1 - 0.5) + cross(N, T) * (n2 - 0.5)) * 0.9 + (T * cos(a) + cross(N, T) * sin(a)) * wv * 0.22);
  float foam = clamp(fall(0.0, 0.10, s) * smoothstep(0.35, 0.6, vn(p * 13.0 + seed)) + smoothstep(0.78, 0.98, 0.5 + 0.5 * wv) * smoothstep(0.52, 0.7, n1) * 0.8, 0.0, 1.0);
  return waterLit(n, V, foam, body * fall(0.55, 1.0, k) * 0.85);
}
// ---- Ánima: en el muro, ondas de seda donde cruza el fantasma; en el hoyo, luz lechosa que rebosa en niebla
vec4 mist(vec2 p, float k, float seed, float inner) {
  float r = length(p), g = mix(1.0 - exp(-k * 5.0), 1.0, uStill), t = uTime * 0.35;
  float n = vn(p * 3.2 + seed + t) * 0.6 + vn(p * 7.0 - t * 1.4 + seed) * 0.4;
  float end = fall(0.55, 1.0, k) * smoothstep(0.0, 0.2, edgeOf());
  vec3 cy = sc(0.36, 0.90, 0.98), vi = sc(0.70, 0.54, 1.0), c = mix(cy, vi, smoothstep(0.3, 0.7, n));
  if (inner > 0.0) {
    float q = r / inner, disc = fall(0.94, 1.0, q), sw = smoothstep(0.32, 0.68, vn(p / inner * 1.5 + vec2(t * 1.6, -t) + seed));
    vec3 milk = mix(mix(vi, cy, sw * 0.6), vec3(1.0), 0.22 * fall(0.0, 0.9, q)) * 0.80;
    float rim = exp(-sq((q - 1.0) / 0.09)), lit = min(1.0, g * 1.4) * end;
    float haze = (1.0 - disc) * fall(inner, mix(inner, 1.0, g), r + (n - 0.5) * 0.35) * (0.4 + 0.6 * n);
    return compose(mix(c * 0.8, milk, disc), lit * max(disc * 0.92, haze * 0.40), (milk * milk * disc * 0.10 + mix(vi, vec3(1.0), 0.4) * rim * 0.45 + c * haze * 0.16) * lit);
  }
  // muro: bruma suave, sin anillos ni borde
  float veil = fall(0.0, 0.25 + 0.65 * g, r + (n - 0.5) * 0.45) * fall(0.55, 0.95, r) * end;
  return compose(mix(c, vec3(1.0), 0.45), veil * 0.42, c * veil * 0.05);
}
// resplandor suave que sale del hoyo de las almas
vec4 aura(vec2 p, float k) {
  float y = p.y * 0.5 + 0.5, x = p.x / (0.52 + 0.30 * y);
  float up = smoothstep(0.0, 0.15, k) * fall(0.55, 1.0, k);
  float streak = 0.45 + 0.55 * vn(vec2(x * 5.0 + 3.0, y * 1.6 - uTime * 0.9));
  float b = fall(0.35, 1.0, abs(x)) * smoothstep(0.0, 0.34, y) * pow(1.0 - y, 1.5) * 1.5 * streak * up;
  vec3 c = mix(sc(0.72, 0.60, 1.0), sc(0.45, 0.93, 1.0), 0.5 + 0.5 * sin(x * 3.0 + uTime));
  return compose(c * 0.8, b * 0.22, c * c * b * 0.09);
}
// ---- Dragón: cuatro zarpazos hondos con el borde al rojo que se van enfriando
vec4 claws(vec2 p, float k, float seed) {
  float t = k * 1.55, cool = mix(smoothstep(0.10, 0.75, k), 0.25, uStill), end = fall(0.80, 1.0, k) * smoothstep(0.0, 0.05, edgeOf());
  vec3 base = vec3(0.0), glow = vec3(0.0);
  float cover = 0.0, frame = fall(0.80, 1.0, max(abs(p.x), abs(p.y)));
  float ca = cos(0.52), sa = sin(0.52);
  for (int i = 0; i < 4; i++) {
    float f = float(i), h = h21(vec2(f, seed));
    vec2 q = p - vec2(-0.56 + 0.37 * f, 0.10 - 0.10 * abs(f - 1.2) + 0.05 * h);
    q = vec2(q.x * ca - q.y * sa, q.y * ca + q.x * sa); // inclinados, como un golpe de arriba abajo
    float L = 0.80 - 0.10 * abs(f - 1.2) - 0.06 * h, a = q.y / L;
    q.x -= 0.10 * a * a - 0.03 * sin(a * 5.0 + f);
    // la garra baja de arriba abajo, una detrás de otra
    float done = mix(clamp((t - 0.022 * f) / 0.11, 0.0, 1.0), 1.0, uStill);
    float cut = smoothstep(0.0, 0.10, a - (1.0 - 2.0 * done) + 0.02);
    float rag = (vn(vec2(q.y * 13.0, f * 7.0 + seed + step(0.0, q.x) * 3.0)) - 0.5) * 0.045 + (vn(vec2(q.y * 34.0, f * 5.0 - seed + step(0.0, q.x) * 9.0)) - 0.5) * 0.020;
    float w = 0.088 * pow(max(0.0, 1.0 - pow(abs(a), 1.7)), 0.8) * (0.85 + 0.3 * h) * cut;
    float s = w - abs(q.x) + rag * smoothstep(0.0, 0.05, w);
    if (abs(a) > 1.0) s = -length(vec2(q.x, (abs(a) - 1.0) * L));
    float in1 = smoothstep(0.0, 0.012, s), rim = exp(-sq((s - 0.004) / 0.013)) * cut * step(0.003, w), far = exp(min(s, 0.0) * 20.0) * cut * frame;
    // fondo: una cara de la grieta en sombra, la otra iluminada, y un hilo de lava dentro
    float depth = clamp(s / 0.05, 0.0, 1.0), lava = exp(-sq((q.x - 0.012) / (0.016 + 0.008 * sin(q.y * 21.0 + f)))) * depth * (0.55 + 0.45 * vn(vec2(q.y * 11.0 - uTime * 0.8, f)));
    vec3 pit = mix(sc(0.42, 0.07, 0.03), sc(0.10, 0.012, 0.01), depth) * (q.x > 0.0 ? 1.25 : 0.7);
    float c1 = max(in1 * 0.98, far * 0.40);
    base = mix(base, mix(sc(0.16, 0.05, 0.03), pit, in1), c1);
    cover = max(cover, c1);
    vec3 hot = mix(sc(1.0, 0.90, 0.50), sc(1.0, 0.36, 0.05), smoothstep(0.0, 0.55, cool + (1.0 - depth) * 0.25));
    glow += hot * rim * (1.35 - 0.85 * cool) + mix(hot, sc(1.0, 0.26, 0.03), 0.85) * lava * in1 * (1.1 - 0.85 * cool);
    glow += sc(1.0, 0.30, 0.04) * far * (1.0 - in1) * 0.55 * (1.0 - cool);
  }
  // pavesas pegadas al muro
  vec2 g = p * 9.0, id = floor(g);
  float e = step(0.90, h21(id + seed)) * fall(0.05, 0.22, length(fract(g) - 0.5)) * fall(0.4, 0.95, length(p)) * (1.0 - smoothstep(0.0, 0.5, k)) * smoothstep(0.03, 0.08, k);
  glow += sc(1.0, 0.55, 0.12) * e * (1.0 - uStill);
  return compose(base, cover * end, glow * end);
}
// ---- Rey: escudo esmaltado en rojo con hojas de oro y un rubí tallado
float leafArc(vec2 q, vec2 c, float R, float a0, float a1, float w) {
  // hoja curva: arco de círculo con el bulto al principio y una cola larga que acaba en punta
  q -= c;
  float a = atan(q.y, q.x), m = 0.5 * (a0 + a1), hw = 0.5 * (a1 - a0), d = mod(a - m + 3.1416, 6.2832) - 3.1416, u = d / hw;
  return w * 1.25 * sin(3.1416 * pow(clamp(u * 0.5 + 0.5, 0.0, 1.0), 0.55)) - abs(length(q) - R) - step(1.0, abs(u)) * 0.2;
}
float petal(vec2 q, vec2 a, vec2 b, float w) {
  vec2 d = b - a; float t = clamp(dot(q - a, d) / dot(d, d), 0.0, 1.0);
  return w * sin(3.1416 * pow(t, 0.75)) - length(q - a - d * t);
}
float ornament(vec2 p) {
  vec2 q = vec2(abs(p.x), p.y);
  float s = petal(p, vec2(0.0, 0.27), vec2(0.0, 0.60), 0.075);                          // flor de lis
  s = max(s, leafArc(q, vec2(0.165, 0.350), 0.092, 0.2, 3.7, 0.046));
  s = max(s, leafArc(q, vec2(0.420, 0.330), 0.125, 0.3, 3.3, 0.050));                    // hojas de arriba
  s = max(s, petal(q, vec2(0.26, 0.20), vec2(0.50, 0.33), 0.048));
  s = max(s, leafArc(q, vec2(0.400, 0.050), 0.130, -2.4, 1.2, 0.054));                   // costados
  s = max(s, leafArc(q, vec2(0.330, -0.190), 0.130, -2.7, 0.8, 0.054));
  s = max(s, leafArc(q, vec2(0.175, -0.390), 0.115, -2.9, 0.7, 0.048));                  // abajo
  s = max(s, petal(p, vec2(0.0, -0.27), vec2(0.0, -0.70), 0.062));
  return s;
}
// gema hexagonal alta: 0 centro, 1 borde
float hexa(vec2 p) { vec2 q = abs(p) / vec2(0.200, 0.250); return max(q.x, q.y * 0.78 + q.x * 0.42); }
float shieldH(vec2 p) {
  float d = shieldEdge(p), g = hexa(p - vec2(0.0, 0.0));
  float b = smoothstep(0.0, 0.035, d) * fall(0.095, 0.135, d);
  float o = smoothstep(0.0, 0.040, ornament(p)) * smoothstep(0.135, 0.16, d) * step(1.22, g);
  float z = smoothstep(1.30, 1.20, g) * smoothstep(0.98, 1.08, g);
  return max(max(b * 1.0, o * 0.75), z * 1.1);
}
vec4 shield(vec2 p0, float k, float seed, vec3 V, vec3 N, vec3 T) {
  vec2 p = p0 / slam(k);
  float t = k * 1.6, d = shieldEdge(p), lim = edgeOf();
  float on = mix(smoothstep(0.0, 0.03, t), 1.0, uStill);
  float body = smoothstep(0.0, 0.014, min(d, lim));
  const float e = 0.010;
  float h = shieldH(p);
  vec3 B = cross(N, T);
  vec2 dh = vec2(shieldH(p + vec2(e, 0.0)) - h, shieldH(p + vec2(0.0, e)) - h);
  // abombado y con las hojas en relieve
  vec3 n = normalize(N + T * p.x * 0.45 + B * (p.y * 0.30 + 0.35) - (T * dh.x + B * dh.y) * 2.6);
  vec3 L = normalize(SUN), R = reflect(-V, n);
  float g = hexa(p);
  vec3 red = mix(sc(0.42, 0.01, 0.04), sc(0.80, 0.05, 0.10), clamp(0.45 + 0.55 * n.y + 0.25 * vn(p * 4.0 + seed), 0.0, 1.0));
  red += sc(1.0, 0.55, 0.55) * pow(max(dot(R, L), 0.0), 18.0) * 0.30;
  float metal = smoothstep(0.10, 0.35, h);
  vec3 col = mix(red * (1.0 - 0.45 * smoothstep(0.0, 0.10, h) * (1.0 - metal)), goldLit(n, V, 0.75 + 0.3 * h), metal);
  if (g < 1.02) {
    // rubí: mesa central y seis facetas
    vec2 q = p / vec2(0.200, 0.250);
    float fac = floor((atan(q.y, q.x) + 3.1416 + 0.52) / 1.0472), table = fall(0.50, 0.54, g);
    float sh = mix(0.30 + 0.70 * h21(vec2(fac, 4.0)), 0.80 + 0.35 * (q.y - q.x), table);
    col = mix(sc(0.40, 0.0, 0.05), sc(1.0, 0.10, 0.22), clamp(sh, 0.0, 1.0)) * (0.75 + 0.5 * sh);
    col += sc(1.0, 0.62, 0.66) * (exp(-sq((g - 0.52) / 0.030)) * 0.40 + table * smoothstep(0.25, 0.0, abs(q.x + q.y * 0.6 - 0.18)) * 0.28);
    col *= 0.55 + 0.45 * fall(0.92, 1.02, g);
  }
  // un solo brillo que cruza el escudo tras el golpe
  float sweep = (1.0 - uStill) * exp(-sq((p.x * 0.8 + p.y * 0.6 + 1.3 - (t - 0.16) * 6.0) / 0.13)) * step(0.16, t);
  // al irse se deshace en polvo de oro, de fuera adentro
  float gone = mix(smoothstep(0.74, 1.0, k), 0.0, uStill), grain = vn(p * 16.0 + seed) * 0.6 + vn(p * 41.0 - seed) * 0.4;
  float keep = grain + d * 0.9 - gone * 1.75 + 0.10;
  float edge = gone > 0.0 ? fall(0.0, 0.14, keep) : 0.0, still = mix(1.0, fall(0.8, 1.0, k), uStill);
  float a = body * smoothstep(0.0, 0.03, keep) * on * still;
  // sombra pegada al muro y luz del impacto alrededor
  float sh = smoothstep(-0.085, 0.0, min(shieldEdge(p + vec2(-0.02, 0.05)), lim)) * 0.45 * on * still * fall(0.05, 0.55, gone);
  float halo = exp(-max(-d, 0.0) * 13.0) * (1.0 - body) * exp(-t * 7.0) * (1.0 - uStill) * smoothstep(0.0, 0.06, lim) * fall(0.78, 1.0, max(abs(p0.x), abs(p0.y)));
  col = mix(col, sc(1.0, 0.86, 0.40) * 1.3, edge);
  return compose(mix(sc(0.05, 0.02, 0.02), col, a), max(a, sh), sc(1.0, 0.74, 0.28) * halo * 0.9 + sc(1.0, 0.92, 0.70) * sweep * a * (0.25 + 0.55 * metal));
}
void main() {
  float kind = vI.x, k = vI.y;
  vec3 N = normalize(vN), T = normalize(vT - N * dot(vT, N)), V = normalize(cameraPosition - vW);
  if (kind < 0.5) {
    if (edgeOf() <= 0.0) discard;
    gl_FragColor = vortex(vP, k, vec3(dot(V, T), dot(V, cross(N, T)), dot(V, N)), vWall);
  } else if (kind < 1.5) gl_FragColor = gold(vP, k, vI.z, vI.w, V, N, T);
  else if (kind < 2.5) gl_FragColor = beam(vP, k, 0.0);
  else if (kind < 3.5) gl_FragColor = hexes(vP, k, vI.z);
  else if (kind < 4.5) gl_FragColor = water(vP, k, vI.z, vI.w, V, N, T);
  else if (kind < 5.5) gl_FragColor = mist(vP, k, vI.z, vI.w);
  else if (kind < 6.5) gl_FragColor = beam(vP, k, 1.0);
  else if (kind < 7.5) gl_FragColor = aura(vP, k);
  else if (kind < 8.5) gl_FragColor = claws(vP, k, vI.z);
  else gl_FragColor = shield(vP, k, vI.z, V, N, T);
}`;

/**
 * Fragmento con un solo dibujo, el de la bola: `look` define
 * `vec4 mark(vec2 p, float k, float seed, float quiet, vec3 V, vec3 N, vec3 T)`. p: -1..1; k: edad 0..1; quiet: 1 = sin
 * fogonazo (ya ha habido otro hace nada).
 */
const ownFrag = (look) => `${FRAG_HEAD}
${look}
void main() {
  vec3 N = normalize(vN), T = normalize(vT - N * dot(vT, N)), V = normalize(cameraPosition - vW);
  if (edgeOf() <= 0.0) discard;
  gl_FragColor = mark(vP, vI.y, vI.z, vI.w, V, N, T);
}`;

/** Rejilla con tres tramos (suelo, cara, canto) que comparten las filas del pliegue: y va de 0 a 3. */
function foldGeometry() {
  const geo = new THREE.BufferGeometry(), rows = ROWS * 3;
  const pos = new Float32Array((COLS + 1) * (rows + 1) * 3), idx = [];
  for (let j = 0, o = 0; j <= rows; j++) for (let i = 0; i <= COLS; i++) {
    pos[o++] = i / COLS - 0.5; pos[o++] = j / ROWS; pos[o++] = 0;
    if (i < COLS && j < rows) { const a = j * (COLS + 1) + i, b = a + COLS + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(idx);
  return geo;
}

export class ImpactStamp {
  /** `look`: malla y dibujo propios de una bola (stampLooks.js); sin él, los comunes. */
  constructor(scene, max = MAX_STAMPS, look = null) {
    const n = (this.max = Math.min(max, MAX_STAMPS));
    this.next = 0;
    this.alive = 0;
    this.age = new Float32Array(n).fill(1); // 1 = libre
    this.rate = new Float32Array(n);
    this.geo = typeof look === 'object' && look ? look.geometry(foldGeometry()) : foldGeometry();
    const attr = () => new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('aInfo', (this.info = attr()));
    this.geo.setAttribute('aFit', (this.fit = attr()));
    this.geo.setAttribute('aSize', (this.size = attr()));
    this.mat = fxMaterial({
      uniforms: { uTime: { value: 0 }, uStill: { value: 0 } },
      // `look` en texto: dibujo propio sobre la malla común (tipo STAMP.own). Objeto: malla y dibujo propios (stampLooks.js)
      vertexShader: typeof look === 'object' && look ? look.vert(VERT) : VERT, fragmentShader: !look ? FRAG : typeof look === 'string' ? ownFrag(look) : look.frag,
      transparent: true, depthWrite: typeof look === 'object' && !!look, premultipliedAlpha: true, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6,
    });
    this.obj = new THREE.InstancedMesh(this.geo, this.mat, n);
    this.obj.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.obj.frustumCulled = false;
    this.obj.visible = false;
    this.obj.renderOrder = 2;
    this.m = new THREE.Matrix4();
    this.ax = new THREE.Vector3();
    this.ay = new THREE.Vector3();
    this.az = new THREE.Vector3();
    for (let i = 0; i < n; i++) this.#hide(i);
    scene.add(this.obj);
  }

  #hide(i) {
    this.obj.setMatrixAt(i, this.m.makeScale(0, 0, 0));
    this.obj.instanceMatrix.needsUpdate = true;
  }

  #put(kind, x, y, z, nx, ny, nz, w, h, lifeSec, seed, inner) {
    const i = this.next;
    this.next = (i + 1) % this.max;
    const az = this.az.set(nx, ny, nz).normalize();
    if (Math.abs(az.y) > 0.9) this.ax.set(1, 0, 0);
    else this.ax.set(0, 1, 0).cross(az).normalize();
    this.ay.crossVectors(az, this.ax);
    this.obj.setMatrixAt(i, this.m.makeBasis(this.ax, this.ay, az).setPosition(x, y, z));
    this.obj.instanceMatrix.needsUpdate = true;
    this.age[i] = 0;
    this.rate[i] = 1 / lifeSec;
    this.info.setXYZW(i, kind, 0, seed, inner);
    this.info.needsUpdate = this.fit.needsUpdate = this.size.needsUpdate = true;
    this.size.setXYZW(i, w, h, 0, 0);
    this.obj.visible = true;
    return i;
  }

  /** Marca plana w × h centrada en (x, y, z), mirando a (nx, ny, nz). `inner`: hoyo, en fracción del semiancho. */
  emit(kind, x, y, z, nx, ny, nz, w, h, lifeSec, seed = 0, inner = 0) {
    this.#put(kind, x, y, z, nx, ny, nz, w, h, lifeSec, seed, inner);
  }

  /**
   * Marca pegada a un muro. (x, y, z): punto de la cara; (nx, nz): su normal; `drop` y `rise`: lo que falta hasta el
   * suelo y hasta el canto; `depth`: fondo del muro; `left` y `right`: muro libre a cada lado.
   */
  emitWall(kind, x, y, z, nx, nz, w, h, lifeSec, seed, drop, rise, depth, left, right, quiet = 0) {
    const i = this.#put(kind, x, y, z, nx, 0, nz, w, h, lifeSec, seed, quiet);
    this.fit.setXYZW(i, Math.max(0, drop), Math.max(0.01, rise), left, right);
    this.size.setXYZW(i, w, h, depth, 1);
  }

  update(t, dt, still) {
    if (!this.obj.visible) return;
    let alive = 0;
    for (let i = 0; i < this.max; i++) {
      if (this.age[i] >= 1) continue;
      this.age[i] = Math.min(1, this.age[i] + dt * this.rate[i]);
      this.info.setY(i, this.age[i]);
      if (this.age[i] >= 1) this.#hide(i);
      else alive++;
    }
    this.alive = alive;
    this.obj.visible = alive > 0;
    this.info.needsUpdate = true;
    this.mat.uniforms.uTime.value = still ? 0 : t % 200;
    this.mat.uniforms.uStill.value = still ? 1 : 0;
  }

  clear() {
    for (let i = 0; i < this.max; i++) if (this.age[i] < 1) {
      this.age[i] = 1;
      this.#hide(i);
    }
    this.alive = 0;
    this.next = 0;
    this.obj.visible = false;
  }

  dispose() {
    this.obj.removeFromParent();
    this.obj.dispose();
    this.geo.dispose();
    this.mat.dispose();
  }
}
