// La copa del roble no tapa el hoyo (El Viejo Roble).
//
// El roble de fuera del campo (course.trees) es tan grande que, desde la vista general y desde el arranque
// de la intro, su copa tapaba entero el rincón del hoyo, el hoyo y la bandera. En el sombreador de la copa y
// de las tarjetas de hojas se recortan, con un tramado (Bayer 4x4, sin texturas), los píxeles que quedan
// entre la cámara y:
// - el rincón del hoyo: una caja alrededor del hoyo, dentro del campo, de suelo a punta de bandera. Ahí se quita
//   solo una parte de las hojas (`veil`): el rincón se ve a través y la copa sigue ahí, como un velo;
// - el hoyo y la bandera: un cilindro de radio `core` alrededor del hoyo, recortado del todo;
// - la bola: un cono de la cámara a la bola (radio `ball` a la altura de la bola).
// Solo se recorta lo que está delante (el rayo de la cámara al píxel sigue y cruza el rincón o pasa junto a la
// bola): desde la cámara baja de la salida la copa queda por encima y se ve entera. El tronco no se recorta
// nunca y la sombra de la copa tampoco (la sombra se dibuja con otro material).
// Aquí van la cuenta (en JS, para las pruebas) y el mismo código en GLSL; oakDetail.js lo engancha.

export const OAK_SIGHT = {
  half: [1.6, 3.0], // medio ancho (x) y medio largo (z) de la caja del rincón, centrada en el hoyo (m)
  top: 1.9, // la bandera: palo de 1,7 m y la tela
  below: 0.3, // el embudo del hoyo baja un poco del suelo
  margin: 0.8, // borde suave del recorte alrededor de la caja (m)
  veil: 0.7, // parte de las hojas que se quita sobre el rincón (0..1)
  core: 0.9, // radio del cilindro del hoyo y la bandera, recortado del todo (m)
  coreMargin: 0.5, // borde suave del cilindro (m)
  ball: 0.7, // radio del recorte alrededor de la bola (m)
};

const f3 = (v) => v.toFixed(3);

/**
 * Foco del recorte de un hoyo con árboles: { box: [minX, minZ, maxX, maxZ], cup: [x, z], y0, y1, on: true } o null.
 * La caja va centrada en el hoyo y sin salirse del campo (bounds: courseBounds), de y0 a y1 (suelo a bandera).
 */
export function oakSightFocus(course, bounds = null, groundAt = () => 0) {
  if (!course?.trees?.length || !course.cup) return null;
  const [cx, cz] = course.cup;
  const [hx, hz] = OAK_SIGHT.half;
  let box = [cx - hx, cz - hz, cx + hx, cz + hz];
  if (bounds) box = [Math.max(box[0], bounds.minX), Math.max(box[1], bounds.minZ), Math.min(box[2], bounds.maxX), Math.min(box[3], bounds.maxZ)];
  const g = groundAt(cx, cz);
  return { box, cup: [cx, cz], y0: g - OAK_SIGHT.below, y1: g + OAK_SIGHT.top, on: true };
}

const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Distancia de (px, pz) al tramo a-b, en planta. */
function segDist(px, pz, ax, az, bx, bz) {
  const ux = bx - ax, uz = bz - az, l = ux * ux + uz * uz;
  const k = l > 0 ? Math.min(1, Math.max(0, ((px - ax) * ux + (pz - az) * uz) / l)) : 0;
  return Math.hypot(px - ax - ux * k, pz - az - uz * k);
}

/** Distancia con signo de (x, z) a la caja (negativa dentro). */
function boxDist(box, x, z) {
  const cx = (box[0] + box[2]) / 2, cz = (box[1] + box[3]) / 2;
  const qx = Math.abs(x - cx) - (box[2] - box[0]) / 2, qz = Math.abs(z - cz) - (box[3] - box[1]) / 2;
  return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0);
}

/**
 * Cuánto se recorta (0..1) el píxel de la copa en p visto desde cam. focus: oakSightFocus (o null);
 * ball: { x, y, z, r } (r 0 o sin bola: no cuenta). Es la misma cuenta que OAK_SIGHT_GLSL.
 */
export function oakSightFade(p, cam, focus, ball = null) {
  const dx = p.x - cam.x, dy = p.y - cam.y, dz = p.z - cam.z;
  let f = 0;
  if (focus?.on && dy < -1e-4 && p.y > focus.y0) {
    // el tramo del rayo (más allá del píxel) entre la punta de la bandera y el suelo, en planta
    const ya = Math.min(focus.y1, p.y);
    const ka = (ya - p.y) / dy, kb = (focus.y0 - p.y) / dy;
    const ax = p.x + dx * ka, az = p.z + dz * ka, bx = p.x + dx * kb, bz = p.z + dz * kb;
    const s = Math.min(boxDist(focus.box, ax, az), boxDist(focus.box, bx, bz), boxDist(focus.box, (ax + bx) / 2, (az + bz) / 2));
    const core = segDist(focus.cup[0], focus.cup[1], ax, az, bx, bz);
    f = Math.max(OAK_SIGHT.veil * (1 - smoothstep(0, OAK_SIGHT.margin, s)), 1 - smoothstep(OAK_SIGHT.core, OAK_SIGHT.core + OAK_SIGHT.coreMargin, core));
  }
  if (ball && ball.r > 0) {
    const bx = ball.x - p.x, by = ball.y - p.y, bz = ball.z - p.z;
    const t = bx * dx + by * dy + bz * dz;
    if (t > 0) {
      // distancia de la bola a la recta cámara-píxel: el cono de la cámara a la bola
      const k = t / (dx * dx + dy * dy + dz * dz);
      const d = Math.hypot(bx - dx * k, by - dy * k, bz - dz * k);
      f = Math.max(f, 1 - smoothstep(0.5 * ball.r, ball.r, d));
    }
  }
  return f;
}

/** Lo mismo en GLSL (va tras #include <common> del sombreador de fragmentos). */
export const OAK_SIGHT_GLSL = `
uniform vec4 uOakBox;
uniform vec3 uOakSpan;
uniform vec2 uOakCup;
uniform vec4 uOakBall;
float oakBoxDist(vec2 p) {
  vec2 c = 0.5 * (uOakBox.xy + uOakBox.zw), h = 0.5 * (uOakBox.zw - uOakBox.xy);
  vec2 q = abs(p - c) - h;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
}
float oakSegDist(vec2 p, vec2 a, vec2 b) {
  vec2 u = b - a;
  float l = dot(u, u);
  float k = l > 0.0 ? clamp(dot(p - a, u) / l, 0.0, 1.0) : 0.0;
  return length(p - a - u * k);
}
float oakSight(vec3 p) {
  vec3 d = p - cameraPosition;
  float f = 0.0;
  if (uOakSpan.z > 0.5 && d.y < -1e-4 && p.y > uOakSpan.x) {
    float ya = min(uOakSpan.y, p.y);
    vec2 a = p.xz + d.xz * ((ya - p.y) / d.y);
    vec2 b = p.xz + d.xz * ((uOakSpan.x - p.y) / d.y);
    float s = min(min(oakBoxDist(a), oakBoxDist(b)), oakBoxDist(0.5 * (a + b)));
    float core = oakSegDist(uOakCup, a, b);
    f = max(${f3(OAK_SIGHT.veil)} * (1.0 - smoothstep(0.0, ${f3(OAK_SIGHT.margin)}, s)), 1.0 - smoothstep(${f3(OAK_SIGHT.core)}, ${f3(OAK_SIGHT.core + OAK_SIGHT.coreMargin)}, core));
  }
  if (uOakBall.w > 0.0) {
    vec3 bp = uOakBall.xyz - p;
    float t = dot(bp, d);
    if (t > 0.0) {
      float dist = length(bp - d * (t / dot(d, d)));
      f = max(f, 1.0 - smoothstep(0.5 * uOakBall.w, uOakBall.w, dist));
    }
  }
  return f;
}
float oakBayer2(vec2 a) { a = floor(a); return fract(dot(a, vec2(0.5, a.y * 0.75))); }
float oakDither(vec2 a) { return oakBayer2(0.5 * a) * 0.25 + oakBayer2(a); }`;

/** La línea que recorta (va tras #include <clipping_planes_fragment>): con recorte 0 no se tira nada. */
export const OAK_SIGHT_DISCARD = 'if (oakSight(vOakP) > oakDither(gl_FragCoord.xy) + 0.030) discard;';
