// Skins pintadas píxel a píxel en espacio de esfera (sin costuras ni distorsión en los polos):
// Ojo Loco (y sus variantes Fumao y Drogao), Oro y Diamante, Bola Illuminati y El Culo del Chileno.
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

// Fibonacci + celda de Voronoi más cercana sobre la esfera (camuflaje)
function fibPoints(n, jitter = 0.35) {
  const pts = [];
  const ga = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - ((i + 0.5) / n) * 2;
    const r = Math.sqrt(1 - y * y);
    const a = i * ga + (hash3(i, 3, 7) - 0.5) * jitter;
    const p = [Math.cos(a) * r, y + (hash3(i, 9, 1) - 0.5) * jitter * 0.3, Math.sin(a) * r];
    const l = Math.hypot(...p);
    pts.push(p.map((v) => v / l));
  }
  return pts;
}
const CAMO_PTS = fibPoints(42);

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
  return c;
}

// ------------------------------------------------- oro y diamante (camo)
function camoPixel(p) {
  let best = -2, second = -2, bi = 0;
  for (let i = 0; i < CAMO_PTS.length; i++) {
    const q = CAMO_PTS[i];
    const dt = p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
    if (dt > best) {
      second = best;
      best = dt;
      bi = i;
    } else if (dt > second) second = dt;
  }
  const edge = Math.acos(Math.min(1, second)) - Math.acos(Math.min(1, best)); // distancia al borde de la celda
  const q = CAMO_PTS[bi];
  const isDiamond = hash3(bi, 5, 2) > 0.48;
  // base tangente de la celda para trocearla en facetas
  const up = Math.abs(q[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  let t1 = [up[1] * q[2] - up[2] * q[1], up[2] * q[0] - up[0] * q[2], up[0] * q[1] - up[1] * q[0]];
  const l1 = Math.hypot(...t1);
  t1 = t1.map((v) => v / l1);
  const t2 = [q[1] * t1[2] - q[2] * t1[1], q[2] * t1[0] - q[0] * t1[2], q[0] * t1[1] - q[1] * t1[0]];
  const dv = [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
  const a = Math.atan2(dv[0] * t2[0] + dv[1] * t2[1] + dv[2] * t2[2], dv[0] * t1[0] + dv[1] * t1[1] + dv[2] * t1[2]);
  const nf = isDiamond ? 6 : 4;
  const fi = Math.floor(((a + Math.PI) / (2 * Math.PI)) * nf + hash3(bi, 1, 1));
  const fh = hash3(bi, fi, 4);
  let c;
  if (isDiamond) {
    // diamante: facetas blanco hielo y azul claro, alguna con destello de arcoíris
    const hue = (fh * 37) % 6;
    const prism = [clamp01(Math.abs(hue - 3) - 1), clamp01(2 - Math.abs(hue - 2)), clamp01(2 - Math.abs(hue - 4))];
    c = lerp3(col('#8fc3ee'), [1, 1, 1], 0.15 + fh * 0.85);
    if (fh > 0.86) c = lerp3(c, prism, 0.3);
  } else {
    // oro: caras de oro pulido, unas en sombra y otras al sol
    const brushed = fbm(p[0] * 40, p[1] * 3, p[2] * 40, 2);
    c = lerp3(col('#6e4304'), col('#ffe27a'), 0.15 + fh * 0.8 + (brushed - 0.5) * 0.2);
  }
  // juntas negras entre celdas y filo dorado (como el camuflaje de maestría)
  const seam = 1 - sstep(0.012, 0.026, edge);
  c = lerp3(c, col('#ffcf4a'), sstep(0.026, 0.04, edge) * (1 - sstep(0.04, 0.06, edge)) * 0.8);
  c = lerp3(c, col('#0b0905'), seam);
  return c;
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

const PIXEL = { eyeball: eyeballPixel, camo_oro_diamante: camoPixel, illuminati: illuminatiPixel, butt: buttPixel };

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
