// Lava — corteza de basalto y obsidiana sobre un corazón de magma.
// Placas voronoi que derivan despacio: cada placa es basalto rugoso y oscuro o vidrio volcánico pulido (obsidiana
// que refleja el entorno). Entre placas se abren grietas de magma fundido con gradiente blanco-amarillo → naranja →
// rojo → carbón, con ondas de calor que corren por ellas y un resplandor que se filtra bajo la corteza. Del magma
// saltan brasas. uSpeed agita el pulso y abre las grietas; uImpact provoca una erupción (grietas ensanchadas + destello).
// Material por píxel: obsidiana = casi espejo (rough ~0.06), basalto = mate (rough ~0.7), magma = rugoso y emisivo.
// Baja no ejecuta shader (material estándar + canvas).

const glsl = /* glsl */ `
const float LV_FM = 0.2;
const float LV_FR = 0.3;

vec3 lv_magma(float t) {
  t = clamp(t, 0.0, 1.0);
  vec3 c = mix(vec3(0.05, 0.0, 0.0), vec3(0.85, 0.07, 0.01), smoothstep(0.0, 0.3, t));
  c = mix(c, vec3(1.0, 0.36, 0.03), smoothstep(0.25, 0.6, t));
  c = mix(c, vec3(1.0, 0.82, 0.25), smoothstep(0.55, 0.88, t));
  c = mix(c, vec3(1.0, 0.97, 0.8), smoothstep(0.88, 1.0, t));
  return c;
}

void skinPattern(vec3 p, inout vec4 diffuse) {
  p = normalize(p);
  vec3 sd = p + vec3(uSeed * 0.27);
  float T = uTime;
  float act = clamp(uSpeed * 0.5, 0.0, 1.0);

  // ---- placas: voronoi con deriva lenta, dominio deformado para bordes irregulares
  vec3 wv = vec3(sk_noise3(sd * 2.3 + T * 0.03), sk_noise3(sd * 2.3 + 5.2 - T * 0.025), sk_noise3(sd * 2.3 + 9.1)) - 0.5;
  vec3 q = sd * 2.7 + wv * 0.55 + vec3(T * 0.02, 0.0, -T * 0.015);
  vec3 vor = sk_voronoi3(q);
  float edge = vor.y;                    // distancia a la arista
  float cid = vor.z;
  float glassy = step(0.55, fract(cid * 7.31 + uSeed * 0.1));   // placa de obsidiana vs basalto

  // ---- grietas: ancho que respira con el pulso y se abre con la erupción / velocidad
  float pulse = 0.5 + 0.5 * sin(T * 1.5 + sk_noise3(sd * 3.0) * 8.0);
  float flow = sk_noise3(sd * 6.0 + vec3(0.0, -T * 0.5, 0.0));
  float w = 0.068 + 0.02 * pulse + 0.03 * act + 0.1 * uImpact;
  float crack = 1.0 - smoothstep(0.0, w, edge + (flow - 0.5) * 0.05);
  crack *= crack;
  float core = 1.0 - smoothstep(0.0, w * 0.4, edge + (flow - 0.5) * 0.03);   // centro blanco-caliente
  float halo = 1.0 - smoothstep(0.0, w * 3.0, edge);                          // calor filtrado bajo la corteza

  // ondas de calor: bandas luminosas que viajan por la red de grietas
  float wave = 0.5 + 0.5 * sin(dot(sd, vec3(3.1, 2.3, 1.7)) * 4.0 - T * (1.8 + act * 2.5) + cid * 6.28);
  float heat = clamp(crack * (0.55 + 0.45 * wave) + core * 0.5, 0.0, 1.0);
  heat = clamp(heat * (0.85 + 0.3 * pulse) + uImpact * crack, 0.0, 1.0);

  // ---- superficie de las placas
  float grain = sk_fbm3(sd * 9.0, SK_OCT);
  float fine = sk_noise3(sd * 38.0);
  vec3 basalt = mix(vec3(0.045, 0.035, 0.035), vec3(0.15, 0.10, 0.085), grain);
  basalt *= 0.75 + 0.5 * fine;
  basalt = mix(basalt, uPalBase * 0.8, 0.15);
  // vetas de óxido incandescentes tenues dentro del basalto
  float seam = 1.0 - smoothstep(0.0, 0.03, abs(sk_fbm3(sd * 5.0 + 3.0, 2) - 0.5));
  vec3 obsid = mix(vec3(0.008, 0.006, 0.012), vec3(0.03, 0.015, 0.03), grain);
  vec3 plate = mix(basalt, obsid, glassy);

  vec3 lavaCol = lv_magma(heat);
  float lm = smoothstep(0.05, 0.3, crack);
  diffuse.rgb = mix(plate, lavaCol * 0.6, lm);

  // ---- material
  float rou = mix(mix(0.72 - grain * 0.15, 0.05, glassy), 0.55, lm);
  float met = mix(mix(0.05, 0.6, glassy), 0.0, lm);
  sk_dMetal += met - LV_FM;
  sk_dRough += rou - LV_FR;

  // ---- relieve: grano del basalto, bordes de placa levantados, magma ondulante
  sk_nPert += sk_noiseGrad(sd * 12.0, 0.03) * 0.04 * (1.0 - glassy) * (1.0 - lm);
  float lip = smoothstep(w * 1.2, w * 0.2, edge) * (1.0 - lm);
  sk_nPert += sk_noiseGrad(sd * 20.0, 0.04) * (0.06 * lip + 0.05 * lm);

  // ---- luz propia
  vec3 vv = normalize(vViewPosition);
  vec3 vObj = vec3(dot(vv, vObjX), dot(vv, vObjY), dot(vv, vObjZ));
  float ndv = clamp(dot(p, vObj), 0.0, 1.0);
  float fr = pow(1.0 - ndv, 2.0);
  sk_emis += lavaCol * lm * (0.9 + 0.9 * pulse + 1.2 * act) * (0.35 + 0.9 * heat);
  sk_emis += vec3(1.0, 0.85, 0.4) * core * wave * (0.6 + 1.5 * uImpact);
  sk_emis += vec3(0.9, 0.18, 0.02) * halo * (1.0 - lm) * (0.12 + 0.15 * pulse) * (0.4 + 0.6 * wave);
  sk_emis += seam * glassy * 0.0 + vec3(0.7, 0.12, 0.01) * seam * (1.0 - glassy) * (1.0 - lm) * 0.18 * (0.5 + 0.5 * pulse);
  // la obsidiana atrapa luz de fuego en su borde de Fresnel
  sk_emis += vec3(0.9, 0.2, 0.03) * fr * (0.05 + 0.12 * halo) * (0.5 + 0.5 * glassy);

  // ---- brasas
  if (SK_SPK > 0) {
    vec3 cp = p * 24.0 + vec3(0.0, -T * 0.6, 0.0);
    vec3 ci = floor(cp);
    float hh = sk_hash(ci + floor(uSeed));
    vec3 off = (sk_hash3(ci + 3.7) - 0.5) * 0.6;
    float spot = smoothstep(0.17, 0.0, length(fract(cp) - 0.5 - off));
    float tw = pow(max(0.0, sin(T * (1.3 + 2.5 * hh) + hh * 60.0)), 8.0);
    sk_emis += vec3(1.0, 0.55, 0.12) * step(0.72, hh) * tw * spot * (0.25 + halo * 2.0 + uImpact) * 3.0;
  }
}
`;

export default {
  glsl,
  uniforms: {},
  update() {},
  quality: {
    low: { oct: 1, spk: 0 },
    medium: { oct: 2, spk: 0 },
    high: { oct: 3, spk: 1 },
  },
};
