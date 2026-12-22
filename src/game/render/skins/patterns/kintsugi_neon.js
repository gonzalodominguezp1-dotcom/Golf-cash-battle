// Kintsugi Neón — porcelana Ming rota y reparada con luz.
// La bola es una pieza de porcelana blanca vidriada, pintada en azul de cobalto al estilo Ming: nubes de tinta con
// acumulación oscura en el borde del trazo, bandas concéntricas y una hilera de puntos. Se rompió en ESQUIRLAS y se
// reparó con costuras de NEÓN en vez de laca y oro: cada pieza quedó ligeramente desplazada (su pintura no encaja
// del todo con la vecina y su normal está algo torcida), y por las juntas corre luz magenta y cian con pulsos.
// El vidriado lleva una craquelé finísima. Las costuras son metálicas con un núcleo blanco-caliente y un halo.
//   uImpact: las costuras se encienden al máximo. uState: el neón vira de magenta a cian y gana brillo.
// Material por píxel: porcelana = dieléctrico pulido; costuras = metal. Baja no ejecuta shader.
export default {
  glsl: /* glsl */ `
const float KN_FM = 0.0;
const float KN_FR = 0.1;

void skinPattern(vec3 p, inout vec4 diffuse) {
  p = normalize(p);
  vec3 sd = vec3(uSeed * 0.23);

  // ---- esquirlas y costuras
  vec3 wq = (vec3(sk_noise3(p * 2.1 + sd), sk_noise3(p * 2.1 + 5.0), sk_noise3(p * 2.1 + 9.0)) - 0.5) * 0.45;
  vec3 v = sk_voronoi3((p + wq + sd) * SK_SC_F);
  float wob = 0.5 + 0.9 * sk_noise3(p * 9.0 + sd);              // la junta no es de ancho constante
  float seam = 1.0 - smoothstep(0.025 * wob, 0.085 * wob, v.y);
  float seamCore = 1.0 - smoothstep(0.0, 0.016 * wob, v.y);
  float seamHalo = 1.0 - smoothstep(0.03, 0.22, v.y);
  vec3 off = sk_hash3(vec3(v.z * 71.3, v.z * 29.1, 3.7)) - 0.5;     // desplazamiento propio de la pieza
  vec3 pc = p + off * 0.16;                                         // pintura desfasada respecto a la vecina

  // ---- pintura cobalto: nubes de tinta, bandas, puntos
  float lat = asin(clamp(pc.y, -1.0, 1.0));
  vec3 qw = vec3(sk_fbm3(pc * 2.3 + sd, 2), sk_fbm3(pc * 2.3 + 6.0, 2), sk_fbm3(pc * 2.3 + 11.0, 2)) - 0.5;
  float cloud = sk_fbm3(pc * 2.6 + qw * 1.8 + sd, SK_OCT);
  float ink = smoothstep(0.52, 0.59, cloud);                        // masa del trazo
  float pile = smoothstep(0.52, 0.545, cloud) * (1.0 - smoothstep(0.545, 0.61, cloud));   // acumulación oscura del borde
  float band = 0.0;
  band += (1.0 - smoothstep(0.012, 0.028, abs(abs(lat) - 0.34)));
  band += (1.0 - smoothstep(0.01, 0.022, abs(abs(lat) - 0.4))) * 0.8;
  band += (1.0 - smoothstep(0.016, 0.034, abs(abs(lat) - 1.02)));
  vec3 dp = vec3(atan(pc.z, pc.x) * 14.0, lat * 14.0, 0.0);
  float dots = (1.0 - smoothstep(0.16, 0.24, length(fract(dp.xy) - 0.5))) * (1.0 - smoothstep(0.03, 0.06, abs(abs(lat) - 0.62) - 0.07)) * step(abs(abs(lat) - 0.62), 0.07);
  float paint = clamp(ink * 0.85 + band + dots, 0.0, 1.0);
  vec3 cobalt = mix(vec3(0.02, 0.07, 0.4), vec3(0.005, 0.02, 0.18), pile + 0.35 * (1.0 - ink));
  cobalt *= 0.88 + 0.24 * sk_noise3(pc * 60.0);

  // ---- porcelana: vidriado blanco con craquelé
  float cr = 1.0 - smoothstep(0.0, 0.01, abs(sk_fbm3((p + sd) * 14.0, 2) - 0.5) - 0.0);
  vec3 glaze = vec3(0.93, 0.95, 0.97) * (0.96 + 0.06 * sk_noise3(p * 30.0));
  glaze = mix(glaze, vec3(0.62, 0.68, 0.76), cr * 0.35);
  vec3 body = mix(glaze, cobalt, paint);
  body *= 1.0 - 0.28 * smoothstep(0.1, 0.0, v.y);                    // arista rota: sombra en el borde de la pieza

  // ---- neón: gradiente magenta → cian a lo largo de las costuras, con pulsos viajando
  float s = clamp(uState / 5.0, 0.0, 1.0);
  float g = 0.5 + 0.5 * sin(dot(p, vec3(3.0, 2.0, 4.0)) + uTime * 0.5 + uSeed);
  vec3 neon = mix(uPalAccent, uPalSecondary, clamp(smoothstep(0.3, 0.7, g) * 0.9 + s * 0.5, 0.0, 1.0));
  float pulse = 0.65 + 0.35 * sin(uTime * 2.6 + dot(p, vec3(7.0, 5.0, 3.0)) + v.z * 6.0);
  float flash = 1.0 + uImpact * 2.0;

  diffuse.rgb = mix(body, vec3(0.04), seam * 0.9);
  sk_dMetal += seam - KN_FM;
  sk_dRough += seam * 0.12 - KN_FR * 0.0;
  // pieza torcida y arista biselada
  vec3 tl = off - p * dot(off, p);
  sk_nPert += tl * 0.28 + normalize(cross(p, vec3(0.2, 1.0, 0.1))) * seamHalo * (v.z - 0.5) * 0.35;
  sk_nPert += vec3(sk_noise3(p * 8.0 + 1.0) - 0.5, sk_noise3(p * 8.0 + 4.0) - 0.5, sk_noise3(p * 8.0 + 8.0) - 0.5) * 0.04;

  sk_emis += neon * seam * (2.2 + 1.6 * pulse) * (1.0 + 0.5 * s) * flash;
  sk_emis += mix(neon, vec3(1.0), 0.55) * seamCore * (0.7 + 0.6 * pulse) * flash;
  sk_emis += neon * seamHalo * 0.35 * (0.5 + 0.5 * pulse) * (1.0 - paint * 0.3) * flash;
}
`,
  uniforms: {},
  update() {},
  quality: {
    low: { sc: 2.0, oct: 1 },
    medium: { sc: 2.3, oct: 2 },
    high: { sc: 2.6, oct: 3 },
  },
};
