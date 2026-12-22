// Ónix Veteado — ónix negro profundo pulido, casi espejo, con vetas de mármol blanco y polvo de oro.
// Las vetas son líneas de cresta de un ruido deformado a dos escalas (fluyen, se bifurcan y se afinan), con halo
// gris translúcido en el borde y capilares finos. Escamas de oro (celdas 3D, con normal propia) que centellean
// según el ángulo de vista, más abundantes junto a las vetas. Negro: dieléctrico muy pulido; mármol: algo más
// mate y claro; oro: metal.
export default {
  glsl: /* glsl */ `
float ox_ridge(vec3 q, float w) {
  float n = sk_noise3(q);
  return 1.0 - smoothstep(0.0, w, abs(n - 0.5));
}

void skinPattern(vec3 p, inout vec4 diffuse) {
  p = normalize(p);
  vec3 vv = normalize(vViewPosition);
  vec3 vObj = vec3(dot(vv, vObjX), dot(vv, vObjY), dot(vv, vObjZ));
  float ndv = clamp(dot(p, vObj), 0.05, 1.0);
  vec3 sd = vec3(uSeed * 0.23);

  // ---- vetas fluidas: dominio doblemente deformado
  vec3 w1 = (vec3(sk_noise3(p * 1.5 + sd), sk_noise3(p * 1.5 + sd + 5.0), sk_noise3(p * 1.5 + sd + 9.0)) - 0.5) * 1.6;
  vec3 q = p * 1.3 + w1 * 0.9 + sd;
  float mainV = ox_ridge(q, 0.014 + 0.04 * smoothstep(0.3, 0.7, sk_noise3(p * 2.0 + sd + 70.0)));                  // vena principal
  float halo = ox_ridge(q, 0.16) * 0.5;
  vec3 w2 = (vec3(sk_noise3(p * 5.0 + sd + 2.0), sk_noise3(p * 5.0 + sd + 7.0), sk_noise3(p * 5.0 + sd + 12.0)) - 0.5) * 0.6;
  float v2 = ox_ridge(p * 2.6 + w1 * 0.9 + w2 * 0.6 + sd + 20.0, 0.022);                    // vetas secundarias
  float v3 = ox_ridge(p * 9.0 + w1 + w2 * 1.5 + sd + 40.0, 0.04) * step(0.62, sk_noise3(p * 3.0 + sd + 50.0)) * 0.6;  // capilares
  float mask2 = smoothstep(0.35, 0.65, sk_noise3(p * 2.2 + sd + 60.0));
  float vein = clamp(mainV + v2 * mask2 * 0.8 + v3 * 0.5, 0.0, 1.0);
  float haloAll = clamp(halo + mainV * 0.3, 0.0, 1.0);

  // ---- colores
  vec3 black = mix(vec3(0.012, 0.012, 0.016), uPalBase * 1.5, 0.5);
  black += vec3(0.03, 0.03, 0.04) * sk_fbm3(p * 5.0 + sd, SK_OCT);                    // nubecitas grises casi invisibles
  vec3 marble = mix(vec3(0.62, 0.6, 0.57), uPalAccent, 0.5 + 0.5 * sk_noise3(p * 12.0 + sd));
  vec3 body = mix(black, vec3(0.16, 0.16, 0.17), haloAll * 0.7 * (1.0 - vein));
  body = mix(body, marble, vein);

  // ---- polvo de oro: escamas en celdas 3D, más densas cerca de las venas
  float dens = 0.74 - 0.2 * (haloAll + vein);
  float gold = 0.0, glint = 0.0;
  vec3 gN = vec3(0.0);
  for (int k = 0; k < 2; k++) {
    vec3 gp = p * (k == 0 ? 26.0 : 55.0) + sd + float(k) * 13.0;
    vec3 gi = floor(gp);
    float h = sk_hash(gi);
    vec3 off = (sk_hash3(gi + 3.0) - 0.5) * 0.6;
    float d = length(fract(gp) - 0.5 - off);
    float r = (k == 0 ? 0.36 : 0.26) * (0.6 + 0.6 * sk_hash(gi + 8.0));
    float on = step(dens, h) * (k == 0 ? 1.0 : 0.8);
    float m = (1.0 - smoothstep(r * 0.6, r, d)) * on;
    gold = max(gold, m);
    // cada escama tiene su propia orientación: destella cuando refleja hacia cámara
    vec3 fn = normalize(sk_hash3(gi + 11.0) - 0.5);
    float al = pow(max(0.0, dot(normalize(fn + p), vObj)), 6.0);
    float tw = pow(max(0.0, sin(uTime * (0.8 + 2.0 * h) + h * 90.0 + dot(fn, vObj) * 9.0)), 6.0);
    glint += m * (0.15 + al * 1.4 + tw * 1.2);
    gN += fn * m;
  }
  vec3 goldC = mix(uPalSecondary, vec3(1.0, 0.82, 0.38), 0.5);
  body = mix(body, goldC * 0.8, gold * (1.0 - vein * 0.4));

  diffuse.rgb = body;
  // acabado: finish rough 0.14, metal 0
  sk_dRough += vein * 0.12 + haloAll * 0.04 - gold * 0.08;
  sk_dMetal += gold * 1.0;
  sk_nPert += gN * 0.35 + sk_noiseGrad(p * 20.0 + sd, 0.05) * 0.01;

  // ---- emisión: destellos dorados, translucidez fría del mármol, onda de impacto
  float rim = 1.0 - ndv;
  sk_emis += goldC * glint * 0.9;
  sk_emis += vec3(0.5, 0.55, 0.65) * vein * (0.03 + 0.05 * rim);
  float wave = exp(-pow((p.y - (1.0 - uImpact) * 2.2 + 1.1) * 4.0, 2.0)) * uImpact;
  sk_emis += (uPalGlow * 0.6 + goldC * 0.4) * wave * (0.4 + vein * 0.6);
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
