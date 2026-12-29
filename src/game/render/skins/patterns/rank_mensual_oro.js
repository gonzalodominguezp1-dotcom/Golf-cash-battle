// Rey del Mes — huevo imperial: oro macizo cincelado, esmalte carmesí traslúcido sobre guilloché y rubíes cabujón.
//   · CORONA en alto relieve que ciñe la bola: aro abombado, ocho florones (lis y perla), perlas y rubíes.
//   · ARCOS de oro con perlas que suben y bajan hasta dos grandes rubíes en los polos: hay joyas desde todos lados.
//   · Fondo de esmalte rojo pulido con olas de guilloché que tornasolan al rodar.
// Todo fijo al objeto. Baja usa la textura horneada.

const glsl = /* glsl */ `
const float KG_S = 0.78539816;

float kg_ell(vec2 q, vec2 r) { return (length(q / r) - 1.0) * min(r.x, r.y); }
float kg_lis(vec2 q) {
  q.x = abs(q.x);
  float c = kg_ell(q - vec2(0.0, 0.21), vec2(0.07, 0.145));
  vec2 l = q - vec2(0.108, 0.125);
  float s = kg_ell(vec2(0.766 * l.x - 0.643 * l.y, 0.643 * l.x + 0.766 * l.y), vec2(0.046, 0.108));
  float stem = max(q.x - 0.06, abs(q.y - 0.04) - 0.08);
  float tie = max(q.x - 0.1, abs(q.y - 0.095) - 0.022);
  return min(min(c, s), min(stem, tie));
}
float kg_tip(vec2 q) {
  float spike = max(abs(q.x) - 0.072 * clamp(1.0 - q.y / 0.2, 0.0, 1.0) - 0.01, abs(q.y - 0.075) - 0.1);
  return min(spike, length(q - vec2(0.0, 0.035)) - 0.062);
}
// perfil abombado de una pieza de oro a partir de su distancia (negativa dentro)
float kg_dome(float d, float w, float hgt) {
  float u = clamp(-d / w, 0.0, 1.0);
  return hgt * sqrt(u * (2.0 - u));
}

void skinPattern(vec3 p, inout vec4 diffuse) {
  p = normalize(p);
  vec3 vv = normalize(vViewPosition);
  vec3 vObj = vec3(dot(vv, vObjX), dot(vv, vObjY), dot(vv, vObjZ));
  float lon = atan(p.z, p.x);
  float y = p.y;
  float ay = abs(y);
  float cl = sqrt(max(1.0 - y * y, 0.0));
  float t = uTime;

  float cellF = floor(lon / KG_S + 0.5);
  float dl = lon - cellF * KG_S;
  float big = 1.0 - step(0.5, mod(cellF, 2.0));
  float x = dl * cl;

  // ---- esmalte sobre guilloché: rayos ondulados desde cada polo y ondas concéntricas
  float rr = length(p.xz);
  float wave = sin(lon * 32.0 + 0.9 * sin(ay * 20.0));   // rayos de sol, apenas ondulados
  float gu = wave * smoothstep(0.2, 0.55, rr);
  float h = gu * 0.0022;
  vec3 col = mix(vec3(0.30, 0.0, 0.022), vec3(0.52, 0.008, 0.045), 0.5 + 0.5 * gu);
  float rou = 0.1, metal = 0.45;
  vec3 emis = col * 0.16;

  // ---- máscara y altura del oro: se queda la pieza más alta
  float gh = 0.0, gm = 0.0, ao = 1.0, sd = 9.0;
  float BT = 0.085, BB = -0.175; // aro

  // aro abombado con dos molduras y canal central punteado
  {
    float d = max(y - BT, BB - y);
    sd = min(sd, d);
    if (d < 0.0) {
      gm = 1.0;
      float yy = (y - (BT + BB) * 0.5) / ((BT - BB) * 0.5);
      float mold = sqrt(max(1.0 - pow((abs(yy) - 0.78) / 0.22, 2.0), 0.0));
      float dots = sk_noise3(p * 46.0);
      gh = 0.045 + mold * 0.035 + (abs(yy) < 0.56 ? dots * 0.01 : 0.0);
      ao = abs(yy) < 0.56 ? 0.7 + 0.3 * dots : 1.0;
    }
  }
  // florones
  if (y > BT - 0.03 && y < 0.55) {
    vec2 q = vec2(x, y - BT);
    float d = 1.3 * (big > 0.5 ? kg_lis(q / 1.3) : kg_tip(q / 1.3));
    sd = min(sd, d);
    if (d < 0.0) {
      gm = 1.0;
      float hh = 0.02 + kg_dome(d, 0.045, 0.055);
      hh -= (1.0 - smoothstep(0.003, 0.012, abs(x))) * 0.014 * big;
      gh = max(gh, hh);
    }
  }
  // festón inferior (faldón) bajo el aro
  {
    float fe = BB - 0.02 - 0.075 * pow(abs(sin(lon * 8.0)), 0.6);
    float d = max(y - BB, fe - y);
    float cord = abs(y - (fe - 0.005)) - 0.018;
    d = min(d, cord);
    sd = min(sd, d);
    if (d < 0.0) { gm = 1.0; gh = max(gh, 0.012 + kg_dome(d, 0.028, 0.032)); }
  }
  // arcos arriba (cuatro) y abajo (cuatro, girados)
  float aOff = y > 0.0 ? 0.0 : KG_S;
  float aCell = floor((lon - aOff) / (KG_S * 2.0) + 0.5);
  float ax = (lon - aOff - aCell * KG_S * 2.0) * cl;
  if (y > 0.36 || y < -0.2) {
    float wA = 0.055;
    float d = abs(ax) - wA;
    sd = min(sd, d);
    if (d < 0.0) {
      gm = 1.0;
      float rope = abs(ax) > 0.032 ? 0.012 * (0.5 + 0.5 * sin(asin(y) * 80.0 + ax * 90.0)) : 0.0;
      gh = max(gh, 0.014 + kg_dome(d, 0.03, 0.038) + rope);
    }
  }
  // cerco del rubí polar, con rayos cincelados
  if (ay > 0.78) {
    float a8 = abs(sin(atan(p.z, p.x) * 8.0));
    float d = rr - (0.36 + 0.08 * a8 * a8);
    sd = min(sd, d);
    if (d < 0.0) {
      gm = 1.0;
      float torus = sqrt(max(1.0 - pow((rr - 0.265) / 0.05, 2.0), 0.0));
      gh = max(gh, 0.02 + 0.02 * a8 + torus * 0.05);
    }
  }

  // sombra de contacto del oro sobre el esmalte
  ao *= mix(1.0, 0.42 + 0.58 * smoothstep(0.0, 0.055, sd), 1.0 - gm);
  col *= mix(ao, 1.0, gm);
  emis *= ao;

  if (gm > 0.5) {
    float grain = sk_noise3(p * 60.0);
    col = vec3(1.0, 0.64, 0.17) * ao * (0.93 + 0.12 * grain);
    metal = 1.0; rou = 0.2 + 0.06 * grain;
    h = gh + grain * 0.002;
    emis = col * 0.06;
  }

  // ---- rubíes cabujón (aro y polos) y perlas
  float gemU = 9.0, gemH = 0.0, gemW = 0.0;
  vec2 gemQ = vec2(0.0);
  if (y < BT && y > BB) {
    vec2 g = vec2(x, y - (BT + BB) * 0.5) / (big > 0.5 ? vec2(0.085, 0.095) : vec2(0.052, 0.062));
    gemU = length(g); gemQ = g; gemH = big > 0.5 ? 0.075 : 0.05; gemW = 0.0;
  }
  if (ay > 0.9) {
    vec2 g = p.xz / 0.215;
    gemU = length(g); gemQ = vec2(g.x, -g.y * sign(y)); gemH = 0.13; gemW = 0.0;
  }
  float pearl = 9.0;
  vec2 pq = vec2(0.0);
  float lat = asin(clamp(y, -1.0, 1.0));
  if ((y > 0.4 && y < 0.93) || (y < -0.3 && y > -0.93)) {
    float pl = (fract(lat / 0.19) - 0.5) * 0.19;
    vec2 g = vec2(ax, pl) / 0.046;
    if (dot(g, g) < pearl) { pearl = dot(g, g); pq = g; }
  }
  if (big < 0.5 && y > 0.2 && y < 0.45) {
    vec2 g = vec2(x, y - (BT + 0.265)) / 0.062;
    if (dot(g, g) < pearl) { pearl = dot(g, g); pq = g; }
  }
  if (y < BT && y > BB && abs(abs(dl) - KG_S * 0.5) < 0.12) {
    vec2 g = vec2((abs(dl) - KG_S * 0.5) * cl, y - (BT + BB) * 0.5) / 0.038;
    if (dot(g, g) < pearl) { pearl = dot(g, g); pq = g; }
  }

  if (gemU < 1.34) {
    if (gemU < 1.0) {
      float z = sqrt(1.0 - gemU * gemU);
      // cabujón: rojo profundo con luz interior que cruza la piedra
      float inner = smoothstep(0.9, 0.0, length(gemQ - vec2(0.2, -0.28)));
      col = mix(vec3(0.16, 0.0, 0.012), vec3(0.95, 0.02, 0.09), inner);
      metal = 0.1; rou = 0.04;
      h = 0.045 + gemH * z;
      vec2 hl = gemQ - vec2(-0.34, 0.38);
      vec2 hl2 = gemQ - vec2(0.36, -0.42);
      emis = col * (0.25 + 0.55 * inner) + vec3(1.0, 0.92, 0.92) * (exp(-dot(hl, hl) * 30.0) * 0.9 + exp(-dot(hl2, hl2) * 50.0) * 0.25);
    } else {
      float bz = sqrt(max(1.0 - pow((gemU - 1.17) / 0.17, 2.0), 0.0));
      float claw = 0.7 + 0.3 * step(0.0, sin(atan(gemQ.y, gemQ.x) * 12.0));
      col = vec3(1.0, 0.7, 0.24) * claw;
      metal = 1.0; rou = 0.16;
      h = 0.05 + 0.035 * bz * claw;
      emis = col * 0.07;
    }
    pearl = 9.0;
  }
  if (pearl < 1.0) {
    float z = sqrt(1.0 - pearl);
    col = vec3(0.92, 0.86, 0.78) * (0.55 + 0.45 * z);
    metal = 0.25; rou = 0.18;
    h = 0.05 + 0.04 * z;
    vec2 hl = pq - vec2(-0.3, 0.35);
    emis = col * 0.16 + vec3(1.0) * exp(-dot(hl, hl) * 16.0) * 0.45;
  } else if (pearl < 1.7 && gm > 0.5) {
    col *= 0.6;
  }

  // ---- relieve
  vec3 dpx = dFdx(p), dpy = dFdy(p);
  vec3 r1v = cross(dpy, p), r2v = cross(p, dpx);
  float det = dot(dpx, r1v);
  vec3 grad = (r1v * dFdx(h) + r2v * dFdy(h)) * sign(det) / max(abs(det), 1e-9);
  grad *= min(1.0, 2.0 / max(length(grad), 1e-4));
  vec3 nrm = -grad;

  float baked = step(0.99999, vObjX.x) * step(0.99999, vObjY.y);
  col *= mix(1.0, clamp(0.92 + dot(nrm, vec3(0.45, 0.75, 0.48)) * 0.6, 0.45, 1.5), baked);
  col *= mix(vec3(1.0), vec3(1.0, 0.82, 0.55), baked * gm);

  diffuse.rgb = col;
  sk_nPert += nrm;
  sk_dRough += rou - 0.2;
  sk_dMetal += metal;

  vec3 nD = normalize(p + nrm);
  float spec = pow(max(dot(nD, vObj), 0.0), 34.0);
  emis += vec3(1.0, 0.8, 0.45) * spec * gm * 0.28;
  emis += vec3(1.0, 0.25, 0.3) * spec * (1.0 - gm) * 0.12;
  vec3 sw = normalize(vec3(0.62, 0.48, 0.62));
  float sp = fract(t * (0.1 + 0.2 * uSpeed)) * 3.2 - 1.6;
  float sb = exp(-pow((dot(p, sw) - sp) * 5.0, 2.0));
  emis += col * sb * 0.45;
  emis += vec3(1.0, 0.75, 0.4) * uImpact * (0.08 + 0.4 * gm);
  sk_emis += emis;
}
`;

export default {
  glsl,
  uniforms: {},
  update() {},
  quality: { low: {}, medium: {}, high: {} },
};
