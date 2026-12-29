// Cima Mensual — relieve macizo de la cumbre: una cordillera forjada en platino sobre piedra de obsidiana.
//   · Picos en ALTO RELIEVE (normales reales): aristas, caras talladas que la luz separa en sol y sombra, barrancos.
//   · Nieve de esmalte blanco mate en las cumbres; cielo de obsidiana pulida con estrellas de platino engastadas.
//   · Cordón de oro, raíces de roca bajo él recorridas por vetas de luz violeta, y en cada polo una rosa de los
//     vientos de platino con un zafiro cabujón.
// Todo fijo al objeto. Baja usa la textura horneada.

const glsl = /* glsl */ `
float mt_wrap(float a) { return mod(a + 3.14159265, 6.2831853) - 3.14159265; }

void skinPattern(vec3 p, inout vec4 diffuse) {
  p = normalize(p);
  vec3 vv = normalize(vViewPosition);
  vec3 vObj = vec3(dot(vv, vObjX), dot(vv, vObjY), dot(vv, vObjZ));
  float lon = atan(p.z, p.x);
  float y = p.y;
  float cl = sqrt(max(1.0 - y * y, 0.0));
  float t = uTime;
  float n1 = sk_noise3(p * 6.0 + 3.0);
  float n2 = sk_noise3(p * 15.0 + 9.0);

  const float BASE = -0.3;
  // ---- cordillera: en cada punto manda el pico que más sobresale
  float cover = -1.0;   // margen bajo la silueta (>0 dentro de la montaña)
  float relief = 0.0, ridgeD = 9.0, top = 0.0, sideS = 0.0;
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    float front = i < 3 ? 1.0 : 0.0;
    float j = mod(fi, 3.0);
    float cLon = j * 2.0943951 + 0.35 + (1.0 - front) * 1.0472;
    float H = front > 0.5 ? (j < 0.5 ? 0.72 : (j < 1.5 ? 0.62 : 0.56)) : 0.36;
    float d = mt_wrap(lon - cLon);
    float below = H - y;
    // la arista serpentea al bajar
    float axis = d * 0.9 + (n1 - 0.5) * 0.22 * clamp(below * 3.0, 0.0, 1.0);
    float m = H - abs(d) * (front > 0.5 ? 0.9 : 0.62) - y + (n2 - 0.5) * 0.07;
    if (m > 0.0 && (front > 0.5 || cover <= 0.0)) {
      float w = max(below, 0.05) * 0.95;
      float a = clamp(1.0 - abs(axis) / w, 0.0, 1.0);          // dos caras planas que caen desde la arista
      float r = (front > 0.5 ? 0.035 : 0.015) + a * min(below, 0.3) * (front > 0.5 ? 0.42 : 0.2);
      r *= smoothstep(0.0, 0.035, m) * 0.5 + 0.5;
      if (m > cover) { cover = m; relief = r; ridgeD = abs(axis); top = H; sideS = sign(axis); }
    }
  }
  float mount = smoothstep(-0.004, 0.006, cover) * step(BASE, y);
  float below = top - y;
  // barrancos en diagonal desde la arista
  float gv = sk_noise3(vec3((ridgeD * 1.0 + y * 0.8) * 17.0, sideS * 3.0, y * 3.0));
  float gully = (1.0 - abs(gv * 2.0 - 1.0)) * smoothstep(0.015, 0.09, ridgeD);
  float snowLine = 0.2 + (gv - 0.5) * 0.16 + (n2 - 0.5) * 0.08;
  float snow = mount * (1.0 - smoothstep(snowLine - 0.006, snowLine + 0.006, below)) * step(0.3, top);

  // ---- cielo: titanio amatista cincelado, con los rayos del alba grabados tras cada cumbre
  float dr = mt_wrap(lon - 0.35);
  dr -= 2.0943951 * floor(dr / 2.0943951 + 0.5);
  float ra = atan(dr * cl, y - 0.25);
  float ray = cos(ra * 20.0);                 // par: sin costura entre sectores
  float far_ = smoothstep(0.1, 0.9, length(vec2(dr * cl, y - 0.4)));
  float facet = smoothstep(-0.55, 0.55, ray);
  vec3 col = mix(vec3(0.42, 0.14, 0.62), vec3(0.07, 0.035, 0.2), far_) * (0.7 + 0.5 * facet);
  float rou = 0.36, metal = 0.85;
  float h = facet * 0.007 * (1.0 - smoothstep(0.75, 0.86, abs(y))) + (sk_noise3(p * 40.0) - 0.5) * 0.002;
  vec3 emis = col * 0.14;
  // estrellas engastadas
  vec3 sc = floor(p * 11.0);
  float sh = sk_hash(sc);
  if (sh > 0.86 && y > 0.45) {
    float sd = length(fract(p * 11.0) - 0.5);
    float s = 1.0 - smoothstep(0.1, 0.17, sd);
    col = mix(col, vec3(0.85, 0.83, 0.95), s);
    metal = mix(metal, 1.0, s);
    emis += vec3(0.8, 0.75, 1.0) * s * (0.25 + 0.6 * pow(max(sin(t * 1.6 + sh * 90.0), 0.0), 6.0));
  }

  // ---- montaña
  if (mount > 0.0) {
    vec3 plat = mix(vec3(0.20, 0.17, 0.30), vec3(0.62, 0.62, 0.76), smoothstep(0.55, 0.0, below));
    plat *= 0.78 + 0.35 * n2;
    plat *= 1.0 - 0.45 * pow(gully, 3.0);
    col = mix(col, plat, mount);
    metal = mix(metal, 0.92, mount);
    rou = mix(rou, 0.34, mount);
    h = relief * mount + gully * 0.010 * mount + (sk_noise3(p * 34.0) - 0.5) * 0.008 * mount;
    emis += plat * 0.05 * mount;
    float crest = (1.0 - smoothstep(0.004, 0.014, ridgeD)) * mount;
    col = mix(col, vec3(0.95, 0.9, 1.0), crest * 0.7);
  }
  if (snow > 0.0) {
    vec3 sn = vec3(0.88, 0.9, 1.0) * (0.9 + 0.2 * n2);
    col = mix(col, sn, snow);
    metal = mix(metal, 0.05, snow);
    rou = mix(rou, 0.55, snow);
    h += 0.010 * snow;
    float gl = step(0.95, sk_hash(floor(p * 45.0))) * pow(max(sin(t * 2.5 + sk_hash(floor(p * 45.0)) * 70.0), 0.0), 10.0);
    emis += sn * 0.16 * snow + vec3(1.0) * gl * snow * 1.2;
  }
  // sombra que la montaña arroja sobre la piedra
  col *= 1.0 - 0.6 * smoothstep(-0.07, -0.004, cover) * (1.0 - mount) * step(BASE, y);

  // ---- raíces de roca con vetas de luz
  if (y < BASE) {
    float r1 = sk_noise3(p * 5.0 + vec3(0.0, 0.0, 7.0));
    float r2 = sk_noise3(p * 11.0 + 2.0);
    float crag = 1.0 - abs(r1 * 2.0 - 1.0);
    h = crag * 0.055 + (1.0 - abs(r2 * 2.0 - 1.0)) * 0.022;
    col = mix(vec3(0.018, 0.01, 0.04), vec3(0.16, 0.11, 0.28), crag * r2);
    metal = 0.3; rou = 0.55;
    float vein = pow(1.0 - abs(sk_noise3(p * 4.2 + vec3(n1, n2, n1) * 1.2) * 2.0 - 1.0), 28.0);
    float pulse = 0.7 + 0.3 * sin(t * 1.4 + p.y * 9.0 + lon * 2.0);
    col = mix(col, uPalAccent, vein);
    emis = mix(col * 0.1, uPalAccent * 0.9 * pulse + vec3(0.2, 0.1, 0.25) * vein, vein);
    h -= vein * 0.012;
  }

  // ---- cordón de oro trenzado
  float cd = (y - BASE) / 0.034;
  if (abs(cd) < 1.0) {
    float twist = fract((lon * 26.0 + cd * 2.2) / 3.14159265 * 0.5);
    float strand = sin(twist * 3.14159265);
    float round_ = sqrt(1.0 - cd * cd);
    col = vec3(1.0, 0.68, 0.22) * (0.55 + 0.45 * strand);
    metal = 1.0; rou = 0.22;
    h = 0.025 + 0.022 * round_ + 0.008 * strand;
    emis = col * 0.08;
  }

  // ---- rosa de los vientos en los polos
  if (abs(y) > 0.86) {
    vec2 q = p.xz;
    float r = length(q);
    float a = atan(q.y, q.x);
    float f8 = abs(mod(a, 0.7853982) - 0.3926991) / 0.3926991; // 1 en la punta, 0 en el valle
    float len = mod(floor((a + 0.3926991) / 0.7853982), 2.0) < 0.5 ? 0.44 : 0.3;
    float edgeR = mix(0.17, len, pow(1.0 - (1.0 - f8), 3.0));
    float m = 1.0 - smoothstep(-0.006, 0.006, r - edgeR);
    float face = sign(mod(a, 0.7853982) - 0.3926991);
    col = mix(col, vec3(0.8, 0.8, 0.9) * (face > 0.0 ? 1.0 : 0.7), m);
    metal = mix(metal, 1.0, m); rou = mix(rou, 0.24, m);
    h = mix(h, 0.02 + 0.05 * f8 * clamp(1.0 - r / edgeR, 0.0, 1.0), m);
    emis = mix(emis, col * 0.08, m);
    float bez = 1.0 - smoothstep(0.012, 0.02, abs(r - 0.155));
    col = mix(col, vec3(1.0, 0.7, 0.25), bez); h += bez * 0.02; metal = mix(metal, 1.0, bez);
    if (r < 0.14) {
      float u = r / 0.14;
      col = mix(vec3(0.02, 0.05, 0.45), vec3(0.25, 0.35, 1.0), pow(1.0 - u, 1.5));
      metal = 0.0; rou = 0.04;
      h = 0.03 + 0.07 * sqrt(1.0 - u * u);
      vec2 hl = q / 0.14 - vec2(-0.3, 0.3);
      emis = col * 0.45 + vec3(1.0) * exp(-dot(hl, hl) * 25.0) * 0.8;
    }
  }

  // ---- relieve: gradiente de la altura sobre la esfera
  vec3 dpx = dFdx(p), dpy = dFdy(p);
  vec3 r1v = cross(dpy, p), r2v = cross(p, dpx);
  float det = dot(dpx, r1v);
  vec3 grad = (r1v * dFdx(h) + r2v * dFdy(h)) * sign(det) / max(abs(det), 1e-9);
  float gl2 = length(grad);
  grad *= min(1.0, 2.2 / max(gl2, 1e-4));
  vec3 nrm = -grad;

  // horneado de Baja (sin rotación): luz pintada en el color
  float baked = step(0.99999, vObjX.x) * step(0.99999, vObjY.y);
  col *= mix(1.0, clamp(0.95 + dot(nrm, vec3(0.45, 0.75, 0.48)) * 0.55, 0.45, 1.5), baked);

  diffuse.rgb = col;
  sk_nPert += nrm;
  sk_dRough += rou - 0.3;
  sk_dMetal += metal;

  vec3 nD = normalize(p + nrm);
  emis += col * pow(max(dot(nD, vObj), 0.0), 30.0) * metal * 0.3;
  vec3 sw = normalize(vec3(0.62, 0.48, 0.62));
  float sp = fract(t * (0.09 + 0.2 * uSpeed)) * 3.2 - 1.6;
  emis += col * exp(-pow((dot(p, sw) - sp) * 5.0, 2.0)) * metal * 0.45;
  emis += uPalGlow * uImpact * (0.1 + 0.4 * mount);
  sk_emis += emis;
}
`;

export default {
  glsl,
  uniforms: {},
  update() {},
  quality: { low: {}, medium: {}, high: {} },
};
