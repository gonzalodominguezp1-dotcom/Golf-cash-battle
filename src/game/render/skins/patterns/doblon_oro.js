// Doblón de Oro — armadura de monedas antiguas solapadas (disco empaquetado, filas por latitud desfasadas, la fila
// de arriba cubre la de abajo). Cada moneda lleva canto biselado con perlado, campo ligeramente hundido y un escudo
// con cruz y corona en relieve (altura analítica; la normal sale por diferencias finitas, así los reflejos corren por
// el relieve al girar). Cada una gira un poco sobre sí misma y se inclina distinto: el oro destella una a una.
// Pátina oscura en bordes y huecos, sombra bajo el borde de la moneda superior. Baja no ejecuta shader.
const glsl = /* glsl */ `
const float DB_FM = 1.0;
const float DB_FR = 0.28;

float db_shield(vec2 q) {
  q.y += 0.02;
  float w = 0.34 * (q.y > 0.0 ? 1.0 : sqrt(max(0.0, 1.0 - pow(-q.y / 0.44, 2.0))));
  return max(abs(q.x) - w, q.y - 0.28);
}

// altura de la acuñación en coordenadas de disco unidad
float db_h(vec2 q) {
  float r = length(q);
  float an = atan(q.y, q.x);
  float bead = 0.5 + 0.5 * cos(an * 30.0);
  float rim = smoothstep(0.72, 0.8, r) * (1.0 - smoothstep(0.97, 1.0, r));
  float h = rim * (0.8 + 0.25 * bead * smoothstep(0.8, 0.84, r) * (1.0 - smoothstep(0.92, 0.96, r)));
  float gap = smoothstep(0.64, 0.7, r) * (1.0 - smoothstep(0.72, 0.78, r));
  h -= gap * 0.35;                                        // surco interior
  float sd = db_shield(q);
  float sh = 1.0 - smoothstep(-0.015, 0.01, sd);
  float groove = smoothstep(-0.1, -0.075, sd) * (1.0 - smoothstep(-0.05, -0.03, sd));
  h += sh * 0.55 - groove * sh * 0.35;
  float cross = max(step(abs(q.x), 0.045) * step(-0.3, q.y) * step(q.y, 0.2),
                    step(abs(q.y - 0.06), 0.045) * step(abs(q.x), 0.21)) * sh;
  h += cross * 0.4;
  // corona
  float cb = step(abs(q.x), 0.22) * step(0.36, q.y) * step(q.y, 0.44);
  float cy = (q.y - 0.44) / 0.2;
  float pr = 0.0;
  for (int i = 0; i < 3; i++) {
    float cx = (float(i) - 1.0) * 0.17;
    pr = max(pr, step(abs(q.x - cx), 0.065 * (1.0 - cy)) * step(0.0, cy) * step(cy, 1.0));
  }
  h += max(cb, pr) * 0.6;
  return h;
}

void skinPattern(vec3 p, inout vec4 diffuse) {
  p = normalize(p);
  vec3 vv = normalize(vViewPosition);
  vec3 vObj = vec3(dot(vv, vObjX), dot(vv, vObjY), dot(vv, vObjZ));
  vec3 east = normalize(cross(vec3(0.0, 1.0, 0.0), p) + vec3(1e-5, 0.0, 0.0));
  vec3 north = cross(p, east);

  float R = SK_ROWS_F;
  float lat = asin(clamp(p.y, -1.0, 1.0));
  float latR = lat * R;
  float lon = atan(p.z, p.x) * 0.15915494;

  // ---- dos filas candidatas (la de arriba primero)
  float c0 = floor(latR) + 1.0;
  float ddAbove = 9.0;
  bool found = false;
  vec2 xy = vec2(0.0);
  float id = 0.0, cc = 0.0;
  for (int k = 0; k < 2; k++) {
    float c = c0 - float(k);
    float latc = clamp(c / R, -1.45, 1.45);
    float n = max(4.0, floor(6.2831853 * cos(latc) * R / 1.3));
    float lf = lon * n + 0.5 * mod(c, 2.0);
    float i0 = floor(lf + 0.5);
    float u = lf - i0;
    float x = u * (6.2831853 * cos(latc) / n) * R;
    float v = latR - c;
    float dd = length(vec2(x, v)) / 0.74;
    if (!found) {
      if (dd < 1.0) { found = true; xy = vec2(x, v) / 0.74; id = i0; cc = c; }
      else ddAbove = min(ddAbove, dd);
    }
  }
  if (!found) { xy = vec2(0.0, 1.0); }
  float h1 = sk_hash(vec3(id, cc, 5.0 + uSeed * 0.1));
  float h2 = sk_hash(vec3(id, cc, 17.0));
  float ang = (h1 - 0.5) * 0.9;
  float ca = cos(ang), sa = sin(ang);
  vec2 q = vec2(ca * xy.x - sa * xy.y, sa * xy.x + ca * xy.y);

  float px = fwidth(latR);
  float fine = 1.0 - smoothstep(0.1, 0.22, px);
  float r = length(q);

  // ---- relieve por diferencias finitas (en el plano de la moneda, girado de vuelta)
  float e = 0.025;
  float hc = db_h(q);
  float hx = db_h(q + vec2(e, 0.0));
  float hy = db_h(q + vec2(0.0, e));
  vec2 g = vec2(hx - hc, hy - hc) / e;
  g = vec2(ca * g.x + sa * g.y, -sa * g.x + ca * g.y) * fine;
  float bevel = smoothstep(0.9, 1.0, length(xy));
  vec3 outV = normalize(east * xy.x + north * xy.y + vec3(1e-5));
  vec3 tilt = (sk_hash3(vec3(id, cc, 29.0)) - 0.5);
  tilt -= p * dot(tilt, p);
  vec3 nrm = -(east * g.x + north * g.y) * 0.28 + outV * bevel * 0.9 + tilt * 0.55
           + outV * smoothstep(0.0, 0.9, length(xy)) * -0.12;

  // ---- color: oro, pátina en huecos y bordes
  vec3 gold = uPalBase;
  vec3 hi = uPalAccent;
  vec3 dark = uPalSecondary;
  float raised = clamp(hc, 0.0, 1.0);
  vec3 col = mix(gold, hi, 0.08 + 0.5 * raised + 0.25 * (h2 - 0.5));
  float cn = sk_noise3(p * 26.0 + h1 * 9.0);
  float dirt = smoothstep(0.0, 0.35, 0.5 - raised) * 0.5 + smoothstep(0.82, 1.0, length(xy)) * 0.5;
  dirt *= smoothstep(0.35, 0.7, cn + 0.25 * (h2 - 0.5)) * 0.9 + 0.1;
  col = mix(col, dark * vec3(1.0, 0.9, 0.7), clamp(dirt, 0.0, 0.75));
  float shadow = smoothstep(1.0, 1.35, ddAbove);            // sombra bajo la moneda de arriba
  col *= mix(0.3, 1.0, shadow);
  col = mix(col, hi * 1.1, bevel * 0.35 * (1.0 - dirt));

  float met = mix(1.0, 0.72, clamp(dirt, 0.0, 1.0));
  float rou = mix(0.22 + 0.08 * (1.0 - raised), 0.5, clamp(dirt, 0.0, 1.0)) + 0.35 * (1.0 - shadow);
  diffuse.rgb = col;
  sk_nPert += nrm;
  sk_dMetal += met - DB_FM;
  sk_dRough += rou - DB_FR;

  // ---- destellos: cada moneda refleja hacia la cámara en un instante distinto
  vec3 nF = normalize(p + tilt * 0.55 + outV * bevel * 0.3);
  float face = max(0.0, dot(nF, vObj));
  float tw = 0.5 + 0.5 * sin(uTime * (0.8 + 1.4 * h2) + h1 * 40.0);
  float glint = pow(face, 120.0) * (0.3 + 1.0 * tw) * (0.25 + 0.75 * step(0.55, h1));
  float edgeGl = bevel * pow(max(0.0, dot(normalize(p + outV * 0.8), vObj)), 8.0);
  vec3 emis = col * (0.05 + 0.2 * raised) * shadow;
  emis += vec3(1.0, 0.85, 0.5) * glint * (SK_SPK > 0 ? 2.2 : 1.3) * shadow * (1.0 - dirt * 0.8);
  emis += vec3(1.0, 0.8, 0.4) * edgeGl * 0.25 * shadow;
  // barrido de luz cálida
  vec3 sw = normalize(vec3(0.6, 0.5, 0.62));
  float sweepPos = fract(uTime * (0.08 + 0.2 * uSpeed)) * 2.8 - 1.4;
  float band = exp(-pow((dot(p, sw) - sweepPos) * 4.0, 2.0));
  emis += vec3(1.0, 0.82, 0.45) * band * 0.3 * (1.0 - dirt) * shadow * (0.4 + raised);
  emis += uPalGlow * uImpact * 0.5;
  sk_emis += emis;
}
`;

export default {
  glsl,
  uniforms: {},
  update() {},
  quality: {
    low: { rows: 4.5, spk: 0 },
    medium: { rows: 5, spk: 0 },
    high: { rows: 5.5, spk: 1 },
  },
};
