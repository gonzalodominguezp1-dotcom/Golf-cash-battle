// Oro y Diamante — «Joya imperial». Un huevo de joyería al estilo Fabergé hecho bola de golf.
// Estructura: la esfera se reparte en las 6 caras de un cubo (proyección equiangular, sin polos ni costuras raras)
// y cada cara lleva un enrejado de rombos a 45°:
//   · Hilos de ORO 24K de perfil redondo, con perlitas grabadas, que forman el enrejado.
//   · Rombos alternos: ESMALTE negro lacado con guilloché «sunburst» (rayos que cambian la normal y hacen correr
//     el reflejo, como el torneado de motor de los relojes) y PAVÉ de diamantes (una rejilla de piedras
//     abombadas engastadas en oro, cada una con su centelleo).
//   · En cada nodo del enrejado, un DIAMANTE de talla brillante con engaste de oro.
//   · Las 12 aristas del cubo son CINTURONES de platino con perlas, y en las 8 esquinas hay una gran joya
//     con garras de platino.
//   · Efectos: barrido de luz cálida sobre el metal (más rápido con la velocidad), centelleo de las piedras
//     que miran a cámara, destello al golpear.
// Material por píxel: oro y platino metálicos, esmalte dieléctrico casi espejo, diamantes dieléctricos y espejo;
// el relieve (hilos, perlas, facetas, guilloché) va por sk_nPert. Sin ruido ni bucles: es más barato que un Voronoi.
// Baja no compila shader: usa el canvas `camo_oro_diamante` de skinArt.js (mismo diseño, con el relieve horneado).

const glsl = /* glsl */ `
const float OG_K = 1.25;        // rombos por unidad de cara
const float OG_RW = 0.11;       // semiancho del hilo de oro (en rombos)
const float OG_FM = 1.0;        // metalness y roughness base de finish (los dMetal/dRough son relativos a ellos)
const float OG_FR = 0.2;

// Gema de talla brillante. d = distancia (>=0) al centro en cada eje, r2 = vector firmado del centro al punto,
// R = radio, dA/dB = ejes en espacio de objeto.
void og_gem(vec2 d, vec2 r2, float R, vec3 dA, vec3 dB, float seed,
            out float gem, out float bezel, out vec3 nT, out float h, out float cutL, out float table, out float rl) {
  float L = length(d);
  rl = L / R;
  gem = 1.0 - smoothstep(0.9, 1.0, rl);
  bezel = smoothstep(0.9, 1.0, rl) * (1.0 - smoothstep(1.3, 1.45, rl));
  vec3 outv = normalize(r2.x * dA + r2.y * dB + vec3(1e-5));
  float fa = atan(d.y, d.x) * 1.2732395;                    // 2 facetas por cuadrante = 8 en total
  float fi = floor(fa);
  float ff = fract(fa);
  float ringO = step(0.52, rl);
  h = sk_hash(vec3(fi, ringO, seed));
  table = 1.0 - smoothstep(0.3, 0.36, rl);
  nT = outv * (0.5 + 0.6 * ringO) * (0.8 + 0.4 * h) * (1.0 - table);
  cutL = max(1.0 - smoothstep(0.0, 0.07, min(ff, 1.0 - ff)), 1.0 - smoothstep(0.0, 0.05, abs(rl - 0.52)));
  cutL *= 1.0 - 0.5 * table;
}

void skinPattern(vec3 p, inout vec4 diffuse) {
  p = normalize(p);

  // ---- cara del cubo y coordenadas equiangulares (u, v) en [-1, 1]
  vec3 ap = abs(p);
  float mx = max(ap.x, max(ap.y, ap.z));
  vec3 e1, e2;
  float cu, cv;
  if (ap.x >= ap.y && ap.x >= ap.z) { e1 = vec3(0.0, 1.0, 0.0); e2 = vec3(0.0, 0.0, 1.0); cu = p.y; cv = p.z; }
  else if (ap.y >= ap.z)            { e1 = vec3(1.0, 0.0, 0.0); e2 = vec3(0.0, 0.0, 1.0); cu = p.x; cv = p.z; }
  else                              { e1 = vec3(1.0, 0.0, 0.0); e2 = vec3(0.0, 1.0, 0.0); cu = p.x; cv = p.y; }
  float u = atan(cu / mx) * 1.2732395;
  float v = atan(cv / mx) * 1.2732395;
  vec3 dirA = (e1 + e2) * 0.70710678;                         // eje «a» del enrejado (crece con u + v)
  vec3 dirB = (e1 - e2) * 0.70710678;                         // eje «b» (crece con u - v)

  // ---- enrejado de rombos
  vec2 ab = vec2(u + v, u - v) * OG_K;
  vec2 cid = floor(ab);
  vec2 f = fract(ab) - 0.5;
  vec2 af = abs(f);
  vec2 sg = vec2(f.x < 0.0 ? -1.0 : 1.0, f.y < 0.0 ? -1.0 : 1.0);
  vec2 nodeD = 0.5 - af;                                      // distancia a la línea / al nodo en cada eje
  float eRail = min(nodeD.x, nodeD.y);
  float par = mod(cid.x + cid.y, 2.0);
  float px = max(fwidth(ab.x), fwidth(ab.y));
  float fine = 1.0 - smoothstep(0.035, 0.09, px);              // detalle fino solo si hay píxeles para verlo

  vec3 vv = normalize(vViewPosition);
  vec3 vObj = vec3(dot(vv, vObjX), dot(vv, vObjY), dot(vv, vObjZ));

  // ---- colores base
  vec3 gold = uPalBase;
  vec3 plat = vec3(0.93, 0.95, 1.0);
  vec3 ice = uPalAccent;
  vec3 enamel = uPalSecondary;
  vec3 col = enamel;
  vec3 nrm = vec3(0.0);
  float met = 0.0, rou = 0.05;
  vec3 emis = vec3(0.0);
  float sparkle = 0.0;                                        // destello de piedra: 0..1
  float isMetal = 0.0;                                        // para el barrido de luz

  // ================= CAMPO: esmalte (par = 0) o pavé (par = 1) =================
  vec2 fc = f;                                                // desde el centro del rombo
  float len = length(fc);
  if (par < 0.5) {
    // Esmalte negro lacado con guilloché sunburst
    float th = atan(fc.y, fc.x);
    float rays = sin(th * 40.0);
    float rings = sin(len * 90.0);
    float gl = (0.6 * rays + 0.4 * rings) * smoothstep(0.04, 0.16, len) * fine;
    vec2 tdir = vec2(-sin(th), cos(th));
    nrm = (tdir.x * dirA + tdir.y * dirB) * 0.18 * rays * smoothstep(0.04, 0.16, len) * fine;
    col = enamel * (1.0 + 0.8 * gl) + vec3(0.012, 0.016, 0.03) * (0.5 + 0.5 * rays) * fine
        + gold * 0.1 * (0.5 + 0.5 * rays) * smoothstep(0.04, 0.2, len) * fine;   // torneado dorado bajo el esmalte
    met = 0.0; rou = 0.06 + 0.05 * abs(gl);
  } else {
    // Pavé: rejilla 7×7 de piedras abombadas, engastadas en oro
    vec2 gq = fc * 9.0;
    vec2 gid = floor(gq);
    vec2 lf = fract(gq) - 0.5;
    vec2 cc = (gid + 0.5) / 9.0;
    float inside = step(max(abs(cc.x), abs(cc.y)), 0.5 - OG_RW - 0.05);
    float sd = length(lf);
    float stone = (1.0 - smoothstep(0.4, 0.47, sd)) * inside;
    float hs = sk_hash(vec3(gid, cid.x * 3.0 + cid.y * 7.0));
    vec3 od = vec3(0.0);
    vec2 lr = lf / (sd + 1e-3);
    od = (lr.x * dirA + lr.y * dirB) * (0.8 * smoothstep(0.0, 0.42, sd) + 0.25 * (hs - 0.5));
    vec3 stoneC = ice * mix(0.95, 0.3, hs) * (1.15 - 0.55 * smoothstep(0.0, 0.45, sd));   // domo: más claro al centro
    stoneC = mix(stoneC, vec3(1.0), smoothstep(0.88, 1.0, hs) * 0.6);
    col = mix(gold * 0.32, stoneC, stone);
    nrm = od * stone;
    met = 1.0 - stone; rou = mix(0.22, 0.04, stone);
    float tw = pow(max(0.0, sin(uTime * (1.2 + 2.0 * hs) + hs * 60.0)), 10.0);
    sparkle = stone * tw * 0.8 * fine;
    // A distancia (sin píxeles para ver las piedras) el pavé se promedia en un brillo claro con oro
    col = mix(mix(gold * 0.5, vec3(0.7, 0.78, 0.9), 0.55), col, fine);
    met = mix(0.45, met, fine); rou = mix(0.12, rou, fine);
    nrm *= fine;
  }

  // ================= HILOS DE ORO del enrejado =================
  float rail = 1.0 - smoothstep(OG_RW * 0.8, OG_RW, eRail);
  vec3 railN = vec3(0.0);
  if (nodeD.x < OG_RW) railN += -sg.x * (nodeD.x / OG_RW) * dirA;
  if (nodeD.y < OG_RW) railN += -sg.y * (nodeD.y / OG_RW) * dirB;
  float s_along = nodeD.x < nodeD.y ? ab.y : ab.x;
  float bead = 0.5 + 0.5 * sin(s_along * 62.0);
  railN *= 0.95;
  float groove = (1.0 - smoothstep(0.0, 0.016, eRail)) * fine;                                // línea grabada en el hilo
  vec3 railCol = gold * (0.82 + 0.3 * bead * fine) * (0.7 + 0.5 * (1.0 - eRail / OG_RW)) * (1.0 - 0.5 * groove);
  col = mix(col, railCol, rail);
  nrm = mix(nrm, railN, rail);
  met = mix(met, 1.0, rail);
  rou = mix(rou, 0.15 + 0.06 * bead * fine + 0.25 * groove, rail);
  isMetal = max(isMetal, rail);

  // ================= DIAMANTES en los nodos =================
  {
    float gem, bezel, h, cutL, table, rl;
    vec3 nT;
    vec2 r2 = -sg * nodeD;
    og_gem(nodeD, r2, 0.17, dirA, dirB, cid.x * 5.0 + cid.y * 13.0, gem, bezel, nT, h, cutL, table, rl);
    float nodeM = gem + bezel;
    vec3 fire = 0.5 + 0.5 * cos(6.2831853 * (h + vec3(0.0, 0.33, 0.67)));
    vec3 gcol = mix(ice * mix(0.8, 0.1, h * h), fire * 0.55, 0.03 + 0.1 * step(0.86, h));
    gcol = mix(gcol, vec3(0.96, 0.98, 1.0), cutL * 0.75);
    vec3 bcol = gold * 1.1;
    col = mix(col, gcol, gem);
    col = mix(col, bcol, bezel);
    nrm = mix(nrm, nT, gem);
    nrm = mix(nrm, normalize(r2.x * dirA + r2.y * dirB + vec3(1e-5)) * (-0.35 + 0.7 * smoothstep(1.0, 1.45, rl)), bezel);
    met = mix(met, 0.0, gem); rou = mix(rou, 0.04, gem);
    met = mix(met, 1.0, bezel); rou = mix(rou, 0.14, bezel);
    isMetal = mix(isMetal, 1.0, bezel);
    vec3 nF = normalize(p + nT);
    float face = max(0.0, dot(nF, vObj));
    float tw = 0.55 + 0.45 * sin(uTime * (1.4 + 2.0 * h) + h * 40.0);
    sparkle = max(sparkle, gem * smoothstep(0.88, 1.0, face) * tw);
    emis += gem * fire * (0.03 + 0.1 * pow(1.0 - abs(dot(nF, vObj)), 2.0));
  }

  // ================= CINTURONES de platino en las aristas del cubo =================
  float m = max(abs(u), abs(v));
  float de = 1.0 - m;
  float bw = 0.078;
  float bm = 1.0 - smoothstep(bw * 0.8, bw, de);
  if (bm > 0.0) {
    vec3 across = abs(u) > abs(v) ? -sign(u) * e1 : -sign(v) * e2;
    float te = clamp(de / bw, 0.0, 1.0);
    float sAlong = abs(u) > abs(v) ? v : u;
    float pearl = 0.5 + 0.5 * cos(sAlong * 6.2831853 / 0.13);
    vec3 along = abs(u) > abs(v) ? e2 : e1;
    vec3 bN = across * te * 0.95 + along * sin(sAlong * 6.2831853 / 0.13) * -0.45 * (1.0 - te * 0.5);
    vec3 bcol = plat * (0.78 + 0.3 * pearl) * (0.85 + 0.3 * (1.0 - te));
    col = mix(col, bcol, bm);
    nrm = mix(nrm, bN, bm);
    met = mix(met, 1.0, bm); rou = mix(rou, 0.07, bm);
    isMetal = mix(isMetal, 1.0, bm);
    sparkle *= 1.0 - bm;
  }

  // ================= JOYAS de las 8 esquinas =================
  {
    vec2 cd = vec2(1.0 - abs(u), 1.0 - abs(v));
    float cR = 0.3;
    if (length(cd) < cR * 1.5) {
      float gem, bezel, h, cutL, table, rl;
      vec3 nT;
      vec2 r2 = -vec2(sign(u), sign(v)) * cd;
      og_gem(cd, r2, cR, e1, e2, 41.0 + sign(p.x) * 3.0 + sign(p.y) * 5.0 + sign(p.z) * 7.0, gem, bezel, nT, h, cutL, table, rl);
      vec3 fire = 0.5 + 0.5 * cos(6.2831853 * (h + vec3(0.0, 0.33, 0.67)));
      vec3 gcol = mix(ice * mix(0.9, 0.1, h * h), fire * 0.6, 0.04 + 0.12 * step(0.8, h));
      gcol = mix(gcol, vec3(0.97, 0.99, 1.0), cutL * 0.8);
      col = mix(col, gcol, gem);
      col = mix(col, plat * (0.7 + 0.4 * smoothstep(1.0, 1.45, rl)), bezel);
      vec3 bn = normalize(r2.x * e1 + r2.y * e2 + vec3(1e-5)) * (-0.35 + 0.8 * smoothstep(1.0, 1.45, rl));
      nrm = mix(nrm, nT, gem);
      nrm = mix(nrm, bn, bezel);
      met = mix(met, 0.0, gem); rou = mix(rou, 0.035, gem);
      met = mix(met, 1.0, bezel); rou = mix(rou, 0.1, bezel);
      isMetal = mix(isMetal, 1.0, bezel);
      vec3 nF = normalize(p + nT);
      float face = max(0.0, dot(nF, vObj));
      float tw = 0.6 + 0.4 * sin(uTime * (1.1 + 1.6 * h) + h * 40.0);
      sparkle = max(sparkle * (1.0 - gem), gem * smoothstep(0.84, 1.0, face) * tw * 1.4);
      emis += gem * fire * (0.04 + 0.12 * pow(1.0 - abs(dot(nF, vObj)), 2.0));
    }
  }

  // ================= salida =================
  diffuse.rgb = col;
  sk_nPert += nrm;
  sk_dMetal += met - OG_FM;
  sk_dRough += rou - OG_FR;

  // Barrido de luz cálida sobre el metal y centelleo de las piedras.
  vec3 sw = normalize(vec3(0.62, 0.48, 0.62));
  float sweepPos = fract(uTime * (0.09 + 0.2 * uSpeed)) * 2.8 - 1.4;
  float band = exp(-pow((dot(p, sw) - sweepPos) * 4.0, 2.0));
  emis += isMetal * vec3(1.0, 0.84, 0.52) * band * 0.45 + isMetal * col * 0.05;
  emis += vec3(1.0) * sparkle * (1.0 + band * 1.5) * (SK_SPK > 0 ? 1.9 : 1.1);
  emis += uPalGlow * uImpact * (0.2 + 0.7 * sparkle);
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
