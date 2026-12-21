// Ámbar Fósil — resina de hace doce millones de años con profundidad real.
// Cuatro capas a lo largo del rayo de vista (paralaje: al girar o mover la cámara las capas hondas se desplazan
// respecto a la superficie). Cada capa aporta una cosa: hilos de resina fluida (vetas deformadas), burbujas de
// aire atrapadas (centro oscuro, aro brillante, reflejo), una fronda de helecho fósil oscura con foliolos en
// espiga (a las capas hondas), motas de detritus y grietas de tensión en forma de disco («lirios de sol») que
// brillan por dentro. El color es de Beer-Lambert falso: miel dorada en lo fino, rojo caoba en lo grueso, y
// emisión cálida subsuperficial que crece hacia el borde. Pulido de resina: rough bajo, sin metal.
export default {
  glsl: /* glsl */ `
// fronda de helecho en un plano local: c = centro (dirección unitaria), devuelve máscara 0..1 de silueta
float am_fern(vec3 q, vec3 c, float sz, float ang) {
  vec3 t1 = normalize(cross(c, vec3(0.0, 1.0, 0.01)));
  vec3 t2 = cross(c, t1);
  vec2 d = vec2(dot(q, t1), dot(q, t2)) / sz;
  float ca = cos(ang), sa = sin(ang);
  d = vec2(ca * d.x - sa * d.y, sa * d.x + ca * d.y);
  d.y += 0.08 * d.x * d.x * 2.0;                                   // la fronda se curva
  float u = d.x * 0.5 + 0.5;                                        // 0..1 a lo largo de la fronda
  float inside = step(0.0, u) * step(u, 1.0);
  float ay = abs(d.y);
  float w = 0.5 * pow(max(sin(3.14159 * clamp(u, 0.0, 1.0)), 0.0), 0.8) * (1.0 - 0.3 * u);   // anchura de la fronda
  float lf = fract(u * 11.0 + ay * 1.6);                             // foliolos inclinados hacia la punta
  float leaflet = (1.0 - smoothstep(0.35, 0.6, abs(lf - 0.5) * 2.0 + ay / max(w, 0.05) * 0.0)) * step(ay, w);
  float tapered = 1.0 - smoothstep(0.55, 1.0, ay / max(w, 0.02));
  float spine = 1.0 - smoothstep(0.012, 0.03, ay);
  return clamp((leaflet * tapered + spine) * inside, 0.0, 1.0);
}

void skinPattern(vec3 p, inout vec4 diffuse) {
  p = normalize(p);
  vec3 vv = normalize(vViewPosition);
  vec3 vObj = vec3(dot(vv, vObjX), dot(vv, vObjY), dot(vv, vObjZ));
  float ndv = clamp(dot(p, vObj), 0.06, 1.0);
  vec3 sd = vec3(uSeed * 0.29);

  // ---- direcciones de las cuatro capas
  vec3 p1 = normalize(p - vObj * (0.12 / ndv));
  vec3 p2 = normalize(p - vObj * (0.26 / ndv));
  vec3 p3 = normalize(p - vObj * (0.42 / ndv));
  vec3 p4 = normalize(p - vObj * (0.6 / ndv));

  // ---- grosor visible: más ámbar y más oscuro en lo hondo y hacia el borde, con bolsas de resina densa
  float dens = sk_fbm3(p * 1.6 + sd, SK_OCT);
  float thick = clamp(0.1 + 0.9 * smoothstep(0.25, 0.75, dens) + 1.0 * pow(1.0 - ndv, 1.6), 0.0, 1.0);
  vec3 honey = mix(uPalAccent, uPalBase, 0.5);
  vec3 body = mix(honey, uPalBase * 0.85, smoothstep(0.0, 0.7, thick));
  body = mix(body, vec3(0.42, 0.1, 0.02), smoothstep(0.45, 1.0, thick) * 0.8);
  body = mix(body, vec3(1.0, 0.72, 0.22), (1.0 - smoothstep(0.0, 0.4, thick)) * 0.4);

  // ---- hilos de resina fluida (capa 1 y 3): crestas de ruido deformado, más claras
  vec3 wv = (vec3(sk_noise3(p2 * 2.0 + sd), sk_noise3(p2 * 2.0 + sd + 5.0), sk_noise3(p2 * 2.0 + sd + 9.0)) - 0.5) * 1.2;
  float flow = 1.0 - smoothstep(0.0, 0.1, abs(sk_noise3(p2 * 3.2 + wv + sd) - 0.5));
  float flow2 = 1.0 - smoothstep(0.0, 0.07, abs(sk_noise3(p3 * 5.0 + wv * 1.4 + sd + 13.0) - 0.5));
  body = mix(body, uPalAccent * 1.15, flow * 0.14 + flow2 * 0.08);
  body *= 0.9 + 0.2 * sk_noise3(p1 * 9.0 + sd);

  // ---- helechos fósiles en capas hondas (siluetas oscuras que cambian con el paralaje)
  vec3 c1 = normalize(vec3(0.5, 0.35, 0.8) + (sk_hash3(sd + 1.0) - 0.5));
  vec3 c2 = normalize(vec3(-0.6, -0.25, 0.7) + (sk_hash3(sd + 2.0) - 0.5) * 0.8);
  float f1 = am_fern(p3, c1, 0.6, 0.6 + uSeed);
  float f2 = am_fern(p4, c2, 0.5, 2.4 + uSeed);
  float fern = clamp(f1 * 0.95 + f2 * 0.8, 0.0, 1.0);
  vec3 fernC = vec3(0.07, 0.03, 0.01);
  body = mix(body, mix(fernC, uPalSecondary * 0.5, 0.3), fern * 0.9);

  // ---- burbujas de aire a tres profundidades (celdas 3D)
  float bub = 0.0, bubRim = 0.0, bubHi = 0.0;
  for (int k = 0; k < 3; k++) {
    vec3 pk = k == 0 ? p1 : (k == 1 ? p2 : p3);
    float sc = k == 0 ? 7.0 : (k == 1 ? 10.0 : 13.0);
    vec3 bp = (pk + sd + float(k) * 6.0) * sc;
    vec3 bi = floor(bp);
    float hh = sk_hash(bi);
    vec3 off = (sk_hash3(bi + 2.3) - 0.5) * 0.5;
    vec3 lp = fract(bp) - 0.5 - off;
    float d = length(lp);
    float r = 0.1 + 0.25 * sk_hash(bi + 9.0);
    float on = step(0.74, hh);
    float fall = k == 0 ? 1.0 : (k == 1 ? 0.75 : 0.55);
    bub += (1.0 - smoothstep(r - 0.025, r, d)) * on * fall;
    bubRim += exp(-pow((d - r) / 0.03, 2.0)) * on * fall;
    bubHi += exp(-pow(length(lp.xy - vec2(-0.4, 0.4) * r) / (r * 0.28), 2.0)) * on * fall * step(d, r);
  }
  body = mix(body, uPalSecondary * 0.35 + vec3(0.1, 0.05, 0.0), clamp(bub, 0.0, 1.0) * 0.55);
  body += vec3(1.0, 0.85, 0.5) * bubRim * 0.2;

  // ---- detritus: motas oscuras diminutas
  vec3 dp = p2 * 44.0 + sd;
  vec3 di = floor(dp);
  float dh = sk_hash(di + 4.0);
  float dot1 = (1.0 - smoothstep(0.05, 0.14, length(fract(dp) - 0.5 - (sk_hash3(di) - 0.5) * 0.5))) * step(0.92, dh);
  body = mix(body, fernC, dot1 * 0.8);

  // ---- grietas de tensión (discos) en la capa 2: venas radiales de un Voronoi tosco, brillan por dentro
  vec3 vc = sk_voronoi3(p2 * 3.0 + sd + 30.0);
  float crackMask = step(0.78, sk_noise3(p2 * 2.0 + sd + 17.0));
  float crack = (1.0 - smoothstep(0.0, 0.025, vc.y)) * crackMask;
  body = mix(body, honey * 1.3, crack * 0.45);

  diffuse.rgb = body;
  // finish: rough 0.1, metal 0
  sk_dRough += fern * 0.0 + dot1 * 0.0 + crack * -0.04;
  vec3 gn = sk_noiseGrad(p * 5.0 + sd, 0.05);
  sk_nPert += gn * 0.012 + gn * 0.0;

  // ---- luz propia: resplandor cálido subsuperficial, burbujas que atrapan la luz, grietas brillantes
  float rim = 1.0 - ndv;
  vec3 warm = mix(uPalBase, uPalAccent, 0.5);
  sk_emis += warm * (0.03 + 0.2 * thick * thick) * (1.0 - fern * 0.85) * (0.6 + 0.9 * rim);
  sk_emis += uPalGlow * (bubRim * 0.25 + bubHi * 0.5);
  sk_emis += uPalGlow * crack * (0.2 + 0.25 * sin(uTime * 1.3 + vc.z * 30.0));
  float wave = exp(-pow((p.y - (1.0 - uImpact) * 2.2 + 1.1) * 4.0, 2.0)) * uImpact;
  sk_emis += uPalGlow * wave * 0.8;
}
`,
  uniforms: {},
  update() {},
  quality: {
    low: { oct: 1 },
    medium: { oct: 2 },
    high: { oct: 3 },
  },
};
