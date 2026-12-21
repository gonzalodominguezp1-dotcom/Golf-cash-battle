// Toque de Midas — oro líquido sobre una estatua de bronce antiguo.
// La bola es una estatua de bronce oscuro, con pátina verdosa y grietas, a la que el rey acaba de tocar por TRES
// puntos: desde cada uno se extiende un frente de oro fundido. El oro es un espejo líquido: un campo de flujo
// con dominio deformado (marmoleado de dos oros) cuyo gradiente es la normal, así que el reflejo corre como metal
// derretido. El frente de avance lleva un borde incandescente (HDR) con menisco, y por detrás el oro se asienta.
// Estado evolutivo: `uGild` (0..1, suavizado de ctx.state/5) hace avanzar el oro hasta cubrir toda la bola.
//   · Chispas: motas de luz que nacen en el frente y se apagan.   · uImpact: onda de calor que recorre el oro.
// Material por píxel: oro = metal espejo (rough 0.05); bronce = metal rugoso con pátina (rough 0.6).
// Baja no ejecuta shader (material estándar + canvas).

const glsl = /* glsl */ `
const float MI_FM = 1.0;
const float MI_FR = 0.08;

// altura del flujo del oro líquido (con dominio deformado, para marmoleado fluido)
float mi_h(vec3 q, vec3 w) {
  return sk_fbm3(q * 2.7 + w * 2.6 + vec3(0.0, uTime * 0.035, 0.0), SK_OCT);
}

void skinPattern(vec3 p, inout vec4 diffuse) {
  p = normalize(p);
  float g = clamp(uGild, 0.0, 1.0);

  // ---- campo de flujo
  vec3 sd = p + vec3(uSeed * 0.31);
  vec3 w = vec3(sk_fbm3(sd * 1.6 + uTime * 0.02, 2), sk_fbm3(sd * 1.6 + 7.1, 2), sk_fbm3(sd * 1.6 + 13.3, 2)) - 0.5;
  float h0 = mi_h(sd, w);
  float e = 0.025;
  vec3 gr = vec3(mi_h(sd + vec3(e, 0, 0), w) - h0, mi_h(sd + vec3(0, e, 0), w) - h0, mi_h(sd + vec3(0, 0, e), w) - h0) / e;

  // ---- puntos de contacto y frente de oro: distancia al más cercano, deformada por ruido
  vec3 c0 = normalize(vec3(0.9, 0.35, 0.25));
  vec3 c1 = normalize(vec3(-0.35, 0.85, -0.4));
  vec3 c2 = normalize(vec3(-0.2, -0.55, 0.8));
  float d = min(acos(clamp(dot(p, c0), -1.0, 1.0)), min(acos(clamp(dot(p, c1), -1.0, 1.0)), acos(clamp(dot(p, c2), -1.0, 1.0))));
  float front = mix(1.15, 3.3, g);
  float dn = d + (h0 - 0.5) * 1.1 + (sk_noise3(sd * 7.0) - 0.5) * 0.18;
  float gold = 1.0 - smoothstep(front - 0.07, front, dn);                 // 1 = oro
  float rimM = smoothstep(front - 0.5, front - 0.05, dn) * (1.0 - smoothstep(front - 0.05, front + 0.02, dn)); // borde incandescente
  float meniscus = smoothstep(front - 0.16, front - 0.02, dn) * gold;

  // ---- ORO LÍQUIDO: marmoleado de dos oros con vetas brillantes
  float band = 0.5 + 0.5 * sin(h0 * 18.0 + w.x * 6.0);
  float vein = 1.0 - smoothstep(0.0, 0.05, abs(fract(h0 * 5.0 + w.y * 2.0) - 0.5) - 0.42);
  vec3 deep = vec3(0.42, 0.17, 0.01);
  vec3 pale = vec3(1.0, 0.55, 0.1);
  vec3 liquid = mix(deep, uPalBase, smoothstep(0.1, 0.85, band));
  liquid = mix(liquid, pale, vein * 0.4 + meniscus * 0.25);

  // ---- BRONCE ANTIGUO: pátina verdosa en las cavidades, grietas finas
  float pat = smoothstep(0.44, 0.66, sk_fbm3(sd * 3.4 + 4.0, SK_OCT));
  float crk = 1.0 - smoothstep(0.0, 0.012, abs(sk_fbm3(sd * 5.2 + 9.0, 3) - 0.5));
  vec3 bronze = mix(vec3(0.26, 0.15, 0.06), vec3(0.55, 0.33, 0.13), band * 0.7 + 0.15 * sk_noise3(sd * 14.0));
  bronze = mix(bronze, mix(vec3(0.08, 0.34, 0.27), vec3(0.28, 0.62, 0.5), sk_noise3(sd * 26.0)), pat * 0.85);
  bronze *= 0.8 + 0.4 * sk_noise3(sd * 60.0);   // grano de fundición          // verdín
  bronze *= 1.0 - crk * 0.8;

  diffuse.rgb = mix(bronze, liquid, gold);

  // ---- material y relieve
  sk_dMetal += mix(mix(-0.2, -0.65, pat), 0.0, gold) + (MI_FM - 1.0);
  sk_dRough += mix(0.55 + pat * 0.2 + crk * 0.1, 0.0, gold) + gold * (MI_FR - 0.08) - gold * 0.03;
  // ondulación del oro y menisco del borde (el gradiente del flujo es la normal)
  sk_nPert += gr * 0.11 * gold + (cross(gr, p)) * 0.04 * gold;
  vec3 toFront = normalize(vec3(sk_noise3(sd * 4.0) - 0.5, sk_noise3(sd * 4.0 + 3.0) - 0.5, sk_noise3(sd * 4.0 + 6.0) - 0.5) + vec3(1e-4));
  sk_nPert += toFront * meniscus * 0.28;
  sk_nPert += gr * 0.05 * (1.0 - gold);

  // ---- luz propia: calidez del oro, borde incandescente, onda de impacto y chispas
  float ndv = clamp(dot(p, vec3(dot(normalize(vViewPosition), vObjX), dot(normalize(vViewPosition), vObjY), dot(normalize(vViewPosition), vObjZ))), 0.0, 1.0);
  sk_emis += liquid * gold * (0.015 + 0.1 * pow(1.0 - ndv, 2.0));
  float pulse = 0.6 + 0.4 * sin(uTime * 2.1 + h0 * 14.0);
  float core = exp(-pow((dn - (front - 0.035)) * 26.0, 2.0)) * gold;   // línea blanca-caliente justo en el frente
  sk_emis += vec3(1.0, 0.42, 0.06) * rimM * (1.1 + 1.4 * pulse) + vec3(1.0, 0.8, 0.45) * core * (1.2 + 1.2 * pulse);
  float wave = exp(-pow((d - (1.0 - uImpact) * 3.0) * 3.0, 2.0)) * uImpact;
  sk_emis += vec3(1.0, 0.8, 0.4) * wave * gold * 1.3;
  if (SK_SPK > 0) {
    vec3 cp = p * 22.0;
    vec3 ci = floor(cp);
    float hh = sk_hash(ci + floor(uSeed));
    vec3 off = (sk_hash3(ci + 3.7) - 0.5) * 0.6;
    float spot = smoothstep(0.15, 0.0, length(fract(cp) - 0.5 - off));
    float tw = pow(max(0.0, sin(uTime * (1.6 + 3.0 * hh) + hh * 60.0)), 16.0);
    sk_emis += vec3(1.0, 0.9, 0.6) * step(0.8, hh) * tw * spot * (gold * 0.7 + rimM * 2.0) * 3.0;
  }
}
`;

export default {
  glsl,
  uniforms: {
    uGild: { value: 0 },
  },
  update(u, t, dt, ctx) {
    // Acerca el oro suavizado al estado de la bola (0..5 -> 0..1); sin saltos al cambiar de estado.
    const target = Math.min(1, Math.max(0, (ctx?.state ?? 0) / 5));
    const step = dt > 0 ? 1 - Math.exp(-4 * dt) : 0;
    u.uGild.value += (target - u.uGild.value) * step;
  },
  quality: {
    low: { oct: 1, spk: 0 },
    medium: { oct: 2, spk: 0 },
    high: { oct: 3, spk: 1 },
  },
};
