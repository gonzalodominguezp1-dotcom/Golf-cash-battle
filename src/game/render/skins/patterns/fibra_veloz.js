// Fibra Veloz — carbono de competición con venas de brasa.
// Trama de sarga 2/2 real (tows con sección redonda, ocultándose bajo el vecino), por las 6 caras de un cubo
// (proyección equiangular) con una ranura de panel en las aristas. Brillo ANISÓTROPO: cada tow brilla según el ángulo
// entre su fibra y el vector medio, así urdimbre y trama se alternan al girar. Laca transparente (el finish).
// Una banda aerodinámica de CHEVRONES naranja incandescente rodea la bola con líneas de velocidad que corren,
// y por el carbono serpentean venas de brasa que crecen con uSpeed (0..1) y destellan con uImpact.
// Material por píxel: carbono dieléctrico-metálico, banda y venas emisivas. Baja no ejecuta shader.
export default {
  glsl: /* glsl */ `
const float FV_FM = 0.3;
const float FV_FR = 0.2;
const float FV_K = 8.0;       // tows por unidad de cara

void skinPattern(vec3 p, inout vec4 diffuse) {
  p = normalize(p);
  vec3 ap = abs(p);
  float mx = max(ap.x, max(ap.y, ap.z));
  vec3 e1, e2; float cu, cv;
  if (ap.x >= ap.y && ap.x >= ap.z) { e1 = vec3(0.0, 1.0, 0.0); e2 = vec3(0.0, 0.0, 1.0); cu = p.y; cv = p.z; }
  else if (ap.y >= ap.z)            { e1 = vec3(1.0, 0.0, 0.0); e2 = vec3(0.0, 0.0, 1.0); cu = p.x; cv = p.z; }
  else                              { e1 = vec3(1.0, 0.0, 0.0); e2 = vec3(0.0, 1.0, 0.0); cu = p.x; cv = p.y; }
  float u = atan(cu / mx) * 1.2732395;
  float v = atan(cv / mx) * 1.2732395;

  // ---- sarga 2/2
  vec2 c = vec2(u, v) * FV_K;
  vec2 ij = floor(c);
  vec2 f = fract(c);
  float warp = step(mod(ij.x + ij.y, 4.0), 1.5);                  // 1: tow vertical (a lo largo de v) arriba
  float across = mix(f.y, f.x, warp);
  float along = mix(f.x, f.y, warp);
  // ¿el tow continúa en la celda anterior / siguiente a lo largo de su fibra?
  float tPrev = mod(ij.x + ij.y - 1.0 + 8.0, 4.0);
  float tNext = mod(ij.x + ij.y + 1.0, 4.0);
  float samePrev = step(tPrev, 1.5) * warp + (1.0 - step(tPrev, 1.5)) * (1.0 - warp);
  float sameNext = step(tNext, 1.5) * warp + (1.0 - step(tNext, 1.5)) * (1.0 - warp);
  // la sarga avanza en diagonal: a lo largo del tow la celda vecina es de otro tipo; el solape lo marca el extremo
  float endAO = (1.0 - samePrev * 0.0) * (1.0 - smoothstep(0.0, 0.22, along)) * 0.55 + (1.0 - smoothstep(1.0, 0.78, along)) * 0.0;
  endAO += smoothstep(0.78, 1.0, along) * 0.55;
  float hgt = sin(across * 3.14159265);
  float edgeAO = 1.0 - smoothstep(0.0, 0.2, hgt);
  vec3 Tf = warp > 0.5 ? e2 : e1;
  vec3 Ta = warp > 0.5 ? e1 : e2;
  float cellH = sk_hash(vec3(ij, 3.0 + uSeed * 0.1));
  float fiber = 0.5 + 0.5 * sin(across * 40.0 + cellH * 6.0);       // hebras finas dentro del tow

  float ao = 1.0 - clamp(endAO, 0.0, 1.0) * 0.8 - edgeAO * 0.5;
  vec3 carbon = vec3(0.012, 0.013, 0.017) * (0.75 + 0.5 * cellH) * (0.8 + 0.4 * fiber);
  carbon *= clamp(ao, 0.0, 1.0);

  // ---- ranura de panel en las aristas del cubo
  float em = max(abs(u), abs(v));
  float seamG = smoothstep(0.972, 0.99, em);
  carbon *= 1.0 - 0.85 * seamG;

  // ---- brillo anisótropo
  vec3 vv = normalize(vViewPosition);
  vec3 vo = vec3(dot(vv, vObjX), dot(vv, vObjY), dot(vv, vObjZ));
  vec3 L = vec3(-0.45, 0.65, 0.62);
  vec3 lo = normalize(vec3(dot(L, vObjX), dot(L, vObjY), dot(L, vObjZ)));
  vec3 H = normalize(lo + vo);
  float TH = dot(Tf, H);
  float aniso = pow(sqrt(max(1.0 - TH * TH, 0.0)), 14.0) * pow(max(dot(p, H), 0.0), 5.0);
  float topShine = hgt * hgt * (1.0 - clamp(endAO, 0.0, 1.0));
  vec3 silver = vec3(0.62, 0.68, 0.78);

  // ---- banda aerodinámica de chevrones
  vec3 ax = normalize(vec3(0.35, 0.9, 0.25));
  vec3 b1 = normalize(cross(ax, vec3(0.0, 0.0, 1.0)));
  vec3 b2 = cross(ax, b1);
  float belt = dot(p, ax);
  float ang = atan(dot(p, b2), dot(p, b1));
  float ab = abs(belt);
  float bandM = 1.0 - smoothstep(0.1, 0.112, ab);
  float rim = (1.0 - smoothstep(0.0, 0.008, abs(ab - 0.125))) + (1.0 - smoothstep(0.0, 0.006, abs(ab - 0.15))) * 0.8;
  float spd = 0.15 + uSpeed * 1.4;
  float chev = fract(ang * 2.6 + ab * 5.5 - uTime * spd * 0.35);
  float chevM = smoothstep(0.0, 0.05, chev) * (1.0 - smoothstep(0.38, 0.45, chev));
  // líneas de velocidad con longitud variable
  float lineId = floor(ang * 18.0);
  float lh = sk_hash(vec3(lineId, 1.0, uSeed));
  float lf = fract(ang * 18.0);
  float run = fract(ang * 0.3183 * 0.5 + uTime * spd * (0.1 + lh * 0.2) + lh * 9.0);
  float sl = step(0.5, lh) * (1.0 - smoothstep(0.0, 0.25 * lh + 0.02, run)) * (1.0 - smoothstep(0.1, 0.22, abs(lf - 0.5))) * smoothstep(0.17, 0.2, ab) * (1.0 - smoothstep(0.3, 0.36, ab));

  // ---- venas de brasa
  vec3 wq = vec3(sk_noise3(p * 2.0 + uSeed * 0.2), sk_noise3(p * 2.0 + 5.0), sk_noise3(p * 2.0 + 9.0)) - 0.5;
  vec3 vor = sk_voronoi3(p * 2.1 + wq * 0.9 + uSeed * 0.3);
  float vw = 0.02 + 0.01 * uSpeed;
  float vein = 1.0 - smoothstep(vw * 0.4, vw, vor.y);
  float keep = step(0.42, sk_hash(vec3(vor.z * 53.0, 2.0, 1.0)));
  float veinGlow = 1.0 - smoothstep(0.0, 0.11, vor.y);
  vein *= keep * (1.0 - bandM) * (1.0 - smoothstep(0.34, 0.4, ab) * 0.0);
  veinGlow *= keep * (1.0 - bandM);
  float flick = 0.7 + 0.3 * sin(uTime * 3.0 + vor.z * 40.0 + dot(p, vec3(8.0, 5.0, 6.0)));
  float heat = 0.28 + 1.05 * uSpeed;
  float hit = 1.0 + uImpact * 2.6;

  // ---- composición
  vec3 body = carbon;
  float orange = clamp(bandM * chevM + rim * (1.0 - bandM) * 0.0, 0.0, 1.0);
  body = mix(body, vec3(0.006, 0.006, 0.008), bandM);               // fondo de la banda: negro mate
  body = mix(body, vec3(0.04, 0.012, 0.0), vein);

  diffuse.rgb = body;
  sk_dMetal += 0.35 * topShine * (1.0 - bandM) + 0.1 * bandM - FV_FM * 0.0;
  sk_dRough += 0.05 * (1.0 - hgt) - 0.04 * topShine + 0.2 * bandM * (1.0 - chevM);
  // relieve del tow (cilindro) y bisel de la banda
  sk_nPert += Ta * cos(across * 3.14159265) * 0.1 * (1.0 - bandM) * (warp > 0.5 ? 1.0 : 1.0) * (1.0 - seamG);
  sk_nPert += -ax * sign(belt) * (smoothstep(0.1, 0.112, ab) - smoothstep(0.112, 0.126, ab)) * 0.35;

  sk_emis += silver * aniso * topShine * 0.55 * (1.0 - bandM);
  sk_emis += uPalAccent * orange * (1.5 + 1.0 * uSpeed) * hit;
  sk_emis += mix(uPalSecondary, uPalGlow, 0.5) * orange * chevM * 0.12 * hit;
  sk_emis += uPalSecondary * rim * 1.8 * (0.6 + uSpeed) * hit * smoothstep(0.1, 0.112, ab);
  sk_emis += uPalSecondary * sl * (1.4 + 1.6 * uSpeed) * hit;
  sk_emis += mix(uPalAccent, uPalSecondary, 0.35) * vein * heat * flick * 2.0 * hit;
  sk_emis += mix(uPalAccent, vec3(1.0, 0.25, 0.0), 0.4) * veinGlow * heat * flick * 0.5 * hit;
  sk_emis += uPalGlow * vein * heat * flick * (0.4 + 0.8 * uImpact);
  sk_emis += uPalAccent * seamG * 0.18 * (0.4 + uSpeed) * hit;
}
`,
  uniforms: {},
  update() {},
  quality: { low: {}, medium: {}, high: {} },
};
