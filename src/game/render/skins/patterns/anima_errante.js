// Ánima Errante — un espíritu errante dentro de un ópalo lechoso, en volumen (360°).
// El cuerpo es una esfera de ópalo (lavanda translúcida con resplandor subsuperficial que sube hacia el borde). Dentro hay un
// VOLUMEN 3D en espacio de objeto (gira con la bola): cada píxel integra, a lo largo del rayo de vista que atraviesa la esfera,
//   · VOLUTAS: filamentos (crestas de ruido 3D) enroscados en espiral alrededor del eje, más apretados cerca del núcleo; cian y
//     violeta cerca del centro, rosa hacia fuera. Se ven con profundidad: los de delante tapan y mezclan con los de atrás.
//   · NÚCLEO: un orbe blanco que RESPIRA (~0,3 Hz) con un anillo suave, visible desde cualquier ángulo.
//   · LUCIÉRNAGAS: motas que suben despacio y titilan, repartidas por el volumen.
//   · Y ancladas a la SUPERFICIE, constelaciones de estrellas que titilan.
// uTime: giro de las volutas y respiración. uImpact: una onda esférica sale del núcleo.
// El ópalo es dieléctrico y semipulido (rough ~0.34). Baja no ejecuta shader (material estándar + canvas).
export default {
  glsl: /* glsl */ `
vec3 an_rotY(vec3 x, float a) {
  float c = cos(a), s = sin(a);
  return vec3(x.x * c - x.z * s, x.y, x.x * s + x.z * c);
}

void skinPattern(vec3 p, inout vec4 diffuse) {
  p = normalize(p);
  vec3 vv = normalize(vViewPosition);
  vec3 vObj = normalize(vec3(dot(vv, vObjX), dot(vv, vObjY), dot(vv, vObjZ)));
  float ndv = dot(p, vObj);
  float rim = 1.0 - clamp(ndv, 0.0, 1.0);
  float chord = 2.0 * max(ndv, 0.0);

  // ---- ópalo
  diffuse.rgb = uPalBase * (0.1 + 0.08 * sk_noise3(p * 3.0 + uSeed));
  sk_dRough = 0.0;
  sk_dMetal = -1.0;

  vec3 cViolet = uPalAccent * 1.5;
  vec3 cCyan = uPalSecondary * 1.4;
  vec3 cPink = vec3(1.0, 0.4, 0.78);

  // ---- integración de las volutas a lo largo del rayo
  vec3 acc = vec3(0.0);
  float motes = 0.0, wave = 0.0;
  float dt = chord / float(SK_SAMP);
  for (int k = 0; k < 10; k++) {
    if (k >= SK_SAMP) break;
    float t = (float(k) + 0.5) / float(SK_SAMP) * chord;
    vec3 x = p - vObj * t;
    float rk = length(x);
    float swirl = uTime * 0.22 + 3.2 * (1.0 - rk) * (1.0 - rk) + uSeed * 0.1;
    vec3 xr = an_rotY(x, swirl);
    float fil = 1.0 - abs(sk_fbm3(xr * 2.4 + vec3(0.0, uTime * 0.07, 3.0), SK_NOISE) * 2.0 - 1.0);   // cresta = filamento
    fil = pow(clamp(fil, 0.0, 1.0), 9.0);
    float arm = pow(0.5 + 0.5 * sin(5.0 * atan(xr.z, xr.x) + rk * 9.0 - uTime * 0.5), 2.0);          // brazos en espiral
    arm = mix(0.35, arm, smoothstep(0.12, 0.34, length(xr.xz)));                                      // sin pellizco en el eje
    float fade = smoothstep(0.12, 0.3, rk) * (1.0 - smoothstep(0.72, 0.97, rk));
    float I = (fil * (0.25 + 1.5 * arm) + 0.015 * arm) * fade;
    float cm = smoothstep(0.25, 0.7, sk_noise3(xr * 1.6 + 8.0));
    vec3 c = mix(mix(cCyan, cViolet, smoothstep(0.2, 0.6, rk)), cPink, cm * smoothstep(0.35, 0.8, rk));
    acc += c * I * 1.1;
    // luciérnagas
    vec3 mp = x * 7.0 + vec3(0.0, -uTime * 0.4, 0.0);
    vec3 mi = floor(mp);
    float mh = sk_hash(mi + floor(uSeed));
    vec3 mo = (sk_hash3(mi + 2.0) - 0.5) * 0.5;
    motes += smoothstep(0.18, 0.0, length(fract(mp) - 0.5 - mo)) * step(0.94, mh) * (0.5 + 0.5 * sin(uTime * (1.4 + 2.0 * mh) + mh * 40.0)) * (1.0 - smoothstep(0.7, 0.95, rk));
    // onda al golpear
    wave += exp(-pow((rk - (1.0 - uImpact) * 0.95) / 0.05, 2.0)) * uImpact;
  }
  acc *= dt / 0.3;
  motes *= dt / 0.5;
  wave *= dt / 0.5;

  // ---- núcleo que respira: distancia mínima del rayo al centro
  float tc = clamp(dot(p, vObj), 0.0, chord);
  float bpar = length(p - vObj * tc);
  float breath = 1.0 + 0.14 * sin(uTime * 1.9);
  float vis = smoothstep(0.0, 0.2, chord);
  float core = exp(-pow(bpar / (0.11 * breath), 2.0)) * vis;
  float halo = exp(-bpar * 3.6) * vis;
  float ringA = exp(-pow((bpar - 0.2 * breath) / 0.016, 2.0)) * 0.45 * vis;
  vec3 coreC = vec3(1.0, 0.96, 1.0);

  // ---- constelaciones ancladas a la superficie
  vec3 cp = p * SK_STARS_F;
  vec3 ci = floor(cp);
  float sh = sk_hash(ci + 1.0);
  vec3 so = (sk_hash3(ci + 4.0) - 0.5) * 0.6;
  float star = smoothstep(0.12, 0.0, length(fract(cp) - 0.5 - so)) * step(0.9, sh) * (0.55 + 0.45 * sin(uTime * (0.6 + 1.2 * sh) + sh * 30.0));

  vec3 em = acc + coreC * (core * 1.9 + halo * 0.14) + cViolet * halo * 0.22 + coreC * ringA + cCyan * wave * 2.2 + vec3(1.0, 0.9, 1.0) * motes * 1.2;
  em *= step(0.0, ndv);
  em += vec3(0.9, 0.95, 1.0) * star * 1.6;
  // resplandor subsuperficial lavanda hacia el borde
  em += mix(uPalAccent, uPalSecondary, 0.35) * pow(rim, 2.6) * 0.3;
  sk_emis += em;
}
`,
  uniforms: {},
  update() {},
  quality: {
    low: { stars: 24, noise: 1, samp: 5 },
    medium: { stars: 28, noise: 2, samp: 7 },
    high: { stars: 36, noise: 3, samp: 10 },
  },
};
