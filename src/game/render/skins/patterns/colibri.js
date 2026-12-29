// Colibrí — plumaje iridiscente. Plumas solapadas como tejas (filas por latitud, desfasadas) que apuntan hacia el sur;
// cada pluma tiene su normal inclinada, de modo que el color ESTRUCTURAL (bronce → esmeralda → turquesa → violeta/magenta)
// sale del ángulo normal-mirada y cambia al girar la bola. Raquis central, barbas finas, sombra donde la pluma
// de arriba la cubre y un filo metálico brillante en cada borde. La «garganta» (un parche en la bola) vira a magenta.
// Baja no compila shader (canvas horneado).
const glsl = /* glsl */ `
const float CB_FM = 0.4;
const float CB_FR = 0.26;

vec3 cb_iri(float t, vec3 deep, vec3 turq, vec3 mag) {
  vec3 bronze = vec3(0.30, 0.46, 0.05);
  vec3 emer = deep * 1.5 + vec3(0.0, 0.1, 0.02);
  vec3 c = mix(bronze, emer, smoothstep(-0.35, 0.15, t));
  c = mix(c, turq, smoothstep(0.1, 0.5, t));
  c = mix(c, mag, smoothstep(0.55, 1.0, t));
  return c;
}

void skinPattern(vec3 p, inout vec4 diffuse) {
  p = normalize(p);
  vec3 vv = normalize(vViewPosition);
  vec3 vObj = vec3(dot(vv, vObjX), dot(vv, vObjY), dot(vv, vObjZ));

  float R = SK_ROWS_F;
  float lat = asin(clamp(p.y, -1.0, 1.0));
  float latf = lat * R + 0.5;
  float lon = atan(p.z, p.x) * 0.15915494;           // -0.5..0.5 vueltas
  vec3 east = normalize(cross(vec3(0.0, 1.0, 0.0), p) + vec3(1e-5, 0.0, 0.0));
  vec3 north = cross(p, east);

  // ---- tres candidatas de arriba abajo; la primera que cubre el píxel queda encima
  float c0 = floor(latf) + 2.0;
  float chosenC = c0, chosenX = 0.0, chosenV = 0.0, chosenD = 9.0, chosenId = 0.0;
  float ddAbove = 9.0;
  bool found = false;
  for (int k = 0; k < 3; k++) {
    float c = c0 - float(k);
    float latc = clamp(c / R, -1.45, 1.45);
    float n = max(5.0, floor(6.2831853 * cos(latc) * R / 0.92));
    float lf = lon * n + 0.5 * mod(c, 2.0) + 0.5;
    float id = floor(lf);
    float u = fract(lf) - 0.5;
    float x = u * (6.2831853 * cos(latc) / n) * R;     // en alturas de fila
    float v = latf - c;
    float dd = length(vec2(x / 0.52, min(v + 0.72, 0.0) / 0.55));
    if (!found) {
      if (dd < 1.0) { found = true; chosenC = c; chosenX = x; chosenV = v; chosenD = dd; chosenId = id; }
      else ddAbove = min(ddAbove, dd);
    }
  }
  if (!found) { chosenD = 1.0; }
  float h = sk_hash(vec3(chosenId, chosenC, 3.0 + uSeed * 0.1));

  float x = chosenX, v = chosenV;
  float px = fwidth(latf);
  float fine = 1.0 - smoothstep(0.1, 0.25, px);

  // ---- forma de la pluma: normal inclinada y filo biselado
  float rim = smoothstep(0.78, 0.97, chosenD);
  float rimSharp = smoothstep(0.9, 0.99, chosenD);
  vec3 outDir = normalize(east * x / 0.52 + north * min(v + 0.72, 0.0) / 0.55 + vec3(1e-5));
  float barb = sin((v * 1.3 + abs(x) * 2.2) * 80.0) * fine;
  float shaft = (1.0 - smoothstep(0.012, 0.035, abs(x))) * step(v, 0.35);
  vec3 nF = normalize(p + east * x * 0.9 + north * (v * 0.5 + 0.12) + outDir * rim * 0.5 + east * barb * 0.05);

  // ---- color estructural
  float ndv = dot(nF, vObj);
  vec3 G = normalize(vec3(0.35, -0.12, 0.93));
  float gorget = smoothstep(0.45, 0.9, dot(p, G));
  float t = (1.0 - ndv) * 1.45 - 0.3 + gorget * 0.6 + (h - 0.5) * 0.18 + 0.1 * barb
          + 0.05 * sin(uTime * (0.3 + 0.6 * uSpeed) + h * 6.28);
  vec3 col = cb_iri(t, uPalBase, uPalAccent, uPalSecondary);
  col *= 0.7 + 0.3 * (0.5 + 0.5 * barb) * fine;
  col = mix(col, col * 1.25 + vec3(0.04), shaft * 0.7);

  // sombra bajo la pluma de arriba y cobertura profunda en la base
  float shadow = smoothstep(1.0, 1.4, ddAbove);
  float baseDark = smoothstep(0.1, -0.15, v) * 0.0 + smoothstep(0.15, 0.55, v) * 0.5;
  col *= mix(0.32, 1.0, shadow) * (1.0 - baseDark);

  // filo metálico dorado-verdoso en el borde
  vec3 edgeC = mix(uPalGlow, vec3(0.9, 0.85, 0.4), 0.5);
  col = mix(col, edgeC * 0.9, rimSharp * 0.35);

  diffuse.rgb = col;
  sk_nPert += (nF - p) * 0.85;
  sk_dMetal += mix(0.55, 0.95, rim) * mix(0.35, 1.0, shadow) - CB_FM;
  sk_dRough += mix(0.2, 0.12, rim) + 0.35 * (1.0 - shadow) - CB_FR + 0.04 * abs(barb);

  // ---- luz propia: el color se enciende donde la pluma refleja hacia cámara
  float lit = pow(max(0.0, ndv), 4.0);
  vec3 emis = col * (0.06 + 0.5 * lit) * shadow;
  emis += edgeC * rimSharp * (0.1 + 0.35 * lit) * shadow;
  float tw = pow(max(0.0, sin(uTime * (0.9 + 2.0 * h) + h * 40.0)), 14.0);
  emis += vec3(1.0, 0.95, 0.85) * tw * rim * shadow * (SK_SPK > 0 ? 1.4 : 0.8);
  emis += uPalGlow * uImpact * 0.5;
  sk_emis += emis;
}
`;

export default {
  glsl,
  uniforms: {},
  update() {},
  quality: {
    low: { rows: 7, spk: 0 },
    medium: { rows: 8, spk: 0 },
    high: { rows: 9, spk: 1 },
  },
};
