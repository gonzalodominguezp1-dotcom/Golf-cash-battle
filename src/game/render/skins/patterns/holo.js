// Prisma Holo — lámina holográfica de coleccionista.
// Cromo negro partido en ESQUIRLAS (celdas de Voronoi), cada una con su propia inclinación, de modo que al girar la bola
// o mover la cámara cada esquirla refleja un color distinto: el tono sale del ángulo entre su normal y la mirada, más
// un desfase propio, como en las cartas holográficas. Sobre las esquirlas, una REJILLA DE DIFRACCIÓN de líneas muy
// finas que desplaza el tono, rayos tipo «starburst» que salen de los polos, aristas blancas biseladas y un
// brillo de purpurina que centellea. El color va en el albedo del metal (el reflejo del estudio sale teñido) y en una
// emisión suave para que se lea también en sombra; la iridiscencia física del material suma película fina.
// uImpact: el arcoíris se desplaza de golpe. uSpeed: el barrido de color corre más. Baja no ejecuta shader.
export default {
  glsl: /* glsl */ `
vec3 ho_rainbow(float h) {
  return 0.5 + 0.5 * cos(6.2831853 * (h + vec3(0.0, 0.33, 0.67)));
}

void skinPattern(vec3 p, inout vec4 diffuse) {
  p = normalize(p);
  vec3 vv = normalize(vViewPosition);
  vec3 vObj = vec3(dot(vv, vObjX), dot(vv, vObjY), dot(vv, vObjZ));
  vec3 sd = vec3(uSeed * 0.19);

  // ---- esquirlas
  vec3 v = sk_voronoi3((p + sd) * SK_SC_F);
  float edge = 1.0 - smoothstep(0.0, 0.09, v.y);
  float edgeSharp = 1.0 - smoothstep(0.0, 0.025, v.y);
  vec3 tilt = (sk_hash3(vec3(v.z * 91.7, v.z * 37.3, 5.0)) - 0.5);
  tilt -= p * dot(tilt, p);                                   // inclinación tangente
  vec3 nF = normalize(p + tilt * 0.9);

  // ---- rejilla de difracción: líneas finas orientadas distinto en cada esquirla
  float ang = v.z * 6.2831853;
  vec3 axis = normalize(vec3(cos(ang), sin(ang * 1.7), sin(ang)));
  float grate = sin(dot(p, axis) * 150.0 + v.z * 40.0);
  float fine = 1.0 - smoothstep(0.02, 0.07, fwidth(dot(p, axis) * 150.0) * 0.1);   // se desvanece si no hay píxeles

  // ---- tono: ángulo normal-mirada + desfase de esquirla + barrido + rejilla
  float viewTerm = dot(nF, vObj);
  float sweep = uTime * (0.04 + 0.15 * uSpeed) + uImpact * 0.5;
  float hue = v.z * 0.55 + viewTerm * 1.25 + sweep + 0.1 * grate * fine + 0.25 * sk_fbm3(p * 2.0 + sd, 2);
  vec3 rb = mix(vec3(0.82), ho_rainbow(hue), 0.62);                 // arcoíris pastel
  // solo se enciende la esquirla bien orientada (cambia al girar): el resto queda en cromo oscuro
  float lit = 0.18 + 0.82 * smoothstep(0.35, 0.92, abs(viewTerm) + 0.22 * sin(v.z * 24.0 + uTime * 0.5));

  // ---- starburst: rayos desde los polos
  float lon = atan(p.z, p.x);
  float ray = pow(abs(sin(lon * 9.0 + sk_noise3(p * 3.0) * 1.5)), 14.0) * smoothstep(0.5, 0.95, abs(p.y));
  vec3 rbRay = ho_rainbow(hue + 0.35);

  diffuse.rgb = mix(vec3(0.05, 0.05, 0.07), rb * 0.8, lit);
  diffuse.rgb = mix(diffuse.rgb, rbRay * 0.9, ray * 0.55);
  diffuse.rgb = mix(diffuse.rgb, vec3(0.9, 0.95, 1.0), edgeSharp * 0.9);

  // ---- material y relieve
  sk_dMetal += 0.0;
  sk_dRough += -0.04 + 0.1 * (1.0 - fine * (0.5 + 0.5 * grate)) + edge * 0.05;
  sk_nPert += tilt * 0.8 + normalize(cross(p, axis) + vec3(1e-4)) * grate * fine * 0.07;
  vec3 eT = normalize(cross(p, vec3(0.1, 1.0, 0.3)));
  sk_nPert += eT * edge * 0.35;                               // bisel de la arista

  // ---- luz propia
  sk_emis += rb * lit * (0.08 + 0.3 * pow(max(0.0, viewTerm), 6.0));
  sk_emis += rbRay * ray * 0.35;
  sk_emis += vec3(1.0) * edgeSharp * 0.55;
  // purpurina
  vec3 cp = p * 40.0;
  vec3 ci = floor(cp);
  float hs = sk_hash(ci + 2.0);
  vec3 off = (sk_hash3(ci + 6.0) - 0.5) * 0.6;
  float spot = smoothstep(0.16, 0.0, length(fract(cp) - 0.5 - off));
  float tw = pow(max(0.0, sin(uTime * (1.4 + 3.0 * hs) + hs * 50.0 + viewTerm * 8.0)), 12.0);
  sk_emis += ho_rainbow(hs * 3.0 + hue) * step(0.9, hs) * tw * spot * 2.6;
}
`,
  uniforms: {},
  update() {},
  quality: {
    low: { sc: 3.4 },
    medium: { sc: 3.8 },
    high: { sc: 4.4 },
  },
};
