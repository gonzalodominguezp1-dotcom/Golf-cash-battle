// Salón de la Fama — monumento: mármol blanco estatuario y bronce dorado en relieve escultórico.
//   · GUIRNALDA de laurel en bronce que ciñe la bola: hojas modeladas una a una, con nervio, solapadas en dos hileras.
//   · Tres MEDALLONES monumentales con estrella facetada sobre bronce oscuro, cercados de perlas.
//   · En los polos, coronas de rayos; entre medias, mármol pulido veteado con acanaladuras de columna.
// Todo fijo al objeto. Baja usa la textura horneada.

const glsl = /* glsl */ `
const float HF_P = 0.3490659; // paso entre hojas (18 por vuelta)

// una hoja de laurel: devuelve altura (0 fuera) y en .y la distancia al nervio; q en coords de la hoja (x = a lo largo)
vec2 hf_leaf(vec2 q) {
  float u = q.x / 0.21;
  if (abs(u) >= 1.0) return vec2(0.0, 9.0);
  float w = 0.078 * (1.0 - u * u) * (1.0 - 0.25 * u);
  float v = abs(q.y) / max(w, 1e-4);
  if (v >= 1.0) return vec2(0.0, 9.0);
  float hgt = sqrt(1.0 - v * v) * 0.028 + 0.012 + (u + 1.0) * 0.012;   // abombada; la punta monta sobre la siguiente
  hgt -= (1.0 - smoothstep(0.004, 0.014, abs(q.y))) * 0.01;
  return vec2(hgt, abs(q.y));
}

void skinPattern(vec3 p, inout vec4 diffuse) {
  p = normalize(p);
  vec3 vv = normalize(vViewPosition);
  vec3 vObj = vec3(dot(vv, vObjX), dot(vv, vObjY), dot(vv, vObjZ));
  float lon = atan(p.z, p.x);
  float y = p.y;
  float cl = sqrt(max(1.0 - y * y, 0.0));
  float rr = length(p.xz);
  float t = uTime;

  // ---- mármol blanco con vetas grises y doradas
  vec3 wp = p + (vec3(sk_noise3(p * 2.3), sk_noise3(p * 2.3 + 7.0), sk_noise3(p * 2.3 + 13.0)) - 0.5) * 0.9;
  float v1 = 1.0 - abs(sk_noise3(wp * 2.6 + 3.0) * 2.0 - 1.0);
  float v2 = 1.0 - abs(sk_noise3(wp * 6.0 + 11.0) * 2.0 - 1.0);
  vec3 col = vec3(0.80, 0.77, 0.72) * (0.9 + 0.18 * sk_noise3(wp * 4.0));
  float vm = smoothstep(0.3, 0.7, sk_noise3(p * 3.1 + 21.0));   // las vetas se desvanecen a trechos
  col = mix(col, vec3(0.27, 0.27, 0.31), pow(v1, 9.0) * vm);
  col = mix(col, vec3(0.6, 0.58, 0.58), pow(v1, 2.0) * (1.0 - vm) * 0.35);
  col = mix(col, vec3(0.45, 0.44, 0.46), pow(v2, 12.0) * 0.6);
  float rou = 0.34, metal = 0.0;
  // acanaladuras de columna sobre y bajo la guirnalda
  float fl = abs(sin(lon * 12.0));
  float flM = smoothstep(0.34, 0.4, abs(y)) * (1.0 - smoothstep(0.7, 0.76, abs(y)));
  float h = -(1.0 - fl * fl) * 0.022 * flM;
  col *= 1.0 - (1.0 - fl) * (1.0 - fl) * 0.25 * flM;

  float bronze = 0.0, ao = 1.0;
  vec3 bcol = vec3(0.86, 0.55, 0.2);
  float bh = 0.0;

  // ---- guirnalda ecuatorial
  if (abs(y) < 0.34) {
    float cell = floor(lon / HF_P);
    float best = 0.0, vein = 9.0, near = 9.0;
    for (int i = -1; i <= 1; i++) {
      float c = (cell + float(i) + 0.5) * HF_P;
      float dx = (lon - c) * cl;
      for (int j = 0; j < 2; j++) {
        float s = j == 0 ? 1.0 : -1.0;
        vec2 q = vec2(dx - (j == 0 ? 0.0 : 0.08), y - s * 0.09);
        float ca = 0.853, sa = 0.522 * s;                     // ±31,5°
        vec2 lq = vec2(ca * q.x + sa * q.y, -sa * q.x + ca * q.y);
        vec2 lf = hf_leaf(lq);
        if (lf.x > best) { best = lf.x; vein = lf.y; }
        near = min(near, length(lq / vec2(0.21, 0.078)) - 1.0);
      }
    }
    // tallo y bayas
    float stemD = abs(y - 0.012 * sin(lon * 18.0)) - 0.018;
    if (stemD < 0.0) best = max(best, 0.035 + sqrt(min(-stemD / 0.018, 1.0)) * 0.012);
    vec2 bq = vec2((mod(lon, HF_P) - HF_P * 0.8) * cl, abs(y - 0.004) - 0.052) / 0.03;
    float bb = dot(bq, bq);
    if (bb < 1.0) { best = max(best, 0.05 + 0.028 * sqrt(1.0 - bb)); vein = 9.0; }
    if (best > 0.0) {
      bronze = 1.0;
      bh = best;
      bcol = mix(vec3(0.55, 0.32, 0.11), vec3(0.98, 0.68, 0.27), smoothstep(0.012, 0.055, best));
      bcol *= 1.0 - (1.0 - smoothstep(0.003, 0.012, vein)) * 0.3;
    } else {
      ao *= 0.5 + 0.5 * smoothstep(0.0, 0.45, near);
    }
  }
  float fil = abs(abs(y) - 0.315) - 0.02;
  if (fil < 0.0) { bronze = 1.0; bh = 0.02 + 0.022 * sqrt(min(-fil / 0.02, 1.0)); bcol = vec3(0.92, 0.62, 0.23); }
  else ao *= 0.6 + 0.4 * smoothstep(0.0, 0.035, fil);

  // ---- tres medallones
  float k = floor(lon / 2.0943951 + 0.5);
  float ml = lon - k * 2.0943951;
  vec3 mc = vec3(cos(k * 2.0943951), 0.0, sin(k * 2.0943951));
  if (abs(ml) < 1.2) {
    vec3 mx = vec3(-mc.z, 0.0, mc.x);
    vec2 q = vec2(dot(p, -mx), y);
    float r = length(q);
    const float R = 0.43;
    if (r < R + 0.05) {
      if (r > R) ao *= 0.5 + 0.5 * smoothstep(R, R + 0.05, r);
      else {
        bronze = 1.0; ao = 1.0;
        float a = atan(q.x, q.y);
        float torus = sqrt(max(1.0 - pow((r - (R - 0.035)) / 0.035, 2.0), 0.0));
        // campo de bronce oscuro patinado con rayos finos
        float rays = 0.5 + 0.5 * cos(a * 30.0);
        bh = 0.04 + rays * 0.004;
        bcol = mix(vec3(0.10, 0.065, 0.045), vec3(0.2, 0.13, 0.07), rays);
        if (torus > 0.0) { bh = 0.04 + torus * 0.045; bcol = vec3(0.95, 0.65, 0.25); }
        // perlas del cerco
        float pa = (mod(a, 0.2617994) - 0.1308997) * (R - 0.095);
        float pr = length(vec2(pa, r - (R - 0.095))) / 0.027;
        if (pr < 1.0) { bh = 0.045 + 0.028 * sqrt(1.0 - pr * pr); bcol = vec3(1.0, 0.72, 0.3); }
        // estrella de cinco puntas con caras talladas
        float sec = mod(a + 0.6283185, 1.2566371) - 0.6283185;
        vec2 s = r * vec2(cos(sec), abs(sin(sec)));
        vec2 tip = vec2(0.27, 0.0), val = 0.115 * vec2(cos(0.6283185), sin(0.6283185));
        vec2 e = val - tip;
        // < 0 por dentro del borde punta-valle
        float dIn = (e.y * (s.x - tip.x) - e.x * (s.y - tip.y)) / length(e);
        if (dIn < 0.0) {
          float face = sec > 0.0 ? 1.0 : 0.0;
          float ridge = clamp(1.0 - s.y / max(val.y * (tip.x - s.x) / (tip.x - val.x), 1e-3), 0.0, 1.0);
          bh = 0.05 + 0.075 * ridge * clamp(1.0 - r / 0.29, 0.0, 1.0) + 0.012 * ridge;
          bcol = mix(vec3(0.78, 0.48, 0.15), vec3(1.0, 0.76, 0.34), face);
        }
      }
    }
  }

  // ---- coronas de rayos en los polos
  if (abs(y) > 0.75) {
    float a = atan(p.z, p.x);
    float f = abs(mod(a, 0.3926991) - 0.19635) / 0.19635;
    float len = mod(floor(a / 0.3926991), 2.0) < 0.5 ? 0.56 : 0.45;
    float edgeR = mix(len, 0.27, smoothstep(0.0, 0.85, f));
    if (rr < edgeR) {
      bronze = 1.0;
      bh = 0.02 + (1.0 - f) * 0.035;
      bcol = vec3(0.9, 0.6, 0.22) * (mod(a, 0.3926991) < 0.19635 ? 1.0 : 0.75);
    } else ao *= 0.6 + 0.4 * smoothstep(0.0, 0.04, rr - edgeR);
    if (rr < 0.27) {
      float torus = sqrt(max(1.0 - pow((rr - 0.215) / 0.05, 2.0), 0.0));
      float dome = rr < 0.165 ? sqrt(1.0 - pow(rr / 0.165, 2.0)) : 0.0;
      bronze = 1.0;
      bh = 0.045 + max(torus * 0.035, dome * 0.075);
      bcol = vec3(1.0, 0.7, 0.28) * (0.9 + 0.1 * cos(a * 24.0));
    }
  }

  vec3 emis = vec3(0.0);
  if (bronze > 0.5) {
    float grain = sk_noise3(p * 55.0);
    float pat = smoothstep(0.55, 0.8, sk_noise3(p * 9.0 + 5.0)) * (1.0 - smoothstep(0.02, 0.06, bh));
    col = bcol * (0.9 + 0.18 * grain);
    col = mix(col, vec3(0.12, 0.3, 0.23), pat * 0.5);          // pátina en los huecos
    metal = 1.0 - pat * 0.5;
    rou = 0.27 + 0.12 * grain + pat * 0.3;
    h = bh + grain * 0.002;
    emis = col * 0.05;
  } else {
    col *= ao;
    emis = col * 0.07;
  }

  // ---- relieve
  vec3 dpx = dFdx(p), dpy = dFdy(p);
  vec3 r1v = cross(dpy, p), r2v = cross(p, dpx);
  float det = dot(dpx, r1v);
  vec3 grad = (r1v * dFdx(h) + r2v * dFdy(h)) * sign(det) / max(abs(det), 1e-9);
  grad *= min(1.0, 2.0 / max(length(grad), 1e-4));
  vec3 nrm = -grad;

  float baked = step(0.99999, vObjX.x) * step(0.99999, vObjY.y);
  col *= mix(1.0, clamp(0.92 + dot(nrm, vec3(0.45, 0.75, 0.48)) * 0.65, 0.4, 1.5), baked);
  col *= mix(vec3(1.0), vec3(1.0, 0.82, 0.55), baked * bronze);

  diffuse.rgb = col;
  sk_nPert += nrm;
  sk_dRough += rou - 0.3;
  sk_dMetal += metal;

  vec3 nD = normalize(p + nrm);
  emis += vec3(1.0, 0.8, 0.45) * pow(max(dot(nD, vObj), 0.0), 34.0) * bronze * 0.25;
  // foco de museo que recorre el monumento
  float a = t * (0.5 + 0.8 * uSpeed);
  vec3 ld = normalize(vec3(cos(a), 0.45, sin(a)));
  emis += col * vec3(1.0, 0.88, 0.62) * pow(max(dot(nD, ld), 0.0), 16.0) * (0.12 + 0.3 * bronze);
  emis += vec3(1.0, 0.8, 0.45) * uImpact * (0.05 + 0.45 * bronze);
  sk_emis += emis;
}
`;

export default {
  glsl,
  uniforms: {},
  update() {},
  quality: { low: {}, medium: {}, high: {} },
};
