// Póker de Ases (id diana_neon) — joyero de casino: laca negra con filigrana de oro, los cuatro palos como gemas
// talladas (rubí y nácar) en biseles gruesos de oro, cordón torzal entre ellos y rosetones con cabujón.
// Relieve real (altura -> normal) más un sombreado pintado. Todo en espacio de objeto.
export default {
  glsl: /* glsl */ `
float pk_fill(float sd, float aa) { return 1.0 - smoothstep(-aa, aa, sd); }
float pk_seg(vec2 q, vec2 a, vec2 b) { vec2 pa = q - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)); }
float pk_d2(vec2 v) { return dot(v, v); }
// corazón con la punta en (0,0) y altura ~1.1
float pk_heart(vec2 q) {
  q.x = abs(q.x);
  if (q.y + q.x > 1.0) return sqrt(pk_d2(q - vec2(0.25, 0.75))) - 0.353553;
  return sqrt(min(pk_d2(q - vec2(0.0, 1.0)), pk_d2(q - 0.5 * max(q.x + q.y, 0.0)))) * sign(q.x - q.y);
}
// pie de la pica y del trébol
float pk_stem(vec2 q) {
  float t = clamp((-q.y - 0.05) / 0.5, 0.0, 1.0);
  float w = 0.05 + 0.2 * t * t * t;
  return max(abs(q.x) - w, max(q.y + 0.0, -q.y - 0.56));
}
// palo k centrado, en unidades de «medio palo» (~ -0.6..0.6)
float pk_suit(int k, vec2 q) {
  if (k == 0) {                                          // pica
    float h = pk_heart(vec2(q.x, 0.62 - q.y) / 1.05) * 1.05;
    return min(h, pk_stem(q));
  }
  if (k == 1) return pk_heart((q + vec2(0.0, 0.56)) / 1.05) * 1.05;   // corazón
  if (k == 2) {                                          // trébol
    float d = length(q - vec2(0.0, 0.3)) - 0.27;
    d = min(d, length(vec2(abs(q.x), q.y) - vec2(0.29, -0.1)) - 0.27);
    d = min(d, length(q - vec2(0.0, 0.0)) - 0.12);
    return min(d, pk_stem(q));
  }
  vec2 a = abs(q) / vec2(0.48, 0.64);                    // diamante, lados algo cóncavos
  return (pow(pow(a.x + 1e-4, 0.82) + pow(a.y + 1e-4, 0.82), 1.0 / 0.82) - 1.0) * 0.4;
}

void skinPattern(vec3 p, inout vec4 diffuse) {
  p = normalize(p);
  float aa = clamp(length(fwidth(p)) * 0.8, 0.002, 0.03);
  float t = mod(uTime, 62.8318531);

  // palo más cercano y segundo (para el filete entre palos)
  float v1 = -2.0, v2 = -2.0; int id = 0; vec3 c1 = vec3(0.0), c2 = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    vec3 c = i == 0 ? vec3(1.0, 1.0, 1.0) : (i == 1 ? vec3(-1.0, -1.0, 1.0) : (i == 2 ? vec3(-1.0, 1.0, -1.0) : vec3(1.0, -1.0, -1.0)));
    c *= 0.57735;
    float d = dot(p, c);
    if (d > v1) { v2 = v1; c2 = c1; v1 = d; c1 = c; id = i; }
    else if (d > v2) { v2 = d; c2 = c; }
  }
  float seam = (v1 - v2) / max(length(c1 - c2), 1e-3);

  vec3 r0 = normalize(cross(vec3(0.0, 1.0, 0.0), c1));
  vec3 u0 = cross(c1, r0);
  vec3 tg = p - c1 * v1;
  tg *= acos(clamp(v1, -1.0, 1.0)) / max(length(tg), 1e-5);
  const float SC = 0.88;
  vec2 q = vec2(dot(tg, r0), dot(tg, u0));
  float sd = pk_suit(id, q / SC + vec2(0.0, 0.01)) * SC;

  bool red = id == 1 || id == 3;
  vec3 gold = mix(vec3(0.95, 0.6, 0.12), uPalGlow, 0.15);
  // gemas: rubí en corazón y diamante, nácar marfil en pica y trébol
  vec3 gem = red ? uPalAccent : uPalBase;

  // ---- fondo: laca negra azulada con filigrana de oro en volutas
  vec3 col = uPalSecondary * (0.8 + 0.4 * sk_noise3(p * 7.0));
  float metal = 0.0, rough = -0.04, h = 0.0;
  vec3 emi = col * 0.05;

  // vértices donde se juntan tres palos (opuestos a los centros): rosetón con cabujón
  float w1 = 2.0; vec3 d1c = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    vec3 c = i == 0 ? vec3(-1.0, -1.0, -1.0) : (i == 1 ? vec3(1.0, 1.0, -1.0) : (i == 2 ? vec3(1.0, -1.0, 1.0) : vec3(-1.0, 1.0, 1.0)));
    c *= 0.57735;
    float d = 1.0 - dot(p, c);
    if (d < w1) { w1 = d; d1c = c; }
  }
  vec3 rr0 = normalize(cross(vec3(0.0, 1.0, 0.0), d1c));
  vec3 ru0 = cross(d1c, rr0);
  float rad = acos(clamp(1.0 - w1, -1.0, 1.0));
  float th = atan(dot(p, ru0), dot(p, rr0));

  // volutas: espirales de seis brazos alrededor de cada rosetón, en los dos sentidos (red de filigrana)
  float s1 = abs(sin(th * 3.0 + rad * 11.0));
  float s2 = abs(sin(th * 3.0 - rad * 11.0));
  float fil = max(1.0 - smoothstep(0.1, 0.26, s1), 1.0 - smoothstep(0.1, 0.26, s2));
  fil *= smoothstep(0.2, 0.24, rad) * smoothstep(0.035, 0.07, sd) * smoothstep(0.05, 0.08, seam);
  col = mix(col, gold * 0.42, fil);
  metal = max(metal, fil * 0.9); rough = mix(rough, 0.08, fil);
  h += fil * 0.008;

  // rosetón: corona de doce pétalos de oro y rubí en el centro
  float petal = 0.17 + 0.035 * abs(cos(th * 6.0));
  float ros = pk_fill(rad - petal, aa);
  if (ros > 0.0) {
    float ring = sqrt(clamp(1.0 - pow((rad - 0.115) / 0.04, 2.0), 0.0, 1.0));
    float groove = 0.6 + 0.4 * smoothstep(0.0, 0.5, abs(sin(th * 6.0)));
    col = mix(col, gold * (rad > 0.115 ? groove : 1.0), ros);
    metal = mix(metal, 0.95, ros); rough = mix(rough, 0.04, ros);
    h = mix(h, 0.012 + 0.022 * ring + 0.006 * groove * step(0.14, rad), ros);
    float cab = pk_fill(rad - 0.082, aa);
    float dome = sqrt(clamp(1.0 - pow(rad / 0.085, 2.0), 0.0, 1.0));
    col = mix(col, uPalAccent * (0.55 + 0.7 * dome), cab);
    metal = mix(metal, 0.25, cab); rough = mix(rough, -0.12, cab);
    h = mix(h, 0.018 + 0.045 * dome, cab);
    emi = mix(emi, col * 0.08, ros);
  }

  // cordón de oro entre los palos (torzal en relieve)
  float cord = pk_fill(seam - 0.034, aa) * (1.0 - ros);
  if (cord > 0.0) {
    float prof = sqrt(clamp(1.0 - pow(seam / 0.036, 2.0), 0.0, 1.0));
    float twist = 0.5 + 0.5 * sin((th * 0.0 + rad * 120.0) + seam * 90.0);
    col = mix(col, gold * (0.65 + 0.35 * twist), cord);
    metal = mix(metal, 0.95, cord); rough = mix(rough, 0.05, cord);
    h = mix(h, prof * 0.028 + twist * 0.005, cord);
    emi = mix(emi, gold * 0.06, cord);
  }

  // ---- bisel grueso de oro (media caña) con la gema engastada
  const float BW = 0.085;
  float setting = pk_fill(sd - 0.028, aa);
  if (setting > 0.0) {
    float x = (sd - (0.028 - BW * 0.5)) / (BW * 0.5);        // -1..1 a través del bisel
    float tube = sqrt(clamp(1.0 - x * x, 0.0, 1.0));
    float bez = pk_fill(-(sd + BW - 0.028), aa);
    // gema: bisel tallado en facetas y tabla abombada
    float inD = clamp((-sd - (BW - 0.028)) / 0.085, 0.0, 1.0);
    float an = atan(q.y + 0.02, q.x);
    float facet = sk_hash(vec3(floor(an * 16.0 / 6.2831853), float(id), floor(inD * 1.999)));
    vec3 gc = gem * (inD < 1.0 ? 0.45 + 0.85 * facet : 1.0);
    float table = smoothstep(0.92, 1.0, inD);
    gc = mix(gc, gem * (0.85 + 0.3 * smoothstep(-0.2, 0.3, q.y - q.x * 0.5)), table);
    float gh = 0.01 + 0.042 * inD + 0.012 * smoothstep(0.0, 0.3, -sd);
    // nácar irisado en las gemas claras y un palo grabado en oro sobre la tabla
    if (!red) {
      float sw = sk_noise3(vec3(q * 9.0, float(id) * 3.0)) * 2.0 + dot(q, vec2(3.0, 5.0));
      gc *= 0.86 + 0.2 * cos(vec3(0.0, 2.1, 4.2) + sw * 3.0) * 0.7 + 0.08;
    }
    float eng = pk_fill(abs(sd + 0.135) - 0.008, aa) * (1.0 - bez);
    gc = mix(gc, gold, eng);
    vec3 sc = mix(gc, gold * (0.8 + 0.3 * tube), bez);
    col = mix(col, sc, setting);
    metal = mix(metal, mix(0.15, 0.95, bez), setting);
    rough = mix(rough, mix(-0.14, 0.04, bez), setting);
    h = mix(h, mix(gh, 0.012 + 0.048 * tube, bez), setting);
    emi = mix(emi, mix(gc * (red ? 0.22 : 0.1), gold * 0.07, bez), setting);
    // destellos de talla
    float spark = pow(max(sin(an * 8.0 + t * 1.5 + float(id) * 2.0), 0.0), 24.0) * step(inD, 0.99) * step(0.05, inD);
    emi += vec3(1.0, 0.9, 0.85) * spark * (1.0 - bez) * setting * 0.3;
  }
  // sombra de contacto del engaste sobre la laca
  col *= 1.0 - 0.6 * (1.0 - smoothstep(0.028, 0.07, sd)) * (1.0 - setting);

  // ---- relieve: gradiente de la altura en la superficie (derivadas de pantalla)
  vec3 dpx = dFdx(p), dpy = dFdy(p);
  vec3 r1v = cross(dpy, p), r2v = cross(p, dpx);
  float det = dot(dpx, r1v);
  vec3 grad = (r1v * dFdx(h) + r2v * dFdy(h)) * sign(det) / max(abs(det), 1e-9);
  grad *= min(1.0, 1.8 / max(length(grad), 1e-4));
  float lit = dot(-grad, normalize(vec3(-0.35, 0.75, 0.55)));
  col *= clamp(1.0 + lit * 0.55, 0.45, 1.6);

  emi += gold * metal * uImpact * 1.2 + col * uImpact * 0.6;
  diffuse.rgb = col;
  sk_dMetal += metal;
  sk_dRough += rough;
  sk_nPert += -grad;
  sk_emis += emi;
}
`,
  uniforms: {},
  update() {},
  quality: { low: {}, medium: {}, high: {} },
};
