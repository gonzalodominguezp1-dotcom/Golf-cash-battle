// Damasco Imperial — acero damasquinado de la corte, con taracea de oro y esmeraldas.
// Tres oficios en una sola pieza:
//   · ACERO DAMASCO soldado por capas: bandas fluidas (campo deformado) que alternan acero pulido y acero ennegrecido
//     por el ácido, con capas finísimas entre ellas y un velo esmeralda que se enciende en cada frontera.
//   · TARACEA DE ORO (koftgari): una banda ecuatorial de acero azulado con una cadena de rombos de oro grabados, cada
//     uno con una esmeralda diminuta, y dos hilos de oro que la enmarcan; y en cada polo una roseta de oro en
//     pétalos con una gran ESMERALDA de talla en abanico.
//   · Efectos: barrido de luz que recorre el acero, respiración del velo esmeralda y un destello de oro al golpear.
// Material por píxel: acero y oro metálicos (acero pulido rough 0.16 / ennegrecido 0.45), esmeraldas dieléctricas.
// Baja no ejecuta shader (material estándar + canvas).
export default {
  glsl: /* glsl */ `
const float DM_FM = 1.0;
const float DM_FR = 0.2;

// Esmeralda de talla en abanico: d = distancia angular al centro, a = ángulo; R = radio.
void dm_gem(float d, float a, float R, vec3 outv, float seed,
            out float gem, out float rim, out vec3 nT, out float h, out float cutL) {
  float rl = d / R;
  gem = 1.0 - smoothstep(0.9, 1.0, rl);
  rim = smoothstep(0.9, 1.0, rl) * (1.0 - smoothstep(1.25, 1.4, rl));
  float fa = a * 1.2732395 * 0.5;                              // 8 facetas
  float fi = floor(fa);
  float ff = fract(fa);
  float ring = step(0.5, rl);
  h = sk_hash(vec3(fi, ring, seed));
  float table = 1.0 - smoothstep(0.28, 0.34, rl);
  nT = outv * (0.45 + 0.55 * ring) * (0.8 + 0.4 * h) * (1.0 - table);
  cutL = max(1.0 - smoothstep(0.0, 0.08, min(ff, 1.0 - ff)), 1.0 - smoothstep(0.0, 0.05, abs(rl - 0.5))) * (1.0 - 0.5 * table);
}

void skinPattern(vec3 p, inout vec4 diffuse) {
  p = normalize(p);
  vec3 vv = normalize(vViewPosition);
  vec3 vObj = vec3(dot(vv, vObjX), dot(vv, vObjY), dot(vv, vObjZ));
  vec3 sd = vec3(uSeed * 0.29);
  float lat = asin(clamp(p.y, -1.0, 1.0));
  float lon = atan(p.z, p.x);

  // ================= ACERO DAMASCO =================
  vec3 w = (vec3(sk_fbm3(p * 1.3 + sd, 2), sk_fbm3(p * 1.3 + sd + 6.0, 2), sk_fbm3(p * 1.3 + sd + 12.0, 2)) - 0.5) * 1.4;
  float f = sk_fbm3(p * 1.4 + w + sd, SK_FBM) + 0.35 * p.y;      // las capas siguen un eje: hojas forjadas, no manchas
  float layer = smoothstep(-0.2, 0.2, sin(f * 70.0 + w.y * 3.0));              // capa pulida / ennegrecida
  float fine = 0.5 + 0.5 * sin(f * 260.0 + w.x * 6.0);               // láminas finísimas
  float edge = 1.0 - smoothstep(0.0, 0.16, abs(sin(f * 70.0 + w.y * 3.0)));       // frontera entre capas
  vec3 bright = vec3(0.5, 0.54, 0.56) * (0.8 + 0.3 * fine);
  vec3 dark = vec3(0.045, 0.055, 0.06) * (0.7 + 0.6 * fine);
  vec3 steel = mix(dark, bright, layer);
  float rough = mix(0.45, 0.16, layer);
  vec3 col = steel;
  float met = 1.0;
  float rou = rough;
  vec3 nrm = vec3(0.0);
  vec3 emis = vec3(0.0);

  // ================= BANDA ECUATORIAL de acero azulado con rombos de oro =================
  float bandH = 0.3;
  float inBand = 1.0 - smoothstep(bandH - 0.012, bandH, abs(lat));
  vec3 blued = vec3(0.018, 0.03, 0.055) * (0.8 + 0.5 * fine);
  float fx = fract(lon * 12.0 / 6.2831853);
  float loz = abs(fx - 0.5) * 2.0 * 0.62 + abs(lat) / (bandH * 0.9) * 0.72;
  float gLoz = (1.0 - smoothstep(0.88, 0.96, loz));                   // rombo de oro
  float gLine = (1.0 - smoothstep(0.0, 0.012, abs(loz - 0.72))) * (1.0 - gLoz);   // filete interior
  float wire = (1.0 - smoothstep(0.005, 0.012, abs(abs(lat) - bandH))) + (1.0 - smoothstep(0.004, 0.01, abs(abs(lat) - bandH - 0.03))) * 0.8;
  vec3 gold = vec3(1.0, 0.64, 0.16) * (0.85 + 0.25 * sk_noise3(p * 40.0));
  col = mix(col, blued, inBand);
  float goldM = max(inBand * max(gLoz * 0.0 + (1.0 - smoothstep(0.55, 0.62, loz)), gLine), wire);
  float engr = 0.5 + 0.5 * sin(lon * 240.0 + lat * 60.0);              // grabado fino sobre el oro
  col = mix(col, gold * (0.8 + 0.25 * engr), goldM);
  // esmeralda diminuta al centro de cada rombo
  vec2 lc = vec2((fx - 0.5) * 0.62 * 2.0, lat / (bandH * 0.9) * 0.72);
  float sg = (1.0 - smoothstep(0.17, 0.21, length(lc))) * inBand;
  vec3 emerald = mix(uPalBase * 1.6, uPalAccent * 1.2, 0.5);

  // ================= ROSETAS POLARES con esmeralda grande =================
  float ap = abs(p.y);
  float pd = acos(clamp(ap, 0.0, 1.0));                                // distancia angular al polo
  float roseta = 1.0 - smoothstep(0.46, 0.5, pd);
  float petal = 0.5 + 0.5 * cos(lon * 8.0);
  float pr = pd / 0.5;
  float petalM = 1.0 - smoothstep(0.0, 0.05, pr - (0.32 + 0.6 * petal * (1.0 - petal * 0.4)));
  float roseLine = (1.0 - smoothstep(0.0, 0.012, abs(pr - (0.32 + 0.6 * petal * (1.0 - petal * 0.4))))) ;
  vec3 baseSteel = col;
  col = mix(col, blued, roseta * 0.9);
  col = mix(col, gold * (0.8 + 0.25 * engr), roseta * max(petalM * (1.0 - smoothstep(0.55, 0.7, pr) * 0.0) * step(0.28, pr), roseLine * 0.9));
  float gR = 0.2;
  float gemP = 0.0, rimP = 0.0, hP = 0.0, cutP = 0.0;
  vec3 nTP = vec3(0.0);
  {
    vec3 outv = normalize(vec3(p.x, 0.0, p.z) + vec3(1e-4));
    float a = (lon + 3.14159265) ;
    dm_gem(pd, a, gR, outv * (p.y > 0.0 ? 1.0 : 1.0), 7.0 + sign(p.y), gemP, rimP, nTP, hP, cutP);
  }

  // ---- composición de gemas y bordes
  vec3 gemCol = mix(emerald * mix(0.9, 0.12, hP * hP), uPalSecondary * 1.4, 0.15 * step(0.8, hP));
  gemCol = mix(gemCol, vec3(0.8, 1.0, 0.9), cutP * 0.55);
  col = mix(col, gemCol, gemP);
  col = mix(col, gold * 1.05, rimP);
  nrm += nTP * gemP;
  met = mix(met, 0.0, gemP); rou = mix(rou, 0.04, gemP);
  met = mix(met, 1.0, rimP); rou = mix(rou, 0.16, rimP);
  // esmeraldas pequeñas
  float sh = smoothstep(0.21, 0.0, length(lc));
  col = mix(col, emerald * (0.35 + 0.9 * sh) + vec3(0.7, 1.0, 0.85) * pow(sh, 5.0) * 0.5, sg * (1.0 - gemP));
  met = mix(met, 0.0, sg); rou = mix(rou, 0.05, sg);
  rou = mix(rou, 0.18 + 0.12 * engr, goldM * (1.0 - sg));

  // relieve: capas y grabado
  nrm += sk_noiseGrad(p * 9.0 + sd, 0.04) * 0.05 * layer;
  nrm += vec3(sk_noise3(p * 40.0) - 0.5, sk_noise3(p * 40.0 + 3.0) - 0.5, sk_noise3(p * 40.0 + 7.0) - 0.5) * 0.04 * goldM;

  diffuse.rgb = col;
  sk_nPert += nrm;
  sk_dMetal += met - DM_FM;
  sk_dRough += rou - DM_FR;

  // ---- luz propia: velo esmeralda en las fronteras de capa, barrido, esmeraldas, golpe
  float breathe = 0.75 + 0.25 * sin(uTime * 1.4 + f * 8.0);
  emis += uPalAccent * edge * 0.22 * breathe * (1.0 - inBand) * (1.0 - roseta);
  vec3 sw = normalize(vec3(0.55, 0.5, 0.67));
  float sweepPos = fract(uTime * (0.08 + 0.2 * uSpeed)) * 2.8 - 1.4;
  float band = exp(-pow((dot(p, sw) - sweepPos) * 4.0, 2.0));
  emis += vec3(0.8, 1.0, 0.95) * band * 0.14 * layer + gold * goldM * band * 0.5;
  vec3 nF = normalize(p + nTP);
  emis += gemP * emerald * (0.08 + 0.22 * pow(1.0 - abs(dot(nF, vObj)), 2.0)) + emerald * sg * 0.35;
  emis += vec3(1.0) * gemP * smoothstep(0.86, 1.0, max(0.0, dot(nF, vObj))) * (0.6 + 0.4 * sin(uTime * 2.0 + hP * 30.0)) * 0.8;
  emis += gold * goldM * uImpact * 1.2 + vec3(0.9, 1.0, 0.95) * uImpact * 0.3 * layer;
  sk_emis += emis;
}
`,
  uniforms: {},
  update() {},
  quality: {
    low: { fbm: 2 },
    medium: { fbm: 3 },
    high: { fbm: 4 },
  },
};
