// Aurora Boreal — cielo polar nocturno encerrado en la bola (volumétrico, 360°).
// Cada píxel integra, en SK_STEPS muestras a lo largo del rayo de vista dentro de la esfera (espacio de objeto), cortinas
// de aurora: láminas verticales que ondulan despacio, con rayos verticales finos, borde inferior brillante esmeralda que
// asciende a violeta/magenta. Al fondo, estrellas (en la dirección de salida del rayo, con paralaje), bruma helada y
// cristales de nieve que destellan en la superficie. El cristal queda oscuro y pulido; todo el color va en emisión.
export default {
  glsl: /* glsl */ `
float ab_curtain(vec3 x, float t, float k) {
  // fase de la lámina: deriva lenta + ondulación
  float w = sk_noise3(vec3(x.z * 1.7 + k * 5.0, x.y * 0.8, t * 0.12 + k)) - 0.5;
  float ph = x.x * (1.5 + 0.5 * k) + w * 1.6 + x.z * 0.55 * (1.0 - k) + sin(x.y * 1.3 + t * 0.2 + k * 3.0) * 0.15 + k * 1.7;
  float sheet = 1.0 - abs(fract(ph) - 0.5) * 2.0;
  sheet = pow(smoothstep(0.62, 1.0, sheet), 1.4);
  // rayos verticales
  float rays = 0.55 + 0.45 * sk_noise3(vec3(x.x * 9.0 + k * 7.0, t * 0.15, x.z * 9.0));
  // perfil vertical: borde inferior vivo, desvanecimiento hacia arriba
  float yy = x.y + 0.35 + 0.18 * w;
  float prof = smoothstep(-0.05, 0.12, yy) * exp(-max(yy, 0.0) * 1.9) * smoothstep(-0.95, 0.0, x.y + 0.9) * 2.4;
  float edge = exp(-pow((yy - 0.04) / 0.08, 2.0));
  return sheet * rays * (prof + edge * 0.9);
}

void skinPattern(vec3 p, inout vec4 diffuse) {
  p = normalize(p);
  vec3 vv = normalize(vViewPosition);
  vec3 vObj = normalize(vec3(dot(vv, vObjX), dot(vv, vObjY), dot(vv, vObjZ)));
  float ndv = dot(p, vObj);
  float rim = 1.0 - clamp(ndv, 0.0, 1.0);
  float chord = 2.0 * max(ndv, 0.0);
  vec3 dv = -vObj;
  float t = uTime * (0.8 + 0.8 * clamp(uSpeed, 0.0, 1.0)) + uSeed;
  vec3 em = vec3(0.0);

  vec3 green = uPalAccent;
  vec3 violet = uPalSecondary;
  vec3 ice = uPalGlow;

  // ---- cortinas de aurora (integración volumétrica)
  vec3 aur = vec3(0.0);
  float dens = 0.0;
  for (int i = 0; i < 12; i++) {
    if (i >= SK_STEPS) break;
    float s = (float(i) + 0.5) / float(SK_STEPS);
    vec3 x = p + dv * chord * s;
    float edgeFade = 1.0 - smoothstep(0.7, 1.0, length(x));
    float c = ab_curtain(x, t, 0.0);
    if (SK_LAYERS > 1) c += ab_curtain(x * 1.15 + vec3(0.3, 0.1, -0.2), t * 1.2, 1.0) * 0.7;
    c *= edgeFade;
    float h = clamp(x.y * 0.9 + 0.55, 0.0, 1.0);
    vec3 col = mix(green * 1.2, mix(violet * 1.1, vec3(1.0, 0.35, 0.8), 0.25), smoothstep(0.35, 0.95, h));
    col = mix(col, ice, smoothstep(0.0, 0.2, 0.2 - abs(x.y + 0.3)) * 0.35);
    aur += col * c;
    dens += c;
  }
  aur *= chord / float(SK_STEPS) * 1.5;
  dens *= chord / float(SK_STEPS);
  em += aur * 1.1;

  // ---- bruma helada difusa
  vec3 xm = p + dv * chord * 0.5;
  float haze = sk_fbm3(xm * 1.8 + vec3(0.0, t * 0.04, 0.0), SK_NOISE);
  em += mix(uPalBase * 4.0, ice * 0.5, 0.4) * haze * chord * 0.22;

  // ---- estrellas al fondo (dirección de salida) con paralaje
  vec3 pe = normalize(p + dv * chord);
  vec3 sp = pe * 17.0;
  vec3 si = floor(sp);
  float h1 = sk_hash(si);
  vec3 off = (sk_hash3(si + 3.0) - 0.5) * 0.6;
  float sd = length(fract(sp) - 0.5 - off);
  float star = smoothstep(0.17, 0.0, sd) * step(0.82, h1);
  float tw = 0.6 + 0.4 * sin(uTime * (1.5 + 4.0 * h1) + h1 * 60.0);
  em += mix(vec3(0.8, 0.9, 1.0), ice, 0.4) * star * tw * 2.4 * (1.0 - smoothstep(0.6, 1.4, dens)) * smoothstep(0.05, 0.4, chord);
  // estrellas cercanas (a mitad de recorrido) más tenues
  vec3 sp2 = xm * 11.0;
  vec3 si2 = floor(sp2);
  float h2 = sk_hash(si2 + 9.0);
  float st2 = smoothstep(0.14, 0.0, length(fract(sp2) - 0.5)) * step(0.9, h2);
  em += vec3(0.9, 1.0, 1.0) * st2 * 1.2 * smoothstep(0.1, 0.5, chord);

  // ---- superficie: cristales de nieve que destellan
  vec3 cp = p * 46.0;
  vec3 ci = floor(cp);
  float hs = sk_hash(ci + 4.0);
  vec3 so = (sk_hash3(ci + 8.0) - 0.5) * 0.6;
  float spot = smoothstep(0.17, 0.0, length(fract(cp) - 0.5 - so));
  float glint = pow(max(0.0, sin(uTime * (1.2 + 3.0 * hs) + hs * 50.0 + dot(p, vObj) * 9.0)), 14.0);
  em += vec3(0.85, 1.0, 1.0) * step(0.9, hs) * spot * glint * 3.0;

  // ---- albedo oscuro, gradiente polar y borde helado
  diffuse.rgb = uPalBase * (0.5 + 0.5 * smoothstep(-1.0, 1.0, p.y)) * 0.5;
  sk_dRough = 0.0;
  sk_dMetal = 0.0;
  em *= (1.0 + uImpact * 0.7) * step(0.0, ndv);
  sk_emis += em;
  sk_emis += mix(green, ice, 0.5) * pow(rim, 3.5) * 0.25;
}
`,
  uniforms: {},
  update() {},
  quality: {
    low: { steps: 6, layers: 1, noise: 1 },
    medium: { steps: 8, layers: 2, noise: 2 },
    high: { steps: 12, layers: 2, noise: 3 },
  },
};
