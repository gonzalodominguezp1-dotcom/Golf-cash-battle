// Tormenta Voltaica — el clásico globo de plasma, volumétrico (360°).
// Interior oscuro, un ELECTRODO metálico en el centro y FILAMENTOS finos y nítidos que salen en 3D hasta el cristal,
// se bifurcan cerca del final y ondulan suavemente. Donde tocan el vidrio dejan un PUNTO DE CONTACTO pequeño.
// Cada píxel traza el rayo de vista a través de la esfera y mide su distancia a cada filamento (polilíneas en espacio
// de objeto): giran con la bola, pasan por delante y por detrás del electrodo (que los tapa) y los del fondo se atenúan.
// El ancho se ajusta al tamaño del píxel para que sigan nítidos con la bola pequeña. Sin niebla ni halo grande.
//   uSpeed: se agitan más rápido. uImpact: engordan y ganan algo de luz. Baja no ejecuta shader (textura horneada).
export default {
  glsl: /* glsl */ `
#define TV_ELEC 0.17

vec3 tv_dir(float i, float n, float tm) {
  float y = 1.0 - 2.0 * (i + 0.5) / n;
  float ring = sqrt(max(0.0, 1.0 - y * y));
  float a = i * 2.39996323 + uSeed;
  vec3 h = sk_hash3(vec3(i, 2.0, 4.0));
  vec3 drift = vec3(sin(tm * (0.35 + 0.3 * h.x) + h.y * 20.0), sin(tm * (0.3 + 0.3 * h.y) + h.z * 20.0), sin(tm * (0.4 + 0.25 * h.z) + h.x * 20.0));
  return normalize(vec3(cos(a) * ring, y, sin(a) * ring) + drift * 0.38);
}

// punto del filamento a radio r: ondulación suave en el plano perpendicular a D
vec3 tv_point(vec3 D, vec3 u, vec3 v, float r, float h, float tm) {
  float k = smoothstep(0.1, 0.55, r);
  float x = sin(r * 8.0 - tm * 1.9 + h * 17.0) * 0.11 + sin(r * 17.0 + tm * 2.7 + h * 31.0) * 0.055 + sin(r * 27.0 - tm * 3.9 + h * 5.0) * 0.012;
  float y = sin(r * 9.0 - tm * 1.6 + h * 23.0) * 0.11 + sin(r * 19.0 + tm * 2.3 + h * 11.0) * 0.055 + sin(r * 25.0 - tm * 4.3 + h * 41.0) * 0.012;
  return normalize(D + (u * x + v * y) * k) * r;
}

// distancia mínima entre el segmento A-B y el rayo de vista; devuelve (distancia, t en el rayo)
vec2 tv_seg(vec3 A, vec3 B, vec3 O, vec3 d, float chord) {
  vec3 e = B - A;
  vec3 r = A - O;
  float a = dot(e, e), b = dot(e, d), c = dot(e, r), f = dot(d, r);
  float den = a - b * b;
  float s = den > 1e-6 ? clamp((b * f - c) / den, 0.0, 1.0) : 0.5;
  float t = clamp(b * s + f, 0.0, chord);
  s = clamp((b * t - c) / max(a, 1e-6), 0.0, 1.0);
  return vec2(length(A + e * s - (O + d * t)), t);
}

// un filamento de r0 a 1; devuelve (distancia, t en el rayo, radio)
vec3 tv_bolt(vec3 O, vec3 d, float chord, vec3 D, float h, float r0, int n, float tm, vec3 from, float spread, float tElec) {
  vec3 helper = abs(D.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  vec3 u = normalize(cross(D, helper));
  vec3 v = cross(D, u);
  vec3 best = vec3(9.0, 0.0, 0.0);
  vec3 prev = from;
  for (int j = 1; j <= 14; j++) {
    if (j > n) break;
    float k = float(j) / float(n);
    float rj = mix(r0, 1.0, k);
    vec3 cur = tv_point(D, u, v, rj, h, tm);
    // la rama sale exactamente del tronco y se va separando
    if (spread > 0.0) cur = normalize(mix(from / r0, cur / rj, smoothstep(0.0, 0.8, k))) * rj;
    vec2 q = tv_seg(prev, cur, O, d, chord);
    if (q.x < best.x && q.y <= tElec) best = vec3(q.x, q.y, rj);
    prev = cur;
  }
  return best;
}

vec3 tv_light(vec3 hit, float px, float w, float chord) {
  float core = 1.0 - smoothstep(w - px * 0.6, w + px * 0.8, hit.x);
  float sheath = exp(-pow(hit.x / (w * 3.2), 2.0));
  float r = hit.z;
  vec3 cc = mix(vec3(0.62, 0.72, 1.0), vec3(1.0, 0.5, 0.95), smoothstep(0.35, 1.0, r));
  vec3 col = cc * core * 1.05 + uPalAccent * sheath * 0.4;
  float depth = 1.0 - 0.55 * clamp(hit.y / max(chord, 0.001), 0.0, 1.0);
  return col * depth;
}

void skinPattern(vec3 p, inout vec4 diffuse) {
  p = normalize(p);
  vec3 vv = normalize(vViewPosition);
  vec3 vObj = normalize(vec3(dot(vv, vObjX), dot(vv, vObjY), dot(vv, vObjZ)));
  float ndv = clamp(dot(p, vObj), 0.0, 1.0);
  float rim = 1.0 - ndv;
  float tm = uTime * (1.0 + 0.8 * clamp(uSpeed, 0.0, 1.0)) + uSeed;
  float px = clamp(length(fwidth(p)), 0.001, 0.03);
  float wMain = max(0.009, px * 0.75) * (1.0 + 0.7 * uImpact);

  float chord = 2.0 * ndv;
  vec3 d = -vObj;
  vec3 pe = p + d * chord;
  // electrodo: esfera en el centro; oculta lo que pasa por detrás
  float tc = dot(p, vObj);
  vec3 pc = p + d * tc;
  float bc = length(pc);
  float hitE = sqrt(max(0.0, TV_ELEC * TV_ELEC - bc * bc));
  float inE = 1.0 - smoothstep(TV_ELEC - px, TV_ELEC + px, bc);
  float tElec = bc < TV_ELEC ? tc - hitE : 99.0;

  vec3 em = vec3(0.0);
  vec3 spots = vec3(0.0);
  for (int i = 0; i < 9; i++) {
    if (i >= SK_BOLTS) break;
    float fi = float(i);
    float h = sk_hash(vec3(fi, 3.1, uSeed));
    vec3 D = tv_dir(fi, float(SK_BOLTS), tm);
    vec3 start = D * TV_ELEC * 0.9;
    em += tv_light(tv_bolt(p, d, chord, D, h, TV_ELEC, SK_SEG, tm, start, 0.0, tElec), px, wMain, chord);
    vec3 helper = abs(D.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
    vec3 u = normalize(cross(D, helper));
    vec3 v = cross(D, u);
    vec3 E = tv_point(D, u, v, 1.0, h, tm);
    if (SK_BRANCH > 0) {
      float rb = 0.48 + 0.18 * h;
      vec3 from = tv_point(D, u, v, rb, h, tm);
      float ba = h * 40.0 + sin(tm * 0.7 + fi) * 0.8;
      vec3 Db = normalize(D + (u * cos(ba) + v * sin(ba)) * 0.62);
      em += tv_light(tv_bolt(p, d, chord, Db, fract(h * 7.31), rb, SK_TWIG, tm, from, 1.0, tElec), px, wMain * 0.62, chord) * 0.8;
    }
    // puntos de contacto en el cristal (y el del lado opuesto, visto a través)
    float a0 = length(p - E), a1 = length(pe - E);
    spots += (1.0 - smoothstep(0.025, 0.048 + px, a0)) * vec3(0.95, 0.7, 1.0) * 0.8 + exp(-pow(a0 / 0.1, 2.0)) * uPalAccent * 0.28;
    spots += (1.0 - smoothstep(0.03, 0.05 + px, a1)) * vec3(0.7, 0.45, 1.0) * 0.3 * step(0.05, ndv);
  }

  // electrodo metálico oscuro, iluminado en el borde por los filamentos
  vec3 ne = normalize(pc + vObj * hitE);
  float fr = 1.0 - clamp(dot(ne, vObj), 0.0, 1.0);
  vec3 elec = vec3(0.01, 0.008, 0.022) + uPalAccent * (0.03 + 0.97 * pow(fr, 3.0)) * 0.7 + vec3(0.8, 0.75, 1.0) * pow(max(0.0, dot(ne, normalize(vObj + vObjY * 0.9 - vObjX * 0.5))), 24.0) * 0.5;
  em += elec * inE;
  em += uPalAccent * exp(-pow((bc - TV_ELEC) / 0.05, 2.0)) * (1.0 - inE) * 0.3;
  em += spots;
  em *= 1.0 + uImpact * 0.5;

  diffuse.rgb = uPalBase * 0.05;
  sk_dMetal = -1.0;
  sk_dRough = 0.0;
  em += vec3(0.012, 0.004, 0.035) * ndv;
  sk_emis += em + uPalAccent * pow(rim, 3.0) * 0.22;
}
`,
  uniforms: {},
  update() {},
  quality: {
    low: { bolts: 6, seg: 9, branch: 0, twig: 5 },
    medium: { bolts: 7, seg: 11, branch: 1, twig: 5 },
    high: { bolts: 8, seg: 13, branch: 1, twig: 7 },
  },
};
