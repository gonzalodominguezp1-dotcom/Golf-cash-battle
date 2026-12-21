// Horizonte de Sucesos — un Gargantúa de bolsillo.
// Vidrio negro sin una pizca de luz propia, con TRES firmas de un agujero negro:
//   · DISCO DE ACRECIÓN por el ecuador: plasma en rotación kepleriana (el interior gira más rápido), con turbulencia en
//     espiral y gradiente de temperatura (blanco-azulado al borde interno → naranja → rojo oscuro hacia fuera). Efecto Doppler: el
//     lado que se acerca brilla mucho más que el que se aleja.
//   · IMÁGENES LENTEADAS: la luz del disco que se curva sobre y bajo el horizonte, como dos arcos finos sobre los polos.
//   · ANILLO DE FOTONES: un aro blanco muy fino en el borde de la silueta (fresnel invertido) con un halo de color.
// Más, estrellas del fondo estiradas cerca del anillo. uState (racha 0..5) vira el color del disco de oro a rosa a violeta;
// uImpact lanza una llamarada del disco. El cuerpo es dieléctrico y espejo (brillo de estudio sobre el vidrio negro).
// Baja no ejecuta shader (material estándar + canvas).
export default {
  glsl: /* glsl */ `
void skinPattern(vec3 p, inout vec4 diffuse) {
  p = normalize(p);
  vec3 vv = normalize(vViewPosition);
  vec3 vObj = vec3(dot(vv, vObjX), dot(vv, vObjY), dot(vv, vObjZ));
  float ndv = clamp(dot(p, vObj), 0.0, 1.0);

  diffuse.rgb = vec3(0.0);
  sk_dMetal = -1.0;
  sk_dRough = 0.0;

  float s = clamp(uState / 5.0, 0.0, 1.0);
  vec3 tint = s < 0.5 ? mix(vec3(1.0), uPalSecondary * 1.4, s * 2.0) : mix(uPalSecondary * 1.4, uPalGlow * 1.3, s * 2.0 - 1.0);

  // ---- DISCO DE ACRECIÓN
  float ang = atan(p.z, p.x);
  float dist = abs(p.y);
  float inner = 0.035;
  float rr = dist + inner;                                    // «radio» en el disco
  float omega = 1.6 / pow(rr * 5.0 + 0.3, 1.5);               // Kepler: gira más rápido por dentro
  float a = ang + uTime * omega + uSeed;
  vec3 tq = vec3(cos(a) * (2.0 + rr * 6.0), sin(a) * (2.0 + rr * 6.0), dist * 22.0 - uTime * 0.4);
  float turb = sk_fbm3(tq, SK_NOISE);
  float prof = exp(-pow(dist / 0.115, 2.0)) * smoothstep(0.0, 0.016, dist + 0.004);
  float fil = 0.5 + 0.5 * sin(dist * 150.0 + turb * 7.0 + a * 2.0);       // filamentos finos del plasma
  float disk = prof * (0.12 + 1.9 * turb * turb) * (0.6 + 0.6 * fil);
  float dop = 0.25 + 1.25 * (0.5 + 0.5 * cos(ang + 0.7));    // lado que se acerca: mucho más brillante
  float t = clamp(dist / 0.13, 0.0, 1.0);                     // temperatura: 0 = interior caliente, 1 = exterior frío
  vec3 hot = mix(mix(vec3(1.0, 0.97, 0.9), uPalAccent * 1.3, smoothstep(0.0, 0.35, t)), vec3(0.55, 0.08, 0.02), smoothstep(0.35, 1.0, t));
  hot = mix(hot, hot * tint, 0.65 * s * 2.0 > 0.0 ? clamp(s * 1.6, 0.0, 1.0) : 0.0);
  float flare = 1.0 + uImpact * 2.5;
  sk_emis += hot * disk * dop * 2.6 * flare;

  // ---- IMÁGENES LENTEADAS sobre los polos (arcos finos, más tenues, con el mismo Doppler)
  float la = exp(-pow((dist - 0.6) / 0.022, 2.0));
  float lb = exp(-pow((dist - 0.86) / 0.012, 2.0));
  float lturb = 0.5 + 0.8 * sk_fbm3(vec3(cos(a * 1.0) * 3.0, sin(a * 1.0) * 3.0, dist * 30.0), SK_NOISE);
  sk_emis += mix(uPalAccent, vec3(1.0, 0.9, 0.8), 0.4) * tint * (la * 0.9 + lb * 0.5) * lturb * dop * 1.1 * flare;

  // ---- ANILLO DE FOTONES en la silueta
  float rim = 1.0 - ndv;
  float core = pow(rim, 18.0);
  float halo = pow(rim, 4.5);
  float wob = 0.8 + 0.4 * sk_fbm3(p * 3.0 + vec3(uTime * 0.3, uSeed, 0.0), SK_NOISE);
  sk_emis += vec3(1.0, 0.95, 0.88) * core * 3.0 * wob * flare + hot * tint * halo * 0.5 * (0.5 + 0.5 * dop);

  // ---- ESTRELLAS lenteadas: puntos que se alargan hacia el anillo
  vec3 cp = p * 26.0;
  vec3 ci = floor(cp);
  float hh = sk_hash(ci + floor(uSeed));
  vec3 off = (sk_hash3(ci + 1.9) - 0.5) * 0.7;
  vec3 dd = fract(cp) - 0.5 - off;
  float star = smoothstep(0.13, 0.0, length(dd)) * step(0.88, hh) * (0.6 + 0.4 * sin(uTime * 2.0 + hh * 50.0));
  sk_emis += vec3(0.7, 0.8, 1.0) * star * (0.8 + 2.0 * pow(rim, 2.0)) * (1.0 - prof);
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
