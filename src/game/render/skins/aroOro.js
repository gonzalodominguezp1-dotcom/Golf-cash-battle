import { MeshKit } from './meshKit.js';
import { RIBBON_HEAD } from './mythicGlsl.js';
import { COLORS, MAT, SHINE_GLSL, cards, gem, holeSolid, hoop, ribbonFrame, smooth, spring, stampLook, starCards } from './jewelKit.js';

// Aro de Oro (prestigio_oro). Estela: dos cintas de oro trenzadas con volutas y rubíes. Choque: astrolabio en 3D delante
// del muro. Hoyo: sol dorado entre aros con rubíes sobre la luz que sube del hoyo.

const TAU = Math.PI * 2;
const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1];

// ---------------------------------------------------------------- estela
/** Ancho de la cinta para `fx.trail.width`. */
export const ORO_WIDTH = 2.35;

export const ORO_RIBBON = `${RIBBON_HEAD}${ribbonFrame(ORO_WIDTH)}
const float FREQ = 5.4;
// voluta: espiral que se cierra, con un brazo que sale de su punto de partida. >0 dentro
float scroll(vec2 q, float R, out float th) {
  float r = max(length(q), 1e-4), a = atan(q.y, q.x), g = 0.24;
  float n = floor((log(R / r) / g - a) / 6.2832 + 0.5);
  th = clamp(a + 6.2832 * n, 0.0, 10.5);
  float s = R * 0.21 * mix(1.0, 0.45, th / 10.5) - length(q - R * exp(-g * th) * vec2(cos(th), sin(th)));
  // brazo: arco más abierto, tangente a la espiral
  float R2 = R * 2.5; vec2 c = vec2(R - R2, 0.0), d = q - c; float b = atan(d.y, d.x);
  if (b < 0.02 && b > -1.05) { float s2 = R * 0.21 * mix(1.0, 0.30, -b / 1.05) - abs(length(d) - R2); if (s2 > s) { s = s2; th = b; } }
  return s;
}
// rubí tallado engastado; q en radios de la gema. rgb y cobertura
vec4 jewel(vec2 q, float px) {
  float r = length(q), a = atan(q.y, q.x), f = floor(a / 0.7854 + 0.5), sec = abs(a - f * 0.7854);
  float table = fall(0.50, 0.56, r);
  float sh = mix(0.15 + 0.75 * h21(vec2(f, 3.0)) * step(0.2, sec) + 0.35 * step(sec, 0.2), 0.62 + 0.40 * dot(q, vec2(0.7, -0.7)), table);
  vec3 c = mix(sc(0.45, 0.0, 0.08), sc(0.98, 0.13, 0.24), clamp(sh, 0.0, 1.0));
  c = mix(c, sc(1.0, 0.70, 0.74), exp(-sq((r - 0.53) / 0.05)) * 0.55);
  c = mix(c, vec3(1.0), exp(-dot(q - vec2(0.18, -0.16), q - vec2(0.18, -0.16)) * 60.0) * 0.85);
  vec3 g = goldRamp(0.55 + 0.45 * sin(a * 1.0 + 0.8));
  g = mix(g, sc(0.30, 0.15, 0.02), smoothstep(1.32, 1.42, r));
  c = mix(c, g, smoothstep(1.0 - px, 1.0 + px, r));
  return vec4(c, fall(1.44 - px, 1.44 + px, r));
}
void over(inout vec3 c, inout float a, vec3 k, float m) { c = mix(c, k, m); a = max(a, m); }
void main() {
  float x = vUv.x, m = (vUv.y * 2.0 - 1.0) * HALF_W, d = vDist, b = max(uHead - vDist, 0.0);
  float px = max(fwidth(m), 0.0012), far = fall(0.010, 0.030, fwidth(d)); // de lejos se quita el detalle fino
  float grow = smoothstep(0.02, 0.36, b) * (1.0 - 0.30 * x), amp = 0.112 * grow;
  float ph = d * FREQ, sn = sin(ph), cs = cos(ph);
  float thin = mix(1.0, 0.30, smoothstep(0.55, 1.0, x));
  vec3 col = sc(0.86, 0.70, 0.24);
  float a = 0.0;

  // resplandor: hilos de luz que se quedan atrás
  float haze = fall(0.02, 0.20, abs(m)) * (0.35 + 0.65 * vn(vec2(m * 42.0, d * 1.6)));
  a = haze * 0.34 * grow;
  vec3 glow = sc(1.0, 0.74, 0.30) * haze * 0.05;

  // volutas: dentro de cada lazo, con un rubí en el ojo, y por fuera en cada cruce
  float cell = floor(ph / 3.1416), u = (ph - (cell + 0.5) * 3.1416) / FREQ, way = mod(cell, 2.0) * 2.0 - 1.0, th;
  vec2 q = vec2(u * way, m * way);
  float s = scroll(vec2(-q.y, q.x) * vec2(1.0, 0.92), 0.050, th);
  float inA = smoothstep(-px, px, s) * grow * fall(0.62, 0.9, x);
  over(col, a, mix(goldRamp(0.50 + 0.45 * sin(th * 1.0 + 0.6)), sc(0.34, 0.18, 0.03), fall(0.0, 0.0035, s) * 0.8), inA);
  float c2 = floor(ph / 3.1416 + 0.5), u2 = (ph - c2 * 3.1416) / FREQ, sd = sign(m), w2 = mod(c2, 2.0) * 2.0 - 1.0;
  float R2 = 0.044 + 0.012 * h21(vec2(c2, sd));
  vec2 q2 = vec2((u2 + 0.04 * sd * w2) * sd * w2, abs(m) - 0.150 - 0.02 * h21(vec2(sd, c2)));
  s = scroll(vec2(q2.y, -q2.x), R2, th);
  float inB = smoothstep(-px, px, s) * smoothstep(0.30, 0.55, b) * fall(0.62, 0.92, x);
  over(col, a, mix(goldRamp(0.50 + 0.45 * sin(th * 1.0 - 0.5)), sc(0.34, 0.18, 0.03), fall(0.0, 0.0035, s) * 0.8), inB);

  // dos cintas: la grabada (k = 0) lleva los rubíes; pasan una por encima de la otra
  float first = cs > 0.0 ? 1.0 : 0.0; // la que va debajo
  for (int i = 0; i < 2; i++) {
    float k = i == 0 ? first : 1.0 - first, sg = 1.0 - 2.0 * k;
    float slope = sg * amp * FREQ * cs, inv = 1.0 / sqrt(1.0 + slope * slope), y = (m - sg * amp * sn) * inv;
    float roll = 0.5 + 0.5 * sin(ph * 1.0 + 0.9 * sg); // la cinta gira sobre sí misma
    float hw = mix(0.024, 0.037, k > 0.5 ? roll : 0.75 + 0.25 * roll) * thin * smoothstep(-0.05, 0.12, b), w = y / hw;
    float in1 = smoothstep(-px, px, hw - abs(y));
    float under = i == 1 ? fall(hw, hw + 0.022, abs(y)) * 0.55 * a : 0.0; // sombra sobre la de debajo
    col = mix(col, sc(0.22, 0.11, 0.02), under);
    float sheen = 0.50 + 0.30 * sin(ph * 2.0 + 1.2 * sg + w * 0.8) + 0.18 * w * sg + 0.26 * exp(-sq((w + 0.30) / 0.22)) * roll;
    vec3 g = goldRamp(clamp(sheen, 0.0, 1.0));
    if (k < 0.5) {
      float l = d / inv * 46.0, e = min(abs(w - 0.48 * sin(l)), abs(w + 0.48 * sin(l)));
      float cut = fall(0.10, 0.24, e) * fall(0.60, 0.70, abs(w));
      g = mix(g, sc(0.42, 0.24, 0.04), cut * 0.80 * far);
      g = mix(g, goldRamp(0.95), fall(0.05, 0.13, abs(abs(w) - 0.80)) * 0.55);
    }
    g = mix(g, sc(0.30, 0.15, 0.02), smoothstep(1.0 - 0.0055 / hw, 1.0, abs(w)) * 0.85); // trazo oscuro del canto
    over(col, a, g, in1);
    if (k < 0.5) {
      float gap = 3.1416 / FREQ * 1.0, id = floor(d / gap + 0.25), gu = (d / gap + 0.25 - id - 0.5) * gap;
      vec4 r = jewel(vec2(gu / inv * 0.9, y) / (0.031 * thin), px / 0.031);
      over(col, a, r.rgb, r.a * smoothstep(0.10, 0.22, b));
    }
  }
  vec4 eye = jewel(vec2(u, m) / 0.0165, px / 0.0165);
  over(col, a, eye.rgb, eye.a * grow * fall(0.62, 0.85, x) * step(1.0, mod(cell, 2.0) + step(0.3, h21(vec2(cell, 2.0)))));

  // estrellas doradas alrededor: nacen y se apagan despacio
  vec2 gd = vec2(d / 0.17, m / 0.13 + 0.5), id = floor(gd);
  float h = h21(id + 3.0), h2 = h21(id.yx + 9.0), tw = 0.55 + 0.45 * sin(uTime * (3.0 + 3.0 * h) + h2 * 6.2832);
  vec2 sq0 = (fract(gd) - 0.5 - 0.26 * (vec2(h, h2) - 0.5)) * vec2(0.17 * 0.62, 0.13) / (0.026 + 0.034 * h2 * h2);
  float st = star4(sq0) * step(0.42, h) * tw * smoothstep(0.12, 0.3, b);
  over(col, a, sc(1.0, 0.94, 0.62), st);
  glow += sc(1.0, 0.86, 0.45) * st * 0.35;

  float life = vColor.a * uFade * fall(0.72, 1.0, x) * fall(0.95, 1.0, abs(vUv.y * 2.0 - 1.0));
  gl_FragColor = compose(col, clamp(a, 0.0, 0.98) * life, glow * life);
}`;

// ---------------------------------------------------------------- choque
const STAMP_LIFE = 1.3;

/** Astrolabio: 0 aro grande, 1 aro que gira, 2 agujas, 3 alidada con dos rubíes. */
function astrolabe() {
  const kit = new MeshKit();
  hoop(kit, 0.205, 0.0150, 0.0195, X, Y, [0, 0], { n: 44, cut: 12 });
  hoop(kit, 0.158, 0.0095, 0.0105, X, Y, [1, 0], { n: 30, sides: 6 });
  const g = (v) => ({ color: COLORS.gold, look: [0, v, MAT.gold, 0], rig: [2, 0] });
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + 0.35 + (i % 2) * 0.16, L = [0.33, 0.25, 0.30, 0.26][i % 4], c = [Math.cos(a), Math.sin(a), 0], s = [-c[1] * 0.0135, c[0] * 0.0135, 0];
    kit.spike([c[0] * 0.03, c[1] * 0.03, 0], [c[0] * L, c[1] * L, 0], s, [0, 0, 0.008], g(0), g(1));
  }
  const rod = (rig) => ({ color: COLORS.gold, look: [0, 0, MAT.gold, 0], rig });
  kit.tube([[-0.255, 0, 0], [-0.08, 0, 0], [0.08, 0, 0], [0.255, 0, 0]], [0.0065, 0.009, 0.009, 0.0065], 6, () => rod([3, 0]), 1, Z);
  for (const s of [-1, 1]) gem(kit, [s * 0.275, 0, 0], Z, X, Y, 0.024, 0.024, [3, 0], COLORS.rubyDeep, COLORS.ruby, 8);
  kit.ball([0, 0, 0], [0.030, 0.030, 0.022], 10, 6, rod([3, 0]));
  return kit.build();
}

export const ORO_STAMP = stampLook({
  life: STAMP_LIFE,
  pieces: astrolabe,
  move: `
void piece(inout vec3 p, inout vec3 n) {
  float t = aInfo.y * LIFE, on = 1.0 - uStill;
  float open = mix(1.0 - exp(-t * 15.0) * cos(t * 24.0), 1.0, uStill), gone = smoothstep(0.76, 1.0, aInfo.y);
  float spin = 5.0 * (1.0 - exp(-t * 3.2)) * on; // arranca con el golpe y se frena
  mat3 M = mat3(1.0);
  if (aRig.x < 0.5) M = rotY(0.34 + 0.50 * exp(-t * 4.0) * sin(t * 17.0) * on) * rotX(-0.22) * rotZ(0.4 * spin);
  else if (aRig.x < 1.5) M = rotZ(0.65) * rotX(1.05 + 1.1 * spin);
  else if (aRig.x < 2.5) M = rotZ(-0.45 * spin);
  else M = rotY(0.30) * rotZ(-0.85 + 0.9 * (spin - 5.0 * on));
  float size = aSize.y / 0.80 * roomy() * open * (1.0 - gone);
  if (aRig.x > 1.5 && aRig.x < 2.5) size *= 1.0 + 0.35 * exp(-t * 9.0) * on;
  p = M * p * size;
  n = M * n;
  p.z += 0.115 + 0.05 * gone; // delante de la cara: ninguna pieza atraviesa el muro
  p.z = max(p.z, 0.012);
}`,
  mark: `
vec4 mark(vec2 p, float t, float k, float seed) {
  float r = length(p), a = atan(p.y, p.x), on = 1.0 - uStill, end = fall(0.70, 1.0, k) * smoothstep(0.0, 0.05, edgeOf());
  // destello: rayos de oro y de rubí que salen del punto de choque una sola vez
  float n = 22.0, id = floor((a / 6.2832 + 0.5) * n), h = h21(vec2(id, seed)), h2 = h21(vec2(seed, id));
  float da = abs(fract((a / 6.2832 + 0.5) * n) - 0.5) / n * 6.2832 * r;
  float reach = (0.45 + 0.55 * h) * (1.0 - exp(-t * 20.0)), from = (0.95 + 0.4 * h2) * smoothstep(0.10, 0.62, t);
  float ray = fall(0.0, 0.050 * (1.0 - r / max(reach, 0.01)) + 0.004, da) * step(from * reach, r) * step(r, reach) * on;
  float red = step(0.52, h2);
  float burst = exp(-r * r * 9.0) * exp(-t * 4.5) * on * (1.0 - 0.75 * vI.w);
  // marca que queda: esfera de astrolabio grabada a fuego, que se enfría
  float cut = smoothstep(0.03, 0.12, t) * mix(1.0, 0.8, uStill), hot = mix(exp(-t * 2.6), 0.35, uStill);
  float tick = fall(0.004, 0.012, abs(fract(a / 6.2832 * 48.0) - 0.5) / 48.0 * 6.2832 * r) * step(0.60, r) * step(r, 0.685);
  float line = max(max(fall(0.005, 0.014, abs(r - 0.70)), fall(0.004, 0.012, abs(r - 0.59))), tick);
  line = max(line, fall(0.004, 0.012, abs(length(p - vec2(0.0, 0.17)) - 0.40)) * step(r, 0.59));
  line = max(line, fall(0.004, 0.014, min(abs(p.x), abs(p.y))) * step(r, 0.59) * 0.8) * cut;
  float sh = fall(0.08, 0.16, abs(length(p - vec2(0.05, -0.07)) - 0.44)) * 0.30 * smoothstep(0.02, 0.1, t); // sombra del aro
  vec3 base = mix(sc(0.20, 0.10, 0.03), mix(sc(0.30, 0.16, 0.05), sc(1.0, 0.66, 0.20), hot), line), rc = mix(sc(1.0, 0.72, 0.22), sc(1.0, 0.16, 0.24), red);
  base = mix(base, rc, ray);
  float cover = max(max(line * mix(0.55, 0.9, hot), sh), max(ray * 0.95, min(1.0, burst * 1.2)));
  base = mix(base, sc(1.0, 0.82, 0.42), min(1.0, burst * 1.6));
  vec3 glow = sc(1.0, 0.66, 0.20) * line * hot * hot * 0.6 + rc * ray * 0.55 + mix(sc(1.0, 0.92, 0.62), sc(1.0, 0.30, 0.22), smoothstep(0.1, 0.5, r)) * burst * 1.1;
  return compose(base, min(cover, 1.0) * end, glow * end);
}`,
  lit: `
  glow += sc(1.0, 0.85, 0.50) * exp(-t * 9.0) * 0.45 * (1.0 - uStill);`,
});

// ---------------------------------------------------------------- hoyo
const LIFE = 1.78;
const SUN_Y = 0.40;

/** 0 sol y rayos, 1 aro ancho con rubíes, 2 aro de frente, 3 aro inclinado. */
function sunGeometry() {
  const kit = new MeshKit();
  kit.ball([0, 0, 0], [0.088, 0.088, 0.088], 20, 12, { color: COLORS.gold, look: [0, 0, MAT.sun, 0], rig: [0, 0] });
  // rayos ondulados como llamas, en el plano que mira a la cámara
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU, L = i % 2 ? 0.080 : 0.118, w0 = i % 2 ? 0.024 : 0.033, S = 7;
    const at = (k, w, x) => { const r = 0.076 + L * k, bend = a + 0.20 * Math.sin(k * 4.6) * k; return [x, Math.cos(bend) * r - Math.sin(bend) * w, Math.sin(bend) * r + Math.cos(bend) * w]; };
    const st = (k) => ({ color: [1, 0.95 - 0.12 * k, 0.90 - 0.35 * k], look: [k, 0, MAT.sun, 0], rig: [0, 1] });
    for (let j = 0; j < S; j++) {
      const k0 = j / S, k1 = (j + 1) / S, w = (k) => w0 * (1 - k) ** 0.8, q = [0.009, 0.009].map((d, n) => d * (1 - (n ? k1 : k0)));
      for (const x of [1, -1]) for (const s of [1, -1]) {
        const c0 = at(k0, 0, x * q[0]), c1 = at(k1, 0, x * q[1]), e0 = at(k0, s * w(k0), 0), e1 = at(k1, s * w(k1), 0), inside = at((k0 + k1) / 2, 0, 0);
        kit.facet(c0, e0, c1, inside, st(k0));
        if (j < S - 1) kit.facet(e0, e1, c1, inside, st(k1));
      }
    }
  }
  hoop(kit, 0.300, 0.0120, 0.0270, X, Z, [1, 0], { n: 64, cut: 26 });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + 0.35, o = [Math.cos(a), 0, Math.sin(a)], s = [-o[2], 0, o[0]];
    for (const y of [1, -1]) gem(kit, [o[0] * 0.302, y * 0.010, o[2] * 0.302], [0, y, 0], s, o, 0.032, 0.032, [1, 0], COLORS.rubyDeep, COLORS.ruby);
  }
  hoop(kit, 0.205, 0.0105, 0.0105, Y, Z, [2, 0], { n: 48 });
  hoop(kit, 0.252, 0.0100, 0.0125, X, Z, [3, 0], { n: 52 });
  return kit.build();
}

const FX_MOVE = `
attribute vec4 aCard;
attribute vec2 aSize;
varying vec4 vK;
varying float vA;
uniform float uBeam;
uniform float uSun;
void main() {
  vK = aCard; vA = 1.0;
  float K = length(modelMatrix[0].xyz), t = uT * (1.0 - uStill);
  if (aCard.z > 1.5) {
    // estrella: nace y se apaga una vez
    float h = h21(vec2(aCard.w, 2.0)), born = 0.10 + 1.0 * h21(vec2(aCard.w, 5.0)), age = uStill > 0.5 ? 0.5 : (uT - born) / (0.45 + 0.25 * h);
    vA = age > 0.0 && age < 1.0 ? sin(age * 3.1416) : 0.0;
    if (uStill > 0.5) vA *= step(0.6, h);
    vec4 mv = modelViewMatrix * vec4(position + vec3(0.0, (t - born) * 0.16 * (1.0 - uStill), 0.0), 1.0);
    mv.xy += aCard.xy * (0.026 + 0.060 * h * h) * vA * K;
    gl_Position = projectionMatrix * mv;
    return;
  }
  if (aCard.z > 0.5) {
    // rayos del sol: mira a la cámara, por detrás de él
    vec4 mv = modelViewMatrix * vec4(0.0, uSun, 0.0, 1.0);
    mv.xy += aCard.xy * aSize * K;
    mv.z -= 0.12 * K;
    gl_Position = projectionMatrix * mv;
    return;
  }
  if (aCard.z > 0.2) { // el hoyo, lleno de luz
    gl_Position = projectionMatrix * modelViewMatrix * vec4(aCard.x * aSize.x, -0.012, aCard.y * aSize.y, 1.0);
    return;
  }
  // haz del hoyo: de pie, de cara a la cámara, abierto hacia arriba
  float y = aCard.y * 0.5 + 0.5;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(-0.02 + 0.16 * y, y * aSize.y - 0.01, aCard.x * mix(0.225, aSize.x, y), 1.0);
}`;

export const ORO_PROP = {
  life: LIFE,
  solid: holeSolid({
    geometry: sunGeometry,
    uniforms: 'uniform float uSun;\nuniform float uOpen;\nuniform float uTurn;\nuniform float uGone;',
    move: `
void piece(inout vec3 p, inout vec3 n) {
  mat3 M = rotZ(0.42) * rotX(0.5 * uTurn); // el sol encara la cámara, que mira desde arriba
  float size = min(1.0, uOpen * 1.15);
  if (aRig.x > 2.5) { M = rotX(0.62) * rotZ(-0.30) * rotY(uTurn); size = uOpen; }
  else if (aRig.x > 1.5) { M = rotY(0.42 * sin(uTurn * 1.1)) * rotZ(0.25); size = uOpen; }
  else if (aRig.x > 0.5) { M = rotX(-0.16) * rotZ(-0.10) * rotY(-0.9 * uTurn); size = uOpen; }
  else if (aRig.y > 0.5) size *= 0.90 + 0.10 * sin(uTurn * 3.0);
  p = M * p * size * (1.0 - uGone);
  n = M * n;
  p.y += uSun;
}`,
    lit: `
  float heat = exp(-max(vY, 0.0) * 4.5) * (1.0 - 0.5 * N.y); // la luz del hoyo enciende las piezas por debajo
  col += col * sc(1.0, 0.80, 0.40) * heat * 0.55;
  col = mix(col, sc(1.0, 0.86, 0.42), uGone * 0.8);`,
  }),
  fx: {
    geometry: () => cards([
      { at: [0, 0, 0], kind: 0, size: [0.40, 0.46], cols: 8 },
      { at: [0, 0, 0], kind: 0.4, size: [0.232, 0.232] },
      { at: [0, 0, 0], kind: 1, size: [0.50, 0.50] },
      ...starCards(26, 2, 0.18, 0.46, 0.62),
    ]),
    vert: FX_MOVE,
    frag: `
uniform float uBeam;
varying vec4 vK;
varying float vA;
${SHINE_GLSL}
void main() {
  float t = uT * (1.0 - uStill);
  if (vK.z > 1.5) {
    float s = star4(vK.xy) * vA;
    if (s < 0.01) discard;
    gl_FragColor = compose(mix(sc(0.96, 0.64, 0.14), sc(1.0, 0.97, 0.80), s), s * 0.95, sc(1.0, 0.86, 0.45) * s * 0.35);
  } else if (vK.z > 0.5) {
    float r = length(vK.xy), a = atan(vK.y, vK.x) / 6.2832 + 0.5, n = 16.0, id = floor(a * n + 0.5), h = h21(vec2(mod(id, n), 4.0));
    float da = abs(a * n - id) / n * 6.2832 * r, L = 0.58 + 0.42 * h;
    float ray = fall(0.0, 0.030 * max(0.0, 1.0 - r / L) + 0.002, da) * smoothstep(0.34, 0.50, r) * step(r, L) * (0.75 + 0.25 * sin(t * 5.0 + h * 9.0));
    float halo = sq(max(0.0, 1.0 - r / 0.72));
    float k = uBeam * max(halo * 0.62, ray);
    gl_FragColor = compose(mix(sc(1.0, 0.72, 0.18), sc(1.0, 0.94, 0.60), max(ray, halo)), k * 0.85, sc(1.0, 0.80, 0.35) * k * 0.16);
  } else if (vK.z > 0.2) {
    float r = length(vK.xy), k = fall(0.90, 1.0, r) * uBeam;
    gl_FragColor = compose(mix(sc(1.0, 0.97, 0.80), sc(0.98, 0.72, 0.26), smoothstep(0.2, 1.0, r)), k * (0.55 + 0.4 * fall(0.0, 0.9, r)), sc(1.0, 0.80, 0.35) * k * 0.05);
  } else {
    float y = vK.y * 0.5 + 0.5, x = vK.x;
    float rays = smoothstep(0.25, 0.85, vn(vec2(x * 5.5 + 3.0, t * 0.8)) * 0.6 + vn(vec2(x * 13.0, t * 1.1 + 5.0)) * 0.4);
    float b = fall(0.55, 1.0, abs(x)) * pow(1.0 - y, 0.85) * smoothstep(0.0, 0.22, y) * (0.55 + 0.75 * rays) * uBeam;
    vec3 c = mix(sc(1.0, 0.96, 0.74), sc(1.0, 0.76, 0.26), smoothstep(0.0, 0.7, y));
    gl_FragColor = compose(c, min(0.92, b * 0.80), c * b * 0.12);
  }
}`,
  },
  uniforms: () => ({ uSun: { value: 0 }, uOpen: { value: 0 }, uTurn: { value: 0 }, uGone: { value: 0 }, uBeam: { value: 0 } }),
  pose(u, t, life, still) {
    if (still) {
      u.uSun.value = SUN_Y; u.uOpen.value = 1; u.uTurn.value = 0.5; u.uGone.value = 0; u.uBeam.value = 0.8;
      return;
    }
    // sube desde el fondo del hoyo; los aros se abren al salir
    const up = spring((t - 0.04) / 0.52), out = smooth(life - 0.34, life - 0.02, t);
    u.uSun.value = -0.30 + (SUN_Y + 0.30) * up + 0.012 * Math.sin(t * 4) + 0.18 * out;
    u.uOpen.value = 0.45 * smooth(0.0, 0.2, t) + 0.55 * spring((t - 0.22) / 0.42);
    u.uTurn.value = 0.4 + 5.2 * (1 - Math.exp(-t * 2.2)) + t * 0.7;
    u.uGone.value = out;
    u.uBeam.value = smooth(0.0, 0.25, t) * (1 - smooth(life - 0.36, life - 0.04, t));
  },
};
