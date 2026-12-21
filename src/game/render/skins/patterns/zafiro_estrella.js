// Zafiro Estrella — zafiro azul profundo en cabujón con ASTERISMO de seis puntas.
// Las fibras de seda (rutilo) corren en tres direcciones a 60° dentro de la gema; la luz que las roza forma una estrella
// cuyo centro y giro dependen del ángulo de vista (vObj): al mover la bola o la cámara la estrella se desliza por la
// superficie. Debajo, zonación de color en parallax (el interior parece tener profundidad), agujas e inclusiones oscuras,
// sedosidad en tres direcciones y una banda ecuatorial de oro engastado con bisel. Brillo sedoso en emisión (HDR).
// uImpact: la estrella se enciende. uSpeed: la zonación fluye más rápido. Baja no ejecuta shader.
export default {
  glsl: /* glsl */ `
vec3 ze_rot(vec3 v, vec3 k, float a) {
  return v * cos(a) + cross(k, v) * sin(a) + k * dot(k, v) * (1.0 - cos(a));
}

void skinPattern(vec3 p, inout vec4 diffuse) {
  p = normalize(p);
  vec3 vv = normalize(vViewPosition);
  vec3 vObj = normalize(vec3(dot(vv, vObjX), dot(vv, vObjY), dot(vv, vObjZ)));
  float ndv = max(dot(p, vObj), 0.0);
  float rim = 1.0 - ndv;
  vec3 Y = vec3(0.0, 1.0, 0.0);
  float sd = uSeed * 0.13;

  // ---- eje de la estrella: sigue a la mirada con un sesgo hacia el eje de la gema
  vec3 q = normalize(mix(Y, vObj, 0.78) + vec3(0.0001));
  vec3 b0 = normalize(cross(q, vec3(0.31, 0.12, 0.94)));
  float spin = uTime * 0.05 * (1.0 + uSpeed) + sd;
  vec3 cC = normalize(q + (b0 * 0.10 + cross(q, b0) * 0.06));   // centro de la estrella (junto al reflejo)

  // ---- asterismo: tres familias de fibras -> seis rayos
  vec3 rel = p - cC;
  float rad = length(rel);
  float star = 0.0;
  float silk = 0.0;
  for (int k = 0; k < 3; k++) {
    vec3 a = ze_rot(b0, q, spin + float(k) * 1.0471976);
    float across = dot(rel, a);                                  // distancia al rayo (recta perpendicular a la fibra)
    float w = 0.022 + 0.05 * rad;
    float ray = exp(-pow(across / w, 2.0)) * 0.8 + exp(-pow(across / (w * 4.0), 2.0)) * 0.22;
    star += ray * exp(-rad * 3.0);
    // fibras de seda: líneas muy finas a lo largo de la fibra, visibles cerca de la estrella
    float fl = sin(dot(p, a) * 230.0 + sk_noise3(p * 6.0 + float(k)) * 3.0);
    silk += (0.5 + 0.5 * fl) * (0.35 + 0.65 * sk_noise3(p * 14.0 + float(k) * 3.7));
  }
  silk /= 3.0;
  float core = exp(-pow(rad / 0.07, 2.0)) * 1.2 + exp(-rad * 7.0) * 0.4;     // núcleo brillante
  star *= 0.8 + 0.4 * sk_noise3(p * 9.0 + uTime * 0.2);
  star *= 1.0 + 1.2 * uImpact;

  // ---- interior: zonación de color en parallax
  vec3 pd = p - vObj * 0.35;
  float zone = sk_fbm3(pd * 2.4 + vec3(0.0, uTime * 0.012 * (1.0 + uSpeed), 0.0) + sd, SK_NOISE);
  float bands = 0.5 + 0.5 * sin(dot(pd, vec3(0.8, 1.7, 0.4)) * 7.0 + zone * 4.0);
  float depth = mix(0.7, 1.15, zone);
  vec3 deep = uPalBase * 0.22;
  vec3 mid = uPalBase * 0.6;
  vec3 pale = uPalAccent * 0.45;
  vec3 col = mix(deep, mid, smoothstep(0.2, 0.8, zone));
  col = mix(col, pale, smoothstep(0.6, 1.0, bands * zone) * 0.45);
  col *= depth;

  // inclusiones: agujas oscuras y pequeñas nubes claras (parallax más profundo)
  vec3 pi2 = p - vObj * 0.6;
  float need = pow(max(0.0, sin(dot(pi2, normalize(vec3(0.6, 0.2, -0.7))) * 60.0 + sk_noise3(pi2 * 5.0) * 4.0)), 18.0);
  float incl = smoothstep(0.62, 0.78, sk_noise3(pi2 * 7.0 + 3.0)) * need;
  col *= 1.0 - 0.55 * incl;
  float cloud = smoothstep(0.55, 0.85, sk_fbm3(pi2 * 4.0 + 7.0, 2)) * 0.25;
  col += uPalAccent * cloud * 0.25;

  // ---- banda de oro engastada
  float lat = abs(p.y);
  float bandW = 0.085;
  float gold = 1.0 - smoothstep(bandW, bandW + 0.012, lat);
  float rimLine = smoothstep(bandW - 0.016, bandW, lat) * (1.0 - smoothstep(bandW, bandW + 0.012, lat));
  float lon = atan(p.z, p.x);
  float grain = sk_noise3(vec3(lon * 22.0, p.y * 40.0, 1.0));
  float gem = smoothstep(0.0, 0.5, sin(lon * 24.0)) ;                 // engastes: marcas repetidas
  vec3 goldCol = vec3(1.0, 0.72, 0.28) * (0.75 + 0.25 * grain);
  goldCol = mix(goldCol, vec3(1.0, 0.9, 0.55), gem * 0.35);

  diffuse.rgb = mix(col, goldCol, gold);
  // ---- material: gema pulida / oro metálico
  sk_dMetal = 1.0 * gold;
  sk_dRough = mix(0.0, 0.2, gold) + (1.0 - silk) * 0.02 * (1.0 - gold);
  vec3 eT = normalize(cross(p, Y) + vec3(1e-4));
  sk_nPert += vec3(0.0, 1.0, 0.0) * (smoothstep(bandW - 0.03, bandW, lat) - smoothstep(bandW, bandW + 0.02, lat)) * 0.0;
  sk_nPert += normalize(cross(p, eT)) * sign(p.y) * rimLine * 0.5;
  sk_nPert += eT * (silk - 0.5) * 0.04 * (1.0 - gold);

  // ---- luz propia: brillo sedoso profundo + estrella + destellos
  vec3 starCol = mix(uPalGlow, uPalSecondary, 0.35);
  vec3 em = mix(uPalBase, uPalAccent, 0.4) * (0.05 + 0.1 * zone) * (1.0 - gold);
  em += uPalAccent * pow(ndv, 3.0) * 0.06 * (1.0 - gold);                       // fulgor profundo en el centro
  em += starCol * star * (0.7 + 0.6 * silk) * 1.15 * (1.0 - gold * 0.9);
  em += vec3(1.0) * core * 1.3 * (1.0 - gold);
  em += uPalAccent * silk * exp(-rad * 3.0) * 0.18 * (1.0 - gold);
  em += (goldCol * 0.12 + vec3(1.0, 0.85, 0.5) * rimLine * 0.5) * gold * (0.6 + 0.4 * pow(ndv, 2.0));
  // destellos de talla en el filo (centelleo)
  vec3 cp = p * 38.0;
  vec3 ci = floor(cp);
  float hs = sk_hash(ci + 5.0);
  float spot = smoothstep(0.15, 0.0, length(fract(cp) - 0.5 - (sk_hash3(ci + 1.0) - 0.5) * 0.6));
  float tw = pow(max(0.0, sin(uTime * (1.0 + 3.0 * hs) + hs * 40.0 + dot(p, vObj) * 7.0)), 16.0);
  em += vec3(0.85, 0.95, 1.0) * step(0.93, hs) * spot * tw * 2.2 * (1.0 - gold);
  sk_emis += em * step(0.0, dot(p, vObj));
  sk_emis += uPalAccent * pow(rim, 3.0) * 0.12;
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
