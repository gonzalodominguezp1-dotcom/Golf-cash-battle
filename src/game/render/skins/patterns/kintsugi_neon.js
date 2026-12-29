// Kintsugi Neón — cerámica de laca URUSHI negra, rota y reparada con luz.
// La bola es una pieza lacada en negro profundo (como un cuenco japonés Negoro): se rompió en ESQUIRLAS y se reparó con
// costuras de NEÓN en vez de oro. Cada pieza quedó algo torcida (refleja la luz a su manera) y en los cantos rotos la
// laca gastada deja ver la capa de bermellón de debajo. Las costuras magenta y cian llevan pulsos de luz.
//   uImpact: las costuras se encienden. uState: el neón vira de magenta a cian y gana brillo.
// Baja no ejecuta shader (textura horneada).
export default {
  glsl: /* glsl */ `
void skinPattern(vec3 p, inout vec4 diffuse) {
  p = normalize(p);
  vec3 sd = vec3(uSeed * 0.23);

  // ---- esquirlas y costuras
  vec3 wq = (vec3(sk_noise3(p * 2.1 + sd), sk_noise3(p * 2.1 + 5.0), sk_noise3(p * 2.1 + 9.0)) - 0.5) * 0.45;
  vec3 v = sk_voronoi3((p + wq + sd) * SK_SC_F);
  float wob = 0.6 + 0.8 * sk_noise3(p * 9.0 + sd);              // la junta no es de ancho constante
  float seam = 1.0 - smoothstep(0.022 * wob, 0.062 * wob, v.y);
  float seamCore = 1.0 - smoothstep(0.0, 0.012 * wob, v.y);
  float seamHalo = 1.0 - smoothstep(0.03, 0.2, v.y);
  vec3 off = sk_hash3(vec3(v.z * 71.3, v.z * 29.1, 3.7)) - 0.5;     // cada pieza, algo torcida

  // ---- laca urushi: negro profundo; en los cantos rotos asoma el bermellón gastado
  float grain = sk_noise3(p * 34.0 + sd);
  float cloud = sk_fbm3(p * 3.2 + sd, SK_OCT);
  vec3 body = mix(vec3(0.004, 0.0035, 0.006), vec3(0.016, 0.01, 0.018), smoothstep(0.3, 0.7, cloud));
  body *= 0.75 + 0.5 * v.z;                                          // cada esquirla, un negro distinto
  float wear = (1.0 - smoothstep(0.07, 0.2, v.y)) * smoothstep(0.38, 0.62, sk_noise3(p * 6.5 + 3.0 + sd));
  body = mix(body, vec3(0.2, 0.012, 0.008) * (0.7 + 0.6 * grain), wear);

  // ---- neón: gradiente magenta → cian a lo largo de las costuras, con pulsos viajando
  float s = clamp(uState / 5.0, 0.0, 1.0);
  float g = 0.5 + 0.5 * sin(dot(p, vec3(3.0, 2.0, 4.0)) + uTime * 0.5 + uSeed);
  vec3 neon = mix(uPalAccent, uPalSecondary, clamp(smoothstep(0.3, 0.7, g) * 0.9 + s * 0.5, 0.0, 1.0));
  neon *= 1.0 - 0.22 * neon.g;                                      // el cian no se lava a blanco
  float pulse = 0.65 + 0.35 * sin(uTime * 2.6 + dot(p, vec3(7.0, 5.0, 3.0)) + v.z * 6.0);
  float flash = 1.0 + uImpact * 2.0;

  diffuse.rgb = mix(body, neon * 0.12, seam);
  sk_dRough += seam * 0.15 + wear * 0.2 + (grain - 0.5) * 0.04;
  // pieza torcida y canto biselado
  vec3 tl = off - p * dot(off, p);
  sk_nPert += tl * 0.2 + normalize(cross(p, vec3(0.2, 1.0, 0.1))) * seamHalo * (v.z - 0.5) * 0.3;

  sk_emis += neon * seam * (0.6 + 0.4 * pulse) * (1.0 + 0.3 * s) * flash;
  sk_emis += mix(neon, vec3(1.0), 0.45) * seamCore * (0.15 + 0.35 * pulse) * flash;
  sk_emis += neon * seamHalo * seamHalo * 0.09 * flash;              // la luz se derrama un poco sobre la laca
  vec3 vv = normalize(vViewPosition);
  float rim = 1.0 - clamp(dot(p, vec3(dot(vv, vObjX), dot(vv, vObjY), dot(vv, vObjZ))), 0.0, 1.0);
  sk_emis += vec3(0.07, 0.012, 0.045) * pow(rim, 3.0) * (1.0 - seam);     // recorta la silueta sobre fondos oscuros
}
`,
  uniforms: {},
  update() {},
  quality: {
    low: { sc: 1.8, oct: 1 },
    medium: { sc: 2.0, oct: 2 },
    high: { sc: 2.2, oct: 3 },
  },
};
