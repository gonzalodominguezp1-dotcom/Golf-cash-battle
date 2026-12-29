import { smooth } from './jewelKit.js';
import { CRACK_GLSL, SLAB, STAMP_HEAD, build, discAndSparks, discVert, face, icicle, quad, rnd, rockSolid, slabStamp } from './slabKit.js';

// Criónova (ice). Suelo: placa de hielo agrietada, con escarcha y manojos de púas en los bordes. Choque: corona de púas en
// el muro y escarcha en el suelo. Hoyo: flor de cristales alrededor, con carámbanos por dentro y ventisca.

const FROST = `
// grano de la escarcha: 0..1, con motas sueltas
float rime(vec2 p) { return vn(p * 9.0) * 0.40 + vn(p * 23.0) * 0.34 + vn(p * 61.0) * 0.26; }
`;

// ---------------------------------------------------------------- rastro
/** Manojo de púas echado hacia fuera: media bola de alto como mucho. */
const tuft = (i) => build((kit) => {
  const n = 7, s = 0.80 + 0.22 * rnd(i, 1);
  for (let j = 0; j < n; j++) {
    const f = (j / (n - 1)) * 2 - 1, long = s * (1 - 0.52 * Math.abs(f)) * (j % 2 ? 0.72 : 1), z = f * 0.050 + 0.014 * (rnd(i, j) - 0.5);
    icicle(kit, [-0.022 + 0.012 * rnd(i, j + 5), -0.02, z * 0.6], [0.012 + 0.052 * long * (0.6 + 0.5 * rnd(i, j + 9)), 0.112 * long, z + f * 0.050], 0.0115 + 0.006 * long, i * 9 + j, [0, 0], { sides: 5, waist: 0.22 });
  }
});

export const ICE_SLABS = {
  variants: 5, gap: 0.27, side: 0.200, piece: tuft,
  funcs: FROST,
  paint: `
  col = iceLit(N, V, vTint.x, baryEdge(vLook.xyz, 0.05), vTint.y);
  col *= mix(0.62, 1.0, smoothstep(0.0, 0.35, vTint.x)); // el pie, en sombra`,
  look: `
  vec3 v = vec3(dot(V, T), dot(V, L), max(dot(V, U), 0.42));
  vec2 w = vec2(m, d);
  float old = smoothstep(0.55, 0.98, k), tip = smoothstep(-0.10, 0.05, head - 0.9 * am);
  float rag = rime(w * 1.6), hw = 0.158 + 0.026 * (vn(vec2(d * 6.0, side * 3.0)) - 0.5) + 0.012 * (vn(vec2(d * 21.0, side * 7.0)) - 0.5);
  // se derrite: el borde retrocede y se abren huecos
  float s = hw * (1.0 - 0.55 * old) - am - 0.10 * old * smoothstep(0.62 - 0.55 * old, 0.75, rag) - (1.0 - tip) * 0.3;
  float body = smoothstep(0.0, 0.006, s);
  // placas grandes: dos capas de grietas, la de abajo desplazada por la vista
  const float S = 0.215;
  vec2 p = w / S + vec2(20.0, 0.0), c, o;
  float e = cells(p + 0.05 * (vn(p * 5.0) - 0.5), c, o), px = min(fwidth(p.x) + fwidth(p.y), 0.3), pair = h21(floor((c + o) * 64.0));
  float cw = 0.002 + 0.016 * vn(p * 4.0), crack = fall(cw, cw + 0.010 + px, e) * step(0.12, pair) * smoothstep(0.0, 0.04, k + uStill);
  float vein = fall(0.0, 0.16, e) * step(0.12, pair); // fractura que baja en el hielo, a un lado de la grieta
  float under = 0.0;
  #ifdef SPARKLE
    vec2 c2, o2, p2 = (w - v.xy / v.z * 0.05) / (S * 0.62) + vec2(47.0, 0.0);
    float e2 = cells(p2, c2, o2);
    under = fall(0.0, 0.05, e2) * step(0.40, h21(floor((c2 + o2) * 64.0)));
  #endif
  vec3 N = normalize(U + (T * (h21(c + 1.0) - 0.5) + L * (h21(c + 2.0) - 0.5)) * 0.16 + (T * (vn(p * 6.0) - 0.5) + L * (vn(p.yx * 6.0) - 0.5)) * 0.10 + T * side * fall(0.0, 0.022, s) * 0.8);
  vec3 R = reflect(-V, N);
  float deep = vn(w * 5.5 + 3.0) * 0.6 + vn(w * 13.0) * 0.4, ndv = clamp(dot(N, V), 0.0, 1.0);
  vec3 ice = mix(sc(0.27, 0.48, 0.63), sc(0.50, 0.75, 0.84), smoothstep(0.25, 0.72, deep));
  ice = mix(ice, sc(0.44, 0.84, 0.87), smoothstep(0.55, 0.85, vn(w * vec2(7.0, 3.6) + 21.0)) * 0.55); // fondo turquesa
  ice = mix(ice, sc(0.78, 0.94, 0.98), under * 0.34 + vein * 0.26);
  ice += vec3(0.85, 0.95, 1.0) * (0.22 * pow(1.0 - ndv, 2.0) + 0.55 * pow(max(dot(R, SUNDIR), 0.0), 24.0));
  // escarcha que entra desde los bordes, y su canto levantado
  float white = smoothstep(0.42, 1.0, am / hw + 1.1 * (rag - 0.5)) * 0.78 + smoothstep(0.66, 0.80, rime(w * 3.3 + 5.0)) * 0.30 * smoothstep(0.2, 0.8, am / hw);
  float lip = fall(0.0, 0.016, abs(s - 0.010));
  ice = mix(ice, sc(0.94, 0.985, 1.0), clamp(white, 0.0, 0.92));
  ice = mix(ice, vec3(1.0), max(crack * 0.85, lip * 0.70));
  ice *= mix(1.0, 0.72, fall(0.0, 0.014, abs(s - 0.030)) * 0.6); // sombra bajo el canto
  // fuera: escarcha en la hierba y agujas que se clavan hacia los lados
  float sp = 0.092, cell = d / sp + (side > 0.0 ? 0.0 : 0.43), id = floor(cell), h = h21(vec2(id, side)), lean = (h21(vec2(side, id)) - 0.5) * 0.9;
  float reach = (0.030 + 0.085 * h) * (1.0 - old), u = (am - hw + 0.02) / max(reach + 0.02, 1e-3);
  float ray = fall(0.7, 1.0, abs((fract(cell) - 0.5) * sp - lean * (am - hw)) / max(0.017 * (1.0 - u), 1e-4)) * step(0.0, u) * step(u, 1.0) * step(0.012, reach) * tip;
  float dust = fall(0.0, 0.115, am - hw) * smoothstep(0.36, 0.62, rag + 0.15 * fall(0.0, 0.05, am - hw)) * (1.0 - old) * tip;
  float shade = fall(0.0, 0.055, am - hw) * 0.42 * (1.0 - old) * tip; // azul debajo: el blanco se lee de día
  float outA = max(max(dust * 0.72, ray * 0.94), shade);
  vec3 outC = mix(sc(0.30, 0.50, 0.50), sc(0.93, 0.985, 1.0), clamp(max(dust * 0.85, ray) / max(outA, 0.01), 0.0, 1.0));
  base = mix(outC, ice, body);
  a = mix(outA, mix(0.96, 0.80, old), body);
  float tw = 0.0;
  #ifdef SPARKLE
    vec2 g = w / 0.052, gi = floor(g), gf = fract(g) - 0.5;
    tw = pow(max(0.0, sin(uTime * 2.2 * (1.0 - uStill) + h21(gi) * 40.0)), 12.0) * step(0.80, h21(gi + 3.1)) * fall(0.25, 0.80, sqrt(abs(gf.x)) + sqrt(abs(gf.y))) * (1.0 - uStill);
  #endif
  glow = vec3(0.85, 0.97, 1.0) * (tw * 0.7 * max(body, dust));`,
};

// ---------------------------------------------------------------- choque
const STAMP_LIFE = 1.6, CROWN = 26, FLY = 9;
export const ICE_STAMP = slabStamp({
  life: STAMP_LIFE,
  pieces: () => build((kit) => {
    for (let i = 0; i < CROWN; i++) { const l = [0.27, 0.13, 0.20, 0.10][i % 4] * (0.82 + 0.36 * rnd(i, 1)); icicle(kit, [0, 0, 0], [0, l, 0], 0.016 + 0.062 * l, i, [i, rnd(i, 2)], { sides: 5, waist: 0.24, flat: 0.7 }); }
    for (let i = 0; i < FLY; i++) { const s = [1.4, 0.6, 1.0, 0.7][i % 4]; icicle(kit, [0, -0.045 * s, 0], [0, 0.060 * s, 0], 0.019 * s, i + 50, [CROWN + i, rnd(i, 3)], { sides: 4, waist: 0.42 }); icicle(kit, [0, 0.0, 0], [0, -0.046 * s, 0], 0.019 * s, i + 50, [CROWN + i, rnd(i, 3)], { sides: 4, waist: 0.02 }); }
  }),
  move: `
void piece(inout vec3 p, inout vec3 n) {
  float t = aInfo.y * LIFE, on = 1.0 - uStill, i = aRig.x, h = aRig.y, h2 = h21(vec2(i, 4.0)), gone = smoothstep(0.76, 1.0, aInfo.y), wall = step(0.5, aSize.w);
  vec3 o; mat3 M; float s;
  if (i < ${CROWN - 0.5}) {
    // corona: dos vueltas de púas que brotan del golpe y apuntan hacia fuera
    float inner = step(0.5, mod(i, 2.0)), a = (i + 0.5 * (h - 0.5)) / ${CROWN}.0 * 6.2832 + 0.1, R = mix(0.120, 0.085, inner);
    float k = clamp((t - 0.05 * h2) / 0.16, 0.0, 1.0) - 1.0, pop = mix(1.0 + 2.6 * k * k * k + 1.6 * k * k, 1.0, uStill);
    o = vec3(cos(a) * R, sin(a) * R, 0.004);
    vec3 up = normalize(vec3(cos(a), sin(a), mix(0.34, 1.05, inner) + 0.25 * (h2 - 0.5)));
    if (wall > 0.5) {
      // abajo el muro se acaba: esas púas se tumban sobre el césped
      float low = smoothstep(0.05, -0.45, sin(a));
      up = normalize(mix(up, vec3(cos(a) * 0.9, 0.16 + 0.10 * h2, 0.75), low));
      o.y = max(o.y, -aFit.x + 0.012); o.z += 0.05 * low;
    }
    vec3 sx = normalize(cross(up, vec3(-sin(a), cos(a), 0.12))), sz = cross(sx, up);
    M = mat3(sx, up, sz);
    s = pop * (1.0 - gone) * endOf(o.x, 0.16 * abs(up.x));
  } else {
    float a = 0.35 + (i - ${CROWN}.0) * 2.39996, go = mix(1.0 - exp(-t * 5.0), 0.7, uStill);
    o = vec3(cos(a) * (0.16 + 0.26 * h) * go, (0.12 + sin(a) * 0.22) * go + 0.06, 0.05 + (0.10 + 0.32 * h2) * go) * roomy();
    float drop = 0.85 * t * t * on;
    if (wall > 0.5) o.y = max(o.y - drop, -aFit.x + 0.016); else { o.xy *= 1.2; o.z = max(o.z + 0.14 - drop, 0.016); }
    float spin = (1.0 - exp(-t * 2.4)) * (2.0 + 4.0 * h2) * on;
    M = rotZ(a - 1.5708 + 0.3 * spin * (h - 0.5)) * rotY(0.5 + spin) * rotX((h2 - 0.5) * 0.8);
    s = mix(smoothstep(0.0, 0.05, t), 1.0, uStill) * (1.0 - gone);
  }
  p = M * p * s + o; n = M * n;
}`,
  mark: `${STAMP_HEAD}${FROST}
vec4 mark(vec2 p, float t, float k, float seed) {
  vec2 q = p * vec2(0.76, 0.66);
  float r = length(q), an = atan(q.y, q.x), on = 1.0 - uStill, lim = smoothstep(0.0, 0.03, edgeOf());
  float grow = mix(1.0 - exp(-t * 10.0), 1.0, uStill), melt = smoothstep(0.55, 1.0, k), rag = rime(q * 1.7 + seed);
  // agujas de escarcha: dos coronas de rayos con punta
  float ray = 0.0;
  for (int j = 0; j < 2; j++) {
    float n = j == 0 ? 17.0 : 29.0, u = (an / 6.2832 + 0.5) * n + float(j) * 0.4, id = mod(floor(u), n), h = h21(vec2(id, seed + float(j) * 7.0));
    float R = (j == 0 ? 0.30 + 0.34 * h : 0.20 + 0.20 * h) * grow, half1 = (j == 0 ? 0.026 : 0.017) * max(1.0 - r / max(R, 1e-3), 0.0) * (1.0 + 2.0 * fall(0.0, 0.3, r));
    float da = abs(fract(u) - 0.5 + 0.35 * (h - 0.5)) / n * 6.2832 * r;
    ray = max(ray, fall(half1 * 0.75, half1 + 0.003, da) * step(r, R));
  }
  // placa helada en el centro y polvo alrededor
  float edge = (0.235 + 0.06 * (vn(vec2(an * 3.0, seed)) - 0.5)) * grow, plate = fall(edge - 0.015, edge, r + 0.05 * (rag - 0.5));
  vec2 g = q / 0.105 + floor(seed) * 3.0 + 40.0, c, o;
  float e = cells(g, c, o), px = min(fwidth(g.x) + fwidth(g.y), 0.3), pair = h21(floor((c + o) * 64.0));
  float crack = fall(0.020, 0.035 + px, e) * step(0.25, pair);
  float dust = fall(0.15, 0.62, r / max(grow, 0.05) + 0.42 * (rag - 0.5)) * smoothstep(0.22, 0.72, rag + 0.25 * fall(0.1, 0.4, r));
  vec3 ice = mix(sc(0.20, 0.44, 0.62), sc(0.52, 0.80, 0.90), 0.55 * h21(c + 3.0) + 0.45 * smoothstep(0.05, 0.24, r));
  ice = mix(ice, sc(0.95, 0.99, 1.0), clamp(crack * 0.9 + smoothstep(0.55, 0.75, rag) * 0.5 * smoothstep(0.08, 0.22, r), 0.0, 1.0));
  float white = max(ray * 0.95, dust * 0.72), shade = fall(0.10, 0.52, r / max(grow, 0.05)) * 0.45;
  float cover = max(max(plate * 0.92, white), shade);
  vec3 base = mix(sc(0.44, 0.62, 0.70), sc(0.93, 0.985, 1.0), clamp(white / max(cover, 0.01), 0.0, 1.0));
  base = mix(base, ice, plate * (1.0 - 0.6 * ray * smoothstep(0.12, 0.24, r)));
  // copos de seis puntas pegados al suelo y al muro
  vec2 fg = q / 0.15 + seed, fi = floor(fg), fq = fract(fg) - 0.5 - 0.35 * (vec2(h21(fi), h21(fi.yx + 5.0)) - 0.5);
  float fr = length(fq), fa = atan(fq.y, fq.x), flake = fall(0.0, 0.035, abs(sin(fa * 3.0)) * fr) * fall(0.10, 0.17, fr) * step(0.62, h21(fi + 9.0)) * smoothstep(0.22, 0.30, r) * fall(0.5, 0.62, r / max(grow, 0.05));
  base = mix(base, vec3(1.0), flake); cover = max(cover, flake * 0.95);
  float fade = lim * fall(0.86, 1.0, max(abs(p.x), abs(p.y))) * fall(0.0, 0.25, melt * 1.25 - 0.9 * rag - 0.05), pulse = on * (1.0 - vI.w) * exp(-t * 7.0);
  return compose(base, cover * fade, vec3(0.75, 0.94, 1.0) * (exp(-r * r * 45.0) * 0.8 * pulse) * fade);
}`,
  lit: `
  if (dot(N, V) < 0.0) N = -N;
  col = iceLit(N, V, vC.x, baryEdge(vL.xyz, 0.045), vRig.y);
  if (vRig.x < ${CROWN - 0.5}) col *= mix(0.58, 1.0, smoothstep(0.0, 0.40, vC.x));`,
});

// ---------------------------------------------------------------- hoyo
const LIFE = 1.78;
/** Pétalo tallado a lo largo de +x desde el borde del hoyo: hoja con nervio alto y facetas a cada lado. */
function petal(kit, L, W, h, rig, seed) {
  const rows = [[0, 0.42, 0.010], [0.30, 0.92, 0.45], [0.52, 1, 0.72], [0.76, 0.62, 0.90]]; // [a lo largo, ancho, alto]
  const rib = rows.map(([x, w, y]) => [x * L, y * h + 0.030 * w * (L / 0.3), 0]), tip = [L, h, 0], tones = (j) => rnd(seed, j);
  for (const s of [-1, 1]) {
    const side = rows.map(([x, w, y], j) => [(x - 0.05) * L, y * h, s * w * W * (0.92 + 0.16 * rnd(seed, j + (s > 0 ? 3 : 9)))]);
    const low = side.map((p) => [p[0], p[1] - 0.030, p[2] * 0.55]), inside = [L * 0.4, h * 0.45 - 0.02, 0];
    for (let j = 0; j < 3; j++) {
      const t0 = rows[j][0], t1 = rows[j + 1][0];
      // cada tramo, partido en dos facetas: como las venas de la lámina
      face(kit, rib[j], rib[j + 1], side[j + 1], inside, SLAB.ice, rig, { tips: [t0, t1, t1], tone: tones(j * 2 + s) });
      face(kit, rib[j], side[j + 1], side[j], inside, SLAB.ice, rig, { tips: [t0, t1, t0], tone: tones(j * 2 + 9 + s) });
      quad(kit, side[j], side[j + 1], low[j + 1], low[j], inside, SLAB.ice, rig, { tips: [t0 * 0.5, t1 * 0.5, 0, 0], tone: 0.2 });
    }
    face(kit, rib[3], tip, side[3], inside, SLAB.ice, rig, { tips: [0.8, 1, 0.8], tone: tones(20 + s) });
    face(kit, side[3], tip, low[3], inside, SLAB.ice, rig, { tips: [0.4, 1, 0], tone: 0.2 });
  }
}
/** `rig.x`: sitio en la vuelta (0..1) + 2 × capa; `rig.y`: azar. Capas: 0 pétalos, 1 los de dentro, 2 agujas del suelo, 3 carámbanos. */
function flower() {
  return build((kit) => {
    const n = 11;
    for (let i = 0; i < n; i++) {
      const back = -Math.cos((i / n) * Math.PI * 2); // por detrás, más altos
      petal(kit, 0.285 + 0.035 * rnd(i, 1) + 0.02 * back, 0.082, 0.150 + 0.050 * back, [(i / n), rnd(i, 2)], i + 1);
      petal(kit, 0.165 + 0.03 * rnd(i, 3), 0.048, 0.155 + 0.045 * back, [2 + (i + 0.5) / n, rnd(i, 4)], i + 31);
    }
    for (let i = 0; i < 24; i++) { const l = 0.10 + 0.14 * rnd(i, 5); icicle(kit, [0.10, 0.0, 0], [0.16 + l, 0.030 + 0.05 * rnd(i, 6), 0], 0.018, i + 70, [4 + (i + 0.6 * rnd(i, 7)) / 24, rnd(i, 8)], { sides: 4, flat: 0.6 }); }
    for (let i = 0; i < 18; i++) icicle(kit, [-0.018, 0.012, 0], [-0.030, -0.05 - 0.09 * rnd(i, 9), 0], 0.013, i + 100, [6 + i / 18, rnd(i, 10)], { sides: 4, waist: 0.1 });
  });
}

const WISPS = 4;
export const ICE_PROP = {
  life: LIFE,
  solid: rockSolid({
    geometry: flower,
    uniforms: 'uniform float uRise;\nuniform float uGone;',
    move: `
void piece(inout vec3 p, inout vec3 n) {
  float layer = floor(aRig.x * 0.5 + 0.001), at = aRig.x - layer * 2.0, a = at * 6.2832;
  // la flor se abre: los pétalos salen de pie y se tumban hacia fuera, uno tras otro
  float k = clamp(uRise * 1.7 - 0.45 * aRig.y - 0.12 * layer, 0.0, 1.0) - 1.0, up = 1.0 + 2.4 * k * k * k + 1.4 * k * k, gone = clamp(uGone * 1.5 - 0.5 * aRig.y, 0.0, 1.0);
  float s = clamp(up, 0.0, 1.2) * (1.0 - gone), fold = layer < 1.5 ? (1.0 - up) * 1.25 : 0.0, c = cos(fold), q = sin(fold);
  p = vec3(p.x * c - p.y * q, p.x * q + p.y * c, p.z) * s; n = vec3(n.x * c - n.y * q, n.x * q + n.y * c, n.z);
  float R = 0.252 + (layer > 2.5 ? 0.0 : 0.006 * layer);
  p.y += layer < 0.5 ? 0.004 : layer < 1.5 ? 0.020 * s : 0.0;
  p = vec3(cos(a) * (p.x + R) - sin(a) * p.z, p.y - 0.03 * gone, sin(a) * (p.x + R) + cos(a) * p.z);
  n = vec3(cos(a) * n.x - sin(a) * n.z, n.y, sin(a) * n.x + cos(a) * n.z);
}`,
    paint: `
  float ed = baryEdge(vLook.xyz, 0.045), layer = floor(vRig.x * 0.5 + 0.001);
  col = iceLit(N, V, vTint.x, ed, vTint.y);
  col = mix(col * sc(0.62, 0.84, 0.95), col, smoothstep(0.05, 0.60, vTint.x) * 0.75 + 0.25 * vTint.y); // más azul junto al hoyo
  if (layer < 1.5) col = mix(col, sc(0.95, 0.99, 1.0), smoothstep(0.62, 0.80, vn(vAt.xz * 70.0 + vRig * 9.0)) * 0.35 * smoothstep(0.4, 0.9, N.y));`,
  }),
  fx: {
    geometry: () => discAndSparks(26, 0.90, Array.from({ length: WISPS }, (_, i) => ({ at: [0, 0, 0], kind: 2, seed: i, size: [1, 1], cols: 26 }))),
    vert: discVert(`
  if (aCard.z > 1.5) {
    // cinta de ventisca que sale del hoyo y sube enroscada
    float u = aCard.x * 0.5 + 0.5, i = aCard.w, t = mix(uT, 0.9, uStill);
    vec3 c0 = wisp(i, u, t), c1 = wisp(i, u + 0.03, t);
    vec4 mv = modelViewMatrix * vec4(c0, 1.0);
    vec2 dv = (mat3(modelViewMatrix) * (c1 - c0)).xy, side = normalize(vec2(-dv.y, dv.x));
    mv.xy += side * aCard.y * (0.020 + 0.050 * sin(3.1416 * u)) * length(modelMatrix[0].xyz);
    vA = u;
    gl_Position = projectionMatrix * mv;
    return;
  }`, `
vec3 wisp(float i, float u, float t) {
  float a = i * 1.5708 + 0.5 + u * (3.3 + 0.5 * i) + t * 1.5, R = 0.20 + 0.27 * sin(u * 2.6) + 0.05 * sin(u * 7.0 + i * 2.0);
  return vec3(cos(a) * R, 0.02 + (0.50 + 0.08 * i) * u * smoothstep(0.0, 0.9, t) + 0.03 * sin(u * 9.0 + i), sin(a) * R);
}`),
    frag: `
uniform float uRise;
uniform float uGone;
varying vec4 vK;
varying float vA;
${CRACK_GLSL}${FROST}
void main() {
  float on = 1.0 - uStill, open = smoothstep(0.05, 0.7, uRise) * (1.0 - uGone);
  if (vK.z > 1.5) {
    float x = abs(vK.y), t = uT * on, f = sin(3.1416 * clamp(vA, 0.0, 1.0)) * open;
    float n = vn(vec2(vA * 6.0 - t * 3.0, vK.y * 1.6 + vK.w * 5.0)) * 0.6 + vn(vec2(vA * 15.0 - t * 5.0, vK.y * 4.0 + vK.w)) * 0.4;
    f *= fall(0.05, 1.0, x) * smoothstep(0.18, 0.75, n) * (1.0 - 0.45 * step(2.5, vK.w));
    gl_FragColor = compose(sc(0.86, 0.96, 1.0), min(f * 1.25, 0.92), vec3(0.0));
    return;
  }
  if (vK.z > 0.5) {
    // copos de seis brazos
    float fr = length(vK.xy), fa = atan(vK.y, vK.x) + vK.w * 9.0, s = max(fall(0.05, 0.20, abs(sin(fa * 3.0)) * fr) * fall(0.7, 1.0, fr), exp(-fr * fr * 14.0)) * vA;
    if (s < 0.01) discard;
    gl_FragColor = compose(mix(sc(0.62, 0.86, 0.98), vec3(1.0), s), s * 0.95, vec3(0.8, 0.95, 1.0) * s * 0.2);
    return;
  }
  // escarcha en el suelo: agujas largas, placa azulada y polvo
  vec2 q = vK.xy * 0.90;
  float r = length(q), an = atan(q.y, q.x), rag = rime(q * 1.7 + 3.0), ray = 0.0, ring = step(0.24, r);
  for (int j = 0; j < 2; j++) {
    float n = j == 0 ? 19.0 : 31.0, u = (an / 6.2832 + 0.5) * n + float(j) * 0.4, id = mod(floor(u), n), h = h21(vec2(id, 4.0 + float(j) * 7.0));
    float R = (j == 0 ? 0.60 + 0.28 * h : 0.50 + 0.18 * h) * (0.35 + 0.65 * open), w = (j == 0 ? 0.040 : 0.024) * max(1.0 - r / R, 0.0) * 2.0;
    ray = max(ray, fall(w * 0.75, w + 0.004, abs(fract(u) - 0.5 + 0.35 * (h - 0.5)) / n * 6.2832 * r) * step(r, R));
  }
  float dust = fall(0.35, 0.88, r + 0.30 * (rag - 0.5)) * smoothstep(0.20, 0.72, rag + 0.22 * fall(0.3, 0.6, r)), shade = fall(0.42, 0.74, r) * 0.55;
  float white = max(ray * 0.92, dust * 0.72), pit = fall(0.225, 0.245, r), cover = max(white, shade) * open * ring;
  vec3 base = mix(sc(0.34, 0.54, 0.58), sc(0.92, 0.985, 1.0), clamp(white / max(max(white, shade), 0.01), 0.0, 1.0));
  // el fondo del hoyo se hiela: azul oscuro, claro contra el borde
  vec3 cold = mix(sc(0.07, 0.15, 0.24), sc(0.40, 0.66, 0.78), smoothstep(0.10, 0.24, r) * (0.5 + 0.5 * rag));
  gl_FragColor = compose(mix(base, cold, pit), max(cover, pit * open * 0.82), vec3(0.0));
}`,
  },
  uniforms: () => ({ uRise: { value: 0 }, uGone: { value: 0 } }),
  pose(u, t, life, still) {
    u.uRise.value = still ? 1 : Math.min(1, t / 0.62);
    u.uGone.value = still ? 0 : smooth(life - 0.42, life - 0.02, t);
  },
};
