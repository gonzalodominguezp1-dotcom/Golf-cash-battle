// Tormenta Voltaica — un globo de plasma de Tesla.
// Dentro del cristal, en espacio de VISTA (no gira con la bola: es lo que hay dentro, como en un globo de plasma):
//   · NÚCLEO: electrodo blanco-violeta con un halo ancho.
//   · RAYOS: de 6 a 8 arcos que parten del núcleo en zigzag hasta tocar el cristal; cada uno con un núcleo blanco
//     finísimo, un cuerpo violeta y un resplandor azul, y en Alta con RAMAS que se bifurcan. Cambian de FORMA a
//     saltos (6-8 Hz), no de brillo. En el extremo, un FLASH de contacto donde el arco toca el cristal.
//   · TORMENTA: niebla violeta en remolino que se ilumina con cada salto de forma.
//   · uSpeed: sube el ritmo de los saltos. uImpact: los rayos engordan y se encienden.
// El cristal es dieléctrico y pulido; el efecto va casi todo en emisión (el bloom del juego lo recoge).
// Baja no ejecuta shader (material estándar + canvas).
export default {
  glsl: /* glsl */ `
float tv_wrap(float a) { return a - 6.2831853 * floor((a + 3.14159265) / 6.2831853); }
float tv_tri(float x) { return abs(fract(x) - 0.5) * 2.0; }

// Un rayo: devuelve .x = intensidad de línea (núcleo + cuerpo + resplandor), .y = flash de contacto
vec2 tv_bolt(vec2 q, float r, float th, float id, float tt, float wid, float branchOn) {
  float h0 = sk_hash(vec3(id, tt, 3.1));
  float h1 = sk_hash(vec3(id, tt, 7.7));
  float a0 = id * 6.2831853 / float(SK_BOLTS) + (h0 - 0.5) * 0.8;
  // zigzag: onda triangular + dos senos, amplitud creciente con el radio
  float zig = (tv_tri(r * 3.1 + h1 * 3.0) - 0.5) * 0.16 + sin(r * 9.0 + h0 * 9.0) * 0.12 + sin(r * 23.0 + h1 * 9.0) * 0.05 + sin(r * 47.0 + h0 * 5.0) * 0.02;
  float theta = a0 + zig * (0.35 + r);
  float d = tv_wrap(th - theta) * max(r, 0.12);
  float body = exp(-pow(d / (0.022 * wid), 2.0));
  float core = exp(-pow(d / (0.006 * wid), 2.0));
  float glow = exp(-pow(d / (0.09 * wid), 2.0)) * 0.2;
  float along = smoothstep(0.1, 0.2, r) * (1.0 - smoothstep(0.985, 1.0, r));
  float line = (core * 1.6 + body * 0.9 + glow) * along;
  // rama: parte del arco hacia el 45-60 % del recorrido
  if (branchOn > 0.5 && h0 > 0.35) {
    float rb = 0.45 + 0.2 * h1;
    float tb = a0 + ((tv_tri(rb * 3.1 + h1 * 3.0) - 0.5) * 0.16 + sin(rb * 9.0 + h0 * 9.0) * 0.12) * (0.35 + rb);
    float k = (h1 - 0.5) * 2.6;
    float thB = tb + (r - rb) * k + sin(r * 22.0 + h0 * 7.0) * 0.07 * (r - rb);
    float dB = tv_wrap(th - thB) * max(r, 0.12);
    float inB = smoothstep(rb, rb + 0.03, r) * (1.0 - smoothstep(rb + 0.2 + 0.2 * h0, rb + 0.36 + 0.2 * h0, r));
    line += (exp(-pow(dB / (0.02 * wid), 2.0)) * 0.9 + exp(-pow(dB / (0.07 * wid), 2.0)) * 0.18) * inB;
  }
  // contacto con el cristal: mancha brillante en el extremo
  float thEnd = a0 + (((tv_tri(3.1 + h1 * 3.0) - 0.5) * 0.16 + sin(9.0 + h0 * 9.0) * 0.12 + sin(23.0 + h1 * 9.0) * 0.05 + sin(47.0 + h0 * 5.0) * 0.02)) * 1.35;
  vec2 endP = vec2(cos(thEnd), sin(thEnd)) * 0.97;
  float flash = exp(-pow(length(q - endP) / (0.075 * wid), 2.0));
  return vec2(line, flash);
}

void skinPattern(vec3 p, inout vec4 diffuse) {
  vec3 nv = normalize(p.x * vObjX + p.y * vObjY + p.z * vObjZ);
  float cz = clamp(nv.z, 0.0, 1.0);
  float rim = 1.0 - cz;
  vec2 q = nv.xy;
  float r = length(q);
  float th = atan(q.y, q.x);
  float rate = SK_RATE_F + 2.0 * clamp(uSpeed, 0.0, 1.0);
  float tt = floor(uTime * rate) + floor(uSeed);
  float wid = 1.0 + 0.7 * uImpact;
  float front = step(0.0, nv.z);                                 // solo el hemisferio que mira a cámara

  float lines = 0.0, flashes = 0.0;
  for (int i = 0; i < 8; i++) {
    if (i >= SK_BOLTS) break;
    vec2 b = tv_bolt(q, r, th, float(i), tt, wid, float(SK_BRANCH));
    lines += b.x;
    flashes += b.y;
  }

  // ---- niebla de tormenta
  float flick = 0.8 + 0.4 * sk_hash(vec3(tt, 1.0, 2.0));
  vec3 fq = vec3(q * 2.4, uTime * 0.12);
  float fog = sk_fbm3(fq + vec3(cos(th * 2.0 + uTime * 0.3), sin(th * 2.0 + uTime * 0.3), 0.0) * 0.4, SK_NOISE);
  float fogI = (0.1 + 0.9 * fog) * (1.0 - smoothstep(0.6, 1.0, r)) * (0.25 + 0.75 * smoothstep(0.0, 0.5, r));

  // ---- núcleo
  float core = exp(-pow(r / 0.06, 2.0));
  float halo = exp(-r * 4.2);
  float coreRing = exp(-pow((r - 0.105) / 0.02, 2.0));

  vec3 white = vec3(0.95, 0.88, 1.0);
  vec3 body = uPalAccent * 1.5;
  vec3 blueGlow = uPalGlow * 1.2;

  diffuse.rgb = uPalBase * 0.15;
  sk_dMetal = -1.0;
  sk_dRough = -0.06;

  vec3 em = vec3(0.0);
  em += mix(body, white, clamp(lines * 0.5, 0.0, 1.0)) * lines * 1.8;
  em += blueGlow * lines * 0.35;
  em += white * flashes * 2.2 + uPalAccent * flashes * 1.2;
  em += mix(uPalAccent, uPalBase * 3.0, 0.35) * fogI * 0.14 * flick;
  em += white * core * 3.0 + uPalAccent * halo * 0.55 + white * coreRing * 0.7;
  em *= front * (0.9 + 0.1 * sin(uTime * 2.5)) * (1.0 + uImpact * 0.6);
  sk_emis += em;

  // borde del cristal: leve oscurecimiento hacia el borde y un tenue brillo violeta
  diffuse.rgb *= 1.0 - 0.5 * rim;
  sk_emis += uPalAccent * pow(rim, 3.5) * 0.5;
}
`,
  uniforms: {},
  update() {},
  quality: {
    low: { bolts: 5, rate: 6, branch: 0, noise: 1 },
    medium: { bolts: 5, rate: 6, branch: 1, noise: 2 },
    high: { bolts: 7, rate: 6, branch: 1, noise: 3 },
  },
};
