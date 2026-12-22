// Galaxia — una galaxia espiral completa dentro de un cristal negro-violeta, en volumen (360°).
// El interior es un volumen 3D en espacio de OBJETO (gira con la bola). Cada píxel traza el rayo de vista a través de la
// esfera (entra por el punto de la superficie y sale por el lado opuesto) y acumula, de delante hacia atrás con absorción:
//   · DISCO: brazos espirales logarítmicos (2 brazos + ramal) en un disco inclinado, adelgazado hacia fuera; cúmulos azules
//     de estrellas jóvenes en los brazos, población vieja ámbar hacia el centro, modulados con ruido 3D para dar grumos.
//   · CARRILES DE POLVO: bandas oscuras junto al borde interior de cada brazo que TAPAN lo que hay detrás (la absorción es
//     real: se ve la galaxia atravesar su propio polvo según el ángulo de vista).
//   · NEBULOSAS: bolsas de emisión magenta / cian / ámbar que flotan por encima y por debajo del disco.
//   · NÚCLEO: bulbo blanco-ámbar muy brillante con halo y anillo, visible desde cualquier ángulo.
//   · CAMPO ESTELAR: 3 capas de estrellas puntuales a distinta profundidad (paralaje real) con temperatura de color propia,
//     titileo y destello en cruz en las más brillantes.
//   · uSpeed: el disco gira más deprisa. uImpact: el núcleo y las estrellas se encienden.
// El cristal es dieléctrico y pulido; todo el efecto va en emisión HDR (el bloom del juego lo recoge).
export default {
  glsl: /* glsl */ `
// Eje del disco (inclinado) y base del plano
const vec3 GX_N = vec3(0.2873, 0.9285, 0.2358);

// Estrellas sobre una cáscara esférica de radio R dentro del cristal: el rayo la corta en dos puntos (cara cercana y lejana) y
// en cada uno se busca la estrella de su celda (cáscaras a distinta profundidad = paralaje real). Las lejanas se atenúan por el polvo.
vec3 gx_star(vec3 q, float cell, float dens, float seed) {
  vec3 ic = floor(q * cell);
  vec3 h = sk_hash3(ic + seed);
  if (h.x > dens) return vec3(0.0);
  vec3 c = (ic + 0.3 + 0.4 * sk_hash3(ic + seed + 17.0)) / cell;
  float dist = length(q - c);
  float tw = 0.65 + 0.35 * sin(uTime * (1.5 + 4.0 * h.y) + h.z * 40.0);
  float mag = pow(h.y, 2.5) * 2.2 + 0.7;
  float core = exp(-pow(dist * cell / 0.1, 2.0)) * 3.2 + exp(-pow(dist * cell / 0.17, 2.0)) * 0.3;
  vec3 tint = mix(vec3(0.55, 0.75, 1.3), vec3(1.4, 0.9, 0.5), smoothstep(0.35, 0.85, h.z));
  return mix(tint, vec3(1.2), 0.35) * core * mag * tw;
}
vec3 gx_shell(vec3 O, vec3 d, float R, float cell, float dens, float seed, float farK) {
  float b = dot(O, d);
  float disc = b * b - (dot(O, O) - R * R);
  if (disc <= 0.0) return vec3(0.0);
  float sq = sqrt(disc);
  vec3 q1 = O + d * (-b - sq);
  vec3 q2 = O + d * (-b + sq);
  return gx_star(q1, cell, dens, seed) + gx_star(q2, cell, dens, seed + 3.0) * farK;
}

void skinPattern(vec3 p, inout vec4 diffuse) {
  p = normalize(p);
  vec3 vv = normalize(vViewPosition);
  vec3 vObj = normalize(vec3(dot(vv, vObjX), dot(vv, vObjY), dot(vv, vObjZ)));
  float ndv = dot(p, vObj);
  float rim = 1.0 - clamp(ndv, 0.0, 1.0);
  float chord = 2.0 * max(ndv, 0.0);                    // longitud del recorrido dentro de la esfera
  vec3 dv = -vObj;                                      // el rayo entra por p y sigue en -vObj

  float rot = uTime * (0.10 + 0.22 * clamp(uSpeed, 0.0, 1.0)) + uSeed;
  float cr = cos(rot), sr = sin(rot);
  vec3 T1 = normalize(cross(GX_N, vec3(1.0, 0.0, 0.2)));
  vec3 T2 = cross(GX_N, T1);

  vec3 em = vec3(0.0);
  float T = 1.0;                                        // transmitancia acumulada (polvo)
  float dt = chord / float(SK_STEPS);
  float jit = 0.15 + 0.7 * sk_hash(vec3(gl_FragCoord.xy, 3.0));

  for (int i = 0; i < SK_STEPS; i++) {
    float t = (float(i) + jit) * dt;
    vec3 x = p + dv * t;
    float r2 = dot(x, x);
    if (r2 > 0.96) continue;
    float h = dot(x, GX_N);
    vec3 xp = x - GX_N * h;
    float rho = length(xp);
    float th = atan(dot(xp, T2), dot(xp, T1)) - rot;
    // brazos espirales logarítmicos (2 brazos)
    float ph = th * 2.0 - log(rho + 0.04) * 3.1;
    float arm = pow(0.5 + 0.5 * cos(ph), 4.0);
    float armLo = pow(0.5 + 0.5 * cos(ph - 0.75), 3.0);                 // carril de polvo, desplazado
    float spur = pow(0.5 + 0.5 * cos(th * 3.0 - log(rho + 0.04) * 4.2 + 1.7), 5.0) * 0.45;
    float thick = 0.035 + 0.19 * exp(-rho * rho * 22.0);                // bulbo hinchado, disco fino
    float vert = exp(-pow(h / thick, 2.0));
    float fall = exp(-rho * 2.3) * smoothstep(0.93, 0.62, rho);
    float n1 = sk_fbm3(x * 5.0 + vec3(0.0, 0.0, uSeed), SK_NOISE);       // grumos / cúmulos
    float lumps = 0.6 + 0.9 * smoothstep(0.25, 0.75, n1);
    float dens = (arm + spur) * vert * fall * lumps;
    // color: ámbar viejo al centro, azul joven fuera, cúmulos rosados HII en los brazos
    float yo = smoothstep(0.1, 0.5, rho);
    vec3 cOld = vec3(1.5, 0.78, 0.36);
    vec3 cYoung = mix(vec3(0.3, 0.5, 1.6), uPalAccent * 1.5, 0.35);
    vec3 col = mix(cOld, cYoung, yo);
    col = mix(col, vec3(1.7, 0.4, 0.8), smoothstep(0.68, 0.95, n1) * arm * 0.5);
    em += col * dens * dt * 3.4 * T;
    // polvo: oscurece lo que hay detrás
    float dust = armLo * vert * smoothstep(0.08, 0.3, rho) * smoothstep(0.9, 0.5, rho) * (0.5 + 0.9 * n1);
    T *= exp(-dust * dt * 9.0);
    // nebulosa de emisión fuera del plano (magenta / cian / ámbar)
    float nb = sk_noise3(x * 2.4 + vec3(3.0, 1.0, uSeed * 0.3) + 0.15 * vec3(cr, 0.0, sr));
    float neb = smoothstep(0.62, 0.92, nb) * smoothstep(0.95, 0.4, r2) * (0.35 + 0.65 * (1.0 - vert));
    vec3 nc = mix(mix(uPalSecondary * 1.1, vec3(1.4, 0.25, 0.8), smoothstep(0.45, 0.75, nb + 0.3 * x.x)), vec3(1.3, 0.7, 0.25), smoothstep(0.7, 0.95, nb));
    em += nc * neb * dt * 0.4 * T;
  }

  // ---- núcleo: distancia mínima del rayo al centro (visible desde cualquier ángulo)
  float tc = clamp(dot(p, vObj), 0.0, chord);
  float bpar = length(p - vObj * tc);
  float body = smoothstep(0.0, 0.15, chord);
  float coreP = exp(-pow(bpar / 0.055, 2.0));
  float coreH = exp(-bpar * 5.0);
  float ring = exp(-pow((bpar - 0.12) / 0.018, 2.0));
  vec3 core = vec3(1.0, 0.95, 0.85) * coreP * 2.6 + vec3(1.0, 0.72, 0.4) * coreH * 0.6 + uPalGlow * ring * 0.35;
  em += core * body * (1.0 + 0.5 * uImpact + 0.08 * sin(uTime * 1.7));

  // ---- campo estelar en cáscaras de profundidad (paralaje real)
  vec3 st = gx_shell(p, dv, 0.9, 10.0, 0.4, 1.0, 0.5 * T);
  st += gx_shell(p, dv, 0.62, 9.0, 0.4, 5.0, 0.5 * T);
  if (SK_Q >= 1) st += gx_shell(p, dv, 0.38, 8.0, 0.35, 9.0, 0.4 * T);
  em += st * (1.0 + 0.7 * uImpact) * body;

  // fondo: velo de polvo cósmico violeta (da cuerpo al vacío)
  float veil = sk_fbm3(p * 1.8 - vObj * chord * 0.5 + vec3(0.0, uTime * 0.02, 0.0), 2);
  em += uPalAccent * veil * veil * 0.08 * body;

  // ---- cristal: casi negro, con borde de nebulosa
  diffuse.rgb = uPalBase * 0.08;
  sk_dMetal = 0.0;
  sk_dRough = 0.0;
  sk_emis += em * step(0.0, ndv) * 0.9;
  diffuse.rgb *= 1.0 - 0.5 * rim;
  sk_emis += mix(uPalAccent, uPalSecondary, 0.4) * pow(rim, 3.0) * 0.55;
}
`,
  uniforms: {},
  update() {},
  quality: {
    low: { steps: 6, noise: 1 },
    medium: { steps: 8, noise: 2 },
    high: { steps: 12, noise: 3 },
  },
};
