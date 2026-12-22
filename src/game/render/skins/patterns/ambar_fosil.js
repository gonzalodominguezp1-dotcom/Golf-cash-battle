// Colmena Real (id ambar_fosil) — un panal de 42 celdas que envuelve la bola, con tres abejas encima.
// Celdas: Voronoi esférico de los 12 vértices + 30 puntos medios de un icosaedro (hexágonos y pentágonos exactos,
// sin costuras ni polos). Cada celda es miel líquida (pulida), opérculo de cera (mate, abombado) o celda honda con
// polen. Todo en espacio de objeto: nada depende de la cámara, así que no hay saltos al moverse.
export default {
  glsl: /* glsl */ `
// 21 ejes (±): 6 vértices + 15 puntos medios de las aristas del icosaedro = 42 centros de celda
const vec3 CM_A[21] = vec3[21](
  vec3(0.000000, 0.525731, 0.850651), vec3(0.000000, 0.525731, -0.850651), vec3(0.525731, 0.850651, 0.000000),
  vec3(0.525731, -0.850651, 0.000000), vec3(0.850651, 0.000000, 0.525731), vec3(-0.850651, 0.000000, 0.525731),
  vec3(1.000000, 0.000000, 0.000000), vec3(0.000000, 1.000000, 0.000000), vec3(0.000000, 0.000000, 1.000000),
  vec3(0.500000, 0.809017, 0.309017), vec3(-0.500000, 0.809017, 0.309017), vec3(0.500000, -0.809017, 0.309017),
  vec3(0.500000, 0.809017, -0.309017), vec3(0.809017, 0.309017, 0.500000), vec3(-0.809017, 0.309017, 0.500000),
  vec3(0.809017, -0.309017, 0.500000), vec3(0.809017, 0.309017, -0.500000), vec3(0.309017, 0.500000, 0.809017),
  vec3(-0.309017, 0.500000, 0.809017), vec3(0.309017, -0.500000, 0.809017), vec3(0.309017, 0.500000, -0.809017));
float cm_fill(float sd, float aa) { return 1.0 - smoothstep(-aa, aa, sd); }
float cm_ell(vec2 q, vec2 r) { return (length(q / r) - 1.0) * min(r.x, r.y); }
float cm_seg(vec2 q, vec2 a, vec2 b) { vec2 pa = q - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)); }

// abeja vista desde arriba, cabeza hacia +y
void cm_bee(vec3 p, vec3 c, float ang, float ph, float aa, inout vec3 col, inout float rough, inout vec3 emi, inout float h) {
  float cd = dot(p, c);
  if (cd < 0.7) return;
  vec3 r0 = normalize(cross(vec3(0.0, 1.0, 0.0), c));
  vec3 u0 = cross(c, r0);
  vec3 tg = p - c * cd;
  tg *= acos(clamp(cd, -1.0, 1.0)) / max(length(tg), 1e-5);
  vec2 q = vec2(dot(tg, r0), dot(tg, u0));
  float ca = cos(ang), sa = sin(ang);
  q = mat2(ca, -sa, sa, ca) * q / 1.3;
  float px = aa / 1.3;
  vec2 ax = vec2(abs(q.x), q.y);
  // sombra sobre el panal
  vec2 sq = q - vec2(0.075, -0.09);
  float sh = 1.0 - smoothstep(-0.02, 0.09, cm_ell(sq - vec2(0.0, -0.06), vec2(0.17, 0.32)));
  col *= 1.0 - 0.68 * sh;
  // patas y antenas
  float leg = min(min(cm_seg(ax, vec2(0.05, 0.08), vec2(0.21, 0.19)), cm_seg(ax, vec2(0.06, 0.03), vec2(0.23, -0.01))), cm_seg(ax, vec2(0.05, -0.01), vec2(0.2, -0.17)));
  float ant = cm_seg(ax, vec2(0.03, 0.2), vec2(0.11, 0.33));
  float ink = max(cm_fill(leg - 0.013, px), cm_fill(min(ant - 0.009, length(ax - vec2(0.11, 0.33)) - 0.018), px));
  col = mix(col, vec3(0.012, 0.007, 0.003), ink);
  // abdomen rayado
  float ab = cm_ell(q - vec2(0.0, -0.15), vec2(0.13, 0.19));
  float ab1 = cm_fill(ab, px);
  float stripe = smoothstep(-0.25, 0.25, sin((q.y + 0.35 * q.x * q.x) * 52.0 + 1.2));
  vec3 abc = mix(vec3(0.015, 0.008, 0.003), vec3(1.0, 0.56, 0.0), stripe);
  abc *= 0.45 + 0.75 * sqrt(clamp(-ab / 0.1, 0.0, 1.0));
  col = mix(col, vec3(0.012, 0.007, 0.003), cm_fill(ab - 0.014, px));
  col = mix(col, abc, ab1);
  // tórax peludo y cabeza
  float th = length(q - vec2(0.0, 0.065)) - 0.092;
  float fuzz = sk_noise3(vec3(q * 90.0, ph));
  col = mix(col, vec3(0.015, 0.008, 0.003), cm_fill(th - 0.014 - 0.012 * fuzz, px));
  col = mix(col, mix(vec3(0.35, 0.14, 0.0), vec3(1.0, 0.62, 0.05), fuzz) * (0.55 + 0.6 * sqrt(clamp(-th / 0.07, 0.0, 1.0))), cm_fill(th, px));
  float hd = cm_ell(q - vec2(0.0, 0.18), vec2(0.078, 0.062));
  col = mix(col, vec3(0.02, 0.011, 0.005), cm_fill(hd, px));
  float eye = cm_ell(ax - vec2(0.052, 0.185), vec2(0.028, 0.038));
  col = mix(col, vec3(0.09, 0.05, 0.03), cm_fill(eye, px));
  col = mix(col, vec3(0.9), cm_fill(length(ax - vec2(0.045, 0.2)) - 0.009, px));
  // alas translúcidas, con un aleteo leve
  float flap = 0.05 * sin(mod(uTime, 62.8318531) * 9.0 + ph);
  vec2 w = ax - vec2(0.05, 0.07);
  float wa = -0.62 + flap;
  vec2 wq = mat2(cos(wa), -sin(wa), sin(wa), cos(wa)) * w - vec2(0.15, 0.0);
  float wd = cm_ell(wq, vec2(0.16, 0.072));
  float wing = cm_fill(wd, px);
  float vein = cm_fill(abs(wq.y - 0.12 * wq.x * wq.x - 0.008) - 0.006, px) + cm_fill(abs(wq.y + 0.2 * (wq.x + 0.02)) - 0.005, px);
  col = mix(col, vec3(0.62, 0.78, 0.9), wing * 0.62);
  col = mix(col, vec3(0.16, 0.11, 0.07), clamp(vein, 0.0, 1.0) * wing * 0.55);
  col = mix(col, vec3(0.9, 0.96, 1.0), cm_fill(abs(wd) - 0.008, px) * 0.85);
  float body = max(max(ab1, cm_fill(th, px)), wing);
  // volumen: tres cúpulas (abdomen, tórax, cabeza) y alas apoyadas encima
  float dAb = sqrt(clamp(1.0 - dot((q - vec2(0.0, -0.15)) / vec2(0.135, 0.195), (q - vec2(0.0, -0.15)) / vec2(0.135, 0.195)), 0.0, 1.0));
  float dTh = sqrt(clamp(1.0 - dot(q - vec2(0.0, 0.065), q - vec2(0.0, 0.065)) / 0.0095, 0.0, 1.0));
  float dHd = sqrt(clamp(1.0 - dot((q - vec2(0.0, 0.18)) / vec2(0.08, 0.065), (q - vec2(0.0, 0.18)) / vec2(0.08, 0.065)), 0.0, 1.0));
  float bh = max(max(dAb * 0.11, dTh * 0.085), dHd * 0.065);
  if (bh > 0.0) h = max(h, 0.04 + bh + (dTh > 0.0 ? 0.007 * fuzz : 0.0));
  h += wing * 0.018;
  // brillo de quitina en el lomo
  col += vec3(0.5, 0.42, 0.3) * pow(dAb, 8.0) * ab1 * (1.0 - wing) * 0.18;
  rough = mix(rough, 0.22, body);
  emi *= 1.0 - body;
}

void skinPattern(vec3 p, inout vec4 diffuse) {
  p = normalize(p);
  float aa = clamp(length(fwidth(p)) * 0.8, 0.002, 0.03);
  float t = mod(uTime, 62.8318531);
  // celda: el centro más cercano; después, distancia suave a TODAS sus paredes (sin pliegues en los cambios de vecino)
  float v1 = -1.0; vec3 c1 = vec3(0.0);
  for (int i = 0; i < 21; i++) {
    float d = dot(p, CM_A[i]);
    if (abs(d) > v1) { v1 = abs(d); c1 = d < 0.0 ? -CM_A[i] : CM_A[i]; }
  }
  float e = 9.0, wsum = 0.0; vec3 nsum = vec3(0.0);
  for (int i = 0; i < 21; i++) {
    float d = dot(p, CM_A[i]);
    vec3 a = d < 0.0 ? -CM_A[i] : CM_A[i];
    float l = length(c1 - a);
    if (l < 0.01 || l > 0.85) continue;                             // solo las vecinas
    float ei = (v1 - abs(d)) / l;
    float w = exp(-ei / 0.022);
    wsum += w; nsum += (a - c1) / l * w;
    e = min(e, ei);
  }
  float es = max(-0.022 * log(max(wsum, 1e-6)), 0.0);               // distancia redondeada (esquinas suaves)
  vec3 n = nsum - p * dot(nsum, p); n /= max(length(nsum), 1e-5);   // hacia la pared más próxima
  vec3 out1 = p - c1 * dot(p, c1);                                  // desde el centro de la celda
  float rad = length(out1);
  float h = sk_hash(floor(c1 * 7.0 + 11.0) + floor(uSeed));
  float h2 = fract(h * 13.7);
  const float WALL = 0.05;

  vec3 col; float rough; vec3 emi = vec3(0.0); float hgt = 0.0;
  float depth = clamp((es - WALL) / 0.15, 0.0, 1.0);
  // luz pintada (arriba a la izquierda): la pared del lado de la luz da sombra dentro de la celda
  vec3 L = normalize(vec3(-0.4, 0.8, 0.45));
  vec3 Lt = L - p * dot(L, p);
  float side = dot(n, Lt) / max(length(Lt), 0.35);                  // >0: pared hacia la luz
  float near = 1.0 - smoothstep(0.0, 0.75, depth);
  float shade = near * clamp(side, 0.0, 1.0);
  float glowS = near * clamp(-side, 0.0, 1.0);
  // ejes locales de la celda para el fondo de tres rombos del panal
  vec3 cr = normalize(cross(vec3(0.0, 1.0, 0.013), c1));
  vec3 cu = cross(c1, cr);
  float an = atan(dot(p, cu), dot(p, cr)) + h2 * 6.2832;
  float yk = abs(fract(an * 3.0 / 6.2831853) - 0.5);
  float yline = (1.0 - smoothstep(0.008, 0.02, (0.5 - yk) * 2.094 * rad)) * (1.0 - smoothstep(0.12, 0.2, rad));
  if (h < 0.6) {
    // miel translúcida: oscura en el borde, encendida en el centro, con el fondo de la celda a través
    col = mix(vec3(0.13, 0.02, 0.0), vec3(0.72, 0.2, 0.0), smoothstep(0.0, 0.5, depth));
    col = mix(col, vec3(1.0, 0.5, 0.015), smoothstep(0.45, 1.0, depth));
    col *= 0.88 + 0.24 * sk_noise3(p * 8.0 + h * 30.0);
    float facet = floor(fract(an / 6.2831853) * 3.0);
    col *= 1.0 + (facet - 1.0) * 0.13 * smoothstep(0.3, 0.9, depth);
    col = mix(col, vec3(1.0, 0.68, 0.09), yline * 0.45);
    col *= 1.0 - 0.6 * shade;
    col = mix(col, vec3(1.0, 0.62, 0.05), glowS * 0.55);
    // burbujas atrapadas
    vec3 bq = p * 17.0 + h * 9.0;
    vec3 bf = fract(bq) - 0.5;
    float bon = step(0.9, sk_hash(floor(bq))) * step(0.2, depth);
    float bd = length(bf);
    col = mix(col, vec3(1.0, 0.82, 0.3), bon * cm_fill(abs(bd - 0.2) - 0.04, aa * 17.0) * 0.8);
    // menisco brillante pegado a la pared y reflejo del líquido
    float men = exp(-pow((es - WALL - 0.017) / 0.009, 2.0)) * smoothstep(0.1, 0.8, -side + 0.35);
    col = mix(col, vec3(1.0, 0.85, 0.4), men * 0.75);
    vec3 dh = p - normalize(c1 + Lt * 0.1);
    float gl = exp(-dot(dh, dh) / 0.0016);
    col = mix(col, vec3(1.0, 0.9, 0.6), gl * 0.8);
    emi = col * (0.07 + 0.025 * sin(t * 1.5 + h2 * 6.2832)) * smoothstep(0.2, 1.0, depth) + vec3(1.0, 0.8, 0.4) * (gl * 0.2 + men * 0.06);
    rough = 0.08;
    hgt = -0.038 + 0.014 * smoothstep(0.3, 1.0, depth) + 0.016 * (1.0 - smoothstep(0.0, 0.18, depth));
  } else if (h < 0.83) {
    // opérculo: cera crema abombada y grumosa
    float g = sk_noise3(p * 26.0);
    float dome = sqrt(clamp(depth, 0.0, 1.0));
    col = mix(vec3(0.5, 0.24, 0.035), vec3(0.95, 0.66, 0.2), dome) * (0.84 + 0.3 * g);
    emi = col * 0.035;
    rough = 0.5;
    hgt = -0.012 + 0.05 * dome + 0.009 * g;
  } else {
    // celda honda y oscura, con bolas de polen en el fondo
    col = mix(vec3(0.3, 0.11, 0.006), vec3(0.018, 0.004, 0.0), smoothstep(0.0, 0.65, depth));
    col *= 1.0 - 0.7 * shade;
    col += vec3(0.28, 0.11, 0.005) * glowS;
    col = mix(col, vec3(0.16, 0.06, 0.004), yline);
    vec3 sc = p * 14.0;
    vec3 fq = fract(sc) - 0.5;
    float fl = length(fq);
    float pol = cm_fill(fl - 0.4, aa * 14.0) * cm_fill(rad - 0.14, aa);
    float ball = sqrt(clamp(1.0 - fl * fl / 0.16, 0.0, 1.0));
    col = mix(col, mix(vec3(0.95, 0.28, 0.0), vec3(1.0, 0.62, 0.02), sk_hash(floor(sc))) * (0.35 + 0.8 * ball), pol);
    rough = 0.45;
    hgt = -0.05 * smoothstep(0.0, 0.6, depth) + pol * ball * 0.018;
  }
  // paredes de cera: media caña gruesa que sobresale
  float wall = cm_fill(es - WALL, aa);
  float x = clamp(es / WALL, 0.0, 1.0);
  float ridge = sqrt(max(1.0 - x * x, 0.0));
  float wn = sk_noise3(p * 30.0);
  vec3 wc = mix(vec3(0.5, 0.17, 0.002), vec3(0.93, 0.56, 0.035), ridge) * (0.9 + 0.2 * wn);
  wc *= 1.0 + 0.35 * clamp(-side, -1.0, 1.0) * x;
  wc = mix(wc, vec3(1.0, 0.82, 0.3), pow(ridge, 6.0) * clamp(0.6 + side, 0.0, 1.0) * 0.35);
  col = mix(col, wc, wall);
  rough = mix(rough, 0.3, wall);
  emi = mix(emi, wc * 0.05, wall);
  hgt = mix(hgt, ridge * 0.038 + wn * 0.004, wall);

  emi += col * uImpact * 0.6;

  cm_bee(p, normalize(vec3(0.22, 0.2, 1.0)), 0.6, 0.0, aa, col, rough, emi, hgt);
  cm_bee(p, normalize(vec3(-0.95, 0.35, -0.3)), -0.9, 2.0, aa, col, rough, emi, hgt);
  cm_bee(p, normalize(vec3(0.55, -0.55, -0.65)), 2.3, 4.0, aa, col, rough, emi, hgt);

  { float h = hgt;
  // ---- relieve: gradiente de la altura en la superficie (derivadas de pantalla)
    vec3 dpx = dFdx(p), dpy = dFdy(p);
    vec3 r1v = cross(dpy, p), r2v = cross(p, dpx);
    float det = dot(dpx, r1v);
    vec3 grad = (r1v * dFdx(h) + r2v * dFdy(h)) * sign(det) / max(abs(det), 1e-9);
    grad *= min(1.0, 1.8 / max(length(grad), 1e-4));
    float lit = dot(-grad, L);
    col *= clamp(1.0 + lit * 0.4, 0.55, 1.5);
    sk_nPert += -grad * 0.85;
  }

  diffuse.rgb = col;
  sk_dRough += rough - 0.22;
    sk_emis += emi;
}
`,
  uniforms: {},
  update() {},
  quality: { low: {}, medium: {}, high: {} },
};
