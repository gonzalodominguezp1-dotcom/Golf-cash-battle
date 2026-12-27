import { FINITE_GLSL } from '../finite.js';

// GLSL común de los efectos de las bolas míticas. Todos mezclan con alfa premultiplicado: en una sola llamada caben la
// base oscura u opaca (se ve sobre césped claro) y el brillo aditivo encima.
/** Ruido: vale también para el vertex shader. */
export const NOISE_GLSL = `
float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float sq(float x) { return x * x; }
float fall(float lo, float hi, float x) { return 1.0 - smoothstep(lo, hi, x); }
float vn(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
`;

export const FX_GLSL = `${NOISE_GLSL}${FINITE_GLSL}
vec3 sc(float r, float g, float b) { return pow(vec3(r, g, b), vec3(2.2)); }
// base con cobertura a + brillo sumado
vec4 compose(vec3 base, float a, vec3 glow) {
  // con alfa fuera de 0..1 la mezcla resta luz al fondo
  a = fxBad(a) ? 0.0 : clamp(a, 0.0, 1.0);
  return vec4(linearToOutputTexel(vec4(fxFinite(base), 1.0)).rgb * a + linearToOutputTexel(vec4(fxFinite(glow), 1.0)).rgb, a);
}
// naranja pálido -> naranja -> rosa -> violeta
vec3 fireRamp(float x) {
  vec3 c = mix(sc(1.0, 0.91, 0.78), sc(1.0, 0.62, 0.30), smoothstep(0.0, 0.3, x));
  c = mix(c, sc(1.0, 0.30, 0.55), smoothstep(0.3, 0.6, x));
  return mix(c, sc(0.48, 0.36, 1.0), smoothstep(0.6, 1.0, x));
}
`;

/** Superficies líquidas con reflejos (normal N y vista V en el mundo): oro fundido y agua. */
export const LIQUID_GLSL = `
const vec3 SUN = vec3(-0.41, 0.82, 0.40);
vec3 goldLit(vec3 N, vec3 V, float occl) {
  vec3 R = reflect(-V, N);
  float up = R.y + 0.10 * sin(R.x * 6.0 + R.z * 4.0);
  // horizonte falso: suelo tostado, franja encendida y cielo claro, como un metal pulido al aire libre
  vec3 c = mix(sc(0.58, 0.33, 0.07), sc(0.93, 0.64, 0.15), smoothstep(-0.55, 0.05, up));
  c = mix(c, sc(1.0, 0.80, 0.28), smoothstep(0.05, 0.45, up));
  c = mix(c, sc(1.0, 0.95, 0.68), smoothstep(0.62, 0.92, up));
  float f = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 4.0);
  c += sc(1.0, 0.82, 0.42) * f * 0.35 + sc(1.0, 0.97, 0.82) * pow(max(dot(R, SUN), 0.0), 60.0) * 1.4;
  return c * occl;
}
vec4 waterLit(vec3 N, vec3 V, float foam, float alpha) {
  vec3 R = reflect(-V, N);
  float f = pow(1.0 - abs(dot(N, V)), 2.5);
  vec3 base = mix(sc(0.03, 0.30, 0.42), sc(0.10, 0.72, 0.74), clamp(0.5 + 0.5 * N.y, 0.0, 1.0));
  base = mix(base, sc(0.93, 1.0, 1.0), foam);
  vec3 glow = sc(0.45, 0.95, 1.0) * f * 0.55 + vec3(1.0) * pow(max(dot(R, SUN), 0.0), 50.0) * 0.9;
  return compose(base, alpha * clamp(0.62 + 0.38 * f + foam, 0.0, 1.0), glow * alpha);
}
`;



export const RIBBON_HEAD = `
uniform float uTime;
uniform float uFade;
varying vec4 vColor;
varying vec2 vUv;   // x: 0 en la bola, 1 en la punta; y: a lo ancho
varying float vDist; // metros recorridos: el dibujo queda anclado al aire y no salta
${FX_GLSL}
// hilo fino de grosor w centrado en c
float thread(float y, float c, float w) { return exp(-sq((y - c) / w)); }
`;

/** Horizonte: humo violeta que se afina, núcleo negro y dos hilos de fuego que se trenzan. */
export const HORIZON_RIBBON = `${RIBBON_HEAD}
void main() {
  float x = vUv.x, y = vUv.y * 2.0 - 1.0;
  float d = vDist;
  // humo: filamentos largos que ondulan, más deshechos hacia la punta
  float warp = (vn(vec2(d * 1.6, uTime * 0.7)) - 0.5) * 0.5 * smoothstep(0.05, 0.6, x);
  float yy = y - warp;
  float fil = vn(vec2(d * 2.2 - uTime * 0.6, yy * 5.0)) * 0.6 + vn(vec2(d * 5.0 + 7.0, yy * 11.0 - uTime * 0.5)) * 0.4;
  float width = mix(0.92, 0.14, pow(x, 0.75)) * mix(0.55, 1.0, smoothstep(0.0, 0.05, x)); // nace tras la bola y termina en punta
  float body = fall(width * 0.55, width, abs(yy) + (fil - 0.5) * 0.35);
  float coreW = width * mix(0.30, 0.42, smoothstep(0.0, 0.3, x));
  float core = fall(coreW * 0.55, coreW, abs(yy)) * smoothstep(0.0, 0.10, x);
  float edge = exp(-sq((abs(yy) - coreW * 1.15) / (width * 0.20)));
  float amp = mix(0.80, 0.20, x) * smoothstep(-0.02, 0.06, x);
  float ph = d * 5.2 - uTime * 2.2;
  float s1 = amp * sin(ph), s2 = amp * sin(ph + 3.1416);
  float w = mix(0.075, 0.045, x);
  float t1 = thread(y, s1, w), t2 = thread(y, s2, w);
  // el que pasa por detrás del núcleo se apaga
  float front1 = 0.55 + 0.45 * cos(ph), front2 = 0.55 - 0.45 * cos(ph);
  t1 *= mix(1.0, front1, core); t2 *= mix(1.0, front2, core);
  float life = vColor.a * uFade * (1.0 - smoothstep(0.82, 1.0, x));
  vec3 fire = mix(sc(1.0, 0.82, 0.55), sc(1.0, 0.33, 0.52), smoothstep(0.0, 0.7, x));
  // junto a la bola, lenguas de fuego que salen del anillo
  float tongue = fall(0.0, 0.22, x) * body * fil;
  vec3 glow = fire * (t1 + t2) * 0.95 + sc(0.52, 0.22, 1.0) * edge * (0.35 + 0.75 * fil) * 0.75 * (1.0 - core * 0.7)
    + sc(1.0, 0.45, 0.42) * tongue * 0.9;
  float a = clamp(max(body * (0.45 + 0.4 * fil), core * 0.96) + (t1 + t2) * 0.35, 0.0, 0.97);
  vec3 base = mix(sc(0.20, 0.08, 0.46), sc(0.015, 0.005, 0.04), core);
  gl_FragColor = compose(base, a * life, glow * life);
}`;

/** Ánima: dos telas de seda translúcidas de canto brillante que giran una alrededor de otra y acaban en humo. */
export const SPIRIT_RIBBON = `${RIBBON_HEAD}
void main() {
  float x = vUv.x, y = vUv.y * 2.0 - 1.0, d = vDist;
  // hacia la punta la seda se deshace: ondea más y se rompe en hilos
  float smoke = smoothstep(0.45, 1.0, x);
  y += (vn(vec2(d * 2.3 - uTime * 0.5, 2.0)) - 0.5) * 0.55 * smoke;
  float amp = mix(0.40, 0.62, smoothstep(0.0, 0.16, x)) * (1.0 - 0.35 * smoke);
  float ph = d * 3.3 - uTime * 1.0;
  vec3 v = sc(0.70, 0.52, 1.0), c = sc(0.36, 0.90, 1.0), glow = vec3(0.0), base = vec3(0.0);
  float a = 0.0;
  for (int i = 0; i < 2; i++) {
    float f = float(i), q = ph + f * 2.4;
    // cada tela va entre dos cantos que se cruzan al girar
    float e1 = amp * sin(q), e2 = amp * 0.92 * sin(q + 1.15 + 0.35 * sin(d * 0.9 + f));
    float lo = min(e1, e2), hi = max(e1, e2), t = clamp((y - lo) / max(hi - lo, 0.02), 0.0, 1.0);
    float in1 = smoothstep(lo - 0.03, lo + 0.03, y) * fall(hi - 0.03, hi + 0.03, y);
    float fold = 0.55 + 0.45 * sin(t * 9.0 + d * 4.0 + f * 2.0);
    float w = mix(0.021, 0.014, x);
    float l1 = thread(y, e1, w), l2 = thread(y, e2, w * 0.8);
    vec3 k1 = mix(v, c, f), k2 = mix(c, v, f);
    float m = in1 * (0.11 + 0.15 * fold);
    base += mix(k1, k2, t) * 0.62 * m + k1 * l1 * 0.6 + k2 * l2 * 0.5;
    a += m + l1 * 0.6 + l2 * 0.5;
    glow += k1 * k1 * l1 * 0.60 + k2 * k2 * l2 * 0.50 + mix(k1, k2, t) * in1 * fold * 0.07;
  }
  float fil = vn(vec2(d * 2.0, y * 5.0 - uTime * 0.4)) * 0.6 + vn(vec2(d * 5.0 + 3.0, y * 11.0)) * 0.4;
  float haze = fall(0.2, 0.9, abs(y)) * (0.07 + 0.42 * smoke * fil);
  base += sc(0.50, 0.38, 0.86) * haze; a += haze;
  float keep = mix(1.0, smoothstep(0.30, 0.62, fil), smoke) * uFade * vColor.a * (1.0 - smoothstep(0.80, 1.0, x)) * smoothstep(0.0, 0.035, x);
  gl_FragColor = compose(base / max(a, 0.02), clamp(a, 0.0, 0.88) * keep, glow * keep);
}`;

/** Marea: corriente de agua translúcida con crestas de espuma onduladas. */
export const TIDE_RIBBON = `${RIBBON_HEAD}
void main() {
  float x = vUv.x, y = vUv.y * 2.0 - 1.0, d = vDist;
  float mid = 0.26 * sin(d * 2.1 - uTime * 1.3) * smoothstep(0.0, 0.25, x);
  float width = mix(0.70, 0.16, pow(x, 1.3)) * (0.85 + 0.3 * vn(vec2(d * 2.4, 3.0))) * mix(0.6, 1.0, smoothstep(0.0, 0.05, x));
  float yy = (y - mid) / width;
  float body = fall(0.82, 1.0, abs(yy));
  float flow = vn(vec2(d * 1.6 + uTime * 0.8, yy * 3.0 + sin(d * 3.0))), fine = vn(vec2(d * 6.0 + uTime * 1.4, yy * 7.0));
  float lines = smoothstep(0.62, 0.80, 0.5 + 0.5 * sin(yy * 9.0 + flow * 7.0 + d * 2.0));
  // espuma: borde mordido que cambia de lado con la ola
  float side = sin(d * 2.1 - uTime * 1.3);
  float crest = body * smoothstep(0.62, 0.86, yy * sign(side) + (fine - 0.5) * 0.55) * smoothstep(0.1, 0.5, abs(side));
  float rim = body * smoothstep(0.80, 0.94, abs(yy));
  float life = vColor.a * uFade * (1.0 - smoothstep(0.78, 1.0, x));
  vec3 base = mix(sc(0.02, 0.30, 0.44), sc(0.08, 0.66, 0.70), flow);
  base = mix(base, sc(0.94, 1.0, 1.0), clamp(crest + rim * 0.5, 0.0, 1.0));
  float a = body * clamp(0.50 + 0.18 * flow + crest * 0.5 + rim * 0.3, 0.0, 0.95);
  gl_FragColor = compose(base, a * life, (sc(0.25, 0.95, 0.95) * lines * 0.26 * body + sc(0.7, 1.0, 1.0) * rim * 0.16) * life);
}`;
