// Marea Abisal — la fosa oceánica y sus medusas bioluminiscentes, pintadas EN la superficie (espacio de objeto).
// Cuatro medusas en los vértices de un tetraedro (siempre se ve alguna entera o dos), cada una dibujada en su plano
// local: campana con canales y borde encendido, brazos orales y tentáculos que ondulan. Nada depende de la cámara ni
// de la velocidad de la bola y nada reaparece de golpe: el movimiento es puramente periódico (pulso y oleaje).
// uTime se envuelve en 20π (todas las frecuencias son múltiplos de 0,1) para no perder precisión en partidas largas.
// uImpact: la bioluminiscencia estalla. Baja usa textura horneada.
const glsl = /* glsl */ `
// aa = tamaño de píxel sobre la esfera
float ab_fill(float sd, float aa) { return 1.0 - smoothstep(-aa, aa, sd); }
float ab_glow(float d, float w) { float x = d / w; return exp(-x * x); }

void ab_jelly(vec3 p, vec3 c, float sz, float ph, float tilt, vec3 tint, float t, float aa, inout vec3 col, inout vec3 emi) {
  float cd = dot(p, c);
  if (cd < 0.3) return;                              // fuera de su huella
  vec3 r0 = normalize(cross(vec3(0.0, 1.0, 0.0), c));
  vec3 u0 = cross(c, r0);
  vec3 tg = p - c * cd;
  tg *= acos(clamp(cd, -1.0, 1.0)) / max(length(tg), 1e-5);
  vec2 q = vec2(dot(tg, r0), dot(tg, u0)) / sz;
  float ca = cos(tilt), sa = sin(tilt);
  q = mat2(ca, -sa, sa, ca) * q;
  float px = aa / sz;
  float beat = sin(t * 2.0 + ph);
  q.y += 0.025 * beat;                               // empuje
  float W = 0.40 * (1.0 + 0.07 * beat);
  float H = 0.36 * (1.0 - 0.09 * beat);
  vec2 b = q - vec2(0.0, 0.12);

  // halo suave alrededor
  emi += tint * 0.10 * ab_glow(length((q - vec2(0.0, 0.16)) * vec2(1.0, 1.1)), 0.46) * smoothstep(1.2, 0.8, length(q));

  // tentáculos (detrás de la campana)
  float yt = -b.y;                                   // 0 en el borde, crece hacia abajo
  if (yt > -0.02 && yt < 0.80) {
    float k = clamp(yt / 0.76, 0.0, 1.0);
    for (int i = 0; i < 5; i++) {
      float fi = float(i) - 2.0;
      float x0 = fi * W * 0.40 * (1.0 + 0.35 * k);
      float wav = sin(yt * 13.0 - t * 2.0 + fi * 1.7 + ph) * 0.045 * smoothstep(0.0, 0.35, yt);
      float len = 0.76 - 0.09 * abs(fi) - 0.05 * mod(fi + 2.0, 2.0);
      float dx = abs(b.x - x0 - wav);
      float w = 0.016 * (1.0 - 0.55 * k);
      float ends = smoothstep(len, len - 0.2, yt);
      float ln = ab_fill(dx - w, px) * ends;
      col = mix(col, tint * 0.5, ln * 0.8);
      emi += tint * (ln * (0.75 - 0.35 * k) + ab_glow(dx, 0.04) * 0.10 * ends);
    }
    // dos brazos orales rizados
    for (int i = 0; i < 2; i++) {
      float s = i == 0 ? -1.0 : 1.0;
      float ax = s * 0.065 + sin(yt * 10.0 - t * 2.0 + ph + s) * 0.04 * smoothstep(0.0, 0.2, yt);
      float w = (0.042 + 0.016 * sin(yt * 42.0 - t * 3.0 + s * 2.0)) * smoothstep(0.52, 0.12, yt);
      float arm = ab_fill(abs(b.x - ax) - w, px) * step(0.004, w);
      vec3 ac = mix(uPalSecondary, tint, 0.3);
      col = mix(col, ac * 0.6, arm);
      emi += mix(ac, vec3(0.6, 0.5, 1.0), 0.4) * arm * 0.55;
    }
  }

  // campana: media elipse con borde inferior festoneado
  float e = (length(b / vec2(W, H)) - 1.0) * min(W, H);
  float scal = 0.028 * abs(sin(b.x / W * 12.566));
  float bell = max(e, -(b.y + 0.035 - scal));
  float inB = ab_fill(bell, px);
  if (inB > 0.0) {
    float nr = clamp(length(b / vec2(W, H)), 0.0, 1.0);
    vec3 body = mix(tint * 0.10, tint * 0.55, nr * nr * nr);
    float ang = atan(b.x, b.y + 0.06);
    float canal = ab_glow(abs(fract(ang * 2.9 + 0.5) - 0.5), 0.07) * smoothstep(0.25, 0.6, nr) * (1.0 - smoothstep(0.85, 1.0, nr));
    body += tint * canal * 0.4;
    // gónadas: cuatro lóbulos cálidos
    vec2 g = vec2(abs(b.x), b.y - H * 0.34);
    float gon = min(length((g - vec2(0.062, 0.035)) * vec2(1.0, 1.35)), length((g - vec2(0.135, -0.035)) * vec2(1.1, 1.3)));
    float gm = ab_fill(gon - 0.05, px);
    body = mix(body, mix(uPalSecondary, vec3(1.0, 0.45, 0.85), 0.55) * 0.85, gm);
    col = mix(col, body * 0.6, inB * 0.94);
    emi = mix(emi, body * (0.95 + 0.2 * beat), inB * 0.94);
    emi += vec3(0.75, 0.95, 1.0) * ab_glow(length((b - vec2(-W * 0.42, H * 0.62)) * vec2(1.0, 2.2)), 0.07) * inB * 0.55;
  }
  // contorno brillante de la cúpula y del borde
  float rimL = ab_fill(abs(e) - 0.013, px) * step(-0.035 + scal, b.y);
  float lip = ab_fill(abs(b.y + 0.035 - scal) - 0.012, px) * step(e, 0.0);
  vec3 lc = mix(tint, vec3(0.9, 1.0, 1.0), 0.45);
  float l = max(rimL, lip);
  col = mix(col, lc * 0.6, l);
  emi = mix(emi, lc * 1.25, l);
}

void skinPattern(vec3 p, inout vec4 diffuse) {
  p = normalize(p);
  float t = mod(uTime, 62.8318531);
  float aa = clamp(length(fwidth(p)) * 0.8, 0.002, 0.03);
  float up = p.y * 0.5 + 0.5;

  // fondo: azul profundo arriba, casi negro abajo, con corrientes muy suaves
  vec3 deep = uPalBase * 0.20;
  vec3 high = mix(uPalBase, uPalSecondary, 0.45) * 0.55;
  vec3 col = mix(deep, high, smoothstep(0.05, 1.0, up));
  vec3 emi = col * 0.16;
  float n = sk_noise3(p * 2.2 + vec3(uSeed, t * 0.0 , 0.0) + 0.25 * vec3(sin(t * 0.3), 0.0, cos(t * 0.3)));
  col *= 0.8 + 0.4 * n;
  // red de cáusticas en la mitad superior
  float c1 = sk_noise3(p * 4.6 + vec3(0.35 * sin(t * 0.5), 0.35 * cos(t * 0.4), 7.0));
  float caus = pow(clamp(1.0 - abs(c1 * 2.0 - 1.0), 0.0, 1.0), 9.0) * smoothstep(0.45, 1.0, up);
  emi += mix(uPalSecondary, uPalAccent, 0.4) * caus * 0.20;

  // plancton: puntos fijos que titilan
  vec3 sc = p * 13.0 + uSeed;
  vec3 cell = floor(sc);
  float hs = sk_hash(cell);
  vec3 fq = fract(sc) - 0.5 - (sk_hash3(cell) - 0.5) * 0.4;
  float dot_ = step(0.86, hs) * (1.0 - smoothstep(0.05, 0.14, length(fq)));
  emi += mix(uPalAccent, vec3(0.85, 1.0, 1.0), 0.4) * dot_ * (0.55 + 0.45 * sin(t * 2.0 + hs * 60.0)) * 0.9;

  // medusas (tetraedro): dos cian, una violeta, una menta
  vec3 cy = uPalAccent;
  vec3 vi = mix(uPalSecondary, vec3(0.75, 0.3, 1.0), 0.55);
  ab_jelly(p, vec3( 0.5774,  0.5774,  0.5774), 1.18, 0.0, -0.22, cy, t, aa, col, emi);
  ab_jelly(p, vec3(-0.5774, -0.5774,  0.5774), 1.08, 2.1,  0.25, vi, t, aa, col, emi);
  ab_jelly(p, vec3(-0.5774,  0.5774, -0.5774), 1.02, 4.0,  0.30, uPalGlow * 0.85, t, aa, col, emi);
  ab_jelly(p, vec3( 0.5774, -0.5774, -0.5774), 1.12, 1.1, -0.30, cy, t, aa, col, emi);
  // crías entre las grandes
  ab_jelly(p, vec3( 0.9806, -0.0981,  0.1700), 0.52, 3.2,  0.45, vi, t, aa, col, emi);
  ab_jelly(p, vec3(-0.9806,  0.0981, -0.1700), 0.52, 5.1, -0.40, cy, t, aa, col, emi);
  ab_jelly(p, vec3( 0.1400, -0.1400,  0.9802), 0.46, 0.7,  0.35, uPalGlow * 0.85, t, aa, col, emi);
  diffuse.rgb = col;
  sk_emis += emi * 0.95 * (1.0 + uImpact * 1.2);
}
`;

export default {
  glsl,
  uniforms: {},
  update() {},
  quality: { low: {}, medium: {}, high: {} },
};
