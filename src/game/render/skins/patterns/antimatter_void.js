// Antimateria del Vacío — un bloque inerte y pesadísimo de materia exótica, como un meteorito metálico imposible.
// No emite nada: todo es MATERIAL y relieve.
//   · CORTEZA: metal negro-grafito satinado, cubierto de hoyos de fusión (regmagliptos) en relieve, con crestas
//     pulidas por el roce y grano de fundición.
//   · CARAS CORTADAS: varias zonas de borde irregular se han aserrado, pulido y atacado con ácido; dejan ver la red
//     cristalina interior (figuras de Widmanstätten): láminas entrecruzadas de plata violácea con brillo metálico.
// uState (racha) templa el color de las láminas (violeta → azul acero). Baja no ejecuta shader (textura horneada).
export default {
  glsl: /* glsl */ `
// celda más cercana: xyz = vector del punto a su centro, w = distancia a la segunda menos a la primera
vec4 av_cells(vec3 p) {
  vec3 ip = floor(p);
  vec3 fp = fract(p);
  float d1 = 8.0, d2 = 8.0;
  vec3 best = vec3(0.0);
  for (int k = -1; k <= 1; k++)
    for (int j = -1; j <= 1; j++)
      for (int i = -1; i <= 1; i++) {
        vec3 g = vec3(float(i), float(j), float(k));
        vec3 r = g + sk_hash3(ip + g) - fp;
        float d = dot(r, r);
        if (d < d1) { d2 = d1; d1 = d; best = r; }
        else if (d < d2) { d2 = d; }
      }
  return vec4(best, sqrt(d2) - sqrt(d1));
}

// láminas cristalinas en una cara: x = lámina (0..1), y = su borde brillante, z = tono
vec3 av_widman(vec2 uv, float seed) {
  vec3 o = vec3(0.0, 0.0, 0.5);
  for (int k = 0; k < 3; k++) {
    float fk = float(k);
    float a = fk * 1.0472 + seed;
    vec2 dir = vec2(cos(a), sin(a));
    float c = dot(uv, dir) * 13.0 + fk * 3.7;
    float s = dot(uv, vec2(-dir.y, dir.x)) * 3.8;
    float ci = floor(c);
    float h = sk_hash(vec3(ci, floor(s + sk_hash(vec3(ci, fk, 1.0))), fk + 5.0));
    float on = step(0.5, h);
    float x = abs(fract(c) - 0.5);
    float lam = (1.0 - smoothstep(0.25, 0.32, x)) * on;
    float edge = smoothstep(0.2, 0.28, x) * (1.0 - smoothstep(0.3, 0.37, x)) * on;
    o.x = mix(o.x, 1.0, lam);
    o.y = o.y * (1.0 - lam) + edge;
    o.z = mix(o.z, fract(h * 7.0), lam);
  }
  return o;
}

void skinPattern(vec3 p, inout vec4 diffuse) {
  p = normalize(p);
  float heat = clamp(uState / 5.0, 0.0, 1.0);
  vec3 sd = vec3(uSeed * 0.31);

  // ---- corteza: hoyos de fusión
  vec3 warp = (vec3(sk_noise3(p * 3.0 + sd), sk_noise3(p * 3.0 + 4.0), sk_noise3(p * 3.0 + 8.0)) - 0.5) * 0.5;
  vec4 c = av_cells(p * 2.9 + warp + sd);
  float d = length(c.xyz);
  vec3 tg = c.xyz - p * dot(c.xyz, p);                  // hacia el centro del hoyo, sobre la superficie
  float scoop = 1.0 - smoothstep(0.2, 0.7, d);
  float ridge = (1.0 - smoothstep(0.0, 0.22, c.w)) * smoothstep(0.35, 0.65, sk_noise3(p * 7.0 + sd));
  float grain = sk_noise3(p * 26.0 + sd);
  float blotch = sk_fbm3(p * 2.3 + sd, SK_OCT);
  vec3 crust = mix(vec3(0.045, 0.039, 0.052), vec3(0.125, 0.105, 0.13), smoothstep(0.3, 0.68, blotch));
  float pit = smoothstep(0.55, 0.85, sk_noise3(p * 13.0 + sd));      // picaduras
  crust = mix(crust, vec3(0.1, 0.068, 0.05), smoothstep(0.5, 0.75, sk_noise3(p * 4.2 + 9.0 + sd)) * 0.7);   // pátina bronce oscuro
  crust *= (0.8 + 0.4 * grain) * (1.0 - 0.3 * pit);
  crust = mix(crust, vec3(0.2, 0.175, 0.2), ridge * 0.3);
  crust *= 1.0 - 0.6 * scoop * (1.0 - ridge);              // fondo del hoyo en sombra
  float crustRough = 0.78 - 0.34 * ridge + 0.14 * (grain - 0.5);
  vec3 pert = tg * smoothstep(0.0, 0.3, c.w) * 1.15 + sk_noiseGrad(p * 9.0, 0.35) * 0.3 + sk_noiseGrad(p * 24.0, 0.35) * 0.12;

  // ---- caras cortadas y pulidas
  float jag = (sk_noise3(p * 5.0 + sd) - 0.5) * 0.09 + (sk_noise3(p * 17.0) - 0.5) * 0.03;
  vec3 n0 = normalize(vec3(0.15, 0.45, 0.88));
  vec3 n1 = normalize(vec3(0.95, -0.2, -0.2));
  vec3 n2 = normalize(vec3(-0.75, 0.4, -0.52));
  vec3 n3 = normalize(vec3(-0.45, -0.8, 0.4));
  vec3 nf = n0;
  float best = dot(p, n0) - 0.80;
  float m = dot(p, n1) - 0.83; if (m > best) { best = m; nf = n1; }
  m = dot(p, n2) - 0.82; if (m > best) { best = m; nf = n2; }
  m = dot(p, n3) - 0.85; if (m > best) { best = m; nf = n3; }
  best += jag;
  float px = clamp(length(fwidth(p)), 0.001, 0.03);
  float face = smoothstep(-px, px, best);
  float lip = 1.0 - smoothstep(0.006, 0.03, abs(best));

  vec3 u = normalize(cross(nf, vec3(0.1, 1.0, 0.0)));
  vec3 v = cross(nf, u);
  vec3 w = av_widman(vec2(dot(p, u), dot(p, v)), uSeed + nf.x * 3.0);
  vec3 matrix = vec3(0.09, 0.075, 0.14);
  vec3 lamA = mix(vec3(0.27, 0.23, 0.4), vec3(0.2, 0.3, 0.45), heat);
  vec3 lamB = mix(vec3(0.62, 0.57, 0.74), vec3(0.55, 0.68, 0.8), heat);
  vec3 cut = mix(matrix, mix(lamA, lamB, w.z), w.x);
  cut = mix(cut, vec3(0.86, 0.82, 0.96), w.y * 0.8);
  cut *= 0.92 + 0.16 * sk_noise3(p * 55.0);
  float cutRough = mix(0.46, 0.2 + 0.2 * w.z, w.x);

  vec3 col = mix(crust, cut, face);
  col = mix(col, vec3(0.2, 0.175, 0.25), lip * 0.75);      // canto del corte, desgastado
  diffuse.rgb = col;
  sk_dMetal += mix(0.42, 1.0, face) - 0.85;
  sk_dRough += mix(crustRough, cutRough, face) - 0.4;
  // cara casi plana (se nota que está cortada); en la corteza, relieve
  sk_nPert += mix(pert, (nf - p * dot(nf, p)) * 0.6, face);
  sk_nPert += (nf - p * dot(nf, p)) * lip * -1.2;
  sk_emis += cut * face * uImpact * 0.25;
}
`,
  uniforms: {},
  update() {},
  quality: {
    low: { oct: 1 },
    medium: { oct: 2 },
    high: { oct: 3 },
  },
};
