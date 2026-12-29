import { MeshKit } from './meshKit.js';
import { RIBBON_HEAD } from './mythicGlsl.js';
import { COLORS, MAT, SHINE_GLSL, cards, gem, holeSolid, ribbonFrame, smooth, spring, stampLook } from './jewelKit.js';

// Damasco Imperial (damascus_imperial). Estela: hoja de acero veteado que ondula, con filos sueltos y chispas. Choque: dos
// tajos de acero cruzados en X. Hoyo: roseta de hojas que se abre como una flor, con aro de oro y una esmeralda.

const TAU = Math.PI * 2;

// ---------------------------------------------------------------- estela
/** Ancho de la cinta para `fx.trail.width`. */
export const DAMASCO_WIDTH = 2.35;

export const DAMASCO_RIBBON = `${RIBBON_HEAD}${ribbonFrame(DAMASCO_WIDTH)}
void over(inout vec3 c, inout float a, vec3 k, float m) { c = mix(c, k, m); a = max(a, m); }
void main() {
  float x = vUv.x, m = (vUv.y * 2.0 - 1.0) * HALF_W, d = vDist, b = max(uHead - vDist, 0.0);
  float px = max(fwidth(m), 0.0012);
  // la hoja ondula: la onda queda anclada al aire y apenas deriva
  float amp = 0.078 * smoothstep(0.05, 0.60, b), ph = d * 3.3 - uTime * 0.6;
  float slope = amp * 3.3 * cos(ph), inv = 1.0 / sqrt(1.0 + slope * slope), y = (m - amp * sin(ph)) * inv;
  float hw = mix(0.088, 0.108, x) * smoothstep(-0.10, 0.10, b), w = y / hw, aw = abs(w);
  vec3 col = sc(0.10, 0.10, 0.12);
  float a = fall(1.0, 1.7, aw) * 0.38; // sombra que la separa del césped
  vec3 glow = vec3(0.0);

  // hoja
  float soft = clamp(fwidth(d) * 9.0, 0.08, 1.1), vein = damask(vec2(d / inv * 9.5, w * 1.5 + sin(ph) * 0.4), soft);
  float light = 0.80 + 0.24 * cos(ph + 0.5) + 0.16 * w * slope / (abs(slope) + 0.06); // la cara que mira al sol, más clara
  light += 0.55 * exp(-sq((fract(d * 0.42 - uTime * 0.22) - 0.5 + w * 0.05) / 0.055)); // un brillo la recorre despacio
  vec3 steel = mix(sc(0.20, 0.21, 0.24), sc(0.74, 0.76, 0.80), vein) * light;
  steel += sc(0.8, 0.86, 1.0) * vein * (1.0 - vein) * 0.35; // grano grabado: canto claro de cada veta
  float bevel = smoothstep(0.80, 0.84, aw);
  steel = mix(steel, mix(sc(0.88, 0.91, 0.96), sc(0.52, 0.55, 0.62), step(0.0, w)) * light, bevel); // filo
  steel = mix(steel, sc(0.07, 0.07, 0.09), max(fall(0.0, 0.016, abs(aw - 0.82)) * 0.55, smoothstep(1.0 - 0.0065 / hw, 1.0, aw)));
  float thin = 1.0 - 0.40 * smoothstep(0.45, 1.0, x); // hacia el final se transparenta, las vetas claras primero
  over(col, a, steel, smoothstep(-px, px, hw - abs(y)) * thin * mix(1.0, 0.65 + 0.35 * (1.0 - vein), smoothstep(0.5, 0.9, x)));

  // filos sueltos a los lados: medias lunas con una cara clara y otra en sombra
  float sd = sign(m), sp = 0.40, off = sd > 0.0 ? 0.0 : 0.5, id = floor(d / sp + off), h = h21(vec2(id, sd + 4.0));
  float len = 0.150 + 0.045 * h, u = ((d / sp + off - id - 0.5) * sp) / len, drift = 0.010 * sin(uTime * 2.0 + id * 2.0);
  float mid = amp * sin((id + 0.5 - off) * sp * 3.3 - uTime * 0.6);
  float cen = mid + sd * (0.158 + 0.018 * h + drift) - sd * 0.040 * u * u + 0.018 * u;
  float lw = 0.0170 * pow(max(0.0, 1.0 - u * u), 0.75), e = m - cen;
  float shard = smoothstep(-px, px, lw - abs(e)) * step(abs(u), 1.0) * smoothstep(0.16, 0.34, b) * fall(0.74, 0.92, x);
  vec3 sh = mix(sc(0.90, 0.93, 0.98), sc(0.34, 0.36, 0.42), smoothstep(-px, px, e * sd + lw * 0.1));
  sh = mix(sh, sc(0.08, 0.08, 0.10), smoothstep(lw - 0.0045, lw, abs(e)) * 0.9);
  a = max(a, fall(0.0, 0.016, abs(e + 0.006) - lw) * step(abs(u), 1.0) * 0.25 * smoothstep(0.16, 0.34, b) * fall(0.7, 0.9, x));
  over(col, a, sh, shard);

  // chispas: trazos naranjas que saltan del filo y se apagan
  float spk = 0.0, hot = 0.0;
  for (int i = 0; i < 2; i++) {
    float f = float(i), side = f * 2.0 - 1.0, cs = 0.115, ci = floor(d / cs + f * 0.5), r = h21(vec2(ci, f * 7.0 + 1.0)), r2 = h21(vec2(f - 3.0, ci));
    float age = clamp(b / (0.9 + 1.6 * r2), 0.0, 1.0); // más vieja cuanto más atrás
    vec2 o = vec2((d / cs + f * 0.5 - ci - 0.5) * cs - (r - 0.5) * 0.06, m - side * (hw * 0.95 + 0.02 + 0.12 * r * age + 0.03 * r2) - amp * sin(ph));
    vec2 dir = normalize(vec2(-0.8 + 0.7 * r2, side * (0.35 + 0.7 * r)));
    float l = dot(o, dir), n = abs(dot(o, vec2(-dir.y, dir.x))), L = 0.030 + 0.030 * r2;
    float on = step(0.30, r) * (1.0 - age);
    float q = l / L;
    spk = max(spk, smoothstep(px, -px, n - 0.0052 * (1.0 - q * q)) * step(abs(q), 1.0) * on);
    hot += exp(-dot(o, o) * 2600.0) * on;
  }
  // junto a la bola el acero sale al rojo
  float forge = fall(0.10, 0.34, b) * fall(0.7, 1.25, aw) * smoothstep(0.05, 0.12, b);
  over(col, a, mix(sc(1.0, 0.45, 0.08), sc(1.0, 0.94, 0.66), spk), spk);
  glow += sc(1.0, 0.48, 0.12) * (hot * 0.30 + forge * 0.22 + spk * 0.4);

  float life = vColor.a * uFade * fall(0.80, 1.0, x) * fall(0.96, 1.0, abs(vUv.y * 2.0 - 1.0));
  gl_FragColor = compose(col, clamp(a, 0.0, 0.99) * life, glow * life);
}`;

// ---------------------------------------------------------------- choque
const STAMP_LIFE = 1.25;

/** Hoja de doble filo a lo largo de x, de -L a L, con nervio central y las dos puntas afiladas. */
function blade(kit, L, w, thick, rig, bend = 0, tone = 1) {
  const S = 12, at = (k, side, z) => { const q = k * 2 - 1, r = (1 - Math.abs(q) ** 1.7) ** 0.9; return [q * L, bend * q * q + side * w * r, z * thick * r]; };
  for (let i = 0; i < S; i++) for (const z of [1, -1]) for (const s of [1, -1]) {
    const k0 = i / S, k1 = (i + 1) / S, c0 = at(k0, 0, z), c1 = at(k1, 0, z), e0 = at(k0, s, 0), e1 = at(k1, s, 0), mid = at((k0 + k1) / 2, 0, 0);
    const q = tone * (s > 0 ? 1.12 : 0.62), dye = (k, v) => ({ color: [q, q, q * 1.03], look: [k, v, MAT.steel, 0], rig });
    const st = [dye(k0, 0), dye(k1, 0), dye(k0, s), dye(k1, s)];
    if (i > 0) kit.facet(c0, e0, c1, mid, (n) => [st[0], st[2], st[1]][n]);
    if (i < S - 1) kit.facet(e0, e1, c1, mid, (n) => [st[2], st[3], st[1]][n]);
  }
}

/** 0 y 1, los dos tajos; 2.., esquirlas finas pegadas a ellos (`aRig.y`: azar). */
function slashes() {
  const kit = new MeshKit();
  blade(kit, 0.50, 0.034, 0.016, [0, 0]);
  blade(kit, 0.50, 0.034, 0.016, [1, 0]);
  for (let i = 0; i < 8; i++) blade(kit, [0.17, 0.12, 0.20, 0.10][i % 4], 0.0085, 0.006, [2 + i, (i * 0.618) % 1], 0.010, 0.42);
  return kit.build();
}

export const DAMASCO_STAMP = stampLook({
  life: STAMP_LIFE,
  pieces: slashes,
  move: `
void piece(inout vec3 p, inout vec3 n) {
  float t = aInfo.y * LIFE, on = 1.0 - uStill, i = aRig.x, flatK = 1.0 - aSize.w;
  float way = i < 1.5 ? i * 2.0 - 1.0 : mod(i, 2.0) * 2.0 - 1.0, ang = way * -0.80;
  float start = i < 1.5 ? 0.075 * i : 0.05 + 0.05 * aRig.y;
  // cada tajo entra de punta a punta, tiembla y al final se afila hasta desaparecer
  float cut = mix(clamp((t - start) / 0.07, 0.0, 1.0), 1.0, uStill), thin = 1.0 - smoothstep(0.70, 1.0, aInfo.y);
  float size = aSize.y / 0.86 * roomy();
  vec3 q = p * size;
  if (i < 1.5) {
    float L = 0.50 * size;
    float front = -L + (2.0 * L + 0.16) * cut;
    q.yz *= clamp((front - q.x) / 0.16, 0.0, 1.0); // la punta va por delante
    q.x = min(q.x, front);
    q.y *= thin * (1.0 + 1.6 * exp(-max(t - start, 0.0) * 16.0) * on);
    q.y += 0.010 * sin(q.x * 16.0 + t * 70.0) * exp(-t * 9.0) * on;
    q.z *= thin;
  } else {
    q *= thin * cut;
    q.x += (0.16 + 0.17 * aRig.y) * (mod(i, 4.0) < 2.0 ? 1.0 : -1.0) * size;
    q.y += (0.052 + 0.03 * aRig.y) * (mod(i, 3.0) < 1.0 ? -1.0 : 1.0) * (1.0 + 0.5 * (1.0 - exp(-t * 6.0)) * on);
  }
  mat3 M = rotZ(ang + (i < 1.5 ? 0.0 : (aRig.y - 0.5) * 0.10));
  p = M * q;
  n = M * n;
  p.z += (i < 1.5 ? 0.045 + 0.030 * i : 0.030) + 0.016 * flatK;
}`,
  mark: `
vec4 mark(vec2 p, float t, float k, float seed) {
  float on = 1.0 - uStill, r = length(p), end = fall(0.72, 1.0, k) * smoothstep(0.0, 0.05, edgeOf());
  float heat = mix(exp(-t * 2.4), 0.35, uStill), cover = 0.0;
  vec3 base = sc(0.07, 0.05, 0.05), glow = vec3(0.0);
  // dos cortes hondos en X, con el metal fundido dentro
  for (int i = 0; i < 2; i++) {
    float f = float(i), way = f * 2.0 - 1.0, c = cos(-0.80 * way), s = sin(-0.80 * way);
    vec2 q = vec2(p.x * c + p.y * s, p.y * c - p.x * s);
    float cut = mix(smoothstep(0.0, 0.10, (t - 0.075 * f) / 0.07 * 2.2 - 1.1 - q.x), 1.0, uStill);
    float rag = (vn(vec2(q.x * 15.0, seed + f * 5.0 + step(0.0, q.y) * 3.0)) - 0.5) * 0.030;
    float w = 0.060 * pow(max(0.0, 1.0 - q.x * q.x / 1.1), 0.9) + rag * step(abs(q.x), 1.0), e = w - abs(q.y);
    float in1 = smoothstep(0.0, 0.012, e) * cut, near1 = exp(min(e, 0.0) * 16.0) * cut * step(abs(q.x), 1.04) * fall(0.85, 1.04, abs(q.x));
    cover = max(cover, max(in1 * 0.95, near1 * 0.42));
    glow += mix(sc(1.0, 0.34, 0.05), sc(1.0, 0.86, 0.50), smoothstep(0.0, 0.05, e)) * in1 * heat * 1.0;
    glow += sc(1.0, 0.36, 0.06) * near1 * heat * 0.42;
  }
  // fogonazo del cruce y trazos de chispas, una sola vez
  float a = atan(p.y, p.x) / 6.2832 + 0.5, n = 26.0, id = floor(a * n), h = h21(vec2(id, seed)), h2 = h21(vec2(seed, id));
  float da = abs(fract(a * n) - 0.5 + (h - 0.5) * 0.5) / n * 6.2832 * r;
  float head = (0.30 + 0.75 * h) * (1.0 - exp(-t * 11.0)) * 1.1, tail = head - 0.26 * exp(-t * 2.5) * (0.5 + h2);
  float spark = fall(0.004, 0.015, da) * smoothstep(tail, head, r) * step(r, head) * fall(0.30, 0.75, t) * on * step(0.25, h2);
  float burst = exp(-r * r * 16.0) * exp(-t * 5.5) * on * (1.0 - 0.75 * vI.w);
  base = mix(base, sc(1.0, 0.62, 0.22), clamp(spark + burst * 1.4, 0.0, 1.0));
  cover = max(cover, max(spark, min(1.0, burst * 1.3)));
  glow += sc(1.0, 0.60, 0.20) * spark * 0.7 + mix(sc(1.0, 0.95, 0.80), sc(1.0, 0.45, 0.10), smoothstep(0.0, 0.35, r)) * burst * 1.2;
  return compose(base, min(cover, 1.0) * end, glow * end);
}`,
  lit: `
  // el centro sigue al rojo un momento
  float core = exp(-t * 3.0) * (1.0 - uStill);
  float mid = abs(vL.x - 0.5) * 2.0;
  if (vRig.x < 1.5) {
    col = mix(col, sc(0.96, 0.97, 1.0), exp(-sq((abs(vL.y) - 0.10) / 0.10)) * 0.55); // nervio pulido
    col = mix(col, sc(0.10, 0.10, 0.13), smoothstep(0.86, 0.97, abs(vL.y)) * 0.8);
    col = mix(col, sc(1.0, 0.66, 0.30), core * exp(-mid * mid * 14.0) * 0.8);
  }
  glow += sc(1.0, 0.55, 0.18) * exp(-mid * 5.0) * core * 0.45;`,
});

// ---------------------------------------------------------------- hoyo
const LIFE = 1.78;
const BLADES = 14, HINGE = 0.232;

/** 0 hojas (`aRig.y`: su ángulo), 1 centro: tapa, aro de oro, pétalos y esmeralda. */
function rosette() {
  const kit = new MeshKit();
  // hoja de sable con su bisagra en el origen, a lo largo de x; el shader la gira y la reparte
  const LEN = 0.335, S = 12;
  const mid = (k) => 0.062 * k * k, wide = (k) => (0.031 + 0.019 * k) * (k > 0.72 ? Math.max(0, 1 - ((k - 0.72) / 0.28) ** 1.8) ** 0.8 : 1);
  const pt = (k, s, y) => { const tip = k > 0.72 ? ((k - 0.72) / 0.28) ** 1.6 * 0.044 : 0; return [k * LEN, y, mid(k) + tip + s * wide(k)]; };
  for (let i = 0; i < BLADES; i++) {
    const rig = [0, (i / BLADES) * TAU];
    for (let j = 0; j < S; j++) {
      const k0 = j / S, k1 = (j + 1) / S;
      for (const y of [1, -1]) {
        // lomo, mesa y filo: dos aristas a lo largo de la hoja
        const row = (k) => [pt(k, -1, 0), pt(k, -0.35, y * 0.010), pt(k, 0.42, y * 0.010), pt(k, 1, 0)];
        const A = row(k0), B = row(k1), inside = pt((k0 + k1) / 2, 0, 0), v = [-1, -0.35, 0.42, 1];
        for (let q = 0; q < 3; q++) {
          const tone = [0.80, 1.0, 1.18][q], st = (k, n) => ({ color: [tone, tone, tone * 1.01], look: [k, v[n], MAT.steel, 0], rig });
          kit.facet(A[q], A[q + 1], B[q], inside, (n) => [st(k0, q), st(k0, q + 1), st(k1, q)][n]);
          if (j < S - 1) kit.facet(A[q + 1], B[q + 1], B[q], inside, (n) => [st(k0, q + 1), st(k1, q + 1), st(k1, q)][n]);
        }
      }
    }
  }
  const c = [1, 0], N = 40, Y = [0, 1, 0];
  // tapa oscura: cierra el hoyo bajo las hojas
  for (let j = 0; j < N; j++) {
    const p = (r, y, n) => { const a = ((j + n) / N) * TAU; return [Math.cos(a) * r, y, Math.sin(a) * r]; }, dark = { color: [0.035, 0.022, 0.018], look: [0, 0, MAT.dark, 0], rig: c };
    kit.facet([0, 0.004, 0], p(0.255, 0.004, 0), p(0.255, 0.004, 1), [0, -1, 0], dark);
  }
  // aro de oro en tramos, uno entre cada dos hojas
  for (let i = 0; i < BLADES; i++) {
    const g = { color: COLORS.gold, look: [0, 0, MAT.gold, 0], rig: c }, a0 = ((i + 0.55) / BLADES) * TAU, a1 = ((i + 1.45) / BLADES) * TAU, T = 4;
    const box = (a) => [[0.220, 0.010], [0.225, 0.040], [0.251, 0.040], [0.258, 0.010]].map(([r, y]) => [Math.cos(a) * r, y, Math.sin(a) * r]);
    for (let j = 0; j < T; j++) {
      const A = box(a0 + ((a1 - a0) * j) / T), B = box(a0 + ((a1 - a0) * (j + 1)) / T), am = a0 + ((a1 - a0) * (j + 0.5)) / T, inside = [Math.cos(am) * 0.24, 0.018, Math.sin(am) * 0.24];
      for (let q = 0; q < 3; q++) { kit.facet(A[q], A[q + 1], B[q], inside, g); kit.facet(A[q + 1], B[q + 1], B[q], inside, g); }
      if (j === 0) { kit.facet(A[0], A[1], A[2], inside, g); kit.facet(A[0], A[2], A[3], inside, g); }
      if (j === T - 1) { kit.facet(B[0], B[1], B[2], inside, g); kit.facet(B[0], B[2], B[3], inside, g); }
    }
  }
  // ocho pétalos de acero entre la gema y el aro
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU, o = [Math.cos(a), 0, Math.sin(a)], s = [-o[2], 0, o[0]], P = (r, w, y) => [o[0] * r + s[0] * w, y, o[2] * r + s[2] * w];
    const tip = P(0.212, 0, 0.024), base = P(0.100, 0, 0.026), top = P(0.160, 0, 0.040), l = P(0.165, 0.026, 0.022), r = P(0.165, -0.026, 0.022), inside = P(0.155, 0, 0.0);
    for (const [x, y, z, k] of [[base, l, top, 1], [l, tip, top, 0.9], [tip, r, top, 0.72], [r, base, top, 0.82]]) kit.facet(x, y, z, inside, { color: [k, k, k * 1.02], look: [0, 0, MAT.steel, 0], rig: c });
  }
  gem(kit, [0, 0.030, 0], Y, [0, 0, 1], [1, 0, 0], 0.092, 0.074, c, COLORS.emeraldDeep, COLORS.emerald, 12, 0.55);
  return kit.build();
}

/** Chispas que saltan cuando las hojas encajan: trazos desde el aro. */
const sparkCards = (n) => Array.from({ length: n }, (_, i) => { const a = i * 2.39996; return { at: [Math.cos(a), 0, Math.sin(a)], kind: 1, seed: (i + 0.5) / n, size: [0.0085, 0.060] }; });
const OPEN = 0.46; // segundo en el que encajan

export const DAMASCO_PROP = {
  life: LIFE,
  solid: holeSolid({
    geometry: rosette,
    uniforms: 'uniform float uOpen;\nuniform float uSpin;\nuniform float uLift;\nuniform float uGlint;\nuniform float uHeart;',
    move: `
void piece(inout vec3 p, inout vec3 n) {
  if (aRig.x < 0.5) {
    // bisagra: cerradas, las hojas suben juntas como un capullo; abiertas, casi tumbadas
    float late = 0.10 * sin(aRig.y * 1.0) * (1.0 - uOpen) * uOpen * 4.0;
    mat3 H = rotZ(mix(1.50, 0.115, clamp(uOpen + late, 0.0, 1.12))), R = rotY(aRig.y + uSpin);
    float hinge = mix(0.105, ${HINGE.toFixed(3)}, clamp(uOpen, 0.0, 1.0));
    p = R * (H * p + vec3(hinge, 0.020, 0.0));
    n = R * H * n;
  } else {
    mat3 R = rotY(uSpin * 0.35);
    p = R * (p * vec3(uHeart, 1.0, uHeart));
    n = R * n;
  }
  p.y += uLift;
}`,
    lit: `
  float r0 = vL.x, mat0 = floor(vL.z + 0.5);
  if (mat0 > 1.5 && mat0 < 2.5) {
    float groove = fall(0.10, 0.16, abs(vL.y - 0.02)) * smoothstep(0.10, 0.16, r0) * fall(0.62, 0.70, r0) * step(0.001, r0);
    col = mix(col, sc(0.25, 0.27, 0.31), groove * 0.85);
    col += vec3(0.9, 0.95, 1.0) * uGlint * exp(-sq((r0 - 1.3 + 1.6 * uGlint) / 0.16)) * 0.9; // un brillo recorre las hojas al encajar
  } else if (mat0 > 0.5 && mat0 < 1.5) col += sc(0.20, 1.0, 0.60) * (0.10 + 0.45 * uGlint);`,
  }),
  fx: {
    geometry: () => cards([{ at: [0, 0, 0], kind: 0, size: [0.72, 0.72] }, { at: [0, 0, 0], kind: 2, size: [0.20, 0.20] }, ...sparkCards(30)]),
    vert: `
attribute vec4 aCard;
attribute vec2 aSize;
uniform float uOpen;
uniform float uLift;
varying vec4 vK;
varying float vA;
void main() {
  vK = aCard; vA = 1.0;
  float K = length(modelMatrix[0].xyz);
  if (aCard.z > 1.5) { // destello verde de la gema
    vec4 mv = modelViewMatrix * vec4(0.0, 0.10 + uLift, 0.0, 1.0);
    mv.xy += aCard.xy * aSize * K;
    gl_Position = projectionMatrix * mv;
    return;
  }
  if (aCard.z > 0.5) {
    float h = h21(vec2(aCard.w, 3.0)), h2 = h21(vec2(aCard.w, 8.0)), t = uT - ${OPEN.toFixed(2)} - 0.05 * h, L = 0.45 + 0.35 * h2, age = t / L;
    vA = (age > 0.0 && age < 1.0 ? 1.0 - age : 0.0) * (1.0 - uStill);
    vec3 v = vec3(position.x * (0.5 + 0.9 * h), 1.3 + 1.1 * h2, position.z * (0.5 + 0.9 * h));
    vec3 p = position * 0.25 + vec3(0.0, 0.04, 0.0) + v * t - vec3(0.0, 3.4, 0.0) * t * t;
    vec3 w = (modelViewMatrix * vec4(p, 1.0)).xyz, dir = mat3(modelViewMatrix) * (v - vec3(0.0, 6.8 * t, 0.0));
    vec2 q = dir.xy / max(length(dir.xy), 1e-3);
    w.xy += (q * aCard.y * aSize.y * (0.4 + 0.6 * vA) + vec2(-q.y, q.x) * aCard.x * aSize.x) * K * step(0.001, vA);
    gl_Position = projectionMatrix * vec4(w, 1.0);
    return;
  }
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position.x + aCard.x * aSize.x + 0.02, 0.006, position.z + aCard.y * aSize.y + 0.03, 1.0);
}`,
    frag: `
uniform float uOpen;
uniform float uSpin;
uniform float uGlint;
uniform float uHeart;
varying vec4 vK;
varying float vA;
${SHINE_GLSL}
void main() {
  if (vK.z > 1.5) {
    float s = star4(vK.xy) * uGlint;
    if (s < 0.01) discard;
    gl_FragColor = compose(sc(0.80, 1.0, 0.90), s * 0.75, sc(0.35, 1.0, 0.65) * s * 0.15);
  } else if (vK.z > 0.5) {
    float s = (1.0 - sq(vK.y)) * fall(0.2, 1.0, abs(vK.x)) * smoothstep(0.0, 0.3, vA);
    if (s < 0.01) discard;
    gl_FragColor = compose(mix(sc(1.0, 0.42, 0.06), sc(1.0, 0.92, 0.62), s * vA), s, sc(1.0, 0.5, 0.12) * s * 0.4);
  } else {
    // sombra de las hojas sobre el césped
    float r = length(vK.xy) * 0.72, a = atan(-vK.y, vK.x) - uSpin, open = clamp(uOpen, 0.0, 1.0), R = mix(0.24, 0.55, open);
    float leaf = 0.55 + 0.45 * cos(a * ${BLADES}.0 + 2.6 * (r - 0.25) * 4.0);
    float s = fall(R - 0.10, R + 0.03, r) * mix(1.0, smoothstep(0.15, 0.75, leaf), smoothstep(0.25, 0.34, r)) * uHeart;
    if (s < 0.01) discard;
    gl_FragColor = compose(sc(0.03, 0.07, 0.03), s * 0.46, vec3(0.0));
  }
}`,
  },
  uniforms: () => ({ uOpen: { value: 0 }, uSpin: { value: 0 }, uLift: { value: 0 }, uGlint: { value: 0 }, uHeart: { value: 0 } }),
  pose(u, t, life, still) {
    if (still) {
      u.uOpen.value = 1; u.uSpin.value = 0.2; u.uLift.value = 0.035; u.uGlint.value = 0; u.uHeart.value = 1;
      return;
    }
    // sube cerrada, se abre de golpe girando y al final se cierra y se hunde
    const up = smooth(0.02, 0.28, t), open = spring((t - 0.26) / 0.44), out = smooth(life - 0.42, life - 0.04, t), shut = smooth(life - 0.46, life - 0.18, t);
    u.uOpen.value = open * (t < 0.26 ? 0 : 1) * (1 - shut);
    u.uSpin.value = 3.2 * (1 - Math.exp(-Math.max(0, t - 0.1) * 3.6)) + 0.25 * t + 1.6 * shut;
    u.uLift.value = -0.42 * (1 - up) + 0.035 - 0.46 * out;
    u.uGlint.value = t < OPEN ? 0 : smooth(OPEN, OPEN + 0.12, t) * (1 - smooth(OPEN + 0.12, OPEN + 0.70, t));
    u.uHeart.value = Math.max(0.02, smooth(0.10, 0.36, t) * (1 - smooth(life - 0.26, life - 0.06, t)));
  },
};
