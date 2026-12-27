import { smooth } from './jewelKit.js';
import { CRACK_GLSL, SLAB, STAMP_HEAD, block, build, crater, discAndSparks, discVert, icicle, rnd, rockSolid, slabStamp } from './slabKit.js';

// Antimateria del Vacío (antimatter_void). Suelo: calzada hundida de losas de roca, con bloques en los bordes y una grieta
// violeta que la recorre. Choque: cráter en el muro y bloques que saltan. Hoyo: el borde se rompe en bloques y sale luz.

const VOID = `
const vec3 VIOLET = vec3(0.30, 0.045, 1.0);
// piedra gris con manchas de tierra
vec3 stoneOf(vec2 p, float tone) { return mix(mix(sc(0.27, 0.26, 0.285), sc(0.46, 0.445, 0.455), tone), sc(0.41, 0.30, 0.21), smoothstep(0.52, 0.72, vn(p * 1.7 + 7.0)) * 0.75); }
`;

// ---------------------------------------------------------------- rastro
/** Bloques del borde: uno grande echado hacia fuera, uno mediano y un cascote. Media bola de alto como mucho. */
const curb = (i) => build((kit) => {
  const big = [1, 0.62, 0.86, 0.45, 0.95, 0.7][i], r = 0.030 + 0.028 * big, t = 0.45 + 0.6 * rnd(i, 2);
  block(kit, [0.012, 0.014 + 0.056 * big, -0.020 + 0.03 * (rnd(i, 8) - 0.5)], r, 0.020, i + 1, SLAB.rock, [0, 0], { sink: 0.085, skew: 0.55, lean: 1.6, tone: t, sides: 4 + (i % 3) });
  block(kit, [0.022 - 0.05 * rnd(i, 5), 0.016 + 0.016 * rnd(i, 4), 0.048], r * 0.72, 0.014, i + 11, SLAB.rock, [0, 0], { sink: 0.05, skew: 0.4, lean: 1.2, tone: t + 0.2 });
  block(kit, [-0.056, 0.010, 0.012 + 0.04 * (rnd(i, 6) - 0.5)], 0.016, 0.012, i + 21, SLAB.rock, [0, 0], { sink: 0.03, sides: 4, tone: t + 0.1 });
});

export const VOID_SLABS = {
  variants: 6, gap: 0.118, side: 0.205, piece: curb,
  funcs: VOID,
  paint: `
  float ed = baryEdge(vLook.xyz, 0.10);
  col = rockLit(stoneOf(vP.xz * 7.0, vTint.y * 0.8), N, V, vP, ed);
  col *= mix(0.62, 1.0, smoothstep(-0.2, 0.5, N.y)); // los costados, en sombra`,
  look: `
  const float S = 0.128;
  // el centro se hunde: se mira a través del suelo
  vec3 v = vec3(dot(V, T), dot(V, L), max(dot(V, U), 0.42));
  vec2 q = vec2(m, d);
  float deep = 0.0;
  for (int i = 0; i < 3; i++) { deep = 0.055 * fall(0.085, 0.165, abs(q.x)); q = vec2(m, d) - v.xy / v.z * deep; }
  float qm = abs(q.x);
  vec2 p = q / S + vec2(20.0, 0.0), c, o;
  float e = cells(p, c, o), px = fwidth(p.x) + fwidth(p.y);
  px = min(px, 0.3);
  float cm = abs(c.x - 20.0) * S, om = abs(o.x - 20.0) * S, pair = h21(floor((c + o) * 64.0));
  float in1 = step(cm, 0.180 + 0.025 * h21(c)), in2 = step(om, 0.180 + 0.025 * h21(o));
  float up1 = smoothstep(-0.03, 0.09, uHead - c.y * S);
  in1 *= step(0.02, up1);
  float old = k + 0.20 * (h21(c + 5.0) - 0.5), dim = fall(0.48, 0.88, old), shrink = max(smoothstep(0.62, 0.94, old), 1.0 - up1) * 0.62;
  vec2 dir = normalize(o - c);
  float s = e - 0.040 - shrink, body = in1 * smoothstep(0.0, 0.014 + px * 0.5, s);
  vec3 N = normalize(U + (T * (h21(c + 1.0) - 0.5) + L * (h21(c + 2.0) - 0.5)) * 0.42 + (T * dir.x + L * dir.y) * fall(0.02, 0.11, s) * 0.9);
  vec3 stone = rockLit(stoneOf(p, h21(c + 3.0)), N, V, vP, fall(0.05, 0.11, s) * 0.7);
  #ifdef SPARKLE
    float scar = fall(0.0, 0.025, abs(vn(p * 1.7 + c * 3.0) - 0.5)) * step(0.45, h21(c + 8.0)) * smoothstep(0.05, 0.15, s);
    stone *= 1.0 - 0.6 * scar;
  #endif
  stone *= mix(0.55, 1.0, smoothstep(0.06, 0.20, qm)) * mix(1.0, 0.45, fall(0.0, 0.05, abs(qm - 0.150))); // fondo en sombra y escalón
  // la grieta violeta: las juntas entre las losas de un lado y las del otro. No se corta nunca
  float spine = step((c.x - 20.0) * (o.x - 20.0), 0.0), vein = step(0.80, pair) * step(max(cm, om), 0.13) * (1.0 - spine);
  float born = mix(smoothstep(0.0, 0.035, k), 1.0, uStill), w = (spine * (0.050 + 0.045 * vn(p * 2.3)) + vein * 0.022) * born;
  float on = step(0.001, w) * dim, line = fall(w, w + 0.012 + px, e) * on, core = fall(0.0, w * 0.6, e) * on * spine;
  // grietas negras que salen al césped
  float far = clamp((am - 0.19) / 0.085, 0.0, 1.0), thin = 0.060 * (1.0 - far) * step(abs(dir.x), 0.70) * (1.0 - in1);
  float branch = fall(thin, thin + 0.014 + px, e + 0.05 * (vn(p * 9.0) - 0.5)) * smoothstep(0.002, 0.012, thin) * dim * smoothstep(0.0, 0.06, head);
  float soil = fall(0.17, 0.262, am + 0.05 * (vn(vec2(d, m) * 26.0) - 0.5)) * dim * smoothstep(-0.05, 0.08, head - 0.4 * am); // tierra removida
  float run = 0.78 + 0.22 * sin(d * 7.0 - uTime * 4.0 * (1.0 - uStill)), hot = exp(-k * 6.0) * (1.0 - uStill);
  base = mix(mix(sc(0.27, 0.19, 0.12), sc(0.035, 0.03, 0.04), max(branch, in1)), stone, body);
  base += VIOLET * exp(-qm * 24.0) * dim * born * in1 * (0.10 + 0.25 * hot); // la grieta tiñe la piedra de al lado
  base = mix(base, VIOLET * 0.8, line);
  a = max(max(body, soil * mix(0.62, 0.97, in1)), max(branch * 0.95, line));
  glow = (VIOLET * line * 0.60 + sc(0.86, 0.62, 1.0) * core * (0.40 + 0.35 * hot)) * run;`,
};

// ---------------------------------------------------------------- choque
const STAMP_LIFE = 1.6, RING = 11, FLY = 11, SPLINTERS = 9;
export const VOID_STAMP = slabStamp({
  life: STAMP_LIFE,
  pieces: () => build((kit) => {
    for (let i = 0; i < RING; i++) block(kit, [0, 0, 0], 0.040 + 0.020 * rnd(i, 1), 0.040 + 0.030 * rnd(i, 2), i + 2, SLAB.rock, [i, rnd(i, 6)], { sink: 0.05, lean: 0.8, tone: 0.6 + 0.5 * rnd(i, 3) });
    for (let i = 0; i < FLY; i++) { const s = [1.5, 0.7, 1.0, 0.5][i % 4]; block(kit, [0, 0, 0], 0.024 * s, 0.026 * s, i + 40, SLAB.rock, [RING + i, rnd(i, 7)], { sink: 0.026 * s, close: true, tone: 0.7 + 0.5 * rnd(i, 4) }); }
    for (let i = 0; i < SPLINTERS; i++) icicle(kit, [0, -0.03, 0], [0, 0.035, 0], 0.007, i, [RING + FLY + i, rnd(i, 8)], { sides: 4, waist: 0.4, mat: SLAB.glow });
  }),
  move: `
void piece(inout vec3 p, inout vec3 n) {
  float t = aInfo.y * LIFE, on = 1.0 - uStill, i = aRig.x, h = aRig.y, h2 = h21(vec2(i, 4.0)), gone = smoothstep(0.78, 1.0, aInfo.y);
  float wall = step(0.5, aSize.w);
  vec3 o; mat3 M; float s;
  if (i < ${RING - 0.5}) {
    // corona de bloques arrancados: se abren hacia fuera y se quedan
    float a = (i + 0.35 * (h - 0.5)) / ${RING}.0 * 6.2832 + 0.2, pop = mix(1.0 - exp(-t * 16.0) * cos(t * 22.0), 1.0, uStill), R = 0.185 + 0.045 * h2;
    o = vec3(cos(a) * R * 1.08, sin(a) * R, 0.0);
    float low = wall * step(o.y, -aFit.x + 0.02); // los de abajo salen del suelo
    o.y = mix(o.y, max(o.y, -aFit.x + 0.004), wall);
    vec3 up = normalize(vec3(cos(a) * 0.55, sin(a) * 0.55, 0.85));
    if (low > 0.5) { up = normalize(vec3(cos(a) * 0.6, 0.85, 0.35)); o.z = 0.10 + 0.10 * h2; }
    vec3 sx = normalize(cross(up, vec3(-sin(a), cos(a), 0.12))), sz = cross(sx, up);
    M = mat3(sx, up, sz);
    s = pop * (1.0 - gone) * endOf(o.x, 0.07);
    o -= up * (0.05 * (1.0 - s));
  } else {
    float a = 0.6 + i * 2.39996, shard = step(${RING + FLY - 0.5}, i);
    float go = 1.0 - exp(-t * mix(4.5, 7.0, shard));
    go = mix(go, 0.6, uStill);
    o = vec3(cos(a) * (0.16 + 0.32 * h) * go, (0.10 + sin(a) * 0.24) * go + 0.05, 0.04 + (0.14 + 0.34 * h2) * go) * roomy();
    float drop = mix(1.35, 0.25, shard) * t * t * on, r = 0.018;
    if (wall > 0.5) o.y = max(o.y - drop, -aFit.x + r); else { o.xy *= 1.2; o.z = max(o.z + 0.12 - drop, r); }
    float spin = (1.0 - exp(-t * 2.4)) * (3.0 + 6.0 * h2) * on * (1.0 - shard);
    M = rotZ(a - 1.5708) * rotX(0.5 + spin) * rotY(spin * h);
    if (shard > 0.5) M = rotZ(atan(0.10 + sin(a) * 0.24, cos(a) * (0.16 + 0.32 * h)) - 1.5708);
    s = mix(smoothstep(0.0, 0.05, t), 1.0, uStill) * mix(1.0 - gone, 1.0 - smoothstep(0.35, 0.6, aInfo.y), shard);
  }
  p = M * p * s + o; n = M * n;
}`,
  mark: `${STAMP_HEAD}${VOID}
vec4 mark(vec2 p, float t, float k, float seed) {
  vec2 q0 = p * vec2(0.68, 0.60), q = q0, sh = vec2(floor(seed) * 3.0 + 40.0);
  float on = 1.0 - uStill, lim = smoothstep(0.0, 0.03, edgeOf());
  // el cráter tiene fondo: se mira a través del muro
  vec3 v = slantOf();
  float deep = 0.0;
  for (int i = 0; i < 3; i++) { deep = fall(0.10, 0.215, length(q)); q = q0 - v.xy / max(v.z, 0.40) * 0.085 * deep; }
  float r0 = length(q0), r = length(q), zoom = 1.0 / (0.075 + 0.11 * r);
  vec2 g = q * zoom + sh, c, o;
  float e = cells(g, c, o), px = min(fwidth(g.x) + fwidth(g.y), 0.3), rc = length(c - sh) / zoom, pair = h21(floor((c + o) * 64.0));
  float grow = mix(1.0 - exp(-t * 14.0), 1.0, uStill), dim = fall(0.62, 0.96, k + 0.12 * (h21(c) - 0.5));
  float in1 = step(rc, 0.275 + 0.07 * h21(c + 2.0)) * step(rc, 0.45 * grow);
  vec2 dir = normalize(o - c), ray = normalize(0.5 * (c + o) - sh);
  vec3 N = normalize(vN), T = normalize(vT - N * dot(vT, N)), B = cross(N, T), V = normalize(cameraPosition - vW);
  float s = e - 0.045, body = in1 * smoothstep(0.0, 0.016 + px * 0.5, s);
  vec2 out1 = q / max(r, 1e-3);
  float bowl = smoothstep(0.06, 0.13, r) * fall(0.17, 0.22, r); // la pared del cráter mira hacia dentro
  vec3 n = normalize(N + (T * (h21(c + 1.0) - 0.5) + B * (h21(c + 4.0) - 0.3)) * 0.7 + (T * dir.x + B * dir.y) * fall(0.02, 0.11, s) * 0.9 - (T * out1.x + B * out1.y) * bowl * 1.1);
  vec3 stone = rockLit(stoneOf(g, h21(c + 3.0)) * 0.95, n, V, vW, fall(0.04, 0.10, s) * 0.7);
  float pit = fall(0.045, 0.135, r);
  stone = mix(stone * mix(1.0, 0.50, bowl), sc(0.045, 0.02, 0.08), pit);
  // grietas: negras hacia fuera, violeta cerca del golpe
  float keep = max(in1, step(abs(dot(dir, ray)), 0.70)), w = mix(0.060, 0.012, smoothstep(0.16, 0.56, r)) * keep, wob = e + 0.05 * (vn(g * 8.0) - 0.5) * (1.0 - in1);
  float line = fall(w, w + 0.014 + px, wob) * fall(0.60 * grow - 0.05, 0.60 * grow, r) * step(0.001, w);
  float vio = line * step(0.52 + 0.4 * smoothstep(0.15, 0.45, r), pair) * smoothstep(0.03, 0.08, r) * fall(0.30, 0.80, k);
  vec3 base = mix(mix(sc(0.03, 0.02, 0.05), stone, body), VIOLET * 0.8, vio);
  float cover = max(max(body, line * 0.94), max(fall(0.15, 0.20, r), in1 * 0.92));
  float fade = lim * dim * fall(0.86, 1.0, max(abs(p.x), abs(p.y))), pulse = on * (1.0 - vI.w) * exp(-t * 9.0);
  vec3 glow = VIOLET * vio * 0.6 + sc(0.86, 0.62, 1.0) * fall(0.0, w * 0.6, wob) * vio * 0.40;
  base += VIOLET * exp(-r * r * 60.0) * 0.16 * fall(0.2, 0.9, k);
  glow += VIOLET * exp(-r0 * r0 * 42.0) * 0.75 * pulse;
  return compose(base, cover * fade, glow * fade);
}`,
  lit: `
  if (dot(N, V) < 0.0) N = -N;
  float ed = baryEdge(vL.xyz, 0.10);
  if (vL.w > 0.5) { col = VIOLET * 0.9; glow = VIOLET * 0.7 + 0.10; }
  else { col = rockLit(stoneOf(vRig * 9.0 + vW.xy * 6.0, vC.y * 0.8), N, V, vW, ed); col += VIOLET * (vRig.x < ${RING - 0.5} ? 0.05 : 0.02) * (1.0 - k); }`,
});

// ---------------------------------------------------------------- hoyo
const LIFE = 1.78, JUMP = 7;
/** Vuelo de los bloques que salta el vacío: lo usan el bloque y su estela de luz. */
const LEAP = `
vec3 leap(float i, float t) {
  float h = h21(vec2(i, 3.0)), h2 = h21(vec2(i, 8.0)), a = 0.9 + i * 0.8976 + 0.5 * h, k = 1.0 - exp(-max(t - 0.10 - 0.05 * i, 0.0) * 4.2);
  float up = (0.34 + 0.26 * h2 - 0.10 * cos(a)) * k - 0.62 * sq(max(t - 1.05 - 0.05 * i, 0.0)) * 2.4;
  return vec3(cos(a) * (0.15 + (0.12 + 0.14 * h) * k), -0.10 + up, sin(a) * (0.15 + (0.12 + 0.14 * h) * k));
}
float leapT() { return mix(uT, 0.8, uStill); }
`;
const front = (a) => 0.80 - 0.20 * Math.cos(a);
function hole() {
  return build((kit) => {
    crater(kit, {
      n: 11, gap: 0.0085, bed: 0.014, thick: 0.05, lift: front, heave: 0.022,
      rows: [
        { key: 1, r0: 0.250, r1: 0.345, h0: 0.020, h1: 0.075 },
        { key: 2, r0: 0.345, r1: 0.460, h0: 0.075, h1: 0.055, out: 0.04 },
        { key: 3, r0: 0.460, r1: 0.600, h0: 0.048, h1: 0.014, rag: 0.5, out: 0.05, free: 0.35 },
      ],
    });
    // bloques de pie, echados hacia fuera
    for (let i = 0; i < 9; i++) { const s = 0.8 + 0.5 * rnd(i, 1); block(kit, [0, 0.075, 0], 0.044 * s, 0.075 * s, i + 5, SLAB.rock, [2 + (i + 0.4 * (rnd(i, 3) - 0.5)) / 9, rnd(i, 2)], { sink: 0.14, lean: 0.8, tone: 0.7 + 0.5 * rnd(i, 4) }); }
    for (let i = 0; i < JUMP; i++) { const s = [1.25, 0.75, 1.0, 0.6][i % 4]; block(kit, [0, 0, 0], 0.036 * s, 0.050 * s, i + 60, SLAB.rock, [10 + i, rnd(i, 6)], { sides: 4, sink: 0.050 * s, close: true, tone: 0.95 }); }
  });
}

export const VOID_PROP = {
  life: LIFE,
  solid: rockSolid({
    geometry: hole,
    uniforms: 'uniform float uRise;\nuniform float uGone;\nuniform float uGlow;',
    move: `${LEAP}
void piece(inout vec3 p, inout vec3 n) {
  if (aRig.x > 9.5) {
    float i = aRig.x - 10.0, t = leapT(), an = i * 1.7 + (1.0 - exp(-t * 1.6)) * (1.5 + 2.5 * aRig.y) * (1.0 - uStill), c = cos(an), s = sin(an);
    vec3 ax = normalize(vec3(cos(i * 2.0), 0.35, sin(i * 2.0)));
    p = p * c + cross(ax, p) * s + ax * dot(ax, p) * (1.0 - c);
    n = n * c + cross(ax, n) * s + ax * dot(ax, n) * (1.0 - c);
    p = p * smoothstep(0.02, 0.20, t - 0.05 * i) * (1.0 - uGone) + leap(i, t);
    return;
  }
  float gone = clamp(uGone * 1.7 - 0.7 * aRig.y, 0.0, 1.0);
  if (aRig.x > 1.5) {
    float a = (aRig.x - 2.0) * 6.2832 + 0.3, k = clamp(uRise * 1.7 - 0.5 * aRig.y, 0.0, 1.0) - 1.0, up = 1.0 + 2.6 * k * k * k + 1.6 * k * k, l = (0.18 + 0.52 * aRig.y) * up;
    float c = cos(l), s = sin(l);
    p = vec3(p.x * c + p.y * s, p.y * c - p.x * s, p.z); n = vec3(n.x * c + n.y * s, n.y * c - n.x * s, n.z); // se vence hacia fuera
    float R = 0.300 + 0.05 * aRig.y;
    p = vec3(cos(a) * (p.x + R) - sin(a) * p.z, p.y - 0.30 * (1.0 - up) - 0.35 * gone * gone, sin(a) * (p.x + R) + cos(a) * p.z);
    n = vec3(cos(a) * n.x - sin(a) * n.z, n.y, sin(a) * n.x + cos(a) * n.z);
    return;
  }
  float k = clamp(uRise * 2.0 - aRig.x, 0.0, 1.0) - 1.0, up = 1.0 + 2.6 * k * k * k + 1.6 * k * k;
  p.y -= 0.16 * (1.0 - up) + 0.20 * gone * gone;
}`,
    funcs: VOID,
    paint: `
  float ed = baryEdge(vLook.xyz, 0.055), rr = length(vAt.xz);
  if (mat > 0.5) {
    float lit = fall(0.30, 0.52, rr + 0.10 * (vRig.y - 0.5));
    col = mix(sc(0.04, 0.03, 0.05), VIOLET * 0.8, lit * uGlow); glow = (VIOLET + 0.12) * lit * uGlow;
  } else {
    col = rockLit(stoneOf(vAt.xz * 6.0 + vRig * 9.0, clamp(vTint.y - 0.35, 0.0, 1.0)), N, V, vAt * 1.3, ed);
    // la luz del fondo tiñe lo que mira al hoyo
    float inward = max(-dot(normalize(vec3(vO.x, 0.0, vO.z)), N), 0.0) * fall(0.25, 0.50, length(vO.xz)), under = max(-N.y, 0.0);
    col += VIOLET * uGlow * (0.30 * inward + 0.35 * under * step(9.5, vRig.x));
  }`,
  }),
  fx: {
    geometry: () => discAndSparks(16, 0.85, Array.from({ length: JUMP }, (_, i) => ({ at: [0, 0, 0], kind: 2, seed: i, size: [1, 1], cols: 8 }))),
    vert: discVert(`
  if (aCard.z > 1.5) {
    // estela de luz: del fondo del hoyo al bloque
    float u = aCard.x * 0.5 + 0.5, t = leapT();
    vec3 e = leap(aCard.w, t), b = vec3(e.x * 0.35, -0.16, e.z * 0.35), c = mix(b, e, u), dv = mat3(modelViewMatrix) * (e - b);
    vec4 mv = modelViewMatrix * vec4(c, 1.0);
    vec2 side = normalize(vec2(-dv.y, dv.x));
    mv.xy += side * aCard.y * mix(0.012, 0.030, u) * length(modelMatrix[0].xyz);
    vA = u;
    gl_Position = projectionMatrix * mv;
    return;
  }`, LEAP),
    frag: `
uniform float uRise;
uniform float uGone;
uniform float uGlow;
varying vec4 vK;
varying float vA;
${CRACK_GLSL}${VOID}
void main() {
  if (vK.z > 1.5) {
    float x = abs(vK.y), t = mix(uT, 0.8, uStill), f = fall(0.15, 1.0, x) * smoothstep(0.0, 0.25, vA) * fall(0.80, 1.0, vA) * smoothstep(0.12, 0.35, t - 0.05 * vK.w) * mix(fall(0.75, 1.35, t), 1.0, uStill);
    f *= 0.65 + 0.35 * vn(vec2(vA * 7.0 - t * 6.0 * (1.0 - uStill), vK.w));
    gl_FragColor = compose(VIOLET, f * 0.55, (VIOLET + 0.22 * fall(0.0, 0.4, x)) * f * 0.55);
    return;
  }
  if (vK.z > 0.5) {
    // astillas de luz
    vec2 q = vec2(vK.x * 0.8 + vK.y * 0.6, vK.y * 0.8 - vK.x * 0.6);
    float s = fall(0.5, 1.0, abs(q.x) * 3.2 + abs(q.y)) * vA;
    if (s < 0.01) discard;
    gl_FragColor = compose(VIOLET, s * 0.9, (VIOLET + 0.45) * s * 0.7);
    return;
  }
  vec2 q = vK.xy * 0.85, g = q / 0.150 + 9.0, c, o;
  float r = length(q), e = cells(g, c, o), px = fwidth(g.x) + fwidth(g.y), pair = h21(floor((c + o) * 64.0));
  float out1 = clamp((r - 0.52) / 0.32, 0.0, 1.0), open = smoothstep(0.25, 0.8, uRise) * (1.0 - uGone), ring = step(0.24, r);
  float w = 0.095 * (1.0 - out1) * open * step(0.10, pair) * step(abs(dot(normalize(o - c), normalize(0.5 * (c + o) - 9.0))), 0.80);
  float line = fall(w, w + 0.014 + px, e + 0.05 * (vn(g * 8.0) - 0.5)) * step(0.002, w) * ring;
  float soil = fall(0.54, 0.78, r + 0.16 * (vn(q * 13.0) - 0.5) + 0.05 * (vn(q * 50.0) - 0.5)) * open * ring;
  float pit = fall(0.225, 0.245, r) * open, rim = pit * smoothstep(0.08, 0.24, r) * uGlow;
  vec3 base = mix(sc(0.30, 0.21, 0.13) * (0.7 + 0.6 * vn(q * 40.0)), sc(0.03, 0.025, 0.035), line);
  float a = max(max(line * 0.96, soil * 0.86), pit * 0.90);
  vec3 lit = VIOLET * rim * 0.34 + VIOLET * line * fall(0.0, 0.25, out1) * uGlow * 0.5;
  gl_FragColor = compose(mix(base, VIOLET * 0.12 * rim, pit), a, lit);
}`,
  },
  uniforms: () => ({ uRise: { value: 0 }, uGone: { value: 0 }, uGlow: { value: 0 } }),
  pose(u, t, life, still) {
    u.uRise.value = still ? 1 : Math.min(1, t / 0.5);
    u.uGone.value = still ? 0 : smooth(life - 0.42, life - 0.02, t);
    u.uGlow.value = still ? 0.85 : smooth(0.0, 0.35, t) * (0.90 + 0.10 * Math.sin(t * 8)) * (1 - smooth(life - 0.40, life - 0.05, t));
  },
};
