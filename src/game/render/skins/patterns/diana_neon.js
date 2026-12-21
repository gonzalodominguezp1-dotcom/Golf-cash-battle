// Diana Neón — arcade-futurista. Seis dianas de tiro (una por cada eje ±X/±Y/±Z) repartidas por la esfera:
// laca roja / esmalte blanco / negro brillante en anillos concéntricos, biseles de CROMO, surcos de NEÓN
// emisivo entre zonas, centro con diana caliente y retícula luminosa. Entre dianas queda un panel oscuro
// de gunmetal con líneas Tron cian que corren por los grandes círculos de unión.
//   uTime: un pulso de radar sale de cada centro; uImpact: las dianas se encienden y la onda se expande.
// Material por píxel: laca = dieléctrico pulido, cromo = espejo, panel = metal oscuro. Baja no ejecuta shader.
export default {
  glsl: /* glsl */ `
const float DN_FM = 0.5;
const float DN_FR = 0.18;
const float DN_RS = 0.93;      // radio angular (rad) que ocupa cada diana

// Perfil de relieve (altura) según r: cromo = abultado, neón = surco.
float dn_h(float r) {
  float h = 0.0;
  h += 0.5 * (1.0 - smoothstep(0.0, 0.016, abs(r - 0.34)));
  h += 0.5 * (1.0 - smoothstep(0.0, 0.016, abs(r - 0.66)));
  h += 0.5 * (1.0 - smoothstep(0.0, 0.016, abs(r - 0.90)));
  h -= 0.5 * (1.0 - smoothstep(0.0, 0.012, abs(r - 0.19)));
  h -= 0.5 * (1.0 - smoothstep(0.0, 0.012, abs(r - 0.50)));
  h -= 0.5 * (1.0 - smoothstep(0.0, 0.012, abs(r - 0.82)));
  h += 0.22 * smoothstep(0.88, 0.97, r);
  return h;
}

void skinPattern(vec3 p, inout vec4 diffuse) {
  p = normalize(p);
  vec3 ap = abs(p);
  float mx = max(ap.x, max(ap.y, ap.z));
  // eje de la diana más cercana y coordenadas tangentes
  vec3 axis; float cu, cv; float aid;
  if (ap.x >= ap.y && ap.x >= ap.z) { axis = vec3(sign(p.x), 0.0, 0.0); cu = p.y; cv = p.z; aid = p.x > 0.0 ? 0.0 : 3.0; }
  else if (ap.y >= ap.z)            { axis = vec3(0.0, sign(p.y), 0.0); cu = p.x; cv = p.z; aid = p.y > 0.0 ? 1.0 : 4.0; }
  else                              { axis = vec3(0.0, 0.0, sign(p.z)); cu = p.x; cv = p.y; aid = p.z > 0.0 ? 2.0 : 5.0; }
  float th = acos(clamp(mx, 0.0, 1.0));
  float r = th / DN_RS;
  float rr = r;

  // ---- zonas de color
  float zCore = 1.0 - smoothstep(0.065, 0.075, r);
  float inT = 1.0 - smoothstep(0.915, 0.925, r);
  float zRed1 = step(0.075, r) * (1.0 - step(0.19, r));
  float zWhite1 = step(0.19, r) * (1.0 - step(0.34, r));
  float zBlack1 = step(0.34, r) * (1.0 - step(0.50, r));
  float zRed2 = step(0.50, r) * (1.0 - step(0.66, r));
  float zWhite2 = step(0.66, r) * (1.0 - step(0.82, r));
  float zBlack2 = step(0.82, r) * (1.0 - step(0.925, r));
  float chrome = 0.0;
  chrome += 1.0 - smoothstep(0.006, 0.016, abs(r - 0.34));
  chrome += 1.0 - smoothstep(0.006, 0.016, abs(r - 0.66));
  chrome += 1.0 - smoothstep(0.008, 0.02, abs(r - 0.905));
  chrome = clamp(chrome, 0.0, 1.0) * inT;
  float groove = 0.0;
  float g1 = 1.0 - smoothstep(0.004, 0.011, abs(r - 0.19));
  float g2 = 1.0 - smoothstep(0.004, 0.011, abs(r - 0.50));
  float g3 = 1.0 - smoothstep(0.004, 0.011, abs(r - 0.82));
  groove = max(g1, max(g2, g3));

  vec3 lacRed = vec3(0.55, 0.01, 0.04) * (0.9 + 0.1 * smoothstep(0.0, 1.0, r));
  vec3 enamel = vec3(0.6, 0.62, 0.68) * (0.9 + 0.1 * cos(r * 40.0));
  vec3 lacBlack = vec3(0.012, 0.012, 0.02);
  vec3 col = lacBlack;
  col = mix(col, lacRed, zRed1 + zRed2);
  col = mix(col, enamel, zWhite1 + zWhite2);
  col = mix(col, lacBlack, zBlack1 + zBlack2);
  // anillos finos de puntuación grabados en el negro y en el blanco
  float tick = (1.0 - smoothstep(0.0, 0.006, abs(r - 0.42))) * zBlack1 + (1.0 - smoothstep(0.0, 0.006, abs(r - 0.905 - 0.0))) * 0.0;
  col = mix(col, vec3(0.5, 0.02, 0.06), tick * 0.7);

  // ---- panel entre dianas: gunmetal oscuro con retícula de puntos
  float outer = 1.0 - inT;
  vec3 panel = vec3(0.035, 0.04, 0.055);
  vec3 dg = abs(fract(p * 9.0) - 0.5);
  float studs = 1.0 - smoothstep(0.1, 0.16, length(fract(vec2(atan(p.z, p.x) * 6.0, asin(clamp(p.y, -1.0, 1.0)) * 6.0)) - 0.5));
  panel += vec3(0.02, 0.025, 0.035) * studs;
  col = mix(col, panel, outer);

  // ---- líneas Tron cian por los círculos de unión (bisectrices entre ejes)
  float ld = min(abs(ap.x - ap.y), min(abs(ap.y - ap.z), abs(ap.x - ap.z)));
  float tron = (1.0 - smoothstep(0.004, 0.014, ld)) * outer;
  float tronGlow = (1.0 - smoothstep(0.01, 0.07, ld)) * outer;
  float run = 0.5 + 0.5 * sin(dot(p, vec3(9.0, 7.0, 11.0)) - uTime * 2.2);
  vec3 cyan = vec3(0.05, 0.85, 1.0);

  diffuse.rgb = col;
  diffuse.rgb = mix(diffuse.rgb, vec3(0.8), chrome * 0.0);

  // ---- material
  float lacq = inT * (1.0 - chrome);
  sk_dMetal += -0.5 * lacq + 0.5 * chrome - 0.3 * outer * (1.0 - tron) + 0.5 * tron;
  sk_dRough += -0.05 * lacq - 0.14 * chrome + 0.08 * outer + 0.02 * zWhite1;
  diffuse.rgb = mix(diffuse.rgb, vec3(0.9, 0.92, 0.97), chrome);
  diffuse.rgb = mix(diffuse.rgb, vec3(0.01), groove);

  // ---- relieve: bisel/surco a lo largo de la dirección radial
  vec3 toC = axis - p * dot(axis, p);
  vec3 tdir = toC / (length(toC) + 1e-4);
  float e = 0.006;
  float dh = (dn_h(r + e) - dn_h(r - e)) / (2.0 * e);
  sk_nPert += -tdir * dh * 0.018 * inT;

  // ---- emisión: neón en los surcos, ajustado por zona
  float hit = 1.0 + uImpact * 2.2;
  float s = clamp(uState / 5.0, 0.0, 1.0);
  vec3 neonR = uPalAccent;
  vec3 neonW = vec3(0.1, 0.9, 1.0);
  float pulse = 0.75 + 0.25 * sin(uTime * 2.4 + aid * 1.3);
  sk_emis += neonR * g1 * 3.2 * pulse * hit;
  sk_emis += neonW * g2 * 4.2 * pulse * hit;
  sk_emis += neonR * g3 * 3.2 * pulse * hit;
  sk_emis += neonR * (1.0 - smoothstep(0.004, 0.03, abs(r - 0.19))) * 0.3 * inT * hit;
  sk_emis += neonW * (1.0 - smoothstep(0.004, 0.035, abs(r - 0.50))) * 0.3 * inT * hit;

  // diana caliente + retícula luminosa
  float core = zCore;
  float coreHot = 1.0 - smoothstep(0.0, 0.05, r);
  sk_emis += mix(neonR, vec3(1.0, 0.85, 0.85), coreHot) * core * (3.4 + 1.6 * pulse) * hit;
  diffuse.rgb = mix(diffuse.rgb, vec3(0.9, 0.05, 0.1), core);
  float wl = 0.012 + 0.006 * (1.0 - r);
  float cross = (1.0 - smoothstep(wl * 0.5, wl, min(abs(cu), abs(cv)))) * step(0.085, r) * (1.0 - step(0.34, r));
  float ticks = (1.0 - smoothstep(0.0, 0.01, abs(r - 0.27))) * (1.0 - smoothstep(0.0, 0.1, min(abs(cu), abs(cv)) - 0.0)) * 0.0;
  sk_emis += mix(neonW, vec3(1.0), 0.4) * cross * 2.4 * hit;
  // marcas de mira en el anillo negro (cuatro cuñas)
  float wedge = (1.0 - smoothstep(0.018, 0.03, min(abs(abs(cu) - abs(cv)), 1.0))) * zBlack1;
  sk_emis += neonR * wedge * 0.9 * hit;

  // pulso de radar que sale del centro
  float rp = fract(uTime * 0.28 + aid * 0.173 + uSeed * 0.11);
  float ring = (1.0 - smoothstep(0.0, 0.05, abs(r - rp * 0.95))) * inT * (1.0 - rp);
  sk_emis += mix(neonR, neonW, 0.5) * ring * 1.3 * (1.0 + uImpact * 2.0);
  float ripple = (1.0 - smoothstep(0.0, 0.07, abs(r - (1.0 - uImpact) * 1.0))) * uImpact * inT;
  sk_emis += neonW * ripple * 2.5;

  // panel: Tron
  sk_emis += cyan * tron * (1.2 + 1.6 * run) * (1.0 + s * 0.4) * hit;
  sk_emis += cyan * tronGlow * 0.18 * (0.5 + 0.5 * run) * hit;
  diffuse.rgb = mix(diffuse.rgb, vec3(0.02, 0.05, 0.08), tron);
}
`,
  uniforms: {},
  update() {},
  quality: {
    low: {},
    medium: {},
    high: {},
  },
};
