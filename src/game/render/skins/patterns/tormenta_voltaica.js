// Tormenta Voltaica — un globo de plasma de Tesla, volumétrico (360°).
// El interior es un volumen 3D en espacio de OBJETO: gira con la bola y hay rayos en todas direcciones, también por detrás.
// Cada píxel traza el rayo de vista a través de la esfera (entra por el punto de la superficie y sale por el lado opuesto) y
// acumula, en unas cuantas muestras a lo largo del recorrido, la luz de los rayos que cruza; así los rayos se ven con
// profundidad real, se cruzan delante y detrás del núcleo y cambian de posición relativa al mover la cámara.
//   · NÚCLEO: electrodo blanco-violeta en el centro (se ve su halo desde cualquier ángulo).
//   · RAYOS: 5-7 arcos que parten del núcleo en zigzag hasta tocar el cristal (núcleo blanco finísimo, cuerpo violeta,
//     resplandor azul); en Media/Alta con RAMAS hijas que nacen a mitad de recorrido. Cambian de FORMA a saltos (6-8 Hz),
//     y su dirección base deriva despacio. En cada extremo, un FLASH donde el arco toca el cristal (y su eco al otro lado).
//   · TORMENTA: niebla 3D violeta en remolino que se ilumina con cada salto.
//   · uSpeed: sube el ritmo de los saltos. uImpact: los rayos engordan y se encienden.
// El cristal es dieléctrico y pulido; el efecto va en emisión (el bloom del juego lo recoge). Baja no ejecuta shader.
export default {
  glsl: /* glsl */ `
float tv_tri(float x) { return abs(fract(x) - 0.5) * 2.0; }

// Dirección base del rayo i (Fibonacci con deriva lenta)
vec3 tv_dir(float i, float n, float slow) {
  float y = 1.0 - 2.0 * (i + 0.5) / n;
  float ring = sqrt(max(0.0, 1.0 - y * y));
  float a = i * 2.39996323 + uSeed;
  vec3 d = vec3(cos(a) * ring, y, sin(a) * ring);
  vec3 j = sk_hash3(vec3(i, slow, 4.0)) - 0.5;
  return normalize(d + j * 0.7);
}

// Desvío lateral (zigzag) del rayo a radio r: vector en el plano tangente a D
vec3 tv_off(vec3 D, vec3 u, vec3 v, float r, float h0, float h1) {
  float zx = (tv_tri(r * 3.1 + h1 * 3.0) - 0.5) * 0.28 + sin(r * 9.0 + h0 * 9.0) * 0.2 + sin(r * 23.0 + h1 * 9.0) * 0.07;
  float zy = (tv_tri(r * 2.7 + h0 * 3.0) - 0.5) * 0.28 + sin(r * 11.0 + h1 * 9.0) * 0.2 + sin(r * 19.0 + h0 * 9.0) * 0.07;
  return (u * zx + v * zy) * (0.25 + r);
}

// Distancia mínima entre el segmento A-B y el rayo de vista (origen O, dirección d, longitud chord)
float tv_seg(vec3 A, vec3 B, vec3 O, vec3 d, float chord) {
  vec3 e = B - A;
  vec3 r = A - O;
  float a = dot(e, e), b = dot(e, d), c = dot(e, r), f = dot(d, r);
  float den = a - b * b;
  float s = den > 1e-6 ? clamp((b * f - c) / den, 0.0, 1.0) : 0.5;
  float t = clamp(b * s + f, 0.0, chord);
  s = clamp((b * t - c) / max(a, 1e-6), 0.0, 1.0);
  return length(A + e * s - (O + d * t));
}

float tv_prof(float dist, float wid) {
  return exp(-pow(dist / (0.011 * wid), 2.0)) * 1.5 + exp(-pow(dist / (0.034 * wid), 2.0)) * 0.9 + exp(-pow(dist / (0.11 * wid), 2.0)) * 0.2;
}

// Un rayo (polilínea de SK_SEG tramos entre radio r0 y 1) frente al rayo de vista; devuelve la intensidad máxima
float tv_bolt(vec3 O, vec3 dv, float chord, vec3 D, vec3 u, vec3 v, float h0, float h1, float r0, float wid) {
  float best = 0.0;
  float rr = r0 + 0.04;
  vec3 prev = normalize(D + tv_off(D, u, v, rr, h0, h1)) * rr;
  for (int j = 1; j <= 10; j++) {
    if (j > SK_SEG) break;
    float rj = mix(r0 + 0.04, 1.0, float(j) / float(SK_SEG));
    vec3 cur = normalize(D + tv_off(D, u, v, rj, h0, h1)) * rj;
    float dd = tv_seg(prev, cur, O, dv, chord);
    best = max(best, tv_prof(dd, wid));
    prev = cur;
  }
  return best;
}

void skinPattern(vec3 p, inout vec4 diffuse) {
  p = normalize(p);
  vec3 vv = normalize(vViewPosition);
  vec3 vObj = normalize(vec3(dot(vv, vObjX), dot(vv, vObjY), dot(vv, vObjZ)));
  float ndv = dot(p, vObj);
  float rim = 1.0 - clamp(ndv, 0.0, 1.0);
  float rate = SK_RATE_F + 2.0 * clamp(uSpeed, 0.0, 1.0);
  float tt = floor(uTime * rate) + floor(uSeed);
  float slow = floor(tt / 4.0);
  float wid = 1.0 + 0.7 * uImpact;

  float chord = 2.0 * max(ndv, 0.0);                    // longitud del recorrido dentro de la esfera
  float lines = 0.0, flashes = 0.0, fogAcc = 0.0;
  vec3 pe = p - vObj * chord;                           // punto de salida por el lado opuesto

  for (int i = 0; i < 7; i++) {
    if (i >= SK_BOLTS) break;
    float fi = float(i);
    vec3 D = tv_dir(fi, float(SK_BOLTS), slow);
    vec3 helper = abs(D.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
    vec3 u = normalize(cross(D, helper));
    vec3 v = cross(D, u);
    float h0 = sk_hash(vec3(fi, tt, 3.1));
    float h1 = sk_hash(vec3(fi, tt, 7.7));
    // rama hija: nace a mitad del recorrido hacia otra dirección
    float rb = 0.42 + 0.2 * h1;
    vec3 Pb = normalize(D + tv_off(D, u, v, rb, h0, h1));
    vec3 Db = normalize(Pb + (sk_hash3(vec3(fi, tt, 9.0)) - 0.5) * 1.1);
    vec3 helperB = abs(Db.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
    vec3 ub = normalize(cross(Db, helperB));
    vec3 vb = cross(Db, ub);
    vec3 dv = -vObj;
    lines += tv_bolt(p, dv, chord, D, u, v, h0, h1, 0.0, wid);
    if (SK_BRANCH > 0 && h0 > 0.3) lines += tv_bolt(p, dv, chord, Db, ub, vb, h1, h0, rb, wid) * 0.75;
    // flash de contacto en el extremo: en la superficie visible y su eco en la salida
    vec3 E = normalize(D + tv_off(D, u, v, 1.0, h0, h1));
    flashes += exp(-pow(acos(clamp(dot(p, E), -1.0, 1.0)) / (0.12 * wid), 2.0));
    flashes += exp(-pow(acos(clamp(dot(pe, E), -1.0, 1.0)) / (0.12 * wid), 2.0)) * 0.35 * smoothstep(0.0, 0.3, ndv);
  }
  lines *= smoothstep(0.0, 0.12, chord);

  // ---- niebla 3D de tormenta (remolino alrededor del eje) en el punto medio del recorrido
  vec3 xm = p - vObj * chord * 0.5;
  float ang = uTime * 0.25;
  vec3 xr = vec3(xm.x * cos(ang) - xm.z * sin(ang), xm.y, xm.x * sin(ang) + xm.z * cos(ang));
  float fog = sk_fbm3(xr * 2.2 + vec3(0.0, uTime * 0.08, 0.0), SK_NOISE);
  float flick = 0.8 + 0.4 * sk_hash(vec3(tt, 1.0, 2.0));
  float fogI = (0.1 + 0.9 * fog) * smoothstep(0.0, 0.5, chord) * (1.0 - smoothstep(0.55, 1.0, length(xm)));

  // ---- núcleo: distancia mínima del rayo al centro
  float tc = clamp(dot(p, vObj), 0.0, chord);
  float bpar = length(p - vObj * tc);
  float core = exp(-pow(bpar / 0.06, 2.0)) * smoothstep(0.0, 0.2, chord);
  float halo = exp(-bpar * 4.5) * smoothstep(0.0, 0.3, chord);
  float coreRing = exp(-pow((bpar - 0.105) / 0.02, 2.0)) * smoothstep(0.0, 0.3, chord);

  vec3 white = vec3(0.95, 0.88, 1.0);
  vec3 body = uPalAccent * 1.5;
  vec3 blueGlow = uPalGlow * 1.2;

  diffuse.rgb = uPalBase * 0.12;
  sk_dMetal = -1.0;
  sk_dRough = -0.06;

  vec3 em = vec3(0.0);
  em += mix(body, white, clamp(lines * 0.45, 0.0, 1.0)) * lines * 1.7;
  em += blueGlow * lines * 0.3;
  em += (white * 2.0 + uPalAccent * 1.0) * flashes;
  em += mix(uPalAccent, uPalBase * 3.0, 0.35) * fogI * 0.1 * flick;
  em += white * core * 3.0 + uPalAccent * halo * 0.55 + white * coreRing * 0.6;
  em *= (0.9 + 0.1 * sin(uTime * 2.5)) * (1.0 + uImpact * 0.6) * step(0.0, ndv);
  sk_emis += em;

  // borde del cristal
  diffuse.rgb *= 1.0 - 0.5 * rim;
  sk_emis += uPalAccent * pow(rim, 3.5) * 0.5;
}
`,
  uniforms: {},
  update() {},
  quality: {
    low: { bolts: 5, seg: 6, rate: 6, branch: 0, noise: 1 },
    medium: { bolts: 5, seg: 8, rate: 6, branch: 1, noise: 2 },
    high: { bolts: 7, seg: 10, rate: 6, branch: 1, noise: 3 },
  },
};
