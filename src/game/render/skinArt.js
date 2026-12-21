// Skins pintadas píxel a píxel en espacio de esfera (sin costuras ni distorsión en los polos):
// Ojo Loco (y sus variantes Fumao y Drogao), Oro y Diamante («Joya imperial»), Bola Illuminati y El Culo del Chileno.
// El dibujo principal mira al frente de la miniatura (u = 0,5; v = 0,5), es decir, a la dirección (-1, 0, 0)
// de `uvToSphere`. En ese frente: sx = -p.z crece hacia la derecha y sy = p.y hacia arriba.
// Sin three.js: lo usa ballPaint.js (interfaz y textura de la bola).

export const ART_PATTERNS = ['eyeball', 'camo_oro_diamante', 'illuminati', 'butt'];

const s2l = (c) => (c < 0.04045 ? c * 0.0773993808 : Math.pow(c * 0.9478672986 + 0.0521327014, 2.4));
const l2s = (c) => (c < 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 0.41666) - 0.055);
const COLS = new Map();
function col(hex) {
  const hit = COLS.get(hex);
  if (hit) return hit;
  const v = parseCol(hex);
  COLS.set(hex, v);
  return v;
}
function parseCol(hex) {
  let h = String(hex).replace('#', '');
  if (h.length === 3) h = h.replace(/./g, (x) => x + x);
  const n = parseInt(h.slice(0, 6), 16) || 0;
  return [s2l(((n >> 16) & 255) / 255), s2l(((n >> 8) & 255) / 255), s2l((n & 255) / 255)];
}
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const sstep = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mul3 = (a, k) => [a[0] * k, a[1] * k, a[2] * k];

// ruido de valor 3D suave y fbm (deterministas)
function hash3(x, y, z) {
  // hash entero (rápido y determinista en todas las plataformas)
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(z | 0, 0x2f2ea3a1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), uz = fz * fz * (3 - 2 * fz);
  const a = hash3(ix, iy, iz), b = hash3(ix + 1, iy, iz), c = hash3(ix, iy + 1, iz), d = hash3(ix + 1, iy + 1, iz);
  const e = hash3(ix, iy, iz + 1), f = hash3(ix + 1, iy, iz + 1), g = hash3(ix, iy + 1, iz + 1), h = hash3(ix + 1, iy + 1, iz + 1);
  const x1 = a + (b - a) * ux, x2 = c + (d - c) * ux, x3 = e + (f - e) * ux, x4 = g + (h - g) * ux;
  const y1 = x1 + (x2 - x1) * uy, y2 = x3 + (x4 - x3) * uy;
  return y1 + (y2 - y1) * uz;
}
function fbm(x, y, z, oct = 4) {
  let s = 0, a = 0.5, f = 1, n = 0;
  for (let i = 0; i < oct; i++) {
    s += noise(x * f, y * f, z * f) * a;
    n += a;
    a *= 0.5;
    f *= 2.03;
  }
  return s / n;
}
/** Línea fina donde el ruido cruza 0,5 (venas, grietas): 1 en la línea, 0 lejos. */
const ridge = (v, w) => 1 - sstep(0, w, Math.abs(v - 0.5));

function pointInPoly(x, y, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function starPoly(cx, cy, R) {
  const pts = [];
  for (let k = 0; k < 10; k++) {
    const a = Math.PI / 2 + (k * Math.PI) / 5;
    const r = k % 2 ? R * 0.382 : R;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return pts;
}

// ---------------------------------------------------------------- ojo
const VEIN = col('#c8394a'), VEIN_HOT = col('#c0182a');
function eyeballPixel(p, skin) {
  const e = skin.eye ?? {};
  const red = e.red ?? 0.15; // 0 limpio … 1 fumao
  const d = -p[0], sx = -p[2], sy = p[1];
  const ang = Math.acos(Math.max(-1, Math.min(1, d)));
  const R_IRIS = 0.6;
  const rPupil = R_IRIS * (e.pupil ?? 0.34);

  // esclerótica: blanco roto, más rosada y amarillenta hacia atrás y con el «fumao»
  let c = col(skin.base);
  const back = sstep(0.9, 2.6, ang);
  c = lerp3(c, col('#f1d7c4'), back * 0.55);
  c = lerp3(c, col('#f2b2a6'), red * (0.25 + 0.55 * sstep(0.7, 2.2, ang)));
  // venas rojas que nacen detrás y se afinan hacia el iris
  const toIris = sstep(R_IRIS + 0.05, R_IRIS + 0.9, ang);
  if (toIris > 0) {
    const w1 = 0.012 + red * 0.018, w2 = 0.008 + red * 0.012;
    const v1 = ridge(fbm(p[0] * 3.1 + 11, p[1] * 3.1, p[2] * 3.1, 3), w1);
    const v2 = ridge(fbm(p[0] * 6.3 - 4, p[1] * 6.3 + 2, p[2] * 6.3, 2), w2);
    const v3 = red > 0.3 ? ridge(fbm(p[0] * 11 + 7, p[1] * 11, p[2] * 11 - 3, 2), 0.006 + red * 0.008) : 0;
    const veins = clamp01(v1 * (0.55 + red * 0.45) + v2 * (0.35 + red * 0.55) + v3 * red * 0.7) * toIris * (0.35 + 0.65 * sstep(0.6, 2.4, ang) + red * 0.4);
    c = lerp3(c, red > 0.5 ? VEIN_HOT : VEIN, clamp01(veins * (0.55 + red * 0.45)));
  }
  // sombra suave alrededor del limbo (curvatura de la córnea)
  c = mul3(c, 1 - 0.18 * (1 - sstep(R_IRIS, R_IRIS + 0.22, ang)));

  // iris
  if (ang < R_IRIS + 0.02) {
    const r = ang / R_IRIS;
    const phi = Math.atan2(sy, sx);
    const cx = Math.cos(phi), cy = Math.sin(phi);
    const fibers = fbm(cx * 22, cy * 22, r * 2.2, 4); // fibras radiales
    const fine = fbm(cx * 60, cy * 60, r * 4, 2);
    const crypts = sstep(0.58, 0.7, fbm(cx * 7 + 3, cy * 7, r * 5, 3));
    const irisA = col(e.iris ?? '#3c8fd6');
    const irisB = col(e.iris2 ?? '#173d66');
    const collar = col(e.collar ?? '#b8862e');
    let ic = lerp3(irisB, irisA, clamp01(0.25 + fibers * 1.1 + (fine - 0.5) * 0.6));
    // collarete ámbar junto a la pupila, con borde irregular
    const collarEdge = 0.5 + (fbm(cx * 9, cy * 9, 1.7, 2) - 0.5) * 0.25;
    const rp = rPupil / R_IRIS;
    const collarT = 1 - sstep(rp + (collarEdge - rp) * 0.6, collarEdge, r);
    ic = lerp3(ic, collar, collarT * 0.75 * (0.6 + fibers * 0.6));
    ic = mul3(ic, 1 - crypts * 0.35);
    // anillo límbico oscuro
    ic = lerp3(ic, col('#0b1420'), sstep(0.8, 0.99, r) * 0.85);
    // pupila (borde algo irregular)
    const pr = rPupil * (1 + (fine - 0.5) * 0.05);
    ic = lerp3(ic, col('#030303'), 1 - sstep(pr - 0.012, pr + 0.006, ang));
    c = lerp3(ic, c, sstep(R_IRIS - 0.012, R_IRIS + 0.015, ang));
  }
  // brillos húmedos de la córnea (ventana grande y punto pequeño)
  const hl1 = Math.exp(-(((sx + 0.2) / 0.085) ** 2 + ((sy - 0.2) / 0.06) ** 2));
  const hl2 = Math.exp(-(((sx - 0.17) / 0.03) ** 2 + ((sy + 0.15) / 0.03) ** 2));
  c = lerp3(c, [1, 1, 1], clamp01((hl1 * 0.85 + hl2 * 0.6) * (d > 0 ? 1 : 0)));
  // párpados: solo las variantes que los declaran (`eye.lid`); Ojo Loco base sigue siendo el globo desnudo
  return e.lid ? eyelidPass(p, c, e.lid, red) : c;
}

// ---------------------------------------------------------------- párpados
// Coordenadas del ojo: lon (horizontal, + hacia el lado externo) y lat (vertical, + hacia arriba), en radianes
// desde el centro del iris. La abertura es una almendra entre el borde del párpado superior (yu) y del inferior (yl);
// fuera de ella es piel: margen con línea de pestañas, pliegue, abultamiento, surco y bolsa bajo el ojo, arrugas finas,
// poros y rubor. Dentro, el globo recibe la sombra del párpado, la línea de agua rosada, el menisco lagrimal y la
// carúncula del ángulo interno. Todo en función de `lid` (ver las dos variantes en progress/skins.js).
const LASH = col('#140a0a');
const clampN = (x, a, b) => (x < a ? a : x > b ? b : x);

/** Cobertura 0..1 de una fila de pestañas: `h` es la altura sobre el borde, `lon` la posición a lo largo del párpado. */
function lashCover(lon, h, o) {
  if (h <= 0 || h > o.len) return 0;
  const lon0 = lon - o.fan * (lon / o.W) * h; // abanico: las externas se abren hacia fuera
  const i = Math.round(lon0 / o.sp);
  const hi = hash3(i, o.seed, 3), hj = hash3(i, o.seed, 9);
  const Li = o.len * (0.55 + 0.45 * hi); // cada pestaña, su largo
  if (h > Li) return 0;
  const dist = Math.abs(lon0 - (hj - 0.5) * 0.12 * h - i * o.sp);
  const w = o.w * Math.pow(1 - h / Li, 0.6); // se afina hacia la punta
  return 1 - sstep(w * 0.5, w, dist);
}

function eyelidPass(p, c, L, red) {
  const d = -p[0], sx = -p[2], sy = p[1];
  const lon = Math.atan2(sx, d);
  const lat = Math.asin(clampN(sy, -1, 1));
  const W = L.width ?? 1.05;
  const x = lon / W, ax = Math.abs(x);
  const tilt = (L.tilt ?? 0.06) * clampN(x, -1, 1); // + sube la comisura externa, − la deja caída
  // el vértice del párpado superior queda hacia el lagrimal; el del inferior, hacia fuera
  const ux = clampN((x + 0.14) / (x < -0.14 ? 0.86 : 1.14), -1, 1);
  const lx = clampN((x - 0.12) / (x > 0.12 ? 0.88 : 1.12), -1, 1);
  const yu = tilt + L.hu * Math.pow(1 - ux * ux, 0.9);
  const yl = tilt - L.hl * Math.pow(1 - lx * lx, 1.05);
  const dUp = yu - lat, dLow = lat - yl;
  const open = Math.min(dUp, dLow, (1 - ax) * W * 0.8); // >0 dentro de la abertura
  const eyeM = sstep(-0.006, 0.006, open);
  const flush = L.flush ?? 0.3;
  const wE = 1 - sstep(0.95, 1.6, ax); // la estructura del párpado no da la vuelta a la bola

  // ---- globo ocular visto entre los párpados
  let ec = c;
  if (eyeM > 0) {
    const sh = L.shadow ?? 0.6;
    ec = mul3(ec, Math.max(0.2, 1 - sh * 0.62 * Math.exp(-Math.max(dUp, 0) / 0.13) - 0.22 * Math.exp(-Math.max(dLow, 0) / 0.07) - 0.28 * Math.exp(-((1 - ax) * W) / 0.14)));
    // borde interno (mucosa) del párpado superior
    ec = lerp3(ec, col('#8f3a36'), (1 - sstep(0, 0.026, dUp)) * 0.7);
    // línea de agua del inferior: rosada, más roja cuanto más rubor, con el menisco lagrimal brillando encima
    const water = (1 - sstep(0.028, 0.05, dLow)) * 0.85;
    ec = lerp3(ec, lerp3(col('#e8aaa0'), col('#c23a3a'), clamp01(flush + red * 0.4)), water);
    ec = lerp3(ec, [1, 1, 1], Math.exp(-(((dLow - 0.062) / 0.008) ** 2)) * 0.3 * sstep(0.1, 0.3, 1 - ax));
    // carúncula (el montículo rosa del lagrimal) con su brillo húmedo, y la pliega semilunar junto a ella
    const m = sstep(-0.7, -0.86, x);
    ec = lerp3(ec, col('#cf7f78'), m * 0.92);
    ec = lerp3(ec, [1, 0.9, 0.88], Math.exp(-((((x + 0.86) / 0.035) ** 2) + (((lat - 0.01) / 0.03) ** 2))) * 0.55);
    ec = lerp3(ec, col('#d99a92'), Math.exp(-(((x + 0.64 + 1.4 * lat * lat) / 0.025) ** 2)) * 0.32 * sstep(0.02, 0.08, open));
    // vasos de la conjuntiva: troncos finos que se ramifican y se espesan hacia las comisuras
    const angE = Math.acos(clampN(d, -1, 1));
    const scl = sstep(0.64, 0.72, angE);
    if (scl > 0) {
      const vk = L.veins ?? 0.5;
      const wq = (fbm(p[0] * 5 + 2, p[1] * 5, p[2] * 5, 2) - 0.5) * 0.35; // deformación: vasos sinuosos
      const trunk = ridge(fbm(p[0] * 4.2 + wq, p[1] * 4.2 + wq, p[2] * 4.2 - wq, 3), 0.024);
      const twig = ridge(fbm(p[0] * 9 + 5 + wq, p[1] * 9 - wq, p[2] * 9, 3), 0.014);
      const hair = ridge(fbm(p[0] * 19 - 3, p[1] * 19 + wq, p[2] * 19, 2), 0.006);
      const corner = 0.45 + 0.9 * Math.exp(-((1 - ax) * W) / 0.3); // más vasos junto a las comisuras
      const v = clamp01((trunk * 0.9 + twig * 0.75 + hair * 0.5) * vk * corner) * scl;
      ec = lerp3(ec, lerp3(col('#b02a2e'), col('#8a1a28'), trunk), Math.min(1, v * (0.75 + 0.5 * clamp01(red + flush * 0.5))));
    }
    // si el párpado está caído, las pestañas del superior cuelgan por delante del iris
    if (L.lashFall && dUp > 0) ec = lerp3(ec, LASH, lashCover(lon, dUp, { sp: 0.04, len: 0.1 * L.lashFall, w: 0.012, fan: -0.5, seed: 31, W }) * 0.85 * wE);
  }
  if (eyeM >= 1) return ec;

  // ---- piel
  const mid = (yu + yl) * 0.5;
  const above = lat >= mid;
  const hA = lat - yu, hB = yl - lat; // altura sobre el borde superior / bajo el inferior
  const dm = above ? hA : hB;
  const gate = 1 - sstep(0.96, 1.0, ax); // el margen solo existe entre las comisuras
  let s = col(L.skin);
  s = mul3(s, 0.93 + 0.14 * fbm(p[0] * 2.4 + 5, p[1] * 2.4, p[2] * 2.4, 2));
  // textura de piel a tres escalas: poros, grano fino y microsurcos en rombo
  const pore = fbm(p[0] * 58, p[1] * 58, p[2] * 58, 2);
  s = mul3(s, 0.94 + 0.12 * pore);
  s = mul3(s, 0.97 + 0.06 * noise(p[0] * 150, p[1] * 150, p[2] * 150));
  s = mul3(s, 1 - 0.07 * Math.max(ridge(noise(p[0] * 42 + p[1] * 30, p[1] * 42 - p[2] * 30, p[2] * 42), 0.07), ridge(noise(p[0] * 30 - p[2] * 40, p[1] * 38 + p[0] * 20, p[2] * 30 + 9), 0.07)));
  s = mul3(s, 1 - 0.1 * sstep(0.72, 0.9, pore)); // poros abiertos, más oscuros
  // rubor: más vascularizada cerca del borde y alrededor de la órbita
  s = lerp3(s, col('#c4605a'), flush * (0.5 * Math.exp(-Math.max(dm, 0) / 0.07) + 0.2 * Math.exp(-Math.max(dm, 0) / 0.35)) * wE);
  if (above) {
    const ch = L.crease * (1.1 - 0.25 * ax); // altura del pliegue sobre el borde
    const taper = sstep(1.0, 0.7, ax);
    s = mul3(s, 1 + 0.1 * Math.exp(-(((hA - ch * 0.45) / (ch * 0.55 + 0.02)) ** 2)) * wE); // lid abultado
    if (hA < ch) s = mul3(s, 1 - 0.22 * (L.fold ?? 0.3) * Math.exp(-(ch - hA) / 0.045) * wE); // sombra bajo el pliegue
    s = lerp3(s, col('#6a3228'), 0.78 * Math.exp(-(((hA - ch) / 0.008) ** 2)) * taper); // línea del pliegue, más fina y honda
    s = mul3(s, 1 + 0.14 * Math.exp(-(((hA - ch - 0.016) / 0.01) ** 2)) * taper); // labio de piel que atrapa la luz
    if ((L.fold ?? 0) > 0.5) { // párpado pesado: segundo pliegue y piel descolgada sobre el primero
      const c2 = ch * 1.9;
      s = lerp3(s, col('#6a3228'), 0.5 * Math.exp(-(((hA - c2) / 0.009) ** 2)) * taper);
      s = mul3(s, 1 + 0.1 * Math.exp(-(((hA - c2 - 0.018) / 0.012) ** 2)) * taper);
    }
    s = mul3(s, 1 + 0.08 * Math.exp(-(((hA - ch - 0.08) / 0.07) ** 2)) * wE); // luz sobre el pliegue
    s = lerp3(s, LASH, 0.8 * (1 - sstep(0.004, 0.018, hA)) * gate); // línea de raíces de pestañas
    if (gate > 0) {
      const lk = L.lash ?? 1;
      const base = 0.17 * lk * (1 - ax ** 3) * (0.7 + 0.3 * (x + 1) * 0.5); // largas fuera, cortas junto al lagrimal
      const row1 = lashCover(lon, hA, { sp: 0.036, len: base, w: 0.014, fan: 0.9, seed: 11, W });
      const row2 = lashCover(lon + 0.018, hA, { sp: 0.036, len: base * 0.72, w: 0.012, fan: 0.7, seed: 23, W });
      s = lerp3(s, LASH, Math.max(row1, row2) * 0.92 * gate);
    }
  } else {
    const trough = 0.17;
    const bag = (L.puff ?? 0.3) * Math.exp(-(((hB - trough * 0.45) / 0.09) ** 2)) * wE;
    s = mul3(s, 1 + 0.07 * bag); // bolsa
    s = lerp3(s, col(L.bag ?? '#9a6a72'), 0.5 * (L.puff ?? 0.3) * Math.exp(-(((hB - trough) / 0.05) ** 2)) * (1 - sstep(0.85, 1, ax)) * wE); // surco / ojera
    s = lerp3(s, col('#6b3a30'), 0.35 * (1 - sstep(0.003, 0.012, hB)) * gate); // raíz de las pestañas inferiores
    if (gate > 0) s = lerp3(s, LASH, lashCover(lon, hB, { sp: 0.06, len: 0.07 * (L.lash ?? 1), w: 0.01, fan: -0.3, seed: 47, W }) * 0.6 * gate);
  }
  // venas azuladas y capilares bajo la piel fina del párpado
  const vk = L.veins ?? 0.5;
  if (vk > 0 && wE > 0) {
    const thin = Math.exp(-Math.max(dm, 0) / 0.2) * wE; // la piel es más fina cerca del borde
    const wq = (fbm(p[0] * 4 + 8, p[1] * 4, p[2] * 4, 2) - 0.5) * 0.4;
    const blue = ridge(fbm(p[0] * 7.5 + wq, p[1] * 7.5 - wq, p[2] * 7.5 + 4, 3), 0.022);
    const cap = ridge(fbm(p[0] * 22 + 3, p[1] * 22 + wq, p[2] * 22, 2), 0.012);
    s = lerp3(s, col('#6f5f93'), blue * thin * vk * 0.4);
    s = lerp3(s, col('#c2494a'), cap * thin * (0.25 + flush * 0.5) * 0.45);
  }
  // arrugas: núcleo oscuro y, pegado, un borde iluminado (luz desde arriba) para que se lean con relieve
  const wk = L.wrinkle ?? 0.3;
  const eyeSide = 1 - sstep(1.0, 2.2, Math.abs(lon));
  if (wk > 0 && eyeSide > 0) {
    const near = Math.exp(-Math.max(dm, 0) / 0.28) * eyeSide;
    const warp = Math.sin(lon * 7 + 1.3) * 0.012;
    const fld = (la, k) => fbm(lon * 2.2 + 3, (la + warp) * k, 1.7, 3);
    for (const [k, wd, amp] of [[30, 0.034, 0.4], [66, 0.04, 0.22]]) {
      const dk = ridge(fld(lat, k), wd);
      const lt = ridge(fld(lat - 0.016, k), wd) * (1 - dk);
      s = mul3(s, 1 - amp * dk * wk * near + 0.11 * lt * wk * near);
    }
    const ox = lon - W, oy = lat - (L.tilt ?? 0.06), r2 = Math.hypot(ox, oy);
    const feetW = sstep(0.6, 0.22, r2) * sstep(0.1, 0.26, r2) * sstep(-0.05, 0.1, ox) * eyeSide;
    const ang2 = Math.atan2(oy, ox);
    const fk = ridge(fbm(ang2 * 9, 3.3, r2 * 3, 2), 0.05);
    const fl = ridge(fbm(ang2 * 9 + 0.12, 3.3, r2 * 3, 2), 0.05) * (1 - fk);
    s = mul3(s, 1 - 0.2 * fk * wk * feetW + 0.07 * fl * wk * feetW);
  }
  return eyeM > 0 ? lerp3(s, ec, eyeM) : s;
}

// ------------------------------------------------- oro y diamante («Joya imperial»)
// Versión pintada (calidad Baja) del diseño de patterns/oro_diamante.js: huevo de joyería con enrejado de oro sobre las
// 6 caras de un cubo, esmalte negro con torneado, pavé de diamantes, diamantes en los nodos, cinturones de platino en
// las aristas y una gran joya en cada esquina. Misma geometría que el shader; el relieve se hornea como luz fija.
const OG_K = 1.25, OG_RW = 0.11;
const OG_LIGHT = [-0.4, 0.62, 0.68];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const add3 = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const fireOf = (h) => [0.5 + 0.5 * Math.cos(6.2831853 * h), 0.5 + 0.5 * Math.cos(6.2831853 * (h + 0.33)), 0.5 + 0.5 * Math.cos(6.2831853 * (h + 0.67))];
const hash2 = (a, b, c = 0) => hash3(Math.floor(a * 7.13 + 1000), Math.floor(b * 3.77 + 1000), Math.floor(c * 5.31 + 1000));

/** Gema de talla brillante: devuelve { gem, bezel, nT, h, cut, rl } (d = distancias ≥ 0, r2 = vector del centro al punto). */
function ogGem(d, r2, R, dA, dB, seed) {
  const L = Math.hypot(d[0], d[1]), rl = L / R;
  const gem = 1 - sstep(0.9, 1, rl);
  const bezel = sstep(0.9, 1, rl) * (1 - sstep(1.3, 1.45, rl));
  let o = add3(add3([0, 0, 0], dA, r2[0]), dB, r2[1]);
  const ol = Math.hypot(...o) || 1;
  o = [o[0] / ol, o[1] / ol, o[2] / ol];
  const fa = Math.atan2(d[1], d[0]) * 1.2732395;
  const fi = Math.floor(fa), ff = fa - fi;
  const ring = rl > 0.52 ? 1 : 0;
  const h = hash2(fi, ring, seed);
  const table = 1 - sstep(0.3, 0.36, rl);
  const k = (0.5 + 0.6 * ring) * (0.8 + 0.4 * h) * (1 - table);
  const cut = Math.max(1 - sstep(0, 0.07, Math.min(ff, 1 - ff)), 1 - sstep(0, 0.05, Math.abs(rl - 0.52))) * (1 - 0.5 * table);
  return { gem, bezel, nT: [o[0] * k, o[1] * k, o[2] * k], h, cut, rl, o };
}

function jewelPixel(p, skin) {
  const ap = [Math.abs(p[0]), Math.abs(p[1]), Math.abs(p[2])];
  const mx = Math.max(ap[0], ap[1], ap[2]);
  let e1, e2, cu, cv;
  if (ap[0] >= ap[1] && ap[0] >= ap[2]) { e1 = [0, 1, 0]; e2 = [0, 0, 1]; cu = p[1]; cv = p[2]; }
  else if (ap[1] >= ap[2]) { e1 = [1, 0, 0]; e2 = [0, 0, 1]; cu = p[0]; cv = p[2]; }
  else { e1 = [1, 0, 0]; e2 = [0, 1, 0]; cu = p[0]; cv = p[1]; }
  const u = Math.atan(cu / mx) * 1.2732395, v = Math.atan(cv / mx) * 1.2732395;
  const dA = [(e1[0] + e2[0]) * 0.70710678, (e1[1] + e2[1]) * 0.70710678, (e1[2] + e2[2]) * 0.70710678];
  const dB = [(e1[0] - e2[0]) * 0.70710678, (e1[1] - e2[1]) * 0.70710678, (e1[2] - e2[2]) * 0.70710678];
  const abx = (u + v) * OG_K, aby = (u - v) * OG_K;
  const cx = Math.floor(abx), cy = Math.floor(aby);
  const fx = abx - cx - 0.5, fy = aby - cy - 0.5;
  const sgx = fx < 0 ? -1 : 1, sgy = fy < 0 ? -1 : 1;
  const ndx = 0.5 - Math.abs(fx), ndy = 0.5 - Math.abs(fy);
  const eRail = Math.min(ndx, ndy);
  const par = (cx + cy) & 1;
  const gold = col(skin.base), ice = col(skin.accent), enamel = col(skin.secondary), plat = [0.93, 0.95, 1];
  let c = enamel, nrm = [0, 0, 0];

  if (!par) {
    const len = Math.hypot(fx, fy), th = Math.atan2(fy, fx);
    const rays = Math.sin(th * 40), rings = Math.sin(len * 90);
    const k = sstep(0.04, 0.16, len);
    const gl = (0.6 * rays + 0.4 * rings) * k;
    c = add3(mul3(enamel, 1 + 0.8 * gl), [0.012, 0.016, 0.03], 0.5 + 0.5 * rays);
    c = add3(c, gold, 0.1 * (0.5 + 0.5 * rays) * k);
    nrm = add3(add3([0, 0, 0], dA, -Math.sin(th) * 0.18 * rays * k), dB, Math.cos(th) * 0.18 * rays * k);
  } else {
    const gx = fx * 9, gy = fy * 9, ix = Math.floor(gx), iy = Math.floor(gy);
    const lx = gx - ix - 0.5, ly = gy - iy - 0.5;
    const inside = Math.max(Math.abs((ix + 0.5) / 9), Math.abs((iy + 0.5) / 9)) < 0.5 - OG_RW - 0.05 ? 1 : 0;
    const sd = Math.hypot(lx, ly);
    const stone = (1 - sstep(0.4, 0.47, sd)) * inside;
    const hs = hash2(ix, iy, cx * 3 + cy * 7);
    let sc = mul3(ice, (0.95 - 0.65 * hs) * (1.15 - 0.55 * sstep(0, 0.45, sd)));
    sc = lerp3(sc, [1, 1, 1], sstep(0.88, 1, hs) * 0.6);
    c = lerp3(mul3(gold, 0.32), sc, stone);
    const k = (0.8 * sstep(0, 0.42, sd)) / (sd + 1e-3);
    nrm = add3(add3([0, 0, 0], dA, lx * k * stone), dB, ly * k * stone);
  }

  // hilos de oro
  const rail = 1 - sstep(OG_RW * 0.8, OG_RW, eRail);
  if (rail > 0) {
    let rn = [0, 0, 0];
    if (ndx < OG_RW) rn = add3(rn, dA, -sgx * (ndx / OG_RW) * 0.95);
    if (ndy < OG_RW) rn = add3(rn, dB, -sgy * (ndy / OG_RW) * 0.95);
    const bead = 0.5 + 0.5 * Math.sin((ndx < ndy ? aby : abx) * 62);
    const groove = 1 - sstep(0, 0.016, eRail);
    const rc = mul3(gold, (0.82 + 0.3 * bead) * (0.7 + 0.5 * (1 - eRail / OG_RW)) * (1 - 0.5 * groove));
    c = lerp3(c, rc, rail);
    nrm = lerp3(nrm, rn, rail);
  }

  // diamantes en los nodos
  {
    const r2 = [-sgx * ndx, -sgy * ndy];
    const g = ogGem([ndx, ndy], r2, 0.17, dA, dB, cx * 5 + cy * 13);
    const fire = fireOf(g.h);
    let gc = lerp3(mul3(ice, 0.8 - 0.7 * g.h * g.h), mul3(fire, 0.55), 0.03 + (g.h > 0.86 ? 0.1 : 0));
    gc = lerp3(gc, [0.96, 0.98, 1], g.cut * 0.75);
    c = lerp3(c, gc, g.gem);
    c = lerp3(c, mul3(gold, 1.1), g.bezel);
    nrm = lerp3(nrm, g.nT, g.gem);
    const bo = add3(add3([0, 0, 0], dA, r2[0]), dB, r2[1]);
    const bl = Math.hypot(...bo) || 1;
    nrm = lerp3(nrm, mul3(bo, (-0.35 + 0.7 * sstep(1, 1.45, g.rl)) / bl), g.bezel);
  }

  // cinturones de platino en las aristas
  const de = 1 - Math.max(Math.abs(u), Math.abs(v));
  const bw = 0.078, bm = 1 - sstep(bw * 0.8, bw, de);
  if (bm > 0) {
    const uDom = Math.abs(u) > Math.abs(v);
    const sAlong = uDom ? v : u, te = clamp01(de / bw);
    const across = uDom ? mul3(e1, -Math.sign(u)) : mul3(e2, -Math.sign(v));
    const along = uDom ? e2 : e1;
    const pearl = 0.5 + 0.5 * Math.cos((sAlong * 6.2831853) / 0.13);
    const bN = add3(mul3(across, te * 0.95), along, Math.sin((sAlong * 6.2831853) / 0.13) * -0.45 * (1 - te * 0.5));
    c = lerp3(c, mul3(plat, (0.78 + 0.3 * pearl) * (0.85 + 0.3 * (1 - te))), bm);
    nrm = lerp3(nrm, bN, bm);
  }

  // joyas de las esquinas
  {
    const cdx = 1 - Math.abs(u), cdy = 1 - Math.abs(v), cR = 0.3;
    if (Math.hypot(cdx, cdy) < cR * 1.5) {
      const r2 = [-Math.sign(u) * cdx, -Math.sign(v) * cdy];
      const g = ogGem([cdx, cdy], r2, cR, e1, e2, 41 + Math.sign(p[0]) * 3 + Math.sign(p[1]) * 5 + Math.sign(p[2]) * 7);
      const fire = fireOf(g.h);
      let gc = lerp3(mul3(ice, 0.9 - 0.8 * g.h * g.h), mul3(fire, 0.6), 0.04 + (g.h > 0.8 ? 0.12 : 0));
      gc = lerp3(gc, [0.97, 0.99, 1], g.cut * 0.8);
      c = lerp3(c, gc, g.gem);
      c = lerp3(c, mul3(plat, 0.7 + 0.4 * sstep(1, 1.45, g.rl)), g.bezel);
      const bo = add3(add3([0, 0, 0], e1, r2[0]), e2, r2[1]);
      const bl = Math.hypot(...bo) || 1;
      nrm = lerp3(nrm, g.nT, g.gem);
      nrm = lerp3(nrm, mul3(bo, (-0.35 + 0.8 * sstep(1, 1.45, g.rl)) / bl), g.bezel);
    }
  }

  // relieve horneado como luz fija suave
  return mul3(c, clampN(1 + 0.35 * dot3(nrm, OG_LIGHT), 0.7, 1.35));
}
// ------------------------------------------------------------ illuminati
const ILL_APEX = 0.66, ILL_BASE = -0.52, ILL_HALF = 0.72;
function illuminatiPixel(p) {
  const d = -p[0], sx = -p[2], sy = p[1];
  // fondo: verde billete con grabado de guilloché
  const lon = Math.atan2(p[2], p[0]);
  const gl = Math.sin((p[1] * 26 + Math.sin(lon * 6) * 0.9) * Math.PI) * Math.sin((p[1] * 9 - Math.cos(lon * 9) * 0.5) * Math.PI);
  let c = lerp3(col('#0b2a1e'), col('#1f5a3e'), 0.4 + gl * 0.35);
  c = lerp3(c, col('#3f8a5f'), ridge(0.5 + gl * 0.5, 0.05) * 0.35);
  if (d < 0.05) return c;
  const fade = sstep(0.05, 0.3, d);
  const E = [0, 0.3]; // centro del ojo
  const ex = sx - E[0], ey = sy - E[1];
  const half = (ILL_HALF * (ILL_APEX - sy)) / (ILL_APEX - ILL_BASE);
  const inTri = sy > ILL_BASE && sy < ILL_APEX && Math.abs(sx) < half;
  if (!inTri) {
    // rayos de luz dorada alrededor de la pirámide
    const a = Math.atan2(ey, ex);
    const dist = Math.hypot(ex, ey);
    const ray = Math.pow(Math.max(0, Math.cos(a * 16)), 6) * (1 - sstep(0.3, 0.95, dist));
    const halo = Math.exp(-((dist / 0.42) ** 2)) * 0.5;
    c = lerp3(c, col('#ffd86b'), clamp01((ray * 0.75 + halo) * fade));
    // borde oscuro del triángulo
    const edgeD = Math.min(Math.abs(Math.abs(sx) - half), sy < ILL_BASE ? ILL_BASE - sy : 1);
    if (sy > ILL_BASE - 0.02 && sy < ILL_APEX + 0.02) c = lerp3(c, col('#3a2604'), (1 - sstep(0.006, 0.02, edgeD)) * fade);
    return c;
  }
  const edgeIn = Math.min(half - Math.abs(sx), sy - ILL_BASE);
  const CAP = 0.1; // la piedra de arriba (con el ojo) flota sobre la pirámide
  if (sy < CAP - 0.05) {
    // cuerpo de la pirámide: sillares de piedra dorada; la cara izquierda recibe la luz
    const row = Math.floor((sy - ILL_BASE) / 0.085);
    const off = row % 2 ? 0.09 : 0;
    const fy = ((sy - ILL_BASE) / 0.085) % 1;
    const fx = (((sx + off + 2) / 0.18) % 1 + 1) % 1;
    const mortar = Math.max(1 - sstep(0.06, 0.14, fy), 1 - sstep(0.03, 0.07, Math.min(fx, 1 - fx)));
    const stone = fbm(sx * 14, sy * 14, row, 3);
    c = lerp3(col('#7a5a1c'), col('#d6a94a'), 0.35 + stone * 0.5);
    c = mul3(c, sx < 0 ? 1.12 : 0.78);
    c = lerp3(c, col('#2a1c06'), mortar * 0.75);
  } else if (sy < CAP) {
    c = lerp3(c, col('#ffe9a0'), 0.55); // ranura de luz
  } else {
    // piedra angular brillante con el ojo que todo lo ve
    const gtop = clamp01((sy - CAP) / (ILL_APEX - CAP));
    c = lerp3(col('#ffd34d'), col('#fff6c8'), gtop * 0.6 + Math.exp(-((Math.hypot(ex, ey) / 0.18) ** 2)) * 0.5);
    const EW = 0.17;
    const k = ex / EW;
    const lidH = 0.085 * Math.max(0, 1 - k * k);
    const inEye = Math.abs(k) < 1 && Math.abs(ey) < lidH;
    const lidEdge = Math.abs(Math.abs(ey) - lidH);
    if (inEye) {
      const r = Math.hypot(ex, ey);
      let ec = col('#fbf5e6');
      const a = Math.atan2(ey, ex);
      const fib = fbm(Math.cos(a) * 18, Math.sin(a) * 18, r * 10, 3);
      ec = lerp3(ec, lerp3(col('#0c2d4a'), col('#2f7fbf'), fib), 1 - sstep(0.055, 0.062, r));
      ec = lerp3(ec, col('#020202'), 1 - sstep(0.022, 0.028, r));
      const hl = Math.exp(-(((ex + 0.018) / 0.01) ** 2 + ((ey - 0.02) / 0.01) ** 2));
      c = lerp3(ec, [1, 1, 1], hl);
    }
    if (Math.abs(k) < 1.06) c = lerp3(c, col('#1a1003'), (1 - sstep(0.004, 0.012, lidEdge)) * (Math.abs(k) < 1 ? 1 : 0.6));
    // pestañas de arriba
    if (Math.abs(k) < 0.85 && ey > lidH && ey < lidH + 0.035) {
      const lash = Math.pow(Math.abs(Math.sin(k * 14)), 12);
      c = lerp3(c, col('#1a1003'), lash * 0.8);
    }
  }
  c = lerp3(c, col('#3a2604'), 1 - sstep(0.006, 0.02, edgeIn));
  return c;
}

// --------------------------------------------------- el culo del chileno
const STAR = starPoly(-0.29, 0.705, 0.045);
function buttPixel(p) {
  const d = -p[0], sx = -p[2], sy = p[1];
  const skin = col('#eeaa86');
  let c = lerp3(col('#c97f5c'), skin, 0.55 + 0.45 * sstep(-1, 0.4, d));
  // calzoncillo bajado con la bandera de Chile (banda alrededor de la bola)
  const B0 = 0.5, B1 = 0.64, B2 = 0.78;
  if (sy > B0 && sy < B2) {
    const elastic = 0.92 + 0.08 * Math.sin(Math.atan2(p[2], p[0]) * 90);
    c = sy > B1 ? col('#f4f4f4') : col('#d52b1e');
    if (d > 0 && sy > B1 && sx > -0.43 && sx < -0.15) {
      c = pointInPoly(sx, sy, STAR) ? col('#ffffff') : col('#0039a6');
    }
    c = mul3(c, elastic);
    const seam = Math.min(sy - B0, B2 - sy);
    c = mul3(c, 1 - 0.45 * (1 - sstep(0.004, 0.016, seam)));
    // costura punteada
    if (Math.abs(sy - (B0 + 0.02)) < 0.004 && Math.sin(Math.atan2(p[2], p[0]) * 160) > 0) c = mul3(c, 0.6);
    return c;
  }
  if (sy >= B2) return mul3(c, 0.98);
  // sombra que deja el calzoncillo sobre la piel
  c = mul3(c, 1 - 0.3 * (1 - sstep(0, 0.06, B0 - sy)));
  if (d < 0) {
    // por detrás: la «tripa» con un ombligo
    const bx = p[2], by = sy + 0.1;
    const nav = Math.exp(-((bx / 0.03) ** 2 + (by / 0.04) ** 2));
    return lerp3(c, col('#7a3f2c'), nav * 0.8 * sstep(0, -0.4, d));
  }
  // nalgas: brillo en cada una, sombra hacia la raja y rubor
  for (const s of [-1, 1]) {
    const hx = sx - s * 0.36, hy = sy - 0.05;
    c = lerp3(c, col('#ffd9c2'), Math.exp(-((hx / 0.16) ** 2 + (hy / 0.2) ** 2)) * 0.6);
    const bx = sx - s * 0.33, by = sy + 0.2;
    c = lerp3(c, col('#f27c7c'), Math.exp(-((bx / 0.13) ** 2 + (by / 0.09) ** 2)) * 0.35);
  }
  const ax = Math.abs(sx);
  // raja: curva suave desde la banda hacia abajo
  const cleftTop = B0 - 0.02;
  if (sy < cleftTop) {
    const along = sstep(cleftTop, cleftTop - 0.15, sy) * sstep(-0.98, -0.72, sy);
    const wob = sx - 0.012 * Math.sin(sy * 9);
    c = mul3(c, 1 - 0.28 * Math.exp(-((wob / 0.13) ** 2)) * along);
    c = lerp3(c, col('#6b3020'), Math.exp(-((wob / 0.012) ** 2)) * along * 0.9);
  }
  // pliegues de debajo de cada nalga (sonrisa)
  if (ax > 0.04 && ax < 0.66) {
    const t = (ax - 0.33) / 0.3;
    const creaseY = -0.5 + 0.13 * t * t;
    const taper = sstep(0.04, 0.12, ax) * (1 - sstep(0.52, 0.66, ax));
    c = lerp3(c, col('#8a4430'), Math.exp(-(((sy - creaseY) / 0.016) ** 2)) * taper * 0.85);
    if (sy < creaseY) c = mul3(c, 1 - 0.18 * taper * sstep(creaseY, creaseY - 0.1, sy));
  }
  return c;
}

const PIXEL = { eyeball: eyeballPixel, camo_oro_diamante: jewelPixel, illuminati: illuminatiPixel, butt: buttPixel };

/** Pinta la textura equirrectangular (w × h) de una skin de ART_PATTERNS. */
export function paintSkinArt(g, w, h, skin) {
  const fn = PIXEL[skin.pattern];
  if (!fn || !g.createImageData) {
    g.fillStyle = skin.base;
    g.fillRect(0, 0, w, h);
    return;
  }
  const img = g.createImageData(w, h);
  const data = img.data;
  const p = [0, 0, 0];
  for (let y = 0; y < h; y++) {
    const phi = ((y + 0.5) / h) * Math.PI;
    const sp = Math.sin(phi), cp = Math.cos(phi);
    // cerca de los polos la fila está sobremuestreada: se calcula 1 de cada `step` píxeles y se repite
    const step = Math.max(1, Math.min(8, Math.floor(0.9 / Math.max(sp, 1e-3))));
    for (let x = 0; x < w; x++) {
      if (x % step) {
        const i = (y * w + x) * 4, j = i - 4;
        data[i] = data[j];
        data[i + 1] = data[j + 1];
        data[i + 2] = data[j + 2];
        data[i + 3] = 255;
        continue;
      }
      const th = ((x + 0.5) / w) * 2 * Math.PI;
      p[0] = sp * Math.cos(th);
      p[1] = cp;
      p[2] = sp * Math.sin(th);
      const c = fn(p, skin);
      const i = (y * w + x) * 4;
      data[i] = Math.round(clamp01(l2s(clamp01(c[0]))) * 255);
      data[i + 1] = Math.round(clamp01(l2s(clamp01(c[1]))) * 255);
      data[i + 2] = Math.round(clamp01(l2s(clamp01(c[2]))) * 255);
      data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
}
