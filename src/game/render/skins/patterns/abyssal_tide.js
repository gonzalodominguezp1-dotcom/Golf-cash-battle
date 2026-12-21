// Marea Abisal — una fosa oceánica dentro de un cristal azul marino, en volumen (360°).
// Cada píxel integra, a lo largo del rayo de vista que atraviesa la esfera (espacio de OBJETO: gira con la bola):
//   · PRESIÓN: gradiente de azul medianoche -> negro hacia abajo, con turbidez en niebla.
//   · RAYOS CÁUSTICOS: haces de luz que bajan desde la superficie (arriba del objeto), ondulando y apagándose con la profundidad.
//   · VENAS BIOLUMINISCENTES: filamentos finos (crestas de ruido 3D) cian-verde, que laten.
//   · MEDUSAS: 3 campanas luminosas con halo, anillo y tentáculos que derivan hacia arriba y pulsan.
//   · NIEVE MARINA: motas que caen despacio, y plancton que titila.
// uFlow: fase acumulada (deriva y pulso; avanza más rápido al rodar). uImpact: la bioluminiscencia estalla.
// Cristal dieléctrico y pulido (finish de la skin); el efecto va en emisión. Baja no ejecuta shader.
const glsl = /* glsl */ `
float ab_segd(vec3 a, vec3 b, vec3 o, vec3 d, float chord) {
  // distancia mínima entre el segmento a-b y el rayo o + d*[0,chord]
  vec3 e = b - a;
  vec3 r = a - o;
  float aa = dot(e, e), bb = dot(e, d), cc = dot(e, r), ff = dot(d, r);
  float den = aa - bb * bb;
  float s = den > 1e-6 ? clamp((bb * ff - cc) / den, 0.0, 1.0) : 0.5;
  float t = clamp(bb * s + ff, 0.0, chord);
  s = clamp((bb * t - cc) / max(aa, 1e-6), 0.0, 1.0);
  return length(a + e * s - (o + d * t));
}

void skinPattern(vec3 p, inout vec4 diffuse) {
  p = normalize(p);
  vec3 vv = normalize(vViewPosition);
  vec3 vObj = normalize(vec3(dot(vv, vObjX), dot(vv, vObjY), dot(vv, vObjZ)));
  float ndv = clamp(dot(p, vObj), 0.0, 1.0);
  float rim = 1.0 - ndv;
  float chord = 2.0 * ndv;
  vec3 dv = -vObj;
  float pulse = 0.75 + 0.25 * sin(uTime * 1.4);

  diffuse.rgb = uPalBase * 0.2;
  sk_dRough = 0.0;
  sk_dMetal = 0.0;

  vec3 cCyan = uPalAccent;
  vec3 cBlue = uPalSecondary;
  vec3 cMint = uPalGlow;

  // ---- integración a lo largo del rayo
  vec3 acc = vec3(0.0);
  float stepL = chord / float(SK_SAMP);
  for (int k = 0; k < 8; k++) {
    if (k >= SK_SAMP) break;
    float tk = (float(k) + 0.5) * stepL;
    vec3 x = p + dv * tk;
    float r = length(x);
    float edgeFade = 1.0 - smoothstep(0.78, 1.0, r);
    float depthY = x.y * 0.5 + 0.5;                       // 1 arriba, 0 abajo
    // rayos cáusticos: haces verticales (cresta de ruido en el plano XZ) que se desvanecen hacia abajo
    vec2 cp = x.xz * 3.2 + vec2(uFlow * 3.0, uSeed);
    float c1 = sk_noise3(vec3(cp, uFlow * 2.0 + x.y * 0.8));
    float c2 = sk_noise3(vec3(cp * 2.1 + 7.0, -uFlow * 2.5 + x.y * 0.6));
    float shaft = pow(1.0 - abs(c1 * 0.5 + c2 * 0.5 - 0.5) * 2.0, 9.0);
    shaft *= smoothstep(-0.3, 1.0, x.y) * (0.3 + 0.7 * depthY);
    vec3 smp = cBlue * 0.9 * shaft + cMint * 0.35 * shaft * shaft * depthY;
    // venas bioluminiscentes (crestas finas de ruido 3D)
    float vn = sk_noise3(x * SK_FREQ_F + vec3(0.0, -uFlow * 1.2, uSeed));
    float vein = pow(1.0 - abs(vn * 2.0 - 1.0), 40.0);
    float veinMask = smoothstep(0.55, 0.78, sk_noise3(x * 1.3 + vec3(uSeed + 3.0, uFlow, 0.0)));
    smp += mix(cCyan, cMint, 0.35) * vein * veinMask * (1.3 + 0.7 * pulse) * (1.0 + uImpact * 2.0);
    // turbidez de profundidad (azul que se hunde en negro)
    smp += cBlue * 0.03 * depthY * depthY;
    // nieve marina: motas por celdas que caen
    vec3 sc = x * 17.0 + vec3(0.0, uFlow * 14.0, uSeed);
    vec3 cell = floor(sc);
    float hs = sk_hash(cell);
    vec3 fq = fract(sc) - 0.5 - (sk_hash3(cell) - 0.5) * 0.5;
    float snow = step(0.93, hs) * smoothstep(0.17, 0.0, length(fq)) * (0.6 + 0.4 * sin(uTime * 3.0 + hs * 60.0));
    smp += mix(vec3(0.7, 0.95, 1.0), cMint, 0.4) * snow * 1.4;
    acc += smp * edgeFade * stepL * 2.6;
  }

  // ---- medusas (distancia del rayo a la campana y a los tentáculos)
  float jelly = 0.0, tent = 0.0, ring = 0.0;
  for (int j = 0; j < 4; j++) {
    if (j >= SK_JELLY) break;
    float fj = float(j);
    vec3 h = sk_hash3(vec3(fj, uSeed, 1.7));
    float ph = fract(h.x + uFlow * (0.5 + 0.5 * h.y));
    float ang = h.y * 6.2832;
    float rad = 0.15 + 0.4 * h.z;
    vec3 c = vec3(cos(ang) * rad, mix(-0.55, 0.55, ph), sin(ang) * rad);
    c.xz += 0.05 * vec2(sin(uTime * 0.7 + fj * 2.0), cos(uTime * 0.6 + fj));
    float beat = 0.5 + 0.5 * sin(uTime * 2.2 + fj * 1.7);
    float fadeIO = smoothstep(0.0, 0.15, ph) * (1.0 - smoothstep(0.85, 1.0, ph));
    float sz = 0.11 + 0.04 * h.z + 0.015 * beat;
    float tb = clamp(dot(c - p, dv), 0.0, chord);
    vec3 qb = p + dv * tb - c;
    float rb = length(vec3(qb.x, qb.y * (qb.y > 0.0 ? 1.0 : 2.6), qb.z));
    float shell = exp(-pow((rb - sz) / (sz * 0.16), 2.0)) * smoothstep(-0.25 * sz, 0.2 * sz, qb.y);
    jelly += (shell * 1.5 + exp(-pow(rb / (sz * 0.8), 2.0)) * 0.35 * step(qb.y, 0.0 + sz)) * fadeIO * (0.8 + 0.4 * beat);
    ring += exp(-pow((length(qb.xz) - sz * 0.95) / (sz * 0.12), 2.0)) * exp(-pow((qb.y + 0.2 * sz) / (sz * 0.14), 2.0)) * fadeIO;
    float dt1 = ab_segd(c - vec3(0.0, 0.02, 0.0), c - vec3(0.0, 0.38 + 0.06 * beat, 0.0), p, dv, chord);
    tent += exp(-pow(dt1 / 0.014, 2.0)) * 0.7 * fadeIO;
    tent += exp(-pow(dt1 / 0.045, 2.0)) * 0.12 * fadeIO;
    vec3 sideOff = vec3(0.025, 0.0, 0.015) * sin(fj + uTime);
    float dt2 = ab_segd(c - vec3(0.0, 0.02, 0.0) + sideOff, c - vec3(0.0, 0.25, 0.0) - sideOff * 2.0, p, dv, chord);
    tent += exp(-pow(dt2 / 0.01, 2.0)) * 0.4 * fadeIO;
  }
  vec3 jc = mix(cCyan, cMint, 0.4);
  acc += (jc * jelly * 2.4 + vec3(0.8, 1.0, 1.0) * ring * 1.2 + jc * tent * 1.4) * (0.8 + 0.4 * (0.5 + 0.5 * sin(uTime * 2.2)));

  acc *= smoothstep(0.0, 0.15, chord);
  sk_emis += acc * (1.0 + uImpact * 0.8);

  // cuerpo: azul marino pulido, borde claro y reflejo nacarado arriba
  diffuse.rgb *= 1.0 - 0.4 * rim;
  sk_emis += cBlue * 0.04 * (0.4 + 0.6 * (p.y * 0.5 + 0.5));
  sk_emis += mix(cCyan, vec3(0.7, 0.95, 1.0), 0.4) * pow(rim, 4.0) * 0.3;
}
`;

export default {
  glsl,
  uniforms: { uFlow: { value: 0 } },
  update(u, t, dt, ctx) {
    u.uFlow.value += Math.min(dt, 0.1) * 0.06 * (1 + (ctx?.speed ?? 0) * 4);
  },
  quality: {
    low: { samp: 4, freq: 3.2, jelly: 2 },
    medium: { samp: 5, freq: 3.2, jelly: 3 },
    high: { samp: 7, freq: 3.4, jelly: 4 },
  },
};
