// Supernova Solar — una estrella a punto de estallar.
// Superficie de plasma con GRANULACIÓN convectiva: cada gránulo es una celda brillante y las calles entre ellos, más
// frías y rojizas; el campo se arrastra despacio (turbulencia deformada) y respira. Sobre ella:
//   · MANCHAS SOLARES: umbra casi negra con penumbra de filamentos radiales.
//   · BUCLES CORONALES: arcos de plasma que unen las manchas, con un parpadeo ondulante.
//   · LIMBO: oscurecimiento hacia el borde (como el Sol real) y una corona blanco-naranja que lo rodea (fresnel).
//   · SUPERNOVA: uImpact lanza una onda expansiva desde la mancha principal; uState (racha) sube el brillo y lo
//     lleva del naranja al blanco-azulado.
// La skin no refleja: es luz propia (emisión HDR; el bloom del juego la recoge). Baja no ejecuta shader.
export default {
  glsl: /* glsl */ `
// Arco de gran círculo entre A y B: .x = intensidad (núcleo + resplandor), .y = posición a lo largo (0..1)
vec2 ss_arc(vec3 p, vec3 A, vec3 B, float w, float t) {
  vec3 n = normalize(cross(A, B));
  float d = dot(p, n);
  vec3 mid = normalize(A + B);
  float hAng = acos(clamp(dot(A, B), -1.0, 1.0)) * 0.5;
  float along = acos(clamp(dot(p, mid), -1.0, 1.0));
  float onArc = 1.0 - smoothstep(hAng - 0.03, hAng + 0.01, along);
  float u = clamp(along / max(hAng, 1e-3), 0.0, 1.0);
  float arch = 1.0 - u * u;                                   // más ancho en el centro del arco
  float ww = w * (0.35 + 0.9 * arch);
  float core = exp(-pow(d / ww, 2.0));
  float glow = exp(-pow(d / (ww * 3.5), 2.0)) * 0.35;
  float run = 0.55 + 0.45 * sin((dot(p, cross(n, mid)) * 9.0 - t * 2.5) * 2.0);
  return vec2((core + glow) * onArc * (0.5 + run), u);
}

void skinPattern(vec3 p, inout vec4 diffuse) {
  p = normalize(p);
  vec3 vv = normalize(vViewPosition);
  vec3 vObj = vec3(dot(vv, vObjX), dot(vv, vObjY), dot(vv, vObjZ));
  float ndv = clamp(dot(p, vObj), 0.0, 1.0);
  float heat = clamp(uState / 5.0, 0.0, 1.0);
  float breath = 1.0 + 0.08 * sin(uTime * 1.3 + uSeed);

  // ---- granulación: Voronoi arrastrado por un campo de turbulencia
  vec3 sd = p + vec3(uSeed * 0.21);
  vec3 w = (vec3(sk_fbm3(sd * 1.8 + uTime * 0.05, 2), sk_fbm3(sd * 1.8 + 5.0, 2), sk_fbm3(sd * 1.8 + 9.0 - uTime * 0.04, 2)) - 0.5) * 0.9;
  vec3 vor = sk_voronoi3((sd + w) * SK_GR_F + vec3(0.0, uTime * 0.05, 0.0));
  float lane = 1.0 - smoothstep(0.03, 0.22, vor.y);                       // calle intergranular
  float cellB = 1.0 - smoothstep(0.0, 0.55, vor.x);                       // centro del gránulo, más brillante
  float temp = clamp(0.38 + 0.5 * cellB - 0.7 * lane + 0.35 * (vor.z - 0.5) + 0.35 * (sk_fbm3(sd * 3.0, 2) - 0.5), 0.0, 1.0);
  vec3 cold = vec3(0.3, 0.025, 0.0);
  vec3 mid = uPalBase * 1.5;
  vec3 hot = mix(uPalAccent * 1.6, uPalSecondary * 2.0, smoothstep(0.55, 1.0, temp));
  vec3 surf = temp < 0.5 ? mix(cold, mid, temp * 2.0) : mix(mid, hot, temp * 2.0 - 1.0);
  surf = mix(surf, surf * vec3(0.9, 1.05, 1.6), heat * 0.6);             // el estado la lleva al blanco azulado

  // ---- manchas solares
  vec3 S0 = normalize(vec3(0.85, 0.25, 0.45));
  vec3 S1 = normalize(vec3(0.55, -0.15, -0.8));
  vec3 S2 = normalize(vec3(-0.6, 0.45, 0.65));
  vec3 S3 = normalize(vec3(-0.3, -0.5, -0.8));
  vec3 S4 = normalize(vec3(0.1, 0.9, -0.3));
  float a0 = acos(clamp(dot(p, S0), -1.0, 1.0));
  float a1 = acos(clamp(dot(p, S1), -1.0, 1.0));
  float a2 = acos(clamp(dot(p, S2), -1.0, 1.0));
  float a3 = acos(clamp(dot(p, S3), -1.0, 1.0));
  float a4 = acos(clamp(dot(p, S4), -1.0, 1.0));
  float sa = min(min(a0, a1 * 1.35), min(min(a2 * 1.2, a3 * 1.5), a4 * 1.7));
  float fil = 0.7 + 0.5 * sk_noise3(vec3(atan(p.z, p.x) * 18.0, p.y * 18.0, 3.0));
  float umbra = 1.0 - smoothstep(0.1, 0.16, sa + (sk_noise3(sd * 9.0) - 0.5) * 0.04);
  float penum = (1.0 - smoothstep(0.14, 0.3, sa + (sk_noise3(sd * 7.0) - 0.5) * 0.05)) * (1.0 - umbra);
  surf = mix(surf, surf * vec3(0.5, 0.2, 0.08) * fil, penum * 0.85);
  surf = mix(surf, vec3(0.04, 0.01, 0.0), umbra);

  // ---- limbo oscuro
  surf *= 0.55 + 0.45 * pow(ndv, 0.7);

  diffuse.rgb = vec3(0.02, 0.005, 0.0);                                    // sin albedo: la luz es propia
  sk_emis += surf * 1.05 * breath;

  // ---- bucles coronales entre manchas (parpadean con una onda)
  float flick = 0.55 + 0.45 * sin(uTime * 2.4 + dot(p, vec3(9.0, 7.0, 5.0)));
  float loop = max(max(ss_arc(p, S0, S2, 0.028, uTime).x, ss_arc(p, S0, S1, 0.03, uTime + 2.0).x), max(ss_arc(p, S2, S3, 0.026, uTime + 4.0).x, ss_arc(p, S1, S3, 0.024, uTime + 6.0).x));
  sk_emis += mix(vec3(1.0, 0.4, 0.08), vec3(1.0, 0.9, 0.65), 0.45) * loop * (0.5 + 0.9 * flick) * (1.0 - umbra);

  // ---- corona en el borde
  float rim = 1.0 - ndv;
  sk_emis += mix(uPalAccent, vec3(1.0, 0.95, 0.85), 0.35) * (pow(rim, 6.0) * 2.0 + pow(rim, 2.6) * 0.3) * breath * (1.0 + heat * 0.8);

  // ---- supernova: onda expansiva desde la mancha principal
  float shock = exp(-pow((a0 - (1.0 - uImpact) * 3.2) * 4.5, 2.0)) * uImpact;
  sk_emis += vec3(1.0, 0.85, 0.6) * shock * 4.0 + uPalSecondary * uImpact * 0.6;
  sk_dRough = 1.0;
  sk_dMetal = -1.0;
}
`,
  uniforms: {},
  update() {},
  quality: {
    low: { gr: 5 },
    medium: { gr: 6 },
    high: { gr: 8 },
  },
};
