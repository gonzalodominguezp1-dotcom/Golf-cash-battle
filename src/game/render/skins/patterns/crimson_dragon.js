// Dragón Carmesí — armadura de escamas de dragón: placas obsidiana-carmesí biseladas con filo metálico pulido que atrapa la
// luz, brasas incandescentes en las juntas que respiran, una cresta de espinas dorsal, calor que sube desde abajo (aliento)
// y un OJO de dragón con párpado escamoso, iris de fibras y pupila rasgada que se abre cuando la bola lleva > 3 s parada.
// Las placas «respiran» con uSpeed (se erizan) y uImpact (estallan en brasa). Constantes de material = finish de la skin.

const STILL_AFTER = 3.0; // s parada antes de abrir el ojo
const STILL_SPEED = 0.02; // (uSpeed 0..1) por debajo de esta velocidad cuenta como parada

const glsl = /* glsl */ `
// Voronoi propio: d1 (a la semilla), edge (d2-d1 ≈ distancia a la junta), id y vector hacia el centro de la placa.
void dr_voronoi(vec3 p, out float d1o, out float edge, out float id, out vec3 toC) {
  vec3 ip = floor(p);
  vec3 fp = fract(p);
  float d1 = 8.0, d2 = 8.0;
  vec3 best = vec3(0.0);
  float bid = 0.0;
  for (int k = -1; k <= 1; k++)
    for (int j = -1; j <= 1; j++)
      for (int i = -1; i <= 1; i++) {
        vec3 g = vec3(float(i), float(j), float(k));
        vec3 o = sk_hash3(ip + g);
        vec3 r = g + 0.5 + 0.42 * (o - 0.5) - fp;
        float d = dot(r, r);
        if (d < d1) { d2 = d1; d1 = d; best = r; bid = o.x; }
        else if (d < d2) { d2 = d; }
      }
  d1o = sqrt(d1);
  edge = sqrt(d2) - d1o;
  id = bid;
  toC = best;
}

void skinPattern(vec3 p, inout vec4 diffuse) {
  p = normalize(p);
  const float F_ROUGH = 0.28;
  const float F_METAL = 0.7;
  const vec3 OBSIDIAN = vec3(0.012, 0.002, 0.004);
  const vec3 EMBER = vec3(1.0, 0.30, 0.02);
  const vec3 HOT = vec3(1.0, 0.72, 0.18);
  vec3 vv = normalize(vViewPosition);
  vec3 vObj = normalize(vec3(dot(vv, vObjX), dot(vv, vObjY), dot(vv, vObjZ)));
  float ndv = clamp(dot(p, vObj), 0.0, 1.0);
  float rim = 1.0 - ndv;
  float breath = 0.5 + 0.5 * sin(uTime * 1.5707963); // ciclo de 4 s
  float live = clamp(uSpeed, 0.0, 1.0);

  // --- escamas: filas estiradas en Y
  vec3 q = vec3(p.x, p.y * 0.8, p.z) * SK_SCALE_F + vec3(uSeed * 0.731, uSeed * 0.377, uSeed * 0.529);
  float d1, edge, id;
  vec3 toC;
  dr_voronoi(q, d1, edge, id, toC);

  float dome = 1.0 - smoothstep(0.0, 0.62, d1);
  float groove = 1.0 - smoothstep(0.0, 0.06, edge);               // junta fina
  float bevel = smoothstep(0.0, 0.2, edge) * (1.0 - smoothstep(0.2, 0.42, edge)); // anillo biselado de la placa
  float lip = smoothstep(0.075, 0.115, edge) * (1.0 - smoothstep(0.115, 0.17, edge)); // filo metálico justo tras la junta

  vec3 down = normalize(vec3(0.0, -1.0, 0.0) - p * (-p.y));
  vec3 tangC = -toC - dot(-toC, p) * p;
  float tl = length(tangC);
  float facing = tl > 1e-4 ? dot(tangC / tl, down) : 0.0;          // +1 punta (abajo), -1 raíz
  float edgeNear = smoothstep(0.16, 0.55, d1);
  float tip = max(facing, 0.0) * edgeNear;
  float root = max(-facing, 0.0) * edgeNear;

  // --- aliento: calor que sube desde el polo inferior, con turbulencia
  float heatN = sk_noise3(q * 0.9 + vec3(0.0, -uTime * 0.35, uSeed));
  float heat = smoothstep(0.15, -0.95, p.y + 0.25 * (heatN - 0.5));
  heat = heat * heat;

  // --- cresta dorsal: una línea de espinas en un meridiano (eje del objeto)
  float spineA = atan(p.z, p.x) - uSeed * 0.7;
  float ridgeD = abs(sin(spineA * 0.5)) ; // 0 en el meridiano
  float ridge = 1.0 - smoothstep(0.02, 0.07, ridgeD);
  float spikes = 0.5 + 0.5 * sin(p.y * 38.0);
  ridge *= smoothstep(0.35, 0.9, spikes) * 0.7 + 0.3;

  // --- color: obsidiana carmesí; placas con gradiente raíz oscura -> punta viva
  vec3 crim = mix(vec3(0.05, 0.0015, 0.008), vec3(0.28, 0.006, 0.025), id);
  vec3 col = mix(OBSIDIAN * 2.0, crim, 0.15 + 0.5 * dome);
  col = mix(col, crim * 1.6 + uPalAccent * 0.1, tip * 0.8);
  col = mix(col, OBSIDIAN, clamp(root * 0.7 + groove, 0.0, 1.0));
  col = mix(col, vec3(0.5, 0.12, 0.06) * 0.5, lip * 0.5);       // filo de bronce
  col = mix(col, vec3(0.03, 0.004, 0.006), ridge * 0.8);         // espinas negras

#if SK_FINE == 1
  float g = sk_noise3(p * 95.0 + id * 13.0);
  col *= 0.82 + 0.36 * g;
  sk_dRough += (g - 0.5) * 0.08;
#endif
  diffuse.rgb = col;

  // --- material: placas pulidas-metálicas con filo espejo; juntas y raíces ásperas
  sk_dMetal = (0.98 - F_METAL) * (0.1 * dome + 0.9 * lip + 0.3 * tip) - 0.4 * groove - 0.1 * root;
  sk_dRough = (0.07 - F_ROUGH) * (0.9 * lip + 0.3 * tip) + 0.14 * dome + 0.22 * groove + 0.1 * root;

  // --- brasas: juntas latiendo + cuarteado incandescente; más vivas con velocidad
  float vein = step(0.55, id) * (0.5 + 0.5 * sin(uTime * 1.9 + id * 40.0));
  float flick = 0.65 + 0.35 * sk_noise3(q * 2.6 + vec3(uTime * 0.7, 0.0, -uTime * 0.45));
  float emberAmt = (0.2 + 0.35 * breath + 0.5 * vein) * (0.75 + 0.9 * live) + heat * 1.2;
  vec3 emberCol = mix(EMBER, HOT, heat * 0.35 + 0.1 * breath);
  sk_emis += emberCol * groove * emberAmt * flick * 0.95;
  sk_emis += EMBER * root * 0.2 * emberAmt;                         // resplandor bajo la escama de arriba
  sk_emis += EMBER * heat * (0.3 + 0.4 * breath) * (0.2 + 0.8 * (1.0 - dome)) * 0.8;
  sk_emis += EMBER * lip * heat * 0.9;                                // el filo se pone al rojo cerca del fuego
  sk_emis += uPalAccent * tip * 0.08;
  sk_emis += EMBER * ridge * (0.3 + 0.4 * breath) * 0.25;
  sk_emis += emberCol * (groove + lip * 0.6) * uImpact * 3.0;

  // brasas sueltas que flotan sobre la superficie
  vec3 sc = p * 30.0 + vec3(0.0, -uTime * 0.6, 0.0);
  float hs = sk_hash(floor(sc));
  float spark = step(0.992, hs) * smoothstep(0.34, 0.05, length(fract(sc) - 0.5)) * (0.5 + 0.5 * sin(uTime * 4.0 + hs * 90.0));
  sk_emis += HOT * spark * (0.4 + heat) * 2.0;

#if SK_NRM == 1
  float k = (0.45 + 0.8 * live) * (SK_Q == 2 ? 1.0 : 0.85);
  sk_nPert += tangC * k * (1.0 - groove);
  sk_nPert += down * (tip * 0.5 + 0.05) * (0.6 + 0.6 * live);
  sk_nPert -= tangC * groove * 0.6;
  sk_nPert += p * ridge * 0.4;
#endif

  // borde: chispa carmesí rasante
  sk_emis += uPalAccent * pow(rim, 4.0) * 0.25 * (0.6 + 0.4 * breath);

#if SK_EYE == 1
  // --- Ojo de dragón (se abre al llevar > 3 s parada); posición según semilla
  {
    float a = uSeed * 2.399;
    vec3 E = normalize(vec3(sin(a) * 0.55, 0.32, cos(a) * 0.8 + 0.2));
    if (dot(p, E) > 0.72) {
      vec3 T = normalize(cross(E, vec3(0.0, 1.0, 0.0)));
      vec3 B = cross(E, T);
      vec3 dd = p - E;
      float bx = dot(dd, T) / 0.2;
      float by = dot(dd, B) / 0.2;
      // rendija almendrada: apertura vertical según uEye
      float op = max(uEye, 0.0);
      float lidShape = abs(bx);
      float lidOpen = (1.0 - lidShape * lidShape) * 0.62 * op;       // semialtura de la apertura en cada x
      float inside = step(abs(bx), 1.0) * smoothstep(0.0, 0.02, lidOpen - abs(by));
      float rimAround = 1.0 - smoothstep(0.0, 0.5, length(vec2(bx * 0.8, by)) - 0.9);   // zona de párpado
      // párpado: placas oscuras con filo carmesí alrededor, siempre presente (ojo cerrado = grieta brillante)
      float crack = (1.0 - smoothstep(0.0, 0.035, abs(abs(by) - max(lidOpen, 0.015)))) * step(abs(bx), 1.0);
      float lidZone = smoothstep(1.3, 0.85, length(vec2(bx * 0.75, by * 1.3)));
      diffuse.rgb = mix(diffuse.rgb, vec3(0.02, 0.003, 0.005), lidZone * 0.8);
      sk_emis += EMBER * crack * (0.6 + 0.4 * breath) * lidZone * 1.4;
      if (inside > 0.01) {
        float rr = length(vec2(bx, by * 1.0 / max(0.55, 1.0)));
        // iris: fibras radiales, ámbar-rojo
        float ang = atan(by, bx);
        float fib = 0.6 + 0.4 * sin(ang * 22.0 + sk_noise3(vec3(ang * 3.0, rr * 6.0, uSeed)) * 3.0);
        vec3 iris = mix(vec3(0.9, 0.06, 0.005), vec3(1.0, 0.5, 0.06), smoothstep(0.9, 0.2, rr)) * fib;
        // pupila rasgada vertical
        float slit = 1.0 - smoothstep(0.06, 0.13, abs(bx) + 0.18 * abs(by) * abs(by));
        float contract = 0.8 + 0.2 * sin(uTime * 0.9);
        slit *= smoothstep(0.62, 0.45, abs(by) * contract / max(op, 0.2) * 0.9);
        diffuse.rgb = mix(diffuse.rgb, iris * 0.3, inside);
        diffuse.rgb = mix(diffuse.rgb, vec3(0.0), slit * inside);
        sk_emis += iris * inside * (1.0 - slit) * op * (1.0 + 0.5 * breath);
        // anillo exterior del iris más brillante y brillo especular del globo
        sk_emis += EMBER * inside * smoothstep(0.55, 0.9, rr) * 0.6 * op;
        vec2 gl = vec2(bx + 0.28, by - 0.22);
        sk_emis += vec3(1.0, 0.95, 0.85) * inside * exp(-dot(gl, gl) * 90.0) * 2.0 * op;
        sk_nPert *= 1.0 - inside;
        sk_dRough = mix(sk_dRough, 0.02 - F_ROUGH, inside);
        sk_dMetal = mix(sk_dMetal, 0.0 - F_METAL, inside);
      }
    }
  }
#endif
}
`;

export default {
  glsl,
  uniforms: {
    uEye: { value: 0 }, // apertura del ojo 0..1
    uStillT: { value: 0 }, // segundos parada
  },
  update(u, t, dt, ctx) {
    const step = Math.min(dt || 0, 0.1);
    if ((ctx?.speed ?? 0) < STILL_SPEED) u.uStillT.value += step;
    else u.uStillT.value = 0;
    const target = u.uStillT.value > STILL_AFTER ? 1 : 0;
    const rate = target > u.uEye.value ? 1.6 : 6; // se abre despacio, se cierra rápido
    u.uEye.value += (target - u.uEye.value) * Math.min(1, step * rate);
    if (Math.abs(target - u.uEye.value) < 0.002) u.uEye.value = target;
  },
  quality: {
    low: { scale: 3.4, nrm: 0, eye: 0, fine: 0 },
    medium: { scale: 3.6, nrm: 1, eye: 1, fine: 0 },
    high: { scale: 4.2, nrm: 1, eye: 1, fine: 1 },
  },
};
