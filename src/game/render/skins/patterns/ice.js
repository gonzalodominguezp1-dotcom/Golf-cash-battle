// Criónova — hielo glaciar con profundidad.
// No es una bola de cristal lisa: es un bloque de hielo viejo visto por dentro. Tres capas de fracturas a distinta
// profundidad (con PARALAJE: al mover la cámara o girar la bola, las capas hondas se desplazan respecto a la
// superficie, dando volumen real), cada vez más azules y tenues; burbujas de aire atrapadas con borde brillante y
// centro oscuro; una costra de ESCARCHA blanca y mate en los polos y el borde; y cristales de hielo que centellean.
// El cuerpo pasa del blanco-cian de la superficie al azul cobalto de lo hondo y se ilumina por dentro (dispersión
// subsuperficial falsa: emisión azul que sube con el grosor visible).
// Material por píxel: hielo claro = pulido (rough 0.1); escarcha = mate (rough 0.75); fracturas = brillo de arista.
// uImpact: onda de escarcha blanca; uState: más fracturas iluminadas de azul eléctrico. Baja no ejecuta shader.
export default {
  glsl: /* glsl */ `
const float IC_FR = 0.12;

// capa de fracturas: .x = línea brillante de la grieta, .y = dentro de la grieta (hueco oscuro)
vec2 ic_cracks(vec3 q, float scale) {
  vec3 wq = (vec3(sk_noise3(q * 2.3), sk_noise3(q * 2.3 + 5.0), sk_noise3(q * 2.3 + 9.0)) - 0.5) * 0.5;   // grietas sinuosas, no poligonales
  vec3 v = sk_voronoi3((q + wq) * scale);
  float keep = step(0.3, sk_noise3(q * 3.1 + 2.0));          // no todas las aristas se agrietan
  float line = (1.0 - smoothstep(0.0, 0.04, v.y)) * keep;
  float gap = (1.0 - smoothstep(0.0, 0.012, v.y)) * keep;
  return vec2(line, gap);
}

void skinPattern(vec3 p, inout vec4 diffuse) {
  p = normalize(p);
  vec3 vv = normalize(vViewPosition);
  vec3 vObj = vec3(dot(vv, vObjX), dot(vv, vObjY), dot(vv, vObjZ));
  float ndv = clamp(dot(p, vObj), 0.05, 1.0);
  vec3 sd = vec3(uSeed * 0.27);

  // ---- tres capas con paralaje: dirección del punto «más hondo» a lo largo del rayo de vista
  vec3 p1 = normalize(p - vObj * (0.10 / ndv));
  vec3 p2 = normalize(p - vObj * (0.22 / ndv));
  vec3 p3 = normalize(p - vObj * (0.38 / ndv));
  vec2 c0 = ic_cracks(p + sd, SK_SC_F);
  vec2 c1 = ic_cracks(p1 + sd + 3.1, SK_SC_F * 0.85);
  vec2 c2 = ic_cracks(p2 + sd + 7.7, SK_SC_F * 0.7);
  vec2 c3 = ic_cracks(p3 + sd + 11.3, SK_SC_F * 0.55);

  // ---- color de profundidad: cian pálido arriba → cobalto abajo
  vec3 turq = vec3(0.12, 0.62, 0.78);
  vec3 surf = mix(uPalBase * 0.9, turq, 0.35 + 0.35 * sk_noise3(p * 1.7 + sd));
  vec3 deep = vec3(0.01, 0.05, 0.27);
  float thick = smoothstep(0.25, 0.75, sk_fbm3(p * 1.7 + sd, 3));  // bolsas de hielo grueso (más azul) y fino
  vec3 body = mix(surf, deep, 0.12 + 0.75 * thick);
  float depthSum = c1.x * 0.5 + c2.x * 0.45 + c3.x * 0.4;
  body = mix(body, deep * 0.55, clamp(c1.y * 0.45 + c2.y * 0.55 + c3.y * 0.6, 0.0, 0.85));
  body += vec3(0.4, 0.8, 1.0) * depthSum * 0.3;               // la luz se cuela por las fracturas hondas
  body = mix(body, vec3(0.85, 0.96, 1.0), c0.x * 0.35);          // grietas de superficie: líneas claras

  // ---- burbujas de aire (celdas 3D, a dos profundidades)
  float bub = 0.0, bubRim = 0.0;
  for (int k = 0; k < 2; k++) {
    vec3 pk = k == 0 ? p1 : p2;
    vec3 bp = (pk + sd + float(k) * 5.0) * 16.0;
    vec3 bi = floor(bp);
    float hh = sk_hash(bi);
    vec3 off = (sk_hash3(bi + 2.3) - 0.5) * 0.5;
    float d = length(fract(bp) - 0.5 - off);
    float r = 0.1 + 0.16 * sk_hash(bi + 9.0);
    float on = step(0.72, hh);
    bub += (1.0 - smoothstep(r - 0.02, r, d)) * on * (k == 0 ? 0.9 : 0.6);
    bubRim += exp(-pow((d - r) / 0.025, 2.0)) * on * (k == 0 ? 1.0 : 0.6);
  }
  body = mix(body, vec3(0.03, 0.1, 0.22), clamp(bub, 0.0, 1.0) * 0.55);
  body += vec3(0.8, 0.95, 1.0) * bubRim * 0.5;

  // ---- escarcha: costra mate en los polos y el borde, con grano de cristal
  float rim = 1.0 - ndv;
  float polar = smoothstep(0.55, 0.95, abs(p.y));
  float fr = sk_fbm3(p * 5.0 + sd * 2.0, SK_OCT);
  float frost = smoothstep(0.55, 0.8, fr * 0.85 + polar * 0.35 + rim * rim * 0.3);
  float grain = sk_noise3(p * 70.0);
  vec3 frostC = vec3(0.86, 0.94, 1.0) * (0.85 + 0.3 * grain);
  body = mix(body, frostC, frost);

  diffuse.rgb = body;

  // ---- material: hielo pulido / escarcha mate / aristas brillantes
  sk_dMetal += 0.0;
  sk_dRough += frost * 0.62 + (c0.x + c1.x * 0.3) * -0.03;
  // relieve: grietas como surcos, escarcha con grano
  vec3 gn = sk_noiseGrad(p * 6.0 + sd, 0.04);
  sk_nPert += gn * 0.07 + gn * frost * 0.25 + normalize(cross(p, vec3(0.3, 1.0, 0.2))) * c0.y * 0.4;

  // ---- luz propia: dispersión subsuperficial azul y destello de cristales
  sk_emis += mix(uPalAccent * 0.5, vec3(0.1, 0.4, 0.9), 0.5) * (0.05 + 0.1 * thick) * (1.0 - frost) * (0.6 + 0.8 * rim);
  sk_emis += vec3(0.4, 0.75, 1.0) * depthSum * 0.18 * (1.0 + uState * 0.15);
  vec3 cp = p * 34.0;
  vec3 ci = floor(cp);
  float hs = sk_hash(ci + 1.0);
  vec3 off = (sk_hash3(ci + 4.0) - 0.5) * 0.6;
  float spot = smoothstep(0.17, 0.0, length(fract(cp) - 0.5 - off));
  float tw = pow(max(0.0, sin(uTime * (1.5 + 2.5 * hs) + hs * 60.0)), 14.0);
  sk_emis += vec3(0.85, 0.95, 1.0) * step(0.93, hs) * tw * spot * 2.4;
  float wave = exp(-pow((p.y - (1.0 - uImpact) * 2.2 + 1.1) * 4.0, 2.0)) * uImpact;
  sk_emis += vec3(0.7, 0.9, 1.0) * wave * 0.9;
}
`,
  uniforms: {},
  update() {},
  quality: {
    low: { sc: 3, oct: 1 },
    medium: { sc: 3.4, oct: 2 },
    high: { sc: 3.8, oct: 3 },
  },
};
