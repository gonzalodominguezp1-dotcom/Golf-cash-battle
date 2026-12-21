// Ánima Errante — un espíritu errante dentro de un ópalo lechoso.
// El cuerpo es una esfera de ópalo (lavanda, translúcida, con un resplandor subsuperficial que sube hacia el borde).
// Dentro, en espacio de VISTA (el espíritu no gira con la bola), tres capas de profundidad:
//   · VOLUTAS: brazos en espiral que parten del núcleo y se enroscan, hechos de crestas de ruido (filamentos finos),
//     cada capa con su velocidad, su escala y su tono (violeta, cian y rosa); las lejanas, más pequeñas y tenues.
//   · NÚCLEO: un orbe blanco que RESPIRA, con anillos suaves a su alrededor.
//   · MOTAS: luciérnagas que suben despacio y titilan.
//   · Y ancladas a la SUPERFICIE, constelaciones de estrellas que titilan (estas sí giran con la bola).
// uTime: giro de las volutas, respiración del núcleo (~0,3 Hz), titileo. uImpact: el núcleo estalla en un anillo.
// El ópalo es dieléctrico y semipulido (rough ~0.35). Baja no ejecuta shader (material estándar + canvas).
export default {
  glsl: /* glsl */ `
// Capa de volutas: espiral de N brazos con filamentos de ruido; devuelve intensidad 0..1
float an_arms(vec2 q, float r, float th, float scale, float twist, float spd, float arms, float seed) {
  float rr = r * scale;
  float a = th + twist * pow(rr + 0.05, 0.55) * 3.0 - uTime * spd;
  float spiral = pow(0.5 + 0.5 * sin(arms * a), 3.0);
  vec3 nq = vec3(cos(a) * (1.0 + rr * 2.5), sin(a) * (1.0 + rr * 2.5), rr * 6.0 + seed);
  float fil = 1.0 - abs(sk_fbm3(nq * 1.6 + vec3(0.0, 0.0, uTime * 0.12), SK_NOISE) * 2.0 - 1.0);   // cresta: filamento
  fil = pow(clamp(fil, 0.0, 1.0), 3.0);
  float fade = smoothstep(0.08, 0.22, r) * (1.0 - smoothstep(0.78, 0.98, r));
  return clamp(spiral * 0.55 + fil * spiral * 1.2, 0.0, 1.0) * fade;
}

void skinPattern(vec3 p, inout vec4 diffuse) {
  vec3 nv = normalize(p.x * vObjX + p.y * vObjY + p.z * vObjZ);
  float cz = clamp(nv.z, 0.0, 1.0);
  float rim = 1.0 - cz;
  vec2 q = nv.xy;
  float r = length(q);
  float th = atan(q.y, q.x);
  float front = step(0.0, nv.z);

  // ---- ópalo: lavanda lechosa que se aclara hacia el borde
  diffuse.rgb = uPalBase * (0.55 + 0.25 * sk_noise3(p * 3.0 + uSeed));
  sk_dRough = 0.0;
  sk_dMetal = -1.0;

  // ---- tres capas de volutas con distinta profundidad
  vec3 cViolet = uPalAccent * 1.4;
  vec3 cCyan = uPalSecondary * 1.3;
  vec3 cPink = vec3(1.0, 0.45, 0.8);
  float l1 = an_arms(q, r, th, 1.0, 1.0, 0.12, 5.0, 0.0);                   // cercana
  float l2 = an_arms(q, r, th + 1.1, 1.45, -0.8, -0.07, 4.0, 11.0);         // media
  float l3 = an_arms(q, r, th + 2.3, 2.1, 1.2, 0.05, 6.0, 23.0);            // lejana, pequeña
  vec3 spirit = cViolet * l1 * 1.5 + cCyan * l2 * 1.1 + cPink * l3 * 0.6;
  spirit *= 1.0 + 0.5 * exp(-r * 3.0);

  // ---- núcleo que respira
  float breath = 1.0 + 0.14 * sin(uTime * 1.9);
  float core = exp(-pow(r / (0.12 * breath), 2.0));
  float halo = exp(-r * 3.4);
  float ringA = exp(-pow((r - 0.21 * breath) / 0.016, 2.0)) * 0.5;
  float pulse = exp(-pow((r - (1.0 - uImpact) * 0.9) / 0.05, 2.0)) * uImpact;      // anillo al golpear
  vec3 coreC = vec3(1.0, 0.97, 1.0);

  // ---- motas (luciérnagas que suben)
  vec3 mp = vec3(q * 7.0, 0.0);
  mp.y -= uTime * 0.35;
  vec2 mi = floor(mp.xy);
  float mh = sk_hash(vec3(mi, floor(uSeed)));
  vec2 mo = (vec2(sk_hash(vec3(mi, 3.0)), sk_hash(vec3(mi, 7.0))) - 0.5) * 0.6;
  float mote = smoothstep(0.15, 0.0, length(fract(mp.xy) - 0.5 - mo)) * step(0.82, mh) * (0.5 + 0.5 * sin(uTime * (1.4 + 2.0 * mh) + mh * 40.0)) * (1.0 - smoothstep(0.7, 0.95, r));

  // ---- constelaciones ancladas a la superficie
  vec3 cp = p * SK_STARS_F;
  vec3 ci = floor(cp);
  float sh = sk_hash(ci + 1.0);
  vec3 so = (sk_hash3(ci + 4.0) - 0.5) * 0.6;
  float star = smoothstep(0.12, 0.0, length(fract(cp) - 0.5 - so)) * step(0.9, sh) * (0.55 + 0.45 * sin(uTime * (0.6 + 1.2 * sh) + sh * 30.0));

  vec3 em = (spirit + coreC * (core * 2.4 + halo * 0.35) + cViolet * halo * 0.4 + coreC * ringA + cCyan * pulse * 2.5 + vec3(1.0, 0.9, 1.0) * mote * 1.4) * front;
  em += vec3(0.9, 0.95, 1.0) * star * 1.8;
  // resplandor subsuperficial lavanda hacia el borde
  em += mix(uPalAccent, uPalSecondary, 0.35) * pow(rim, 2.4) * 0.65;
  sk_emis += em;
}
`,
  uniforms: {},
  update() {},
  quality: {
    low: { stars: 24, noise: 1 },
    medium: { stars: 28, noise: 2 },
    high: { stars: 36, noise: 3 },
  },
};
