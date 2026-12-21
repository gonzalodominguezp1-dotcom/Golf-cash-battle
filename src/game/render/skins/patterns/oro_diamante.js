// Oro y Diamante: joyería de alta gama. La bola es un mosaico de celdas de Voronoi separadas por una junta de niel
// negro. ~58 % son placas de oro 24K bruñido, abombadas, con chaflán biselado (el filo que atrapa la luz) y un
// guilloché grabado en círculos concéntricos; el ~42 % son gemas de talla brillante: una mesa plana en el centro y
// dos coronas de facetas en abanico, cada una con su propia inclinación, de modo que al rodar la bola cada faceta
// refleja el estudio por su cuenta y destella. Las aristas de talla son líneas de plata; el «fuego» del diamante
// es un tinte prismático distinto por faceta y un resplandor interno que sube cuando la faceta mira a cámara.
//   · Un barrido de luz cálida recorre el oro cada pocos segundos (más rápido con la velocidad de la bola).
//   · uImpact: destello general al golpear.
// Material por píxel: el oro es metálico y el diamante dieléctrico y casi espejo (sk_dMetal / sk_dRough);
// la inclinación de cada faceta y de cada chaflán va por sk_nPert, no por textura.
// Baja no compila shader: usa el canvas `camo_oro_diamante` de skinArt.js.

const glsl = /* glsl */ `
// Celda de Voronoi 3D con su centro: xyz = centro (coords escaladas), w = id (0..1); d1 = distancia al centro,
// edge = d2 - d1 (0 en la junta entre celdas).
vec4 og_cell(vec3 x, out float d1, out float edge) {
  vec3 ip = floor(x);
  vec3 fp = fract(x);
  float b1 = 8.0, b2 = 8.0;
  vec3 bc = vec3(0.0);
  for (int k = -1; k <= 1; k++)
    for (int j = -1; j <= 1; j++)
      for (int i = -1; i <= 1; i++) {
        vec3 g = vec3(float(i), float(j), float(k));
        vec3 o = sk_hash3(ip + g);
        vec3 r = g + o - fp;
        float d = dot(r, r);
        if (d < b1) { b2 = b1; b1 = d; bc = ip + g + o; }
        else if (d < b2) { b2 = d; }
      }
  d1 = sqrt(b1);
  edge = sqrt(b2) - d1;
  return vec4(bc, sk_hash(bc * 1.37 + 5.1));
}

void skinPattern(vec3 p, inout vec4 diffuse) {
  p = normalize(p);
  vec3 sh = vec3(uSeed * 0.37);
  vec3 x = p * SK_SC_F + sh;
  float d1, edge;
  vec4 cell = og_cell(x, d1, edge);
  float id = cell.w;
  float isDia = step(0.58, id);

  // Base tangente de la celda (la dirección de su centro) y vector del punto al centro, sobre la esfera.
  vec3 cd = normalize(cell.xyz - sh);
  vec3 e1 = normalize(cross(cd, vec3(0.0, 1.0, 0.17)));
  vec3 e2 = cross(cd, e1);
  vec3 rel = x - cell.xyz;
  vec3 relT = rel - p * dot(rel, p);
  float len = length(relT);
  vec3 outward = relT / (len + 1e-3);

  // Dirección de la cámara en espacio de objeto, para el destello por faceta.
  vec3 vv = normalize(vViewPosition);
  vec3 vObj = vec3(dot(vv, vObjX), dot(vv, vObjY), dot(vv, vObjZ));

  // ---------------- ORO ----------------
  float brush = sk_fbm3(p * 9.0 + id * 11.0, 2);
  vec3 gold = mix(uPalBase * 0.62, uPalBase * 1.12, 0.25 + 0.75 * brush);
  gold = mix(gold, vec3(1.0, 0.86, 0.5), 0.14 * smoothstep(0.5, 0.0, len));   // la cúpula, más clara
  float bevel = 1.0 - smoothstep(0.03, 0.17, edge);                            // chaflán del filo
  float ring = sin(len * 64.0 + id * 40.0);
  float engr = SK_ENG_F * smoothstep(0.82, 1.0, ring) * smoothstep(0.14, 0.34, edge) * smoothstep(0.05, 0.2, len);
  gold *= 1.0 + 0.32 * bevel;
  gold = mix(gold, uPalBase * 0.28, engr * 0.8);
  vec3 goldN = outward * (0.16 * len + 0.85 * bevel);                         // plato abombado + biselado

  // ---------------- DIAMANTE ----------------
  float ang = atan(dot(relT, e2), dot(relT, e1)) * 0.15915494 + 0.5;          // 0..1 alrededor de la celda
  float fa = ang * SK_FAC_F + id * SK_FAC_F;
  float fi = floor(fa);
  float ff = fract(fa);
  float rn = clamp(len / 0.62, 0.0, 0.999);
  float ringI = floor(rn * 2.0);
  float h = sk_hash(vec3(fi, ringI, id * 17.0 + 3.3));
  float table = 1.0 - smoothstep(0.09, 0.14, len);                            // mesa plana central
  float ac = (fi + 0.5) / SK_FAC_F * 6.2831853;
  vec3 dirF = e1 * cos(ac) + e2 * sin(ac);
  vec3 diaN = dirF * (0.34 + 0.3 * ringI) * (0.75 + 0.5 * h) * (1.0 - table);
  float cutL = 1.0 - smoothstep(0.0, 0.05, min(ff, 1.0 - ff) + 0.5 * table);
  float cut = clamp(cutL + 0.6 * (1.0 - smoothstep(0.0, 0.03, abs(rn * 2.0 - 1.0))), 0.0, 1.0);
  vec3 fire = 0.5 + 0.5 * cos(6.2831853 * (h + vec3(0.0, 0.33, 0.67)));
  vec3 ice = mix(uPalAccent * 0.75, uPalAccent * 0.12, h * h);                 // facetas claras y oscuras: da profundidad de gema
  vec3 dia = mix(ice, fire * 0.55, 0.12 + 0.2 * step(0.82, h));                // un fuego sutil; solo algunas facetas lo sacan entero
  dia = mix(dia, vec3(0.95, 0.98, 1.0), cut * 0.7);                           // aristas de plata

  // ---------------- mezcla ----------------
  diffuse.rgb = mix(gold, dia, isDia);
  vec3 nPlus = mix(goldN, diaN, isDia);
  sk_nPert += nPlus;

  // Junta de niel: surco negro y mate entre celdas.
  float groove = 1.0 - smoothstep(0.012, 0.05, edge);
  diffuse.rgb = mix(diffuse.rgb, vec3(0.012, 0.01, 0.008), groove);
  sk_nPert -= outward * groove * 0.5;

  sk_dMetal += -isDia * 1.0 - groove * 0.85;
  sk_dRough += isDia * -0.25 + (1.0 - isDia) * (engr * 0.28 - bevel * 0.06) + groove * 0.5;

  // ---------------- luz propia ----------------
  vec3 nF = normalize(p + nPlus);
  float face = max(0.0, dot(nF, vObj));
  // Gema: la faceta que mira a cámara se enciende (parpadeo propio) con el color de su fuego.
  float tw = 0.55 + 0.45 * sin(uTime * (1.6 + 2.2 * h) + h * 40.0);
  float flash = smoothstep(0.9, 1.0, face);
  sk_emis += isDia * (fire * (0.05 + 0.18 * pow(1.0 - abs(dot(nF, vObj)), 2.0)) + mix(vec3(1.0), fire, 0.45) * flash * tw * 1.6) * (1.0 - groove);
  // Barrido de luz cálida que cruza el oro.
  vec3 sw = normalize(vec3(0.62, 0.48, 0.62));
  float sweepPos = fract(uTime * (0.1 + 0.2 * uSpeed) + id * 0.0) * 2.8 - 1.4;
  float band = exp(-pow((dot(p, sw) - sweepPos) * 4.2, 2.0));
  sk_emis += (1.0 - isDia) * vec3(1.0, 0.82, 0.48) * band * (0.12 + 0.5 * bevel) * (1.0 - groove);
  if (SK_SPK > 0) sk_emis += isDia * vec3(1.0) * band * flash * 2.0;           // las gemas centellean con el barrido
  // Calidez base del oro (un metal pulido en un entorno oscuro se vería oliváceo).
  sk_emis += (1.0 - isDia) * gold * 0.07 * (1.0 - groove);
  // Golpe.
  sk_emis += uPalGlow * uImpact * (0.25 + 0.6 * isDia) * (1.0 - groove);
}
`;

export default {
  glsl,
  uniforms: {},
  update() {},
  quality: {
    low: { sc: 4, fac: 5, spk: 0, eng: 0 },
    medium: { sc: 4.2, fac: 6, spk: 0, eng: 1 },
    high: { sc: 4.6, fac: 8, spk: 1, eng: 1 },
  },
};
