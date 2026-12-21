// Antimateria del Vacío — cámara de contención de un acelerador de partículas.
// La bola es una jaula de BOBINAS: nueve anillos de acero oscuro por latitud, segmentados y atornillados, con un
// bisel que atrapa la luz. Entre anillo y anillo hay rendijas por las que se ve la antimateria: plasma cian y violeta
// en remolino, que se agita sin parar. Por encima corren las LÍNEAS DE CAMPO MAGNÉTICO (meridianos) con pulsos de luz
// que viajan de polo a polo, y de vez en cuando una chispa de aniquilación blanca estalla en una rendija.
//   uState (racha 0..5): el plasma se vuelve más caliente (más magenta y más brillo) y los pulsos, más rápidos.
//   uImpact: todos los anillos se encienden a la vez. uSpeed: el remolino gira más rápido.
// Material por píxel: anillos = metal oscuro cepillado (rough 0.32); rendijas = vidrio negro dieléctrico.
// Baja no ejecuta shader (material estándar + canvas).
export default {
  glsl: /* glsl */ `
const float AV_N = 9.0;           // anillos entre polos
const float AV_FM = 0.2;          // metalness / roughness base de finish (los dMetal/dRough son relativos)
const float AV_FR = 0.35;

void skinPattern(vec3 p, inout vec4 diffuse) {
  p = normalize(p);
  float lat = asin(clamp(p.y, -1.0, 1.0));
  float lon = atan(p.z, p.x);
  float heat = clamp(uState / 5.0, 0.0, 1.0);

  // ---- bandas por latitud
  float bl = lat / 3.14159265 * AV_N + AV_N * 0.5;
  float bi = floor(bl);
  float bf = fract(bl);                                   // 0..1 dentro de la banda
  float edge = min(bf, 1.0 - bf);                         // 0 en la rendija
  float gap = 1.0 - smoothstep(0.035, 0.075, edge);          // rendija de plasma
  float bevel = smoothstep(0.1, 0.3, edge) * (1.0 - smoothstep(0.3, 0.5, edge));   // 0 .. cresta .. 0

  // ---- segmentos del anillo (menos cerca de los polos) y tornillos
  float cl = max(cos(lat), 0.12);
  float segs = floor(26.0 * cl) + 3.0;
  float su = lon / 6.2831853 * segs + (mod(bi, 2.0) > 0.5 ? 0.5 : 0.0);
  float sfx = fract(su);
  float seam = 1.0 - smoothstep(0.015, 0.045, min(sfx, 1.0 - sfx) / max(cl, 0.3) * 1.6);
  vec2 bolt = vec2((sfx - 0.5) * 6.2831853 * cl / segs * AV_N / 3.14159265, bf - 0.5);   // en unidades de banda: círculo real
  float screw = 1.0 - smoothstep(0.09, 0.115, length(bolt));
  float screwRing = smoothstep(0.09, 0.115, length(bolt)) * (1.0 - smoothstep(0.115, 0.16, length(bolt)));

  // ---- acero cepillado oscuro (la veta va a lo largo del anillo)
  float brush = sk_noise3(vec3(lon * 40.0 * cl, bl * 6.0, bi * 3.0));
  vec3 steel = mix(uPalBase * 0.6, vec3(0.21, 0.2, 0.28), 0.5 + 0.5 * brush);
  steel *= 0.65 + 0.55 * bevel + 0.15 * brush;
  steel = mix(steel, vec3(0.025), seam * 0.8);
  steel = mix(steel, vec3(0.08, 0.07, 0.12), screw * 0.8);
  steel += vec3(0.35, 0.34, 0.42) * screwRing * 0.7;

  // ---- plasma en las rendijas (remolino que gira alrededor del eje)
  float ph = uTime * (0.45 + 0.7 * uSpeed) + bi * 1.3 + uSeed;
  vec3 q = vec3(cos(lon + ph) * 2.4, sin(lon + ph) * 2.4, lat * 3.5 - uTime * 0.25);
  float n = sk_fbm3(q, SK_NOISE);
  vec3 plasma = mix(uPalSecondary * 1.1, mix(uPalAccent * 1.25, vec3(1.0, 0.25, 0.8), heat * 0.7), smoothstep(0.3, 0.7, n));
  float plasmaI = (0.4 + 1.0 * n) * (1.0 + heat * 0.7);

  // ---- líneas de campo magnético: meridianos con pulsos viajando de polo a polo
  float mer = fract(lon / 6.2831853 * 12.0);
  float ml = 1.0 - smoothstep(0.01, 0.03, abs(mer - 0.5) * 2.0 / max(cl, 0.35) * 0.35);
  float mi = floor(lon / 6.2831853 * 12.0);
  float pulse = pow(max(0.0, sin(lat * 7.0 * (mod(mi, 2.0) > 0.5 ? 1.0 : -1.0) - uTime * (2.0 + 2.5 * heat) + mi * 2.1)), 10.0);
  vec3 fieldC = mix(uPalAccent, uPalGlow, 0.5) * 1.4;

  // ---- composición
  diffuse.rgb = mix(steel, vec3(0.005, 0.004, 0.012), gap);
  sk_dMetal += mix(1.0 - AV_FM, -AV_FM, gap);              // anillos metálicos, rendijas dieléctricas
  sk_dRough += mix(0.32 - AV_FR + 0.15 * (1.0 - bevel), 0.0 - AV_FR + 0.04, gap);
  // bisel: la normal se inclina hacia fuera de la cresta (sube y baja por latitud)
  vec3 up = normalize(vec3(-p.x * p.y, 1.0 - p.y * p.y, -p.z * p.y));
  float side = bf < 0.5 ? -1.0 : 1.0;
  sk_nPert += up * side * (1.0 - smoothstep(0.08, 0.3, edge)) * (1.0 - gap) * 0.75;

  sk_emis += plasma * plasmaI * gap * 1.05;
  sk_emis += fieldC * ml * (0.1 + 1.6 * pulse) * (1.0 - gap * 0.5);
  // las rendijas iluminan el borde de los anillos
  sk_emis += plasma * (1.0 - smoothstep(0.075, 0.2, edge)) * (1.0 - gap) * 0.3 * plasmaI;
  // chispas de aniquilación en las rendijas
  vec3 cp = vec3(lon * 3.0, lat * 12.0, floor(uTime * 3.0));
  float hh = sk_hash(floor(cp));
  vec2 lc = fract(cp.xy) - 0.5;
  float spark = smoothstep(0.35, 0.0, length(lc)) * step(0.96, hh) * gap;
  sk_emis += vec3(1.0) * spark * 3.0;
  sk_emis += (uPalAccent + uPalSecondary) * uImpact * (0.5 + 1.5 * gap);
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
