// Oro puro — oro macizo martillado, sin ninguna figura: todo es orgánico.
//   · MARTILLADO: golpes de martillo redondeados que se funden unos con otros (mezcla suave de puntos de rasgo sobre un
//     espacio deformado: ni celdas ni aristas rectas), con fondo ámbar en cada golpe y una segunda mano fina.
//   · Vetas suaves de oro viejo y oro pálido, grano satinado, destellos en los golpes que miran a cámara y barrido cálido.
// Baja no compila shader: usa la textura horneada.

const glsl = /* glsl */ `
const float GD_FR = 0.14;       // roughness base de finish (los dRough son relativos)

// xyz = vector medio (suave) hacia los golpes cercanos, w = tono medio. Sin aristas: pesos exponenciales.
vec4 gd_ham(vec3 q) {
  vec3 ip = floor(q);
  vec3 fp = fract(q);
  vec3 r0 = vec3(0.0);
  float sw = 0.0, tone = 0.0;
  for (int k = -1; k <= 1; k++)
    for (int j = -1; j <= 1; j++)
      for (int i = -1; i <= 1; i++) {
        vec3 g = vec3(float(i), float(j), float(k));
        vec3 o = sk_hash3(ip + g);
        vec3 r = g + o - fp;
        float w = exp(-15.0 * dot(r, r));
        r0 += r * w;
        tone += fract(o.x * 7.31) * w;
        sw += w;
      }
  return vec4(r0 / sw, tone / sw);
}

void skinPattern(vec3 p, inout vec4 diffuse) {
  p = normalize(p);
  vec3 vv = normalize(vViewPosition);
  vec3 vObj = vec3(dot(vv, vObjX), dot(vv, vObjY), dot(vv, vObjZ));

  // ---- martillado (espacio deformado: golpes irregulares y orgánicos)
  vec3 wq = vec3(sk_noise3(p * 5.0), sk_noise3(p * 5.0 + 8.0), sk_noise3(p * 5.0 + 15.0)) - 0.5;
  vec4 h = gd_ham(p * 4.3 + wq * 0.45 + uSeed);
  vec3 rt = h.xyz - p * dot(h.xyz, p);
  float dd = length(rt);
  float tone = h.w;
  vec3 hn = -rt * 1.15;                          // cuenco: la normal mira hacia el centro del golpe
  float cavity = 1.0 - smoothstep(0.0, 0.34, dd);
  float ridge = smoothstep(0.2, 0.42, dd);      // lomo redondeado entre golpes

#if SK_FINE > 0
  // segunda mano de golpes, pequeños y someros, dentro de los grandes
  vec4 h2 = gd_ham(p * 10.5 + wq * 0.6 + 11.0);
  vec3 rt2 = h2.xyz - p * dot(h2.xyz, p);
  hn += -rt2 * 0.24;
#endif
  float grain = 0.0;
#if SK_FINE > 0
  vec3 gp = p * 46.0;
  vec3 gg = vec3(sk_noise3(gp), sk_noise3(gp + 11.0), sk_noise3(gp + 23.0)) - 0.5;
  hn += (gg - p * dot(gg, p)) * 0.13;
  grain = gg.x;
#endif

  vec3 deep = vec3(0.90, 0.48, 0.07);
  vec3 g24 = vec3(1.0, 0.71, 0.18);
  vec3 pale = vec3(1.0, 0.80, 0.32);
  vec3 col = mix(deep, g24, smoothstep(0.25, 0.75, tone) * 0.75 + ridge * 0.45);
  col = mix(col, pale, ridge * 0.35);
  col *= 1.0 - cavity * 0.1 + grain * 0.06;
  // vetas suaves de calor en el metal: oro viejo y oro pálido que se mezclan sin contorno
  float m = sk_noise3(p * 2.2 + wq * 1.6 + uSeed * 0.13 + 9.0);
  col = mix(col, vec3(0.93, 0.50, 0.09), smoothstep(0.52, 0.82, m) * 0.65);
  col = mix(col, vec3(1.0, 0.83, 0.40), smoothstep(0.46, 0.18, m) * 0.6);
  float rou = 0.2 + 0.07 * cavity - 0.09 * ridge;
  vec3 nrm = hn;

  // horneado de Baja (sin rotación de objeto): sin relieve por píxel, se pinta la luz de cada golpe en el color
  float baked = step(0.99999, vObjX.x) * step(0.99999, vObjY.y);
  float fake = dot(nrm, vec3(0.38, 0.84, 0.39));
  col *= mix(1.0, clamp(0.85 + fake * 1.1 - cavity * 0.1, 0.4, 1.35), baked);
  col *= mix(vec3(1.0), vec3(1.0, 0.82, 0.5), baked);   // sin metal en Baja: oro más saturado
  col += vec3(0.5, 0.36, 0.1) * pow(clamp(fake * 2.0, 0.0, 1.0), 3.0) * baked;

  diffuse.rgb = col;
  sk_nPert += nrm;
  sk_dRough += rou - GD_FR;

  // ---- luz
  vec3 nD = normalize(p + nrm);
  float tw = 0.5 + 0.5 * sin(uTime * (1.0 + 2.0 * tone) + tone * 60.0);
  float dg = pow(max(dot(nD, vObj), 0.0), 60.0) * (0.35 + 0.65 * tw);
  vec3 emis = vec3(1.0, 0.82, 0.45) * dg * 0.9;
  emis += vec3(1.0, 0.42, 0.1) * cavity * 0.05;
  vec3 sw = normalize(vec3(0.62, 0.48, 0.62));
  float sweepPos = fract(uTime * (0.08 + 0.2 * uSpeed)) * 2.8 - 1.4;
  float sb = exp(-pow((dot(p, sw) - sweepPos) * 4.5, 2.0));
  emis += col * sb * 0.3;
  emis += col * 0.045;
  emis += uPalGlow * uImpact * (0.2 + 0.6 * dg);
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
