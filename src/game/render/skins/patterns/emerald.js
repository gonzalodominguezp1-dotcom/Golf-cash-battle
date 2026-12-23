// Esmeralda real — la bola ENTERA es una esmeralda de TALLA ESMERALDA (step cut) con facetas octogonales.
// Geometría: poliedro de planos tangentes. Cuatro escalones (mesa, 2 escalones, cintura) × 8 lados (4 largos y 4
// chaflanes más estrechos), simétrico respecto al ecuador. Cada punto pertenece al plano de máximo dot(p, n): así las
// aristas entre facetas salen solas en INGLETE (esquinas a 45°) y cada faceta tiene su normal (sk_nPert).
// Interior: verde botella profundo con zonación; luz verde que sube desde dentro, vista a través de cada faceta con
// refracción desplazada por plano; jardín sutil (pocas fracturas finas, velos de burbujas, agujas doradas, las lejanas
// tenues y borrosas). Brillo = «ventanas» de reflejo distintas por faceta + biseles finos en algunas aristas.
const glsl = /* glsl */ `
const float EM_FR = 0.08;

vec2 em_garden(vec3 q, float sc, float soft) {
  vec3 w = (vec3(sk_noise3(q * 2.1), sk_noise3(q * 2.1 + 4.0), sk_noise3(q * 2.1 + 8.0)) - 0.5) * 0.55;
  vec3 v = sk_voronoi3((q + w) * sc);
  float keep = step(0.72, sk_noise3(q * 2.7 + 1.0));
  return vec2((1.0 - smoothstep(0.0, 0.03 + soft, v.y)) * keep, (1.0 - smoothstep(0.0, 0.2, v.y)) * keep);
}

void skinPattern(vec3 p, inout vec4 diffuse) {
  p = normalize(p);
  vec3 vv = normalize(vViewPosition);
  vec3 vObj = vec3(dot(vv, vObjX), dot(vv, vObjY), dot(vv, vObjZ));
  float ndv = clamp(dot(p, vObj), 0.05, 1.0);
  float rim = 1.0 - ndv;
  vec3 sd = vec3(uSeed * 0.31);

  // ---- facetas: argmax de dot(p, n) sobre 4 escalones × (2 lados vecinos)
  float sy = p.y >= 0.0 ? 1.0 : -1.0;
  vec3 q = vec3(p.x, abs(p.y), p.z);
  float ph = atan(q.z, q.x);
  float sA = floor(ph / 0.7853982);
  float best = -2.0, second = -2.0, bid = 0.0;
  vec3 nF = vec3(0.0, 1.0, 0.0);
  for (int lv = 0; lv < 4; lv++) {
    float a = lv == 0 ? 0.0 : (lv == 1 ? 0.92 : (lv == 2 ? 1.30 : 1.5708));
    float ca = cos(a), sa = sin(a);
    for (int k = 0; k < 2; k++) {
      float s = sA + float(k);
      float az = (s + 0.5 - 0.5) * 0.7853982;
      az = s * 0.7853982 + 0.3926991;
      vec3 n = vec3(sa * cos(az), ca, sa * sin(az));
      float chamf = mod(s + 800.0, 2.0);                        // chaflán (diagonal): más estrecho
      float d = dot(q, n) - chamf * 0.035 - (lv == 0 ? 0.0 : 0.0);
      if (lv == 0) { n = vec3(0.0, 1.0, 0.0); d = q.y - 0.0; }
      if (d > best) { second = best; best = d; nF = n; bid = float(lv) * 8.0 + mod(s + 800.0, 8.0); }
      else if (d > second) { second = d; }
    }
  }
  nF.y *= sy;
  nF = normalize(nF);
  float fh = sk_hash(vec3(bid, sy, uSeed));
  float fh2 = sk_hash(vec3(bid + 3.7, sy, uSeed + 1.3));
  float gap = best - second;
  float edge = 1.0 - smoothstep(0.0, 0.016, gap);
  float edgeSoft = 1.0 - smoothstep(0.0, 0.06, gap);
  float bevelOn = step(0.38, fh2);                              // solo algunas aristas brillan

  // ---- refracción por faceta: cada plano mira un interior distinto
  vec3 tilt = (nF - p);
  vec3 p1 = normalize(p - vObj * (0.14 / ndv) + tilt * 0.14);
  vec3 p2 = normalize(p - vObj * (0.32 / ndv) + tilt * 0.30);
  vec3 p3 = normalize(p - vObj * (0.58 / ndv) + tilt * 0.48);

  // ---- zonación: verde botella / bosque, claro solo donde la luz atraviesa
  float zone = 0.55 * sk_noise3(p2 * 1.5 + sd) + 0.45 * (0.5 + 0.5 * sin(p3.y * 6.0 + sk_noise3(p3 * 2.0 + sd) * 4.0));
  vec3 cDeep = vec3(0.0, 0.035, 0.02);
  vec3 cMid = vec3(0.0, 0.2, 0.09) * (0.6 + 0.8 * uPalBase * 1.0);
  vec3 cLite = vec3(0.04, 0.5, 0.2);
  vec3 body = mix(cDeep, cMid, smoothstep(0.1, 0.6, zone));
  float lit = smoothstep(0.65, 1.0, zone) * (0.4 + 0.6 * fh);
  body = mix(body, cLite, lit * 0.6);
  float facing = clamp(dot(nF, vObj), 0.0, 1.0);
  body *= 0.3 + 0.8 * fh;                                     // cada faceta absorbe distinto

  // ---- jardín: sutil, las profundas más tenues y borrosas
  vec2 g1 = em_garden(p1 + sd + 2.0, SK_SC_F, 0.0);
  vec2 g2 = em_garden(p2 + sd + 6.0, SK_SC_F * 0.8, 0.03);
  vec2 g3 = em_garden(p3 + sd + 10.0, SK_SC_F * 0.62, 0.08);
  float gSum = g1.x * 0.8 + g2.x * 0.4 + g3.x * 0.18;
  float gHalo = g1.y * 0.3 + g2.y * 0.3 + g3.y * 0.4;
  body *= 1.0 - 0.35 * gHalo;
  vec3 garden = mix(vec3(0.4, 1.0, 0.5), vec3(1.0, 0.85, 0.35), sk_noise3(p2 * 4.0 + sd));
  body += garden * gSum * 0.10;

  float veil = smoothstep(0.62, 0.9, sk_noise3(p2 * 2.2 + sd + 3.0));
  vec3 mp = (p2 + sd) * 40.0;
  vec3 mi = floor(mp);
  float mb = smoothstep(0.22, 0.0, length(fract(mp) - 0.5 - (sk_hash3(mi + 3.0) - 0.5) * 0.5));
  float micro = mb * step(0.6, sk_hash(mi)) * veil;
  float needle = pow(max(0.0, sk_noise3(vec3(p2.x * 34.0, p2.y * 2.2, p2.z * 34.0) + sd * 3.0)), 8.0) * step(0.62, sk_noise3(p3 * 3.0 + sd));

  // ---- aristas: sombra de inglete + bisel brillante en algunas
  body *= 1.0 - 0.5 * edgeSoft;
  body = mix(body, vec3(0.5, 1.0, 0.75), edge * bevelOn * 0.3);
  diffuse.rgb = clamp(body, 0.0, 1.0);

  // ---- material y relieve: facetas planas
  sk_nPert += (nF - p) * 1.0;
  sk_dRough += -0.02 + edge * 0.1;
  sk_dMetal += 0.0;

  // ---- luz interior: resplandor verde que sube desde dentro, visto a través de cada faceta
  float pathLen = 0.4 + 0.6 * (1.0 - ndv);
  vec3 glowG = vec3(0.0, 0.62, 0.22);
  sk_emis += glowG * (0.03 + 0.12 * zone) * (0.25 + 1.8 * rim * rim + 0.3 * facing) * (0.5 + 0.8 * fh);
  sk_emis += garden * gSum * 0.3;
  sk_emis += vec3(0.7, 1.0, 0.7) * micro * 0.3;
  sk_emis += vec3(1.0, 0.8, 0.3) * needle * 0.35;
  sk_emis += vec3(0.4, 0.7, 0.1) * 0.03 * ndv * (0.7 + 0.3 * sin(uTime * 0.8 + fh * 6.0));

  // ---- ventanas de reflejo: cada faceta refleja una luz distinta (unas oscuras, otras con destello)
  vec3 R = reflect(-vObj, nF);
  vec3 L1 = normalize(vec3(0.5 + fh * 0.4, 0.8, 0.4));
  vec3 L2 = normalize(vec3(-0.6, 0.3 + fh2 * 0.6, 0.7));
  float win = pow(max(dot(R, L1), 0.0), 28.0) * step(0.35, fh) + pow(max(dot(R, L2), 0.0), 40.0) * step(0.55, fh2);
  sk_emis += vec3(0.8, 1.0, 0.9) * win * 0.6;
  float tw = pow(0.5 + 0.5 * sin(uTime * (1.0 + 1.6 * fh) + fh * 40.0), 6.0);
  sk_emis += vec3(0.75, 1.0, 0.9) * edge * bevelOn * (0.15 + 1.2 * tw) * (0.6 + 0.6 * rim);
  sk_emis += vec3(0.3, 1.0, 0.6) * uImpact * (0.3 + edge) * 0.8;
}
`;

export default {
  glsl,
  uniforms: {},
  update() {},
  quality: {
    low: { sc: 3.4 },
    medium: { sc: 3.8 },
    high: { sc: 4.2 },
  },
};
