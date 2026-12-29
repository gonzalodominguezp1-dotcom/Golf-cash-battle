// Diamante — una piedra esférica tallada por completo: doce rosetas de talla brillante (simetría de dodecaedro) fijas al
// objeto, así que ruedan con la bola y se leen como diamante desde cualquier ángulo.
//   · Cada roseta: mesa en diez facetas, estrellas, cometas y filetín. ~350 facetas PLANAS: la normal de cada una se fija
//     (sk_nPert), de modo que refleja el entorno de forma distinta a sus vecinas.
//   · Luz abundante: paneles claros reflejados en espacio de objeto, casi sin negro; fuego espectral sutil.
//   · Aristas finas de luz y destellos en estrella en las puntas de las rosetas.
// Baja no compila shader: usa la textura horneada.

const glsl = /* glsl */ `
// entorno de joyería (espacio de objeto): grandes paneles de luz sobre gris azulado
float dm_env(vec3 d) {
  float a = sin(d.x * 4.3 + d.y * 2.1 + 0.7) * sin(d.y * 3.9 - d.z * 2.7 + 1.9) + 0.6 * sin(d.z * 5.1 + d.x * 2.3 + 4.0);
  return smoothstep(-0.55, 0.65, a);
}
float dm_seg(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
}
float dm_side(vec2 p, vec2 a, vec2 b) { return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x); }
vec3 dm_axis(int i) {
  const float A = 0.5257311, B = 0.8506508;
  if (i == 0) return vec3(0.0, A, B);
  if (i == 1) return vec3(0.0, A, -B);
  if (i == 2) return vec3(A, B, 0.0);
  if (i == 3) return vec3(A, -B, 0.0);
  if (i == 4) return vec3(B, 0.0, A);
  return vec3(-B, 0.0, A);
}

void skinPattern(vec3 p, inout vec4 diffuse) {
  p = normalize(p);
  vec3 vv = normalize(vViewPosition);
  vec3 vObj = normalize(vec3(dot(vv, vObjX), dot(vv, vObjY), dot(vv, vObjZ)));

  // ---- roseta (cara del dodecaedro) más cercana
  int best = 0;
  float bd = -1.0, sg = 1.0;
  for (int i = 0; i < 6; i++) {
    float d = dot(p, dm_axis(i));
    if (abs(d) > bd) { bd = abs(d); best = i; sg = d < 0.0 ? -1.0 : 1.0; }
  }
  vec3 c = dm_axis(best) * sg;
  vec3 nb = dm_axis(best == 0 ? 2 : 0);           // una cara vecina, para orientar la roseta
  nb *= sign(dot(nb, c));
  vec3 e1 = normalize(nb - c * dot(nb, c));       // hacia el centro de una arista
  vec3 e2 = cross(c, e1);
  vec2 g = vec2(dot(p, e1), dot(p, e2)) / bd;     // gnomónica: pentágono de inradio 0.618

  const float S5 = 1.2566371, H = 0.6283185;      // 72°, 36°
  float ang = atan(g.y, g.x) + H + 6.2831853;     // 0 = vértice
  float k = floor(mod(ang / S5, 5.0));
  float a = mod(ang, S5);
  float mir = step(H, a);
  float m = mir > 0.5 ? S5 - a : a;               // 0 (vértice) .. 36° (centro de arista)
  float r = length(g);
  vec2 w = r * vec2(cos(m), sin(m));

  vec2 U = vec2(cos(H), sin(H));
  vec2 C = vec2(0.0);
  vec2 T = vec2(0.40, 0.0);                       // vértice de la mesa
  vec2 M = 0.40 * cos(H) * U;                     // lado de la mesa
  vec2 S = 0.535 * U;                             // punta de estrella
  vec2 G0 = vec2(0.764, 0.0);                     // vértice del pentágono
  vec2 G1 = 0.618 * U;                            // centro de arista

  vec2 va, vb, vc;
  float type;
  if (dm_side(w, T, M) >= 0.0) { type = 0.0; va = C; vb = T; vc = M; }
  else if (dm_side(w, T, S) >= 0.0) { type = 1.0; va = T; vb = M; vc = S; }
  else if (dm_side(w, S, G0) >= 0.0) { type = 2.0; va = T; vb = S; vc = G0; }
  else { type = 3.0; va = S; vb = G0; vc = G1; }
  float line = min(min(dm_seg(w, va, vb), dm_seg(w, vb, vc)), dm_seg(w, vc, va));
  if (type < 0.5) line = min(dm_seg(w, T, M), dm_seg(w, C, T));
  if (type > 2.5) line = min(dm_seg(w, S, G0), min(dm_seg(w, S, G1), dm_seg(w, G0, G1)));

  // ---- normal plana de la faceta
  vec2 ce = (va + vb + vc) / 3.0;
  float cang = atan(ce.y, ce.x);
  float fa = k * S5 + (mir > 0.5 ? S5 - cang : cang) - H;  // azimut del centro de la faceta
  float fr = length(ce);
  vec3 radial = cos(fa) * e1 + sin(fa) * e2;
  vec3 fc = normalize(c + radial * fr);
  float h = sk_hash(vec3(float(best) * 7.0 + sg * 3.0 + 11.0, k * 5.0 + mir * 2.0, type * 13.0 + 1.0));
  float tilt = type < 0.5 ? -0.22 : (type < 1.5 ? 0.16 : (type < 2.5 ? 0.34 : 0.1));
  vec3 side = cross(fc, radial);
  vec3 nf = normalize(fc + radial * tilt + side * (h - 0.5) * 0.55 + radial * (fract(h * 7.0) - 0.5) * 0.3);
  sk_nPert += (nf - p) * 0.92;

  // ---- luz de la faceta: reflejo en espacio de objeto
  vec3 rf = reflect(-vObj, nf);
  float t = uTime * (0.18 + 0.5 * uSpeed);
  float ct = cos(t), st = sin(t);
  rf.xz = mat2(ct, -st, st, ct) * rf.xz;
  float e = dm_env(rf + (h - 0.5) * 0.35);
  float lum = mix(e, fract(h * 3.7), 0.3);
  // degradado dentro de la faceta: piedra con fondo
  float grad = clamp(dot(w - ce, vec2(cos(h * 30.0), sin(h * 30.0))) * 4.0 + 0.5, 0.0, 1.0);
  lum = clamp(lum * (0.8 + 0.4 * grad), 0.0, 1.0);

  // mesa de cada roseta: estrella de flechas (mitades alternas), el dibujo de la talla brillante
  if (type < 0.5) lum = mir > 0.5 ? 0.16 + 0.34 * e : 0.68 + 0.32 * e;

  vec3 deep = vec3(0.10, 0.17, 0.30);
  vec3 mid = vec3(0.46, 0.60, 0.80);
  vec3 ice = vec3(0.95, 0.98, 1.0);
  vec3 col = mix(deep, mid, smoothstep(0.02, 0.42, lum));
  col = mix(col, ice, smoothstep(0.42, 0.85, lum));

  // fuego sutil: solo algunas facetas, cambia al girar
  vec3 rain = 0.62 + 0.38 * cos(6.2831853 * (vec3(0.0, 0.33, 0.66) + h + rf.y * 0.7 + (w.x - ce.x) * 2.5));
  float fire = step(0.72, fract(h * 11.0)) * smoothstep(0.3, 0.8, dm_env(rf.zxy * 1.3));
  col = mix(col, rain, fire * 0.6);

  float edge = 1.0 - smoothstep(0.003, 0.009, line);
  col = mix(col, vec3(1.0), edge * 0.45);

  diffuse.rgb = col * 0.45;
  sk_dRough += 0.02;
  sk_dMetal += 0.55;
  // volumen de la piedra: centro vivo, borde más azul
  float ndv = clamp(dot(p, vObj), 0.0, 1.0);
  vec3 em = (col * col * 0.62 + col * 0.04) * mix(vec3(0.55, 0.66, 0.9), vec3(1.05), smoothstep(0.1, 0.8, ndv));
  em += vec3(1.0) * smoothstep(0.82, 1.0, lum) * 0.22;
  em += rain * fire * 0.14;
  // reflejo especular de la faceta entera (salta de una a otra al rodar)
  float spec = pow(max(dot(nf, normalize(vObj + vec3(dot(vec3(0.4, 0.7, 0.6), vObjX), dot(vec3(0.4, 0.7, 0.6), vObjY), dot(vec3(0.4, 0.7, 0.6), vObjZ)))), 0.0), 40.0);
  em += vec3(0.9, 0.95, 1.0) * spec * 0.5;

  // ---- destellos de cuatro puntas en vértices de la talla (fijos a la piedra, se turnan)
  float ph = uTime * 0.6 + sk_hash(vec3(float(best) * 3.0 + sg, k, 5.0)) * 5.0;
  float cyc = floor(ph);
  float life = pow(sin(fract(ph) * 3.14159), 6.0) * step(0.45, sk_hash(vec3(cyc, k + float(best) * 5.0, sg + 2.0)));
  vec2 q = vec2(r * cos(a), r * sin(a)) - T;      // en el vértice de mesa del sector
  float sa = k * S5;
  vec2 q2 = vec2(cos(sa) * q.x - sin(sa) * q.y, sin(sa) * q.x + cos(sa) * q.y) / 0.26;
  float star = exp(-dot(q2, q2) * 30.0) * 1.6 + exp(-abs(q2.y) * 26.0 - q2.x * q2.x * 3.0) + exp(-abs(q2.x) * 26.0 - q2.y * q2.y * 3.0);
  em += vec3(1.0, 0.98, 0.95) * star * life * 2.4;

  em += vec3(0.8, 0.92, 1.0) * uImpact * (0.15 + 0.5 * lum);
  em *= 1.0 + uState * 0.1;
  sk_emis += em;
}
`;

export default {
  glsl,
  uniforms: {},
  update() {},
  quality: { low: {}, medium: {}, high: {} },
};
