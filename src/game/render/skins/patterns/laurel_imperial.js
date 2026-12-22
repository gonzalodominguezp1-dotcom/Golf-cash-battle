// Laurel Imperial — esmalte verde lacado con orfebrería en oro.
// Eje en Y. Dos coronas de laurel (una por hemisferio, espejadas) de hojas individuales en relieve con nervio y venas,
// tallo y bayas; cinta ecuatorial de oro con franja de esmalte rubí y perlitas; filetes grabados; en cada polo una
// estrella de ocho puntas de oro y, en el polo norte, una GEMA facetada engastada (rubí). Esmalte casi espejo con guilloché
// finísimo, oro metálico por píxel y barrido de luz cálida sobre el metal. Baja no ejecuta shader.
const glsl = /* glsl */ `
const float LI_FM = 0.6;
const float LI_FR = 0.18;

// Hoja apuntada: q relativo a la base (en radianes sobre la bola), th ángulo respecto al tallo.
// devuelve dome (0..1 relieve, 0 fuera), tt (0..1 a lo largo), bn (-1..1 a lo ancho), ax (dirección)
void li_leaf(vec2 q, float th, float L, float W, out float dome, out float tt, out float bn, out vec2 ax) {
  ax = vec2(cos(th), sin(th));
  float a = dot(q, ax);
  float b = dot(q, vec2(-ax.y, ax.x));
  tt = a / L;
  dome = 0.0; bn = 0.0;
  if (tt > 0.0 && tt < 1.0) {
    float hw = W * pow(sin(3.14159265 * pow(tt, 0.85)), 0.8);
    bn = b / max(hw, 1e-4);
    dome = 1.0 - smoothstep(0.88, 1.0, abs(bn));
  }
}

void skinPattern(vec3 p, inout vec4 diffuse) {
  p = normalize(p);
  vec3 vv = normalize(vViewPosition);
  vec3 vObj = vec3(dot(vv, vObjX), dot(vv, vObjY), dot(vv, vObjZ));
  vec3 east = normalize(cross(vec3(0.0, 1.0, 0.0), p) + vec3(1e-5, 0.0, 0.0));
  vec3 north = cross(p, east);

  float a = asin(clamp(p.y, -1.0, 1.0));
  float aa = abs(a);
  float sgn = p.y < 0.0 ? -1.0 : 1.0;
  float lonA = atan(p.z, p.x);
  float fine = 1.0 - smoothstep(0.015, 0.04, fwidth(a));

  vec3 green = uPalBase;
  vec3 gold = uPalAccent;
  vec3 pale = uPalSecondary;
  vec3 ruby = vec3(0.72, 0.03, 0.1);

  // ---------- esmalte base con guilloché
  float gl = sin(a * 260.0 + sin(lonA * 11.0) * 1.6);
  vec3 col = green * (0.75 + 0.35 * (0.5 + 0.5 * gl) * fine) + vec3(0.0, 0.02, 0.01);
  col *= 0.8 + 0.4 * smoothstep(1.4, 0.2, aa);                // más oscuro hacia los polos
  vec3 nrm = (north * cos(a * 260.0 + sin(lonA * 11.0) * 1.6)) * 0.05 * fine;
  float met = 0.0, rou = 0.07;
  float goldM = 0.0;                                          // máscara de oro
  vec3 emis = vec3(0.0);
  float spark = 0.0;

  // ---------- corona de laurel
  {
    float lat0 = 0.6;
    const float N = 16.0;
    float cl = cos(lat0);
    float P = 6.2831853 * cl / N;
    float X = lonA * cl * sgn;
    float Y = aa - lat0;
    float xs = X / P;
    float best = 0.0, bestT = 0.0, bestB = 0.0, bestH = 0.0;
    vec2 bestAx = vec2(1.0, 0.0);
    float bestS = 1.0;
    for (int s = 0; s < 2; s++) {
      float side = s == 0 ? 1.0 : -1.0;
      float off = s == 0 ? 0.0 : 0.5;
      float k0 = floor(xs - off);
      for (int j = 0; j < 2; j++) {
        float kk = k0 - float(j);
        float id = kk + off;
        vec2 q = vec2(X - id * P, Y);
        float hsh = sk_hash(vec3(mod(kk, N), side, 1.0));
        float L = 0.31 * (0.92 + 0.16 * hsh);
        float dome, tt, bn; vec2 ax;
        li_leaf(q, side * 0.62, L, 0.078, dome, tt, bn, ax);
        // las hojas más tardías quedan encima
        float prio = dome * (1.0 + 0.001 * (id - xs));
        if (dome > 0.0 && prio >= best) {
          best = prio; bestT = tt; bestB = bn; bestAx = ax * vec2(1.0, 1.0); bestH = hsh; bestS = side;
        }
      }
    }
    if (best > 0.0) {
      float dome = best;
      vec2 bAx = vec2(-bestAx.y, bestAx.x);
      // nervio central y venas
      float rib = 1.0 - smoothstep(0.04, 0.12, abs(bestB));
      float vein = pow(0.5 + 0.5 * sin((bestT * 9.0 - abs(bestB) * 1.6) * 6.2831853), 3.0) * (1.0 - rib) * fine;
      float edge = smoothstep(0.65, 1.0, abs(bestB));
      float slope = bestB * (0.9 - 0.45 * rib);
      vec3 lN = (east * bAx.x + north * bAx.y) * slope * 0.9
              + (east * bestAx.x + north * bestAx.y) * (0.25 - bestT * 0.55) * 0.5;
      vec3 lc = mix(gold, pale, 0.15 + 0.5 * rib + 0.25 * bestH);
      lc *= 0.82 + 0.25 * (1.0 - edge) - 0.15 * vein;
      lc = mix(lc, gold * 0.55, edge * 0.4);
      col = mix(col, lc, dome);
      nrm = mix(nrm, lN, dome);
      goldM = max(goldM, dome);
      met = mix(met, 1.0, dome); rou = mix(rou, 0.2 + 0.1 * vein + 0.12 * edge, dome);
    }
    // tallo y bayas
    float stem = 1.0 - smoothstep(0.006, 0.014, abs(Y));
    vec3 sN = north * clamp(Y / 0.012, -1.0, 1.0) * 0.9;
    col = mix(col, gold * 0.95, stem); nrm = mix(nrm, sN, stem); goldM = max(goldM, stem);
    met = mix(met, 1.0, stem); rou = mix(rou, 0.18, stem);
    float bk = floor(xs);
    for (int s = 0; s < 2; s++) {
      float side = s == 0 ? 1.0 : -1.0;
      vec2 bc = vec2((bk + 0.5) * P, side * 0.034);
      vec2 d = vec2(X, Y) - bc;
      float r = length(d) / 0.024;
      float bm = 1.0 - smoothstep(0.88, 1.0, r);
      if (bm > 0.0) {
        vec3 bN = normalize(east * d.x + north * d.y + vec3(1e-5)) * min(r, 1.0) * 1.2;
        col = mix(col, mix(gold, vec3(1.0, 0.9, 0.55), 0.45) * (1.25 - 0.5 * r), bm);
        nrm = mix(nrm, bN, bm); goldM = max(goldM, bm);
        met = mix(met, 1.0, bm); rou = mix(rou, 0.1, bm);
        spark = max(spark, bm * smoothstep(0.7, 0.0, r));
      }
    }
  }

  // ---------- cinta ecuatorial
  {
    float bw = 0.13;
    float bm = 1.0 - smoothstep(bw - 0.008, bw, aa);
    float bt = clamp(aa / bw, 0.0, 1.0);
    vec3 bN = north * sgn * bt * bt * 0.8;
    vec3 bc = mix(gold, pale, 0.2 * (1.0 - bt)) * (0.9 + 0.2 * (1.0 - bt));
    // franja de esmalte rubí
    float ruby_m = 1.0 - smoothstep(0.028, 0.036, aa);
    float rim = (1.0 - smoothstep(0.0, 0.006, abs(aa - 0.036))) * fine;
    // perlitas a lo largo
    float pr = 0.5 + 0.5 * cos(lonA * 48.0);
    // fila de perlitas en relieve
    vec2 pd = vec2((fract(lonA * 0.15915494 * 72.0) - 0.5) * 6.2831853 / 72.0, aa - 0.088);
    float pr2 = length(pd) / 0.0125;
    float pm = 1.0 - smoothstep(0.85, 1.0, pr2);
    vec3 pN = (east * pd.x + north * pd.y) / 0.0125 * 0.9 * pm;
    bc = mix(bc, mix(pale, vec3(1.0), 0.25) * (1.15 - 0.3 * pr2), pm);
    col = mix(col, bc, bm);
    nrm = mix(nrm, bN + pN, bm);
    goldM = max(goldM, bm);
    met = mix(met, 1.0, bm); rou = mix(rou, 0.17, bm);
    col = mix(col, ruby * (0.8 + 0.4 * (0.5 + 0.5 * sin(lonA * 70.0)) * fine), ruby_m * bm);
    met = mix(met, 0.0, ruby_m * bm); rou = mix(rou, 0.05, ruby_m * bm);
    nrm = mix(nrm, vec3(0.0), ruby_m * bm);
    goldM = max(goldM * (1.0 - ruby_m), 0.0);
    col = mix(col, gold * 0.6, rim * bm);
  }

  // ---------- filetes grabados (anillos finos de oro)
  float rings[4] = float[4](0.175, 0.205, 0.88, 0.915);
  float rw[4] = float[4](0.012, 0.005, 0.01, 0.005);
  for (int i = 0; i < 4; i++) {
    float d = abs(aa - rings[i]);
    float m = 1.0 - smoothstep(rw[i] * 0.6, rw[i], d);
    vec3 fN = north * sgn * clamp((aa - rings[i]) / rw[i], -1.0, 1.0) * 0.8;
    col = mix(col, gold * 0.95, m); nrm = mix(nrm, fN, m); goldM = max(goldM, m);
    met = mix(met, 1.0, m); rou = mix(rou, 0.16, m);
  }
  // fila de puntitos entre cinta y corona
  {
    float lat0 = 0.31;
    float cl = cos(lat0);
    float N2 = 40.0;
    float P2 = 6.2831853 * cl / N2;
    vec2 d = vec2((fract(lonA * cl / P2 * 1.0) - 0.5) * P2, aa - lat0);
    float r = length(d) / 0.012;
    float m = 1.0 - smoothstep(0.85, 1.0, r);
    col = mix(col, pale, m); goldM = max(goldM, m);
    nrm = mix(nrm, (east * d.x + north * d.y) / 0.012 * 0.8, m);
    met = mix(met, 1.0, m); rou = mix(rou, 0.12, m);
  }

  // ---------- estrella polar con gema
  {
    float r = acos(clamp(abs(p.y), 0.0, 1.0));
    float ph = atan(p.z, p.x * sgn);
    float pts = pow(abs(cos(ph * 4.0)), 2.0);
    float rs = mix(0.2, 0.46, pts);
    float star = 1.0 - smoothstep(rs - 0.006, rs, r);
    float ringO = 1.0 - smoothstep(0.012, 0.02, abs(r - 0.5));   // anillo exterior
    float edgeS = smoothstep(rs - 0.04, rs - 0.006, r);
    vec3 sN = normalize(east * cos(ph) * (-sgn) + north * sin(ph) * 0.0 + vec3(1e-5));
    // facetas de la estrella: media hoja clara, media oscura
    float fac = step(0.0, sin(ph * 8.0));
    vec3 sc = mix(gold, pale, 0.15 + 0.35 * fac) * (0.85 + 0.25 * fac);
    sc = mix(sc, gold * 0.55, edgeS * 0.5);
    col = mix(col, sc, star);
    vec3 starN = (p - dot(p, vec3(0.0, sgn, 0.0)) * vec3(0.0, sgn, 0.0));
    starN = normalize(starN + vec3(1e-5)) * (0.2 + 0.4 * edgeS) * -1.0;
    vec3 fN = normalize(east * (fac - 0.5) * 2.0 * sin(ph) + north * 0.0 + cross(p, vec3(0.0, 1.0, 0.0)) * (fac - 0.5) * 0.3 + vec3(1e-5)) * 0.0;
    nrm = mix(nrm, starN + (fac - 0.5) * 0.35 * normalize(cross(p, vec3(0.0, sgn, 0.0)) + vec3(1e-5)), star);
    goldM = max(goldM, star);
    met = mix(met, 1.0, star); rou = mix(rou, 0.16 + 0.05 * fac, star);
    col = mix(col, gold, ringO); goldM = max(goldM, ringO); met = mix(met, 1.0, ringO); rou = mix(rou, 0.16, ringO);

    // gema central (rubí en el norte, esmeralda clara en el sur)
    float gr = r / 0.15;
    float gem = 1.0 - smoothstep(0.9, 1.0, gr);
    float bez = smoothstep(0.9, 1.0, gr) * (1.0 - smoothstep(1.25, 1.4, gr));
    float fa = ph * 1.2732395;
    float fi = floor(fa), ff = fract(fa);
    float gh = sk_hash(vec3(fi, step(0.5, gr), 7.0 + sgn));
    float tab = 1.0 - smoothstep(0.32, 0.38, gr);
    vec3 gN = normalize(east * cos(ph) * -sgn * 0.0 + (p - dot(p, vec3(0.0, sgn, 0.0)) * vec3(0.0, sgn, 0.0)) + vec3(1e-5)) * -(0.4 + 0.7 * step(0.5, gr)) * (0.8 + 0.4 * gh) * (1.0 - tab);
    vec3 gcol = (sgn > 0.0 ? ruby : vec3(0.03, 0.55, 0.28)) * (0.5 + 0.9 * gh) * (1.2 - 0.6 * gr);
    float cutL = max(1.0 - smoothstep(0.0, 0.07, min(ff, 1.0 - ff)), 1.0 - smoothstep(0.0, 0.05, abs(gr - 0.55)));
    gcol = mix(gcol, vec3(1.0, 0.85, 0.85), cutL * 0.45);
    col = mix(col, gcol, gem);
    nrm = mix(nrm, gN, gem);
    met = mix(met, 0.0, gem); rou = mix(rou, 0.04, gem);
    col = mix(col, gold * 1.05, bez); met = mix(met, 1.0, bez); rou = mix(rou, 0.14, bez);
    nrm = mix(nrm, normalize(p - dot(p, vec3(0.0, sgn, 0.0)) * vec3(0.0, sgn, 0.0) + vec3(1e-5)) * (-0.3 + 0.7 * smoothstep(1.0, 1.4, gr)) * sgn * -1.0, bez);
    goldM = mix(goldM, 1.0, bez); goldM *= 1.0 - gem;
    vec3 nF = normalize(p + gN);
    float face = max(0.0, dot(nF, vObj));
    float tw = 0.55 + 0.45 * sin(uTime * (1.3 + 2.0 * gh) + gh * 40.0);
    spark = max(spark * (1.0 - gem), gem * smoothstep(0.82, 1.0, face) * tw);
    emis += gem * gcol * (0.1 + 0.25 * pow(1.0 - abs(dot(nF, vObj)), 2.0));
  }

  // ---------- salida
  diffuse.rgb = col;
  sk_nPert += nrm;
  sk_dMetal += met - LI_FM;
  sk_dRough += rou - LI_FR;

  vec3 sw = normalize(vec3(0.55, 0.5, 0.67));
  float sweepPos = fract(uTime * (0.08 + 0.2 * uSpeed)) * 2.8 - 1.4;
  float band = exp(-pow((dot(p, sw) - sweepPos) * 4.0, 2.0));
  emis += goldM * vec3(1.0, 0.85, 0.5) * band * 0.45 + goldM * col * 0.07;
  emis += vec3(1.0) * spark * (SK_SPK > 0 ? 1.7 : 1.0) * (1.0 + band);
  emis += uPalGlow * uImpact * (0.2 + 0.6 * goldM);
  sk_emis += emis;
}
`;

export default {
  glsl,
  uniforms: {},
  update() {},
  quality: {
    low: { spk: 0 },
    medium: { spk: 0 },
    high: { spk: 1 },
  },
};
