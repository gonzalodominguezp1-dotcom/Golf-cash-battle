import { smooth } from './jewelKit.js';
import { CRACK_GLSL, DISC_VERT, SLAB, STAMP_HEAD, block, build, crater, discAndSparks, rnd, rockSolid, slabStamp } from './slabKit.js';

// Kintsugi Neón (kintsugi_neon). Suelo: losas negras unidas con neón magenta y cian que se ramifica por los bordes. Choque:
// el muro se agrieta y el neón corre por las grietas. Hoyo: losas negras que se levantan alrededor, unidas con neón.

const NEON = `
vec3 neonMix(float x) { return mix(mix(sc(1.0, 0.16, 0.96), sc(0.36, 0.14, 0.95), smoothstep(0.0, 0.5, x)), sc(0.10, 0.90, 1.0), smoothstep(0.5, 1.0, x)); } // el cambio pasa por violeta, no por blanco
vec3 neonHue(vec2 p) { return neonMix(clamp((vn(p * 0.80 + 3.0) - 0.47) / 0.07, 0.0, 1.0)); }
vec3 blackSlab(float tone) { return mix(sc(0.13, 0.125, 0.15), sc(0.27, 0.26, 0.30), tone); }
`;

// ---------------------------------------------------------------- rastro
export const KINTSUGI_SLABS = {
  funcs: NEON,
  look: `
  const float S = 0.150; // metros de una losa
  vec2 p = vec2(m, d) / S + vec2(20.0, 0.0), c, o;
  float e = cells(p, c, o), px = fwidth(p.x) + fwidth(p.y);
  float cm = abs(c.x - 20.0) * S, om = abs(o.x - 20.0) * S;
  // una losa está entera o no está: el borde del camino es el de las losas
  float in1 = step(cm, 0.108 + 0.036 * h21(c)), in2 = step(om, 0.108 + 0.036 * h21(o)), pair = h21(floor((c + o) * 64.0));
  // cada losa sale entera cuando la bola ya la ha pisado
  float up1 = smoothstep(-0.03, 0.09, uHead - c.y * S), up2 = smoothstep(-0.03, 0.09, uHead - o.y * S);
  in1 *= step(0.02, up1); in2 *= step(0.02, up2);
  // las grietas corren por delante de las losas; al final cada losa mengua y el césped vuelve
  float born = mix(smoothstep(0.0, 0.030, k), 1.0, uStill), old = k + 0.20 * (h21(c + 5.0) - 0.5);
  float shrink = max(smoothstep(0.60, 0.92, old), 1.0 - up1) * 0.62, dim = fall(0.45, 0.86, old);
  vec2 dir = normalize(o - c);
  vec3 out1 = T * dir.x + L * dir.y;
  // losa: tapa algo inclinada, canto biselado y desconchado
  float s = e - 0.035 - shrink, body = in1 * smoothstep(0.0, 0.012 + px * 0.5, s);
  vec3 N = normalize(U + (T * (h21(c + 1.0) - 0.5) + L * (h21(c + 2.0) - 0.5)) * 0.30 + out1 * fall(0.02, 0.10, s) * 0.95);
  float chip = fall(0.05, 0.10, s + 0.05 * (vn(p * 7.0) - 0.5));
  vec3 slabC = rockLit(blackSlab(h21(c + 3.0)), N, V, vP, chip * 0.8);
  #ifdef SPARKLE
    // arañazos y rajas finas dentro de la losa
    float scar = fall(0.0, 0.022, abs(vn(p * 1.7 + c * 3.0) - 0.5)) * step(0.55, h21(c + 8.0)) * smoothstep(0.05, 0.15, s);
    slabC *= 1.0 - 0.75 * scar;
  #endif
  // neón entre losas
  float w = (0.022 + 0.022 * vn(p * 3.0)) * born, any = max(in1, in2);
  float line = any * fall(w, w + 0.012 + px, e) * fall(0.0, 0.25, shrink * in1 + (1.0 - in1) * (1.0 - up2));
  vec3 hue = neonHue(p);
  // ramas: siguen por las juntas de fuera, cada vez más finas y oscuras
  float far = clamp((am - 0.135) / 0.135, 0.0, 1.0), thin = 0.052 * (1.0 - far) * born * step(abs(dir.x), 0.66) * step(0.10, pair) * smoothstep(0.0, 0.06, head);
  float e2 = e + 0.05 * (vn(p * 9.0) - 0.5), branch = (1.0 - any) * fall(thin, thin + 0.014 + px, e2) * smoothstep(0.002, 0.012, thin) * dim;
  float spill = branch * fall(0.0, 0.42, far);
  float bed = (1.0 - in1) * max(fall(0.03, 0.16, e) * any * 0.55, branch * 0.95) * dim;
  base = mix(sc(0.05, 0.05, 0.045), slabC, body);
  base = mix(base, hue * 0.75, max(line, spill) * dim);
  a = max(max(body, bed), max(line, spill) * dim);
  float run = 0.80 + 0.20 * sin(d * 9.0 + m * 14.0 - uTime * 5.0 * (1.0 - uStill)), hot = exp(-k * 7.0) * (1.0 - uStill);
  float core = fall(0.0, w * 0.75, e) * line;
  glow = (hue * (line * 0.85 + spill * 0.45) + vec3(1.0) * core * (0.20 + 0.42 * hot) + hue * any * exp(-max(e - w, 0.0) * mix(26.0, 13.0, in1)) * (0.13 + 0.25 * hot) * fall(0.0, 0.25, shrink * in1)) * run * dim * born;`,
};

// ---------------------------------------------------------------- choque
const STAMP_LIFE = 1.5, CHIPS = 7;
export const KINTSUGI_STAMP = slabStamp({
  life: STAMP_LIFE,
  pieces: () => build((kit) => { for (let i = 0; i < CHIPS; i++) block(kit, [0, 0, 0], 0.020 + 0.018 * rnd(i, 1), 0.016 + 0.012 * rnd(i, 2), i + 3, SLAB.rock, [i, rnd(i, 6)], { sink: 0.010, close: true, tag: rnd(i, 4) }); }),
  move: `
void piece(inout vec3 p, inout vec3 n) {
  float t = aInfo.y * LIFE, on = 1.0 - uStill, i = aRig.x, h = aRig.y, h2 = h21(vec2(i, 4.0)), a = 0.35 + i * 2.39996;
  float go = mix(1.0 - exp(-t * 5.0), 0.7, uStill), drop = 1.5 * t * t * on;
  vec3 o = vec3(cos(a) * (0.12 + 0.30 * h) * go, sin(a) * 0.22 * go + 0.10, 0.03 + (0.10 + 0.30 * h2) * go) * roomy();
  if (aSize.w > 0.5) o.y = max(o.y - drop, -aFit.x + 0.012); else { o.xy *= 1.2; o.z = max(o.z + 0.10 - drop, 0.012); }
  float spin = (1.0 - exp(-t * 3.0)) * (4.0 + 5.0 * h2) * on;
  mat3 M = rotZ(a) * rotX(0.6 + spin) * rotY(spin * h);
  float s = mix(smoothstep(0.0, 0.05, t), 1.0, uStill) * (1.0 - smoothstep(0.75, 1.0, aInfo.y));
  p = M * p * s + o; n = M * n;
}`,
  mark: `${STAMP_HEAD}${NEON}
vec4 mark(vec2 p, float t, float k, float seed) {
  vec2 q = p * vec2(0.80, 0.62), sh = vec2(floor(seed) * 3.0 + 40.0);
  float r = length(q), on = 1.0 - uStill, lim = smoothstep(0.0, 0.03, edgeOf());
  // losas pequeñas en el golpe y grandes lejos de él
  float zoom = 1.0 / (0.085 + 0.17 * r);
  vec2 g = q * zoom + sh, c, o;
  float e = cells(g, c, o), px = fwidth(g.x) + fwidth(g.y);
  float rc = length(c - sh) / zoom, ro = length(o - sh) / zoom, pair = h21(floor((c + o) * 64.0));
  float grow = mix(1.0 - exp(-t * 9.0), 1.0, uStill), reach = 0.52 * grow, dim = fall(0.52, 0.94, k + 0.10 * (h21(c) - 0.5));
  float in1 = step(rc, 0.20 + 0.10 * h21(c + 2.0)), in2 = step(ro, 0.20 + 0.10 * h21(o + 2.0)), any = max(in1, in2);
  // las grietas de fuera se eligen por parejas: ramas, no una red
  vec2 dir = normalize(o - c), ray = normalize(0.5 * (c + o) - sh);
  float keep = max(any, step(abs(dot(dir, ray)), 0.70) * step(0.42 * smoothstep(0.3, 0.75, r), pair));
  float wob = e + 0.045 * (vn(g * 7.0) - 0.5) * (1.0 - any);
  float w = mix(0.075, 0.014, smoothstep(0.05, 0.66, r)) * keep, open = fall(reach - 0.06, reach, r) * step(0.001, w);
  float line = fall(w, w + 0.014 + px, wob) * open;
  float dark = fall(w * 2.0 + 0.02, w * 2.0 + 0.09 + px, wob) * open; // labio de la grieta, en sombra
  // losas negras sueltas alrededor del golpe
  vec3 N = normalize(vN), T = normalize(vT - N * dot(vT, N)), B = cross(N, T), V = normalize(cameraPosition - vW);
  float s = e - 0.05, body = in1 * smoothstep(0.0, 0.015 + px * 0.5, s) * fall(reach - 0.05, reach, rc);
  vec3 n = normalize(N + (T * (h21(c + 1.0) - 0.5) + B * (h21(c + 4.0) - 0.3)) * 0.5 + (T * dir.x + B * dir.y) * fall(0.02, 0.11, s) * 0.9);
  vec3 stone = rockLit(blackSlab(h21(c + 3.0)) * 1.25, n, V, vW, fall(0.04, 0.10, s) * 0.8);
  float fade = lim * dim * fall(0.86, 1.0, max(abs(p.x), abs(p.y)));
  // el neón corre hacia fuera y se apaga primero en las puntas: allí queda la grieta negra
  float lit = fall(0.36, 0.64, r + 0.10 * (pair - 0.5)) * fall(0.35, 0.95, k + 0.5 * r * on);
  vec3 hue = neonHue(g * 0.8 + seed);
  vec3 base = mix(sc(0.03, 0.03, 0.04), stone, body);
  base = mix(base, hue * 0.75, line * lit);
  float a = max(max(body, dark * 0.62), line * 0.96) * fade;
  float pulse = on * (1.0 - vI.w) * exp(-t * 6.0), run = 0.85 + 0.15 * sin(r * 26.0 - uTime * 9.0 * on);
  float hot = fall(0.0, w * 0.7, wob) * line;
  vec3 glow = hue * line * lit * 0.95 * run + vec3(1.0) * hot * lit * (0.22 + 0.5 * pulse) + hue * open * keep * exp(-max(wob - w, 0.0) * mix(24.0, 12.0, in1)) * lit * 0.17;
  glow += mix(sc(1.0, 0.35, 0.98), vec3(1.0), 0.35) * exp(-r * r * 70.0) * (0.35 * on * exp(-t * 2.2) + 1.1 * pulse);
  return compose(base, a, glow * fade);
}`,
  lit: `
  if (dot(N, V) < 0.0) N = -N;
  float ed = baryEdge(vL.xyz, 0.10);
  col = rockLit(blackSlab(0.6), N, V, vW, ed);
  glow = neonHue(vec2(vC.z * 40.0, 2.0)) * ed * 0.22 * (1.0 - k);`,
});

// ---------------------------------------------------------------- hoyo
const LIFE = 1.78;
const front = (a) => 0.62 - 0.40 * Math.cos(a) + 0.10 * Math.cos(a * 2); // bajo por delante: se ve el hoyo
function hole() {
  return build((kit) => {
    crater(kit, {
      n: 9, gap: 0.0120, bed: 0.012, thick: 0.045, lift: front,
      rows: [
        { key: 1, r0: 0.250, r1: 0.335, h0: 0.012, h1: 0.110, free: 0.0 },
        { key: 2, r0: 0.335, r1: 0.455, h0: 0.110, h1: 0.300, rag: 0.4, out: 0.06, free: 0.75 },
        { key: 3, r0: 0.455, r1: 0.600, h0: 0.040, h1: 0.026, out: 0.05 },
      ],
    });
    // esquirlas que flotan
    for (let i = 0; i < 9; i++) block(kit, [0, 0, 0], 0.020 + 0.022 * rnd(i, 1), 0.045 + 0.03 * rnd(i, 2), i + 20, SLAB.rock, [2 + i, rnd(i, 5)], { sink: 0.02, close: true, tone: 0.9 });
  });
}

export const KINTSUGI_PROP = {
  life: LIFE,
  solid: rockSolid({
    geometry: hole,
    uniforms: 'uniform float uRise;\nuniform float uGone;\nuniform float uGlow;',
    move: `
void piece(inout vec3 p, inout vec3 n) {
  if (aRig.x > 1.5) {
    float i = aRig.x - 2.0, a = 0.5 + i * 2.39996, k = clamp(uRise * 1.5 - 0.5, 0.0, 1.0), h = aRig.y, w = uT * (1.0 - uStill);
    float s = k * (1.0 - uGone), an = a + w * (0.8 + h);
    vec3 ax = normalize(vec3(cos(a * 3.0), 0.6, sin(a * 3.0)));
    float c = cos(an), q = sin(an);
    p = p * c + cross(ax, p) * q + ax * dot(ax, p) * (1.0 - c);
    n = n * c + cross(ax, n) * q + ax * dot(ax, n) * (1.0 - c);
    p = p * s + vec3(cos(a) * (0.36 + 0.13 * h), mix(0.05, 0.30 + 0.17 * h - 0.06 * cos(a) + 0.02 * sin(w * 3.0 + i), k) - 0.35 * uGone, sin(a) * (0.36 + 0.13 * h));
    return;
  }
  // de dentro afuera, cada losa empuja el césped, se pasa un poco y se asienta
  float k = clamp(uRise * 2.0 - aRig.x, 0.0, 1.0) - 1.0, up = 1.0 + 2.6 * k * k * k + 1.6 * k * k;
  float down = clamp(uGone * 1.7 - 0.7 * aRig.y, 0.0, 1.0);
  p.y -= 0.40 * (1.0 - up) + 0.40 * down * down;
}`,
    funcs: NEON,
    paint: `
  vec3 hue = neonMix(0.5 + 4.0 * sin(atan(vAt.z, vAt.x) * 3.0 + length(vAt.xz) * 9.0 + 0.6));
  float ed = baryEdge(vLook.xyz, 0.055);
  if (mat > 0.5) {
    col = hue * 0.75; glow = (hue * 0.95 + vec3(0.30)) * uGlow;
  } else {
    col = rockLit(mix(sc(0.12, 0.115, 0.14), sc(0.31, 0.30, 0.34), clamp(vTint.y - 0.4, 0.0, 1.0)), N, V, vAt * 1.3, ed);
    // el neón de las juntas tiñe los cantos de la losa
    float low = vTint.y < 0.75 && vRig.x < 1.5 ? 1.0 : 0.0;
    col += hue * uGlow * low * 0.10;
  }`,
  }),
  fx: {
    geometry: () => discAndSparks(26, 0.95),
    vert: DISC_VERT,
    frag: `
uniform float uRise;
uniform float uGone;
uniform float uGlow;
varying vec4 vK;
varying float vA;
${CRACK_GLSL}${NEON}
void main() {
  if (vK.z > 0.5) {
    float r2 = dot(vK.xy, vK.xy), s = exp(-r2 * 5.0) * fall(0.7, 1.0, r2) * vA;
    if (s < 0.01) discard;
    vec3 hue = vK.w > 0.45 ? sc(1.0, 0.20, 0.96) : sc(0.12, 0.90, 1.0);
    gl_FragColor = compose(hue, s * 0.8, (hue + 0.4 * exp(-r2 * 26.0)) * s * 0.6);
    return;
  }
  // grietas que siguen por el césped más allá de las losas
  vec2 q = vK.xy * 0.95, g = q / 0.175 + 9.0, c, o;
  float r = length(q), e = cells(g, c, o), px = fwidth(g.x) + fwidth(g.y), pair = h21(floor((c + o) * 64.0));
  float out1 = clamp((r - 0.52) / 0.38, 0.0, 1.0), open = smoothstep(0.35, 0.9, uRise) * (1.0 - uGone);
  float w = 0.085 * (1.0 - out1) * open * step(0.14, pair) * step(abs(dot(normalize(o - c), normalize(0.5 * (c + o) - 9.0))), 0.80), wob = e + 0.05 * (vn(g * 8.0) - 0.5);
  float line = fall(w, w + 0.014 + px, wob) * step(0.002, w) * step(0.24, r), lit = fall(0.10, 0.75, out1);
  vec3 hue = neonHue(g);
  float inside = fall(0.225, 0.245, r) * smoothstep(0.10, 0.24, r) * uGlow; // luz pegada al borde: el fondo sigue negro
  float sh = max(fall(0.50, 0.74, r) * 0.45, fall(0.55, 0.62, r + 0.05 * vn(q * 14.0)) * 0.94) * open * step(0.24, r);
  vec3 base = mix(sc(0.03, 0.03, 0.03), hue * 0.7, line * lit);
  float pit = fall(0.225, 0.245, r) * open;
  gl_FragColor = compose(mix(base, sc(0.16, 0.02, 0.20) * inside, pit), max(max(line * 0.96, sh), pit * 0.88), (hue * line * lit * 0.7 + hue * exp(-max(wob - w, 0.0) * 22.0) * lit * open * 0.14 * step(0.24, r) * step(0.002, w) + sc(0.9, 0.12, 0.95) * inside * 0.16));
}`,
  },
  uniforms: () => ({ uRise: { value: 0 }, uGone: { value: 0 }, uGlow: { value: 0 } }),
  pose(u, t, life, still) {
    u.uRise.value = still ? 1 : Math.min(1, t / 0.62);
    u.uGone.value = still ? 0 : smooth(life - 0.42, life - 0.02, t);
    u.uGlow.value = still ? 0.85 : smooth(0.05, 0.5, t) * (0.88 + 0.12 * Math.sin(t * 7)) * (1 - smooth(life - 0.35, life - 0.05, t));
  },
};
