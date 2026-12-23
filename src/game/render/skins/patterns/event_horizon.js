// Horizonte de Sucesos — un agujero negro dentro de la bola, con su disco de acreción en 3D.
// La textura cuenta lo mismo que los efectos (skinFx: disco naranja→rosa→violeta, materia que cae hacia dentro):
//   · SOMBRA: el horizonte, una esfera negra absoluta en el centro.
//   · DISCO DE ACRECIÓN: un plano inclinado en espacio de OBJETO (gira con la bola) con brazos en ESPIRAL que caen hacia
//     el centro: blanco caliente → naranja (accent) → rosa (secondary) → violeta (glow). Efecto Doppler en un lado.
//   · LENTE GRAVITACIONAL: el rayo de vista se curva al pasar junto al agujero, así la parte trasera del disco aparece
//     doblada por encima y por debajo de la sombra, y las estrellas del fondo se deforman.
//   · ANILLO DE FOTONES: aro fino justo alrededor de la sombra.
// uState (racha 0..5) acelera y aviva el disco; uImpact lanza una llamarada. Baja no ejecuta shader (textura horneada).
export default {
  glsl: /* glsl */ `
#define EH_RS 0.33
#define EH_IN 0.43
#define EH_OUT 0.99

// color (rgb) y opacidad (a) del disco en el punto q del plano
vec4 eh_disk(vec3 q, vec3 e1, vec3 e2) {
  float r = length(q);
  if (r < EH_IN - 0.03 || r > EH_OUT) return vec4(0.0);
  float a = atan(dot(q, e2), dot(q, e1));
  float lr = log(r);
  float sa = a + lr * 4.5 - uTime * (1.1 + 0.12 * uState);   // espiral que avanza hacia dentro
  float n = sk_fbm3(vec3(cos(sa) * 2.6, sin(sa) * 2.6, r * 9.0) + uSeed, SK_NOISE);
  float arms = 0.5 + 0.5 * sin(a * 3.0 + lr * 13.0 - uTime * 3.2);
  float fil = 0.5 + 0.5 * sin(r * 62.0 + n * 9.0);
  float t = clamp((r - EH_IN) / (EH_OUT - EH_IN), 0.0, 1.0);
  vec3 col = mix(vec3(1.0, 0.93, 0.8), uPalAccent, smoothstep(0.02, 0.22, t));
  col = mix(col, uPalSecondary, smoothstep(0.28, 0.6, t));
  col = mix(col, uPalGlow, smoothstep(0.62, 0.95, t));
  float dens = smoothstep(EH_IN - 0.03, EH_IN + 0.02, r) * (1.0 - smoothstep(EH_OUT - 0.22, EH_OUT, r));
  float body = (0.07 + 0.93 * arms * arms) * (0.45 + 1.1 * n) * (0.75 + 0.25 * fil);
  float dop = 0.75 + 0.45 * cos(a + 0.6);
  float inten = body * dop * (1.5 - 0.7 * t) + (1.0 - smoothstep(0.0, 0.16, t)) * 0.55 * dop;
  return vec4(col * inten * 1.2, dens * clamp(0.3 + body * 1.1, 0.0, 0.97));
}

void skinPattern(vec3 p, inout vec4 diffuse) {
  p = normalize(p);
  vec3 vv = normalize(vViewPosition);
  vec3 vObj = normalize(vec3(dot(vv, vObjX), dot(vv, vObjY), dot(vv, vObjZ)));
  float ndv = clamp(dot(p, vObj), 0.0, 1.0);
  float px = clamp(length(fwidth(p)), 0.001, 0.03);

  vec3 n = normalize(vec3(0.42, 0.86, 0.3));
  vec3 e1 = normalize(cross(n, vec3(0.0, 0.0, 1.0)));
  vec3 e2 = cross(n, e1);

  vec3 d = -vObj;
  float tc = -dot(p, d);
  vec3 pc = p + d * tc;                // punto de máximo acercamiento
  float b = length(pc);                // parámetro de impacto

  // tramo de entrada (delante del agujero)
  vec4 front = vec4(0.0);
  float dn = dot(d, n);
  float t1 = abs(dn) > 1e-3 ? -dot(p, n) / dn : -1.0;
  if (t1 > 0.0 && t1 < tc) front = eh_disk(p + d * t1, e1, e2);

  // tramo de salida, curvado hacia el agujero
  float bend = min(2.3, 0.15 / max(b * b, 0.02));
  vec3 toC = -pc / max(b, 1e-3);
  vec3 d2 = normalize(d * cos(bend) + toC * sin(bend));
  float shadow = 1.0 - smoothstep(EH_RS - px, EH_RS + px, b);
  vec4 back = vec4(0.0);
  float dn2 = dot(d2, n);
  float t2 = abs(dn2) > 1e-3 ? -dot(pc, n) / dn2 : -1.0;
  if (t2 > 0.0) back = eh_disk(pc + d2 * t2, e1, e2);

  // estrellas del fondo, deformadas por la lente
  vec3 cp = d2 * 17.0;
  vec3 ci = floor(cp);
  float hh = sk_hash(ci + floor(uSeed));
  vec3 off = (sk_hash3(ci + 1.9) - 0.5) * 0.6;
  float star = (1.0 - smoothstep(0.04, 0.14, length(fract(cp) - 0.5 - off))) * step(0.86, hh);
  // nebulosa violeta muy tenue: separa la bola del negro
  float neb = sk_fbm3(d2 * 2.2 + uSeed, SK_NOISE);
  vec3 sky = vec3(0.75, 0.8, 1.0) * star * 0.8 + uPalGlow * smoothstep(0.42, 0.75, neb) * 0.07;

  vec3 col = sky;
  col = mix(col, back.rgb, back.a);
  col *= 1.0 - shadow;
  // anillo de fotones
  float ring = exp(-pow((b - EH_RS - 0.028) / max(0.016, px), 2.0));
  float glow = exp(-pow((b - EH_RS - 0.05) / 0.07, 2.0)) * (1.0 - shadow);
  col += vec3(1.0, 0.86, 0.66) * ring * 1.5 + uPalAccent * glow * 0.28;
  col = mix(col, front.rgb, front.a);
  col *= 1.0 + uImpact * 1.3;

  diffuse.rgb = vec3(0.0);
  sk_dMetal = -1.0;
  sk_dRough = 0.0;
  float rim = 1.0 - ndv;
  sk_emis += col + mix(uPalGlow, uPalSecondary, clamp(uState / 5.0, 0.0, 1.0)) * pow(rim, 4.0) * 0.32;
}
`,
  uniforms: {},
  update() {},
  quality: {
    low: { noise: 1 },
    medium: { noise: 2 },
    high: { noise: 3 },
  },
};
