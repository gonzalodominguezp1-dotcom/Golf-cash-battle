// Turquesa Pulida — cabujón de turquesa persa con matriz de telaraña.
// Cuerpo azul-verde con nubes de tono (cielo ↔ verde menta), matriz marrón-negra en red de venas finas (Voronoi
// deformado, con ramificaciones y grosor variable), vetillas de óxido más tenues, pequeñas inclusiones de pirita
// (puntos metálicos dorados que centellean) y brillo sedoso: un reflejo anisótropo cambiante (chatoyancia) que
// recorre la piedra al girar. Pulido: rough bajo en la piedra, un poco más alto en la matriz porosa.
export default {
  glsl: /* glsl */ `
const float TQ_FR = 0.2;

void skinPattern(vec3 p, inout vec4 diffuse) {
  p = normalize(p);
  vec3 vv = normalize(vViewPosition);
  vec3 vObj = vec3(dot(vv, vObjX), dot(vv, vObjY), dot(vv, vObjZ));
  float ndv = clamp(dot(p, vObj), 0.05, 1.0);
  vec3 sd = vec3(uSeed * 0.31);

  // ---- tono de la piedra: azul cielo ↔ verde, con nubes y fino veteado lechoso
  float cl = sk_fbm3(p * 2.2 + sd, SK_OCT);
  float cl2 = sk_noise3(p * 7.0 + sd + 4.0);
  vec3 sky = vec3(0.03, 0.46, 0.72);
  vec3 grn = vec3(0.16, 0.68, 0.46);
  vec3 body = mix(sky, grn, smoothstep(0.3, 0.7, cl));
  body = mix(body, uPalBase, 0.12);
  body = mix(body, vec3(0.02, 0.3, 0.5), smoothstep(0.55, 0.85, sk_noise3(p * 1.6 + sd + 30.0)) * 0.5);
  body = mix(body, vec3(0.62, 0.9, 0.88), smoothstep(0.55, 0.9, cl2) * 0.35);     // zonas lechosas
  body *= 0.8 + 0.35 * sk_noise3(p * 15.0 + sd);                                   // grano de la piedra

  // ---- matriz en telaraña: aristas de un Voronoi deformado
  vec3 w = (vec3(sk_noise3(p * 4.0 + sd), sk_noise3(p * 4.0 + sd + 5.0), sk_noise3(p * 4.0 + sd + 9.0)) - 0.5) * 0.35;
  vec3 v1 = sk_voronoi3((p + w) * SK_SC_F + sd);
  float wid = 0.03 + 0.07 * sk_noise3(p * 6.0 + sd + 2.0);                         // grosor variable
  float web = 1.0 - smoothstep(wid * 0.4, wid, v1.y);
  float keep = smoothstep(0.28, 0.5, sk_noise3(p * 3.0 + sd + 11.0));               // la red aparece por zonas
  web *= keep;
  vec3 v2 = sk_voronoi3((p + w * 1.4) * SK_SC_F * 2.3 + sd + 3.0);                  // red fina secundaria
  float web2 = (1.0 - smoothstep(0.008, 0.03, v2.y)) * smoothstep(0.55, 0.8, sk_noise3(p * 4.0 + sd + 21.0));
  float blot = smoothstep(0.72, 0.85, sk_fbm3(p * 3.5 + sd + 40.0, 3)) * keep;
  float mat = clamp(web + web2 * 0.7 + blot * 0.8, 0.0, 1.0);
  vec3 matC = mix(vec3(0.16, 0.09, 0.04), vec3(0.03, 0.025, 0.02), sk_noise3(p * 20.0 + sd));
  matC = mix(matC, uPalSecondary * 0.6, 0.25);
  body = mix(body, matC, mat * 0.95);
  // halo de óxido alrededor de las venas
  body = mix(body, body * vec3(0.8, 0.78, 0.6), (1.0 - smoothstep(wid, wid * 3.5, v1.y)) * keep * 0.45 * (1.0 - mat));

  // ---- pirita: puntitos dorados metálicos
  vec3 cp = p * 46.0 + sd;
  vec3 ci = floor(cp);
  float hs = sk_hash(ci + 3.0);
  vec3 off = (sk_hash3(ci + 7.0) - 0.5) * 0.55;
  float pr = 0.18 + 0.14 * sk_hash(ci + 1.0);
  float py = (1.0 - smoothstep(pr * 0.6, pr, length(fract(cp) - 0.5 - off))) * step(0.82, hs);
  body = mix(body, vec3(0.95, 0.75, 0.3), py);

  // ---- brillo sedoso (chatoyancia): reflejo anisótropo que cambia con el ángulo de vista
  float band = sk_noise3(vec3(dot(p, vObj) * 3.0, dot(p, vec3(0.3, 1.0, 0.2)) * 9.0, 0.0) + sd);
  float silk = pow(smoothstep(0.35, 0.95, sk_noise3(p * 18.0 * vec3(1.0, 0.25, 1.0) + vObj * 2.0 + sd)), 2.0);
  float rim = 1.0 - ndv;

  diffuse.rgb = body;
  sk_dRough += mat * 0.35 - 0.04 + (1.0 - mat) * silk * -0.03;
  sk_dMetal += py * 0.9;
  sk_dRough -= py * 0.12;
  vec3 gn = sk_noiseGrad(p * 9.0 + sd, 0.05);
  sk_nPert += gn * 0.018 + normalize(cross(p, vec3(0.3, 1.0, 0.2))) * web * 0.05;

  // ---- emisión: transluz verdeazulada, seda y destellos de pirita
  sk_emis += vec3(0.05, 0.45, 0.5) * (0.07 + 0.08 * cl) * (1.0 - mat) * (0.7 + 0.8 * rim);
  sk_emis += vec3(0.5, 0.95, 0.9) * silk * (1.0 - mat) * (0.06 + 0.18 * band) * (0.5 + rim);
  float tw = pow(max(0.0, sin(uTime * (1.2 + 3.0 * hs) + hs * 50.0 + dot(p, vObj) * 6.0)), 10.0);
  sk_emis += vec3(1.0, 0.82, 0.4) * py * (0.2 + tw * 2.4);
  float wave = exp(-pow((p.y - (1.0 - uImpact) * 2.2 + 1.1) * 4.0, 2.0)) * uImpact;
  sk_emis += uPalGlow * wave * 0.5;
}
`,
  uniforms: {},
  update() {},
  quality: {
    low: { sc: 3, oct: 1 },
    medium: { sc: 3.4, oct: 2 },
    high: { sc: 3.8, oct: 3 },
  },
};
