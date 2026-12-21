// Diamante — la bola ENTERA es un diamante de talla brillante, de alto contraste.
// Geometría: cada punto pertenece a la faceta cuya normal es más cercana (poliedro convexo → aristas rectas y
// facetas triangulares/cometa reales). Simetría de 8 plegando el azimut a 1/16 de vuelta (pocas normales):
// mesa octogonal en el polo, 8 facetas de estrella, 8 de cometa, 16 de cintura superior, cintura fina, y pabellón
// con 8 facetas largas + 16 inferiores hasta la culata.
// Brillo: cada faceta refleja ventanas de luz concretas (casi binario: blanco HDR o acero casi negro). La
// dispersión (arcoíris) solo aparece como franjas finas en el borde de las ventanas, en las aristas y en los
// destellos. Reflexión total interna: el rayo refractado cruza la piedra, golpea una faceta del pabellón, se
// refleja y vuelve a salir: se ve una copia desplazada, más oscura, de las ventanas. Destellos HDR en aristas y
// en facetas que miran a cámara, parpadeando al girar. Baja no ejecuta shader.
export default {
  glsl: /* glsl */ `
const float DM_FR = 0.04;

// Facetas del sector plegado. Cada candidata: (azimut, inclinación desde el polo, sesgo de tamaño)
void dm_cand(int i, out float az, out float tl, out float bias, out float lower) {
  lower = 0.0; bias = 0.0;
  if (i == 0)      { az = 0.0;      tl = 0.0;    bias = 0.035; }   // mesa
  else if (i == 1) { az = 0.3927;   tl = 0.50; }                     // estrella
  else if (i == 2) { az = 0.0;      tl = 0.92; }                     // cometa
  else if (i == 3) { az = 0.19635;  tl = 1.22; }                     // cintura superior
  else if (i == 4) { az = 0.0;      tl = 1.5708; bias = 0.2; }      // cintura
  else if (i == 5) { az = 0.3927;   tl = 1.5708; bias = 0.2; }
  else if (i == 6) { az = 0.0;      tl = 0.0;    bias = 0.2; lower = 1.0; }   // culata
  else if (i == 7) { az = 0.0;      tl = 0.5;    lower = 1.0; }      // pabellón largo
  else if (i == 8) { az = 0.3927;   tl = 0.5;    lower = 1.0; }
  else if (i == 9) { az = 0.19635;  tl = 1.05;   lower = 1.0; }
  else             { az = 0.19635;  tl = 0.72;   lower = 1.0; }      // pabellón inferior
}

// faceta de q: n = normal (objeto), fid, gap = distancia angular aprox. a la arista
void dm_facet(vec3 q, out vec3 n, out float fid, out float gap) {
  float th = acos(clamp(q.y, -1.0, 1.0));
  float ph = atan(q.z, q.x);
  float s = floor(ph * 1.2732395);
  float loc = ph - s * 0.7853982;
  float mir = loc > 0.3927 ? 1.0 : 0.0;
  loc = mir > 0.5 ? 0.7853982 - loc : loc;
  float st = sin(th);
  vec3 qf = vec3(cos(loc) * st, q.y, sin(loc) * st);
  float dn = qf.y >= 0.0 ? 1.0 : 0.0;
  float best = -9.0, sec = -9.0, baz = 0.0, btl = 0.0, blow = 0.0, bid = 0.0;
  for (int i = 0; i < 11; i++) {
    float az, tl, bias, lw;
    dm_cand(i, az, tl, bias, lw);
    if (lw > 0.5 && dn > 0.5 && i != 6) continue;      // arriba solo corona
    if (lw < 0.5 && dn < 0.5 && i > 3) { if (i > 5) continue; }
    float sgn = lw > 0.5 ? -1.0 : 1.0;
    if (dn < 0.5 && lw < 0.5 && i < 4) continue;       // abajo no hay corona
    if (dn > 0.5 && i == 6) continue;
    vec3 cn = vec3(cos(az) * sin(tl), sgn * cos(tl), sin(az) * sin(tl));
    if (i == 4 || i == 5) cn = vec3(cos(az), 0.0, sin(az));
    float sc = dot(qf, cn) - bias;
    if (sc > best) { sec = best; best = sc; baz = az; btl = tl; blow = lw; bid = float(i); }
    else if (sc > sec) { sec = sc; }
  }
  float AZ = mir > 0.5 ? s * 0.7853982 + 0.7853982 - baz : s * 0.7853982 + baz;
  float sy = blow > 0.5 ? -1.0 : 1.0;
  if (bid == 4.0 || bid == 5.0) n = vec3(cos(AZ), 0.0, sin(AZ));
  else n = vec3(cos(AZ) * sin(btl), sy * cos(btl), sin(AZ) * sin(btl));
  fid = bid + 11.0 * s + 3.0 * mir;
  gap = (best - sec);
}

// ventanas de luz del estudio: casi binarias. d = pequeño desplazamiento espectral (dispersión)
float dm_win(vec3 r, float d) {
  float w = 0.0;
  w = max(w, smoothstep(0.85 + d, 0.865 + d, dot(r, normalize(vec3(0.25, 0.85, 0.45)))));
  w = max(w, smoothstep(0.92 + d, 0.935 + d, dot(r, normalize(vec3(-0.75, 0.35, -0.5)))));
  w = max(w, smoothstep(0.9 + d, 0.915 + d, dot(r, normalize(vec3(0.7, -0.25, -0.65)))));
  w = max(w, smoothstep(0.92 + d, 0.935 + d, dot(r, normalize(vec3(-0.3, -0.7, 0.65)))));
  // tira alargada
  float strip = smoothstep(0.93 + d, 0.945 + d, dot(normalize(vec3(r.x, r.y * 0.35, r.z)), normalize(vec3(0.9, 0.0, 0.4))));
  return max(w, strip * 0.9);
}

vec3 dm_rainbow(float t) {
  return clamp(0.5 + 0.5 * cos(6.2831853 * (t + vec3(0.0, 0.33, 0.67))), 0.0, 1.0);
}

void skinPattern(vec3 p, inout vec4 diffuse) {
  p = normalize(p);
  vec3 vv = normalize(vViewPosition);
  vec3 vObj = vec3(dot(vv, vObjX), dot(vv, vObjY), dot(vv, vObjZ));

  // ---- faceta superficial
  vec3 n0; float id0, gap0;
  dm_facet(p, n0, id0, gap0);
  float h0 = sk_hash(vec3(id0, 3.1, uSeed));
  float edge0 = 1.0 - smoothstep(0.0, 0.03, gap0);
  vec3 r0 = reflect(-vObj, n0);
  float ndf = max(0.0, dot(n0, vObj));

  // ---- reflexión: ventanas con franjas espectrales en el borde
  vec3 win;
  vec3 rv = normalize(r0 + (p - n0) * 0.6);
  win.r = dm_win(rv, -0.008);
  win.g = dm_win(rv, 0.0);
  win.b = dm_win(rv, 0.008);
  float wm = win.g;
  vec3 fringe = clamp(win - vec3(wm), 0.0, 1.0) + clamp(vec3(wm) - win, 0.0, 1.0) * 0.0;
  vec3 spec = dm_rainbow(dot(r0, vec3(0.5, 0.7, 0.3)) * 3.0 + h0);

  // ---- refracción + reflexión total interna: rayo dentro, golpea otra faceta, rebota, sale
  vec3 d = refract(-vObj, n0, 0.42);
  vec3 hp = normalize(p + d * (-2.0 * dot(p, d)));
  vec3 n1; float id1, gap1;
  dm_facet(hp, n1, id1, gap1);
  vec3 d2 = normalize(reflect(d, -n1) + (hp - n1) * 0.5);
  float tir = dm_win(d2, 0.0);
  float edge1 = 1.0 - smoothstep(0.0, 0.05, gap1);
  float h1 = sk_hash(vec3(id1, 8.8, uSeed));

  // ---- color base: acero azul casi negro; hielo en lo iluminado
  vec3 ice = vec3(0.82, 0.93, 1.0);
  vec3 dark = vec3(0.006, 0.015, 0.035) * (0.6 + 0.8 * h0);
  vec3 col = dark + vec3(0.02, 0.05, 0.1) * tir * 0.8 * (0.5 + h1);
  diffuse.rgb = col;

  sk_dRough += edge0 * 0.12;
  sk_nPert += (n0 - p) * 1.0;

  vec3 em = vec3(0.0);
  // facetas brillantes: blanco-hielo HDR con borde espectral
  em += ice * wm * (1.7 + 1.2 * ndf);
  em += fringe * 1.6 * spec;
  // interior: copia desplazada y más oscura
  em += vec3(0.25, 0.4, 0.62) * tir * (1.0 - wm) * 0.35 * (0.5 + h1);
  em += vec3(0.1, 0.2, 0.38) * edge1 * 0.35 * (1.0 - wm);
  // oscuros con ligera luz azul de fondo según profundidad
  em += vec3(0.02, 0.05, 0.1) * (0.3 + 0.7 * h0);

  // aristas: filo claro con fuego espectral fino
  em += mix(vec3(0.9, 0.97, 1.0), spec, 0.55) * edge0 * (0.4 + 1.2 * ndf + wm);

  // destellos HDR parpadeantes en facetas que miran a cámara y en aristas
  float tw = pow(max(0.0, sin(uTime * (1.3 + 2.2 * h0) + h0 * 50.0)), 12.0);
  em += vec3(1.0, 0.98, 0.95) * pow(ndf, 24.0) * (2.5 + 4.0 * tw) * step(0.35, h0);
  em += vec3(1.0, 0.98, 0.95) * edge0 * tw * step(0.5, h0) * 3.0 * (0.3 + ndf);
  // chispas en vértices (varias facetas a la vez): arista doble fina
  float vtx = edge0 * (1.0 - smoothstep(0.0, 0.025, abs(gap1 - gap0))) ;
  em += vec3(1.0) * vtx * 1.0;

  // impacto: destello blanco azulado
  em += vec3(0.8, 0.92, 1.0) * uImpact * (0.4 + wm);
  em *= 1.0 + uState * 0.15;

  sk_emis += em;
}
`,
  uniforms: {},
  update() {},
  quality: { low: {}, medium: {}, high: {} },
};
