// GLSL común de los efectos de las bolas míticas. Todos mezclan con alfa premultiplicado: en una sola llamada caben la
// base oscura u opaca (se ve sobre césped claro) y el brillo aditivo encima.
export const FX_GLSL = `
float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float sq(float x) { return x * x; }
float fall(float lo, float hi, float x) { return 1.0 - smoothstep(lo, hi, x); }
float vn(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
vec3 sc(float r, float g, float b) { return pow(vec3(r, g, b), vec3(2.2)); }
// base con cobertura a + brillo sumado
vec4 compose(vec3 base, float a, vec3 glow) {
  return vec4(linearToOutputTexel(vec4(max(base, 0.0), 1.0)).rgb * a + linearToOutputTexel(vec4(max(glow, 0.0), 1.0)).rgb, a);
}
// naranja pálido -> naranja -> rosa -> violeta
vec3 fireRamp(float x) {
  vec3 c = mix(sc(1.0, 0.91, 0.78), sc(1.0, 0.62, 0.30), smoothstep(0.0, 0.3, x));
  c = mix(c, sc(1.0, 0.30, 0.55), smoothstep(0.3, 0.6, x));
  return mix(c, sc(0.48, 0.36, 1.0), smoothstep(0.6, 1.0, x));
}
`;

/** Cinta en el aire de Horizonte: núcleo negro, bordes violeta y dos hilos naranja que se cruzan. */
export const HORIZON_RIBBON = `
uniform float uTime;
uniform float uFade;
varying vec4 vColor;
varying vec2 vUv;
${FX_GLSL}
void main() {
  float x = vUv.x, y = vUv.y * 2.0 - 1.0;
  float env = 1.0 - smoothstep(0.72, 1.0, abs(y));
  float bend = 0.14 * sin(x * 11.0 - uTime * 2.4);
  float core = fall(0.20, 0.40, abs(y - bend));
  float wisp = vn(vec2(x * 16.0 - uTime * 2.0, y * 3.0));
  float edge = exp(-sq((abs(y - bend) - 0.44) / 0.17)) * (0.55 + 0.7 * wisp);
  float s = 0.68 * sin(x * 15.0 - uTime * 3.0) * smoothstep(0.0, 0.12, x);
  float t1 = exp(-sq((y - s) / 0.075)), t2 = exp(-sq((y + s) / 0.075));
  vec3 thread = mix(sc(1.0, 0.60, 0.26), sc(1.0, 0.30, 0.52), smoothstep(0.15, 0.8, x)) * (t1 + t2);
  float a = vColor.a * uFade * env;
  vec3 base = mix(sc(0.22, 0.10, 0.46), sc(0.02, 0.01, 0.05), core);
  gl_FragColor = compose(base, a * clamp(core * 0.97 + edge * 0.85 + 0.25, 0.0, 0.97), (sc(0.48, 0.20, 1.0) * edge * 0.6 * (1.0 - core) + thread * 0.85) * a);
}`;
