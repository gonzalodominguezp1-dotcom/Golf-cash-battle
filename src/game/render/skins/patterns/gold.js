// Oro puro — «Pepita 24K». Lingote bruñido y martillado, con punzones de ensayo y oro nativo cristalizado.
//   · MARTILLADO: cubetas de martillo (Voronoi 3D) que parten el reflejo; a alta calidad, una segunda escala fina.
//     Cada cubeta tiene su tono (oro amarillo / rosado) y el fondo se calienta (calidez subsuperficial).
//   · PUNZONES: en el centro de las 6 caras de un cubo, un sello estampado distinto (cartucho, escudo, hexágono,
//     círculo, rombo, octógono) con borde y motivo en relieve pulido sobre fondo satinado.
//   · BANDA ESPEJO: un cinturón de oro pulido sin martillar, con cordón en relieve en sus bordes y un destello que lo recorre.
//   · ORO NATIVO: manchas de cristales con facetas octaédricas planas (destellos fuertes al girar) y dendritas finas.
//   · Destellos: cada cubeta/faceta que apunta a cámara salta con su propio titileo; barrido cálido sobre el metal.
// Baja no compila shader: usa la textura horneada.

const glsl = /* glsl */ `
const float GD_FR = 0.14;       // roughness base de finish (los dRough son relativos)

// x = vector al punto de rasgo más cercano, w = id de celda
vec4 gd_vor(vec3 q) {
  vec3 ip = floor(q);
  vec3 fp = fract(q);
  float d1 = 8.0;
  vec3 br = vec3(0.0);
  float id = 0.0;
  for (int k = -1; k <= 1; k++)
    for (int j = -1; j <= 1; j++)
      for (int i = -1; i <= 1; i++) {
        vec3 g = vec3(float(i), float(j), float(k));
        vec3 o = sk_hash3(ip + g);
        vec3 r = g + o - fp;
        float d = dot(r, r);
        if (d < d1) { d1 = d; br = r; id = o.x; }
      }
  return vec4(br, id);
}

// Distancia con signo del contorno del sello k (negativa dentro)
float gd_outline(vec2 q, int k) {
  vec2 a = abs(q);
  if (k == 0) { vec2 w = a - vec2(0.62, 0.34) + 0.18; return length(max(w, 0.0)) + min(max(w.x, w.y), 0.0) - 0.18; }
  if (k == 1) return max(a.x - 0.5 + 0.55 * max(-q.y, 0.0), a.y - 0.6);
  if (k == 2) return max(dot(a, vec2(0.866, 0.5)), a.y) - 0.55;
  if (k == 3) return length(q) - 0.55;
  if (k == 4) return (a.x + a.y) * 0.8 - 0.55;
  return max(max(a.x, a.y), (a.x + a.y) * 0.7071) - 0.52;
}
// Motivo interior (0..1) del sello k: grabado de líneas finas
float gd_ln(float d) { return 1.0 - smoothstep(0.012, 0.03, abs(d)); }
float gd_shield(vec2 q) { return max(abs(q.x) - 0.27 + 0.55 * max(-q.y, 0.0), abs(q.y + 0.04) - 0.36); }
float gd_motif(vec2 q, int k) {
  if (k == 0) q *= 1.85;
  vec2 a = abs(q);
  float m = 0.0;
  if (k == 0 || k == 1 || k == 5) {
    float sh = gd_shield(q * vec2(1.0, 1.0) + vec2(0.0, k == 0 ? 0.0 : 0.0));
    m = gd_ln(sh) + gd_ln(sh + 0.07) * 0.7;
    m += (1.0 - smoothstep(0.012, 0.028, a.x)) * step(sh, -0.07) * 0.8;
    // corona: zigzag de tres puntas sobre el escudo
    float zz = 0.4 + 0.09 * abs(fract(q.x * 5.5 + 0.5) * 2.0 - 1.0);
    m += gd_ln(q.y - zz) * step(a.x, 0.27);
    m += (1.0 - smoothstep(0.012, 0.028, abs(q.y - 0.4))) * step(a.x, 0.27);
  } else if (k == 2) {
    float hx = max(dot(a, vec2(0.866, 0.5)), a.y);
    m = gd_ln(hx - 0.36) + gd_ln(hx - 0.22) * 0.8 + (1.0 - smoothstep(0.03, 0.06, length(q)));
  } else if (k == 3) {
    float l = length(q);
    float ticks = step(0.5, abs(sin(atan(q.y, q.x) * 8.0))) * step(0.34, l) * step(l, 0.44);
    m = gd_ln(l - 0.3) + gd_ln(l - 0.2) * 0.7 + ticks * 0.9 + (1.0 - smoothstep(0.03, 0.06, l));
  } else {
    float di = (a.x + a.y) * 0.8;
    m = gd_ln(di - 0.34) + gd_ln(di - 0.2) * 0.8 + (1.0 - smoothstep(0.02, 0.05, a.x + a.y));
  }
  return clamp(m, 0.0, 1.0);
}
// Altura del sello: borde en relieve + motivo; fondo hundido
float gd_stampH(vec2 q, int k) {
  float d = gd_outline(q, k);
  float inside = 1.0 - smoothstep(-0.015, 0.015, d);
  float rim = exp(-pow((d + 0.05) / 0.04, 2.0)) + 0.5 * exp(-pow((d + 0.11) / 0.012, 2.0));
  float mot = gd_motif(q, k) * inside;
  return -0.3 * inside + rim + 0.35 * mot;
}

void skinPattern(vec3 p, inout vec4 diffuse) {
  p = normalize(p);
  vec3 vv = normalize(vViewPosition);
  vec3 vObj = vec3(dot(vv, vObjX), dot(vv, vObjY), dot(vv, vObjZ));

  // ---- cara del cubo (gnomónica) para los punzones
  vec3 ap = abs(p);
  float mx = max(ap.x, max(ap.y, ap.z));
  vec3 e1, e2;
  float cu, cv;
  int kf;
  if (ap.x >= ap.y && ap.x >= ap.z) { e1 = vec3(0.0, 1.0, 0.0); e2 = vec3(0.0, 0.0, 1.0); cu = p.y; cv = p.z; kf = p.x > 0.0 ? 0 : 1; }
  else if (ap.y >= ap.z)            { e1 = vec3(1.0, 0.0, 0.0); e2 = vec3(0.0, 0.0, 1.0); cu = p.x; cv = p.z; kf = p.y > 0.0 ? 2 : 3; }
  else                              { e1 = vec3(1.0, 0.0, 0.0); e2 = vec3(0.0, 1.0, 0.0); cu = p.x; cv = p.y; kf = p.z > 0.0 ? 4 : 5; }
  vec2 sq = vec2(cu, cv) / mx * 1.3;
  float ang = float(kf) * 0.9 + 0.3;
  float ca = cos(ang), sa = sin(ang);
  sq = vec2(ca * sq.x - sa * sq.y, sa * sq.x + ca * sq.y);
  vec3 ex = ca * e1 - sa * e2;
  vec3 ey = sa * e1 + ca * e2;
  float dOut = gd_outline(sq, kf);
  float stampA = (1.0 - smoothstep(0.0, 0.12, dOut)) * step(length(sq), 1.3);
  float stampIn = 1.0 - smoothstep(-0.015, 0.015, dOut);

  // ---- banda espejo
  vec3 nb = normalize(vec3(1.0, 1.15, 0.85));
  float ab = abs(dot(p, nb));
  float band = 1.0 - smoothstep(0.125, 0.15, ab);
  float bead = exp(-pow((ab - 0.168) / 0.013, 2.0));
  float groove = exp(-pow((ab - 0.205) / 0.006, 2.0));

  float free = (1.0 - band) * (1.0 - stampA);

  // ---- colores
  vec3 F0 = mix(uPalBase, vec3(1.0, 0.78, 0.33), 0.55);
  vec3 col = F0;
  vec3 nrm = vec3(0.0);
  float rou = GD_FR;
  vec3 emis = vec3(0.0);
  float glint = 0.0;
  float cavity = 0.0;

  // ---- martillado
  vec4 v1 = gd_vor(p * 4.6 + uSeed);
  float dd = length(v1.xyz);
  float R = 0.58 + 0.25 * fract(v1.w * 7.13);
  float bowl = smoothstep(R, 0.0, dd);
  vec3 rt = v1.xyz - p * dot(v1.xyz, p);
  vec3 hn = -rt * (1.0 + 0.9 * fract(v1.w * 3.7)) * bowl * (0.4 + 0.6 * smoothstep(0.0, 0.5, dd));
  float hamR = fract(v1.w * 11.3);
  cavity = bowl * bowl;
#if SK_FINE > 0
  vec4 v2 = gd_vor(p * 9.5 + 11.0);
  float d2 = length(v2.xyz);
  vec3 rt2 = v2.xyz - p * dot(v2.xyz, p);
  hn += -rt2 * 0.28 * smoothstep(0.55, 0.0, d2);
#endif
  vec3 amber = vec3(0.86, 0.5, 0.1);
  vec3 g24 = vec3(1.0, 0.76, 0.24);
  vec3 richG = mix(amber, g24, smoothstep(0.0, 0.8, hamR));
  col = mix(richG, vec3(1.0, 0.82, 0.38), cavity * hamR * 0.5);
  float seam = smoothstep(R * 0.55, R * 1.05, dd);
  col = mix(col, vec3(0.42, 0.21, 0.04), seam * 0.75);
  // martillado falso a distancia: en la banda y los sellos no hay
  nrm += hn * free;
  rou = mix(rou, 0.1 + 0.08 * hamR, free);

  // ---- banda pulida
  float bandMask = band * (1.0 - stampA);
  col = mix(col, vec3(0.98, 0.68, 0.2), bandMask);
  rou = mix(rou, 0.03, bandMask);
  nrm += (bead * 1.1 + groove * 0.5) * sign(dot(p, nb)) * (-nb + p * dot(nb, p)) * (1.0 - stampA) * 0.9
       * sign(abs(dot(p, nb)) - 0.168 + 1e-4) * 0.0;
  {
    float s = sign(dot(p, nb));
    float side = sign(ab - 0.168);
    vec3 tn = nb - p * dot(nb, p);
    nrm += tn * s * side * bead * 0.9 * (1.0 - stampA);
    col = mix(col, vec3(1.0, 0.76, 0.3), bead * (1.0 - stampA) * 0.4);
    col *= 1.0 - groove * 0.45 * (1.0 - stampA);
  }

  // ---- oro nativo cristalizado (facetas octaédricas) y dendritas
  float reg = sk_fbm3(p * 2.3 + uSeed * 0.1 + 3.0, 2);
  float cm = smoothstep(0.6, 0.64, reg) * free;
  float crystalG = 0.0;
  vec3 nTc = vec3(0.0);
  if (cm > 0.01) {
    vec4 v3 = gd_vor(p * 15.0 + 5.0);
    vec3 hh = sk_hash3(vec3(v3.w * 57.3, v3.w * 13.1, v3.w * 91.7));
    vec3 nf = normalize(sign(hh - 0.5) + vec3(1e-3));
    nTc = (nf - p * dot(nf, p)) * 1.15;
    float de = length(v3.xyz);
    float facet = 1.0 - smoothstep(0.35, 0.7, de);
    vec3 cc = mix(vec3(0.9, 0.52, 0.1), vec3(1.0, 0.74, 0.22), hh.x);
    cc *= (0.5 + 0.6 * facet);
    col = mix(col, cc, cm);
    nrm = mix(nrm, nTc, cm);
    rou = mix(rou, 0.07, cm);
    vec3 nF = normalize(p + nTc);
    float tw = 0.55 + 0.45 * sin(uTime * (1.0 + 2.0 * hh.y) + hh.z * 40.0);
    crystalG = pow(max(dot(nF, vObj), 0.0), 36.0) * tw * cm;
  }
  // dendritas finas en los bordes de los cristales
  float dm = smoothstep(0.5, 0.62, reg) * free * 0.6;
  if (dm > 0.02) {
    vec3 dp = p * 14.0 + reg * 5.0;
    float nz = sk_noise3(dp);
    float ridge = pow(1.0 - abs(2.0 * nz - 1.0), 10.0) * dm;
    if (ridge > 0.04) {
      vec3 g = sk_noiseGrad(dp, 0.05);
      nrm += (g - p * dot(g, p)) * ridge * 0.18;
      col = mix(col, vec3(1.0, 0.7, 0.2), ridge * 0.6);
      rou = mix(rou, 0.04, ridge);
      emis += vec3(1.0, 0.78, 0.4) * ridge * 0.1;
    }
  }

  // ---- punzón de ensayo
  if (stampA > 0.005) {
    float e = 0.02;
    float h0 = gd_stampH(sq, kf);
    float hx = gd_stampH(sq + vec2(e, 0.0), kf);
    float hy = gd_stampH(sq + vec2(0.0, e), kf);
    vec2 gr = vec2(hx - h0, hy - h0) / e;
    vec3 sn = -(gr.x * ex + gr.y * ey) * 0.16;
    float mot = gd_motif(sq, kf) * stampIn;
    float rimM = exp(-pow((dOut + 0.05) / 0.04, 2.0));
    float polished = max(mot, rimM);
    vec3 satin = F0 * vec3(0.9, 0.74, 0.5);
    vec3 sc = mix(satin, vec3(1.0, 0.74, 0.26), polished);
    float srough = mix(0.34, 0.05, polished);
    float stip = sk_hash(floor(p * 140.0));
    sn += (vec3(stip, fract(stip * 7.3), fract(stip * 3.1)) - 0.5) * 0.12 * (1.0 - polished) * stampIn;
    col = mix(col, sc, stampA);
    nrm = mix(nrm, sn, stampA);
    rou = mix(rou, srough, stampA);
  }

  { float halo = smoothstep(0.3, 0.0, dOut) * (1.0 - stampIn) * step(length(sq), 1.5);
    nrm += (normalize(sq.x * ex + sq.y * ey + vec3(1e-4))) * halo * 0.5 * (1.0 - bandMask); }

  // ---- salida
  diffuse.rgb = col;
  sk_nPert += nrm;
  sk_dMetal += 0.0;
  sk_dRough += rou - GD_FR;

  // destello de las cubetas que miran a cámara
  vec3 nD = normalize(p + hn * 1.4);
  float hTw = 0.5 + 0.5 * sin(uTime * (0.9 + 2.2 * hamR) + hamR * 50.0);
  float dg = pow(max(dot(nD, vObj), 0.0), 70.0) * free * (0.35 + 0.65 * hTw);
  emis += vec3(1.0, 0.84, 0.5) * dg * 2.2;
  emis += vec3(1.0, 0.8, 0.45) * crystalG * 2.5 * (SK_FINE > 0 ? 1.0 : 0.8);
  // calidez subsuperficial en el fondo de las cubetas
  emis += vec3(1.0, 0.45, 0.12) * cavity * 0.05 * free;
  // barrido cálido sobre el metal + recorrido sobre la banda espejo
  vec3 sw = normalize(vec3(0.62, 0.48, 0.62));
  float sweepPos = fract(uTime * (0.08 + 0.2 * uSpeed)) * 2.8 - 1.4;
  float sb = exp(-pow((dot(p, sw) - sweepPos) * 4.5, 2.0));
  emis += col * sb * 0.22 + vec3(1.0, 0.8, 0.42) * sb * bandMask * 0.9;
  emis += vec3(1.0, 0.9, 0.6) * sb * crystalG * 2.0;
  emis += uPalGlow * uImpact * (0.15 + 0.5 * dg + 0.5 * crystalG);
  sk_emis += emis;
}
`;

export default {
  glsl,
  uniforms: {},
  update() {},
  quality: {
    low: { fine: 0 },
    medium: { fine: 0 },
    high: { fine: 1 },
  },
};
