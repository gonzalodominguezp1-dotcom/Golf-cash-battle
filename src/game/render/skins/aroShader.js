// Fábrica de los shaders «Aro de X» (prestigio): una ESFERA ARMILAR volumétrica dentro de un globo de cristal.
// Fuera de patterns/ a propósito (todo .js de patterns/ se autorregistra como patrón).
//
// Cada píxel traza el rayo de vista que atraviesa la esfera (entra por la superficie, sale por el lado opuesto) y lo
// cruza con N AROS: bandas cilíndricas de metal pulido con sección redondeada (bisel), grabadas con runas / filigrana /
// estrías, y con GEMAS facetadas engastadas (el aro se abulta alrededor de cada gema). Los aros están en espacio de
// objeto, inclinados y precesando a distintas velocidades, así que giran por delante Y por detrás del núcleo, se
// tapan entre sí y cambian de paralaje al mover la cámara. Los impactos se ordenan por profundidad y se componen de
// delante a atrás (SK_LAYERS capas). El metal se sombrea a mano con un estudio analítico (softboxes) en espacio de
// vista + luz del núcleo sobre las caras interiores; todo va a emisión HDR (el bloom del juego hace el resto).
// Además: núcleo facetado, chispas orbitando por los aros con cola, niebla/polvo interior y aura en el borde.
// uImpact: todo se enciende. Baja no ejecuta shader (se hornea una textura).
//
// Parámetros (ver patterns/prestigio_*.js):
//   finish: { rough, metal }   // constantes del finish de la skin (los dMetal/dRough son deltas)
//   rings: [{ R, H, n, ax, w, spin, gems, motif 0 runas|1 filigrana|2 estrías, tint, iri, phase, cell }]
//   env: { sky, ground, key, rim }   gems: { a, b, prism }   core: { r, col }   spark: { col, prism, speed }
//   haze, glow, glass, rune (colores), dust (0..1), gain (brillo global)

const f = (x) => (Number.isInteger(x) ? x.toFixed(1) : String(x));
const v3 = (a) => `vec3(${a.map(f).join(', ')})`;
const norm = (a) => {
  const l = Math.hypot(...a) || 1;
  return a.map((x) => x / l);
};

export function makeAro(P) {
  const rings = P.rings;
  const N = rings.length;
  const M = 2 * N + 1;
  const arr = (type, items) => `${type}[${N}](${items.join(', ')})`;
  const pr = arr('vec4', rings.map((r) => `vec4(${f(r.R)}, ${f(r.H)}, ${f(r.w)}, ${f(r.spin ?? 0.2)})`));
  const n0 = arr('vec3', rings.map((r) => v3(norm(r.n))));
  const ax = arr('vec3', rings.map((r) => v3(norm(r.ax))));
  const gg = arr(
    'vec4',
    rings.map((r, i) => {
      const K = Math.max(6, Math.round((2 * Math.PI * r.R) / (r.H * (r.cell ?? 1.5))));
      return `vec4(${f(r.gems)}, ${f(K)}, ${f(r.motif)}, ${f(r.phase ?? i * 1.7)})`;
    }),
  );
  const cc = arr('vec4', rings.map((r) => `vec4(${v3(r.tint)}, ${f(r.iri ?? 0)})`));
  const prism = P.gems.prism ? 1 : 0;
  const sprism = P.spark.prism ? 1 : 0;

  const glsl = /* glsl */ `
const vec4 AR_P[${N}] = ${pr};       // R, semialto H, velocidad de precesión, giro del grabado
const vec3 AR_N0[${N}] = ${n0};
const vec3 AR_AX[${N}] = ${ax};
const vec4 AR_G[${N}] = ${gg};       // nº gemas, nº celdas de grabado, motivo, fase
const vec4 AR_C[${N}] = ${cc};       // tinte del metal, iridiscencia
const vec3 AR_SKY = ${v3(P.env.sky)};
const vec3 AR_GND = ${v3(P.env.ground)};
const vec3 AR_KEY = ${v3(P.env.key)};
const vec3 AR_RIM = ${v3(P.env.rim)};
const vec3 AR_GEMA = ${v3(P.gems.a)};
const vec3 AR_GEMB = ${v3(P.gems.b)};
const vec3 AR_CORE = ${v3(P.core.col)};
const float AR_CORER = ${f(P.core.r)};
const vec3 AR_SPK = ${v3(P.spark.col)};
const float AR_SPKSPD = ${f(P.spark.speed ?? 1)};
const vec3 AR_HAZE = ${v3(P.haze)};
const vec3 AR_GLOW = ${v3(P.glow)};
const vec3 AR_GLASS = ${v3(P.glass)};
const vec3 AR_RUNE = ${v3(P.rune)};
const float AR_DUST = ${f(P.dust ?? 0.5)};
const float AR_GAIN = ${f(P.gain ?? 1)};
const float AR_FM = ${f(P.finish.metal)};
const float AR_FR = ${f(P.finish.rough)};

vec3 ar_n[${N}];
vec3 ar_e1[${N}];
vec3 ar_e2[${N}];

vec3 ar_rot(vec3 v, vec3 k, float a) {
  float c = cos(a), s = sin(a);
  return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c);
}
vec3 ar_rainbow(float h) {
  return 0.5 + 0.5 * cos(6.2831853 * (h + vec3(0.0, 0.33, 0.67)));
}
vec3 ar_toView(vec3 o) {
  return o.x * vObjX + o.y * vObjY + o.z * vObjZ;
}

void ar_frames() {
  for (int i = 0; i < ${N}; i++) {
    vec3 n0 = AR_N0[i];
    vec3 hl = abs(n0.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
    vec3 e10 = normalize(cross(n0, hl));
    vec3 e20 = cross(n0, e10);
    float a = AR_P[i].z * uTime + AR_G[i].w;
    ar_n[i] = ar_rot(n0, AR_AX[i], a);
    ar_e1[i] = ar_rot(e10, AR_AX[i], a);
    ar_e2[i] = ar_rot(e20, AR_AX[i], a);
  }
}

// Estudio analítico en espacio de VISTA (r: dirección reflejada, +z hacia la cámara)
vec3 ar_env(vec3 r) {
  float y = r.y * 0.5 + 0.5;
  vec3 col = mix(AR_GND, AR_SKY, smoothstep(0.0, 1.0, y));
  col += AR_KEY * smoothstep(0.78, 0.92, dot(r, normalize(vec3(-0.55, 0.65, 0.55)))) * 3.4;
  col += AR_KEY * smoothstep(0.86, 0.95, dot(r, normalize(vec3(0.7, 0.3, 0.65)))) * 1.3;
  col += AR_RIM * pow(max(dot(r, normalize(vec3(0.85, 0.1, -0.5))), 0.0), 5.0) * 2.2;
  col += AR_RIM * pow(max(dot(r, normalize(vec3(-0.8, -0.2, -0.55))), 0.0), 5.0) * 1.2;
  col += AR_KEY * smoothstep(0.1, 0.0, abs(r.y - 0.18)) * 0.5;
  return col;
}

float ar_seg(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  float t = clamp(dot(pa, ba) / (dot(ba, ba) + 1e-4), 0.0, 1.0);
  return length(pa - ba * t);
}
// Runa: una espina vertical + 3 trazos entre 6 puntos de anclaje elegidos por hash
float ar_rune(vec2 uv, float h) {
  float dmin = ar_seg(uv, vec2(0.0, -0.8), vec2(0.0, 0.8));
  for (int k = 0; k < 3; k++) {
    float fk = float(k);
    float ha = fract(h * (7.31 + fk * 3.7) + fk * 0.37);
    float hb = fract(h * (13.7 + fk * 5.1) + 0.5 + fk * 0.19);
    vec2 a = vec2((floor(ha * 2.0) - 0.5), (floor(fract(ha * 7.0) * 3.0) - 1.0) * 0.8);
    vec2 b = vec2((floor(hb * 2.0) - 0.5), (floor(fract(hb * 5.0) * 3.0) - 1.0) * 0.8);
    dmin = min(dmin, ar_seg(uv, a, b));
  }
  return 1.0 - smoothstep(0.07, 0.16, dmin);
}

// Cruce del rayo de vista (O + d t, t en [0, chord]) con el aro i; k = 0 pared cercana, 1 lejana. Devuelve t o -1.
float ar_hit(int i, int k, vec3 O, vec3 d, float chord, out vec3 q, out float hc, out float th, out float hw) {
  q = vec3(0.0); hc = 0.0; th = 0.0; hw = 0.1;
  vec3 n = ar_n[i];
  vec4 P = AR_P[i];
  vec3 op = O - n * dot(O, n);
  vec3 dp = d - n * dot(d, n);
  float a = dot(dp, dp);
  if (a < 1e-4) return -1.0;
  float b = dot(op, dp);
  float c = dot(op, op) - P.x * P.x;
  float disc = b * b - a * c;
  if (disc < 0.0) return -1.0;
  float sq = sqrt(disc);
  float t = (-b + (k == 0 ? -sq : sq)) / a;
  if (t < 0.0 || t > chord) return -1.0;
  q = O + d * t;
  hc = dot(q, n);
  vec3 qp = q - n * hc;
  th = atan(dot(qp, ar_e2[i]), dot(qp, ar_e1[i])) + P.w * uTime;
  float gems = AR_G[i].x;
  float gc = 6.2831853 / max(gems, 1.0);
  float arc = (fract(th / gc + 0.5) - 0.5) * gc * P.x;
  float bump = sqrt(max(0.0, 1.0 - pow(arc / (1.6 * P.y), 2.0)));
  hw = P.y * (1.0 + 0.65 * bump * step(0.5, gems));
  if (abs(hc) > hw + 0.012) return -1.0;
  return t;
}

// Sombrea un impacto en el aro i. Devuelve emisión (rgb) y cobertura (a).
vec4 ar_shadeRing(int i, vec3 q, float hc, float th, float hw, vec3 d) {
  vec4 P = AR_P[i];
  vec4 G = AR_G[i];
  vec3 n = ar_n[i];
  vec3 rad = normalize(q - n * hc);
  float inner = step(0.0, dot(rad, d));
  vec3 nf = inner > 0.5 ? -rad : rad;
  vec3 tdir = cross(n, rad);
  float s = clamp(hc / hw, -1.0, 1.0);
  float sb = hc / P.y;
  float beta = s * 1.15;
  vec3 nrm = nf * cos(beta) + n * sin(beta);

  // grabado
  float cu = th * G.y / 6.2831853;
  float cid = floor(cu);
  float lx = (fract(cu) - 0.5) * 2.0;
  float gems = G.x;
  float gc = 6.2831853 / max(gems, 1.0);
  float arc = (fract(th / gc + 0.5) - 0.5) * gc * P.x;
  float gmask = gems > 0.5 ? smoothstep(1.9 * P.y, 2.4 * P.y, abs(arc)) : 1.0;
  float zone = 1.0 - smoothstep(0.58, 0.66, abs(sb));
  float eng = 0.0;
  if (G.z < 0.5) {
    float h = sk_hash(vec3(cid, float(i), uSeed));
    eng = ar_rune(vec2(lx * 1.05, sb / 0.55), h) * step(abs(lx), 0.98) * zone;
  } else if (G.z < 1.5) {
    float w1 = sb - 0.34 * sin(cu * 3.14159);
    float w2 = sb + 0.34 * sin(cu * 3.14159);
    eng = max(smoothstep(0.13, 0.05, abs(w1)), smoothstep(0.13, 0.05, abs(w2))) * (1.0 - smoothstep(0.62, 0.72, abs(sb)));
    eng = max(eng, smoothstep(0.17, 0.08, length(vec2(lx * 0.55, sb))) * 0.9);
  } else {
    float ch = abs(fract(cu * 1.0 + abs(sb) * 0.9) - 0.5);
    eng = smoothstep(0.17, 0.08, ch) * zone;
  }
  eng *= gmask;
  float groove = smoothstep(0.075, 0.0, abs(abs(sb) - 0.82)) * (1.0 - step(1.3, abs(sb)));
  nrm = normalize(nrm + n * sign(sb) * groove * 0.65);

  // gema engastada
  float gem = 0.0;
  vec3 gemCol = vec3(0.0);
  float gemSpark = 0.0;
  float bez = 0.0;
  vec3 gnrm = nrm;
  if (gems > 0.5) {
    vec2 g = vec2(arc, hc) / (1.12 * P.y);
    float rl = length(g);
    vec3 outv = normalize(g.x * tdir + g.y * n + vec3(1e-5));
    bez = smoothstep(2.1, 1.3, rl);
    nrm = normalize(nrm + outv * (-0.45 + 1.0 * smoothstep(1.0, 1.5, rl)) * bez * 1.2);
    if (rl < 1.0) {
      float gid = floor(th / gc + 0.5) + float(i) * 7.0;
      float fa = atan(g.y, g.x) * 1.2732395;
      float fi = floor(fa);
      float ff = fract(fa);
      float ringO = step(0.5, rl);
      float h = sk_hash(vec3(fi, ringO, gid));
      float table = 1.0 - smoothstep(0.28, 0.34, rl);
      gnrm = normalize(nf + outv * (0.5 + 0.6 * ringO) * (0.8 + 0.4 * h) * (1.0 - table) * 1.3);
      float hg = sk_hash(vec3(gid, 1.7, uSeed));
      vec3 gc0 = ${prism ? 'ar_rainbow(hg + th * 0.02)' : 'mix(AR_GEMA, AR_GEMB, step(0.55, hg))'};
      float cut = max(1.0 - smoothstep(0.0, 0.09, min(ff, 1.0 - ff)), 1.0 - smoothstep(0.0, 0.06, abs(rl - 0.5))) * (1.0 - 0.5 * table);
      float tw = 0.7 + 0.3 * sin(uTime * (1.6 + 2.0 * h) + h * 40.0 + gid);
      float face = max(0.0, dot(gnrm, -d));
      gemCol = gc0 * gc0 * (0.35 + 1.3 * h) * tw * (0.5 + 0.9 * face);
      gemCol += ar_env(ar_toView(reflect(d, gnrm))) * gc0 * 0.35;
      gemCol = mix(gemCol, vec3(1.0, 0.98, 0.94) * 1.2, cut * 0.4);
      gemSpark = smoothstep(0.86, 1.0, face) * (0.5 + 0.5 * sin(uTime * (1.3 + 1.7 * h) + h * 30.0)) * (0.4 + h);
      gem = 1.0 - smoothstep(0.93, 1.0, rl);
    }
  }

  // metal
  vec3 tint = AR_C[i].rgb;
  float ndv = max(dot(nrm, -d), 0.0);
  ${prism || P.rings.some((r) => (r.iri ?? 0) > 0) ? 'tint = mix(tint, ar_rainbow(ndv * 1.3 + th * 0.16 + uTime * 0.04 + float(i) * 0.21) * 1.05 + 0.12, AR_C[i].w * (0.55 + 0.45 * (1.0 - ndv)));' : ''}
  vec3 fres = tint + (vec3(1.0) - tint) * pow(1.0 - ndv, 5.0);
  vec3 rv = ar_toView(reflect(d, nrm));
  vec3 refl = ar_env(rv) * fres;
  vec3 metal = refl * (1.0 - 0.6 * eng) + tint * 0.07;
  float coreLit = inner > 0.5 ? 1.0 : 0.14;
  metal += AR_CORE * tint * coreLit * (0.5 + 0.5 * AR_CORER * 4.0) * 0.55 * (1.0 + 0.3 * sin(uTime * 2.0));
  metal += AR_GLOW * tint * 0.05;
  metal *= 1.0 - 0.4 * pow(abs(s), 4.0);
  metal *= 1.0 - 0.45 * groove;
  metal += AR_RUNE * eng * (1.05 + 0.25 * sin(uTime * 1.7 + cid * 1.3)) * 0.9;
  // bisel brillante en el borde
  metal += tint * AR_KEY * pow(abs(s), 7.0) * 0.5 * (1.0 - groove);

  vec3 col = metal;
  col = mix(col, gemCol, gem);
  col += vec3(1.0, 0.97, 0.9) * gemSpark * gem * 2.4;
  float alpha = 1.0 - smoothstep(hw - 0.012, hw + 0.012, abs(hc));
  return vec4(col, alpha);
}

void skinPattern(vec3 p, inout vec4 diffuse) {
  p = normalize(p);
  vec3 vv = normalize(vViewPosition);
  vec3 vObj = normalize(vec3(dot(vv, vObjX), dot(vv, vObjY), dot(vv, vObjZ)));
  vec3 d = -vObj;
  float ndv = dot(p, vObj);
  float rim = 1.0 - clamp(ndv, 0.0, 1.0);
  float chord = 2.0 * max(ndv, 0.0);
  float vis = step(0.0, ndv);
  vec3 O = p;
  ar_frames();

  // ---- impactos con los aros y el núcleo
  float hT[${M}];
  for (int j = 0; j < ${M}; j++) hT[j] = 1e9;
  for (int i = 0; i < ${N}; i++) {
    for (int k = 0; k < 2; k++) {
      vec3 q; float hc, th, hw;
      float t = ar_hit(i, k, O, d, chord, q, hc, th, hw);
      if (t >= 0.0) hT[2 * i + k] = t;
    }
  }
  float tc = clamp(dot(-O, d), 0.0, chord);
  float bpar = length(O + d * tc);
  if (bpar < AR_CORER && chord > 0.05) {
    hT[${2 * N}] = max(0.0, tc - sqrt(AR_CORER * AR_CORER - bpar * bpar));
  }

  // ---- composición de delante a atrás
  vec3 acc = vec3(0.0);
  float trans = 1.0;
  float tFront = 1e9;
  for (int L = 0; L < SK_LAYERS; L++) {
    int best = -1;
    float bt = 1e8;
    for (int j = 0; j < ${M}; j++) {
      if (hT[j] < bt) { bt = hT[j]; best = j; }
    }
    if (best < 0) break;
    hT[best] = 1e9;
    vec4 sh;
    if (best == ${2 * N}) {
      vec3 qc = O + d * bt;
      vec3 nq = normalize(qc);
      vec3 fq = normalize(floor(nq * 2.0 + 0.5) + nq * 0.12 + vec3(1e-4));
      float fh = sk_hash(floor(nq * 2.0 + 0.5) + 5.0);
      float fr = pow(1.0 - abs(dot(fq, -d)), 2.0);
      vec3 cc = AR_CORE * (0.9 + 0.8 * fh + 1.0 * fr) * (1.0 + 0.25 * sin(uTime * 2.4));
      cc += ar_env(ar_toView(reflect(d, fq))) * 0.35;
      sh = vec4(cc, 1.0);
    } else {
      int ri = best / 2;
      int rk = best - 2 * ri;
      vec3 q; float hc, th, hw;
      float t = ar_hit(ri, rk, O, d, chord, q, hc, th, hw);
      sh = ar_shadeRing(ri, q, hc, th, hw, d);
    }
    if (tFront > 1e8 && sh.a > 0.5) tFront = bt;
    acc += trans * sh.rgb * sh.a;
    trans *= 1.0 - sh.a;
    if (trans < 0.03) break;
  }

  // ---- niebla interior, polvo y brillo del núcleo (fondo, lo que se ve entre los aros)
  vec3 xm = O + d * chord * 0.5;
  float mist = sk_noise3(xm * 2.6 + vec3(0.0, uTime * 0.07, uSeed));
  float cenW = exp(-bpar * 2.2);
  float body = smoothstep(0.0, 0.5, chord);
  vec3 bg = AR_HAZE * (0.03 + 0.22 * mist) * body * (0.3 + 0.7 * cenW);
  ${P.hazePrism ? 'bg *= 0.5 + 1.2 * ar_rainbow(xm.y * 0.7 + xm.x * 0.3 + uTime * 0.05);' : ''}
  bg += AR_CORE * (exp(-bpar * 6.0) * 0.8 + exp(-bpar * 2.0) * 0.07) * body * (1.0 + 0.2 * sin(uTime * 2.4));
  vec3 dq = xm * 9.0 + vec3(0.0, uTime * 0.25, 0.0);
  float dh = sk_hash(floor(dq));
  float dl = 1.0 - clamp(length(fract(dq) - 0.5) * 2.2, 0.0, 1.0);
  float dust = step(1.0 - 0.06 * AR_DUST * 2.0, dh) * dl * dl * (0.5 + 0.5 * sin(uTime * 3.0 + dh * 80.0));
  bg += AR_GLOW * dust * 2.4 * body;
  vec3 em = acc + bg * trans;

  // ---- chispas orbitando por los aros, con cola
  for (int s = 0; s < 12; s++) {
    if (s >= SK_SPARKS) break;
    int ri = s - (s / ${N}) * ${N};
    float hs = sk_hash(vec3(float(s), 3.3, uSeed));
    float dir = (s - 2 * (s / 2)) == 0 ? 1.0 : -1.0;
    float sp = (0.7 + 0.9 * hs) * dir * AR_SPKSPD;
    float a0 = uTime * sp + hs * 6.2831853;
    vec3 sc = ${sprism ? 'ar_rainbow(hs * 3.0 + uTime * 0.1) * 0.8 + 0.4' : 'AR_SPK'};
    for (int tl = 0; tl < SK_TRAIL; tl++) {
      float w = 1.0 - float(tl) / float(SK_TRAIL);
      float a = a0 - float(tl) * 0.11 * dir;
      vec3 Pp = AR_P[ri].x * 1.03 * (cos(a) * ar_e1[ri] + sin(a) * ar_e2[ri]);
      vec3 rp = Pp - O;
      float tp = clamp(dot(rp, d), 0.0, chord);
      float dist = length(rp - d * tp);
      float g = w * w * (exp(-pow(dist / 0.012, 2.0)) * 2.2 + exp(-pow(dist / 0.042, 2.0)) * 0.35);
      g *= tp > tFront + 0.03 ? 0.2 : 1.0;
      em += sc * g * 1.3;
    }
  }

  em *= AR_GAIN * (1.0 + uImpact * 0.8) * vis * smoothstep(0.0, 0.04, chord);

  // cristal del globo y aura del borde
  diffuse.rgb = AR_GLASS;
  sk_dMetal = -AR_FM;
  sk_dRough = 0.06 - AR_FR;
  sk_emis += em;
  vec3 rimC = ${P.rimPrism ? 'ar_rainbow(rim * 0.8 + uTime * 0.06 + p.y * 0.3)' : 'AR_GLOW'};
  sk_emis += rimC * pow(rim, 3.2) * ${f(P.rimGain ?? 0.7)} * (1.0 + uImpact);
}
`;

  return {
    glsl,
    uniforms: {},
    update() {},
    quality: {
      low: { layers: 2, sparks: 3, trail: 3 },
      medium: { layers: 3, sparks: Math.min(P.sparks, 8), trail: 4 },
      high: { layers: 4, sparks: P.sparks, trail: 5 },
    },
  };
}
