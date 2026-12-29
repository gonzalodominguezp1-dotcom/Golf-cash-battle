// Número Uno (premio al nº 1 de la semana) — carrocería de competición: rojo caramelo metalizado, franja de bandera
// a cuadros que da la vuelta a la bola entre filetes de oro, y en cada costado el dorsal «1» sobre disco blanco con
// aro dorado y corona de tres puntas. Un barrido de luz recorre el oro. Todo en espacio de objeto.
export default {
  glsl: /* glsl */ `
float nu_fill(float sd, float aa) { return 1.0 - smoothstep(-aa, aa, sd); }
float nu_box(vec2 q, vec2 b) { vec2 d = abs(q) - b; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
// cifra «1» de dorsal: asta, banderín inclinado y peana
float nu_one(vec2 q) {
  float stem = nu_box(q - vec2(0.02, 0.0), vec2(0.075, 0.25));
  vec2 f = q - vec2(-0.07, 0.175);
  f = mat2(0.766, -0.643, 0.643, 0.766) * f;
  float flag = nu_box(f, vec2(0.12, 0.052));
  float base = nu_box(q - vec2(0.02, -0.235), vec2(0.17, 0.05));
  return min(min(stem, flag), base);
}

void skinPattern(vec3 p, inout vec4 diffuse) {
  p = normalize(p);
  float aa = clamp(length(fwidth(p)) * 0.8, 0.002, 0.03);
  float t = mod(uTime, 62.8318531);
  float ax = abs(p.x);

  vec3 gold = mix(vec3(0.85, 0.5, 0.06), uPalSecondary, 0.25);
  vec3 white = vec3(0.82, 0.83, 0.86);
  vec3 black = vec3(0.008, 0.008, 0.012);

  // rojo caramelo: más hondo abajo, escamas metálicas muy finas
  vec3 col = uPalBase * (0.75 + 0.35 * (p.y * 0.5 + 0.5));
  float flake = sk_hash(floor(p * 85.0));
  col *= 0.93 + 0.14 * flake;
  float metal = 0.35, rough = 0.0;
  vec3 emi = uPalBase * 0.06;

  // líneas de velocidad blancas a los lados de la franja
  float l1 = nu_fill(abs(ax - 0.305) - 0.028, aa);
  col = mix(col, white, l1);
  emi = mix(emi, white * 0.03, l1);
  metal = mix(metal, 0.0, l1);

  // franja central: bandera a cuadros de tres filas
  const float HW = 0.205;
  float band = nu_fill(ax - HW, aa);
  if (band > 0.0) {
    float a = atan(p.y, p.z) * 46.0 / 6.2831853;
    float rows = (p.x + HW) / (2.0 * HW / 3.0);
    float ca = clamp(sin(a * 3.14159265) / max(aa * 24.0, 1e-3), -1.0, 1.0);
    float cr = clamp(sin(rows * 3.14159265) / max(aa * 22.0, 1e-3), -1.0, 1.0);
    float chk = 0.5 + 0.5 * ca * cr;
    vec3 cc = mix(black, white, chk);
    col = mix(col, cc, band);
    metal = mix(metal, 0.0, band);
    emi = mix(emi, cc * 0.025, band);
  }
  float pin = nu_fill(abs(ax - 0.232) - 0.026, aa);

  // dorsal en cada costado
  float g = pin;
  float cd = ax;
  if (cd > 0.55) {
    vec3 c = vec3(sign(p.x), 0.0, 0.0);
    vec3 r0 = cross(vec3(0.0, 1.0, 0.0), c);
    vec3 tg = p - c * cd;
    tg *= acos(clamp(cd, -1.0, 1.0)) / max(length(tg), 1e-5);
    vec2 q = vec2(dot(tg, r0), tg.y);
    float d = length(q);
    float shadow = nu_fill(d - 0.66, 0.03);
    col *= 1.0 - 0.45 * shadow * (1.0 - nu_fill(d - 0.62, aa));
    float disc = nu_fill(d - 0.57, aa);
    col = mix(col, white, disc);
    metal = mix(metal, 0.0, disc);
    emi = mix(emi, white * 0.035, disc);
    g = max(g, nu_fill(abs(d - 0.595) - 0.033, aa));
    float ring = nu_fill(abs(d - 0.515) - 0.012, aa);
    col = mix(col, black, ring);
    // cifra con contorno dorado
    float one = nu_one((q - vec2(0.0, -0.075)) / 1.08) * 1.08;
    g = max(g, nu_fill(one - 0.032, aa) * disc);
    float ink = nu_fill(one, aa);
    col = mix(col, black, ink);
    emi = mix(emi, vec3(0.0), ink);
    // corona de tres puntas sobre la cifra
    vec2 k = q - vec2(0.0, 0.315);
    float teeth = 0.035 + 0.09 * max(max(1.0 - abs(k.x) / 0.065, 1.0 - abs(abs(k.x) - 0.15) / 0.06), 0.0);
    float crown = max(abs(k.x) - 0.185, max(-k.y - 0.035, k.y - teeth));
    g = max(g, nu_fill(crown, aa));
    g *= 1.0 - ink;
  }

  // oro: filetes, aro, contorno y corona, con barrido de luz
  float sweep = pow(0.5 + 0.5 * sin(dot(p, vec3(2.0, 3.0, 2.5)) - t * 1.6), 10.0);
  col = mix(col, gold * (0.95 + 0.25 * sweep), g);
  metal = mix(metal, 0.85, g);
  rough = mix(rough, 0.07, g);
  emi = mix(emi, gold * (0.07 + 0.35 * sweep), g);
  emi += (col * 0.5 + gold * g) * uImpact;

  diffuse.rgb = col;
  sk_dMetal += metal - 0.2;
  sk_dRough += rough;
  sk_emis += emi;
}
`,
  uniforms: {},
  update() {},
  quality: { low: {}, medium: {}, high: {} },
};
