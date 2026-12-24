// Muro de sillares con albardilla (tema granCanon): cuerpo de dos hiladas y, encima, una tapa de losas más claras que
// vuela 1,5 cm por cada lado. Solo visual; la tapa mide justo 2·WALL_HALF, que es con lo que choca la bola.
//
// - Variante de la familia 'stone': makeStoneWall la usa cuando la ficha del tema lo pide (theme.decor.walls.kind
//   'ashlar'). Los demás temas siguen con su muro de siempre.
// - Una malla y un material. La sección es fija y se extruye a lo largo; los extremos se cortan a inglete en las curvas
//   (ends), así una curva de muchos tramos se ve continua, sin dientes ni pilares.
// - Textura propia (caché de textureCache.js): las dos hiladas en la mitad de abajo y las losas en la de arriba. El
//   despiece sale de stoneLayout, así que las juntas van a matajunta. Determinista.
import * as THREE from 'three';
import { WALL_HALF } from '../../physics.js';
import { cached } from '../textureCache.js';
import { WALL_BODY_H_NEW } from './wallsCommon.js';

const H = WALL_BODY_H_NEW;
const CAP_Y = 0.268; // donde empieza la tapa (m)
const BODY_HALF = WALL_HALF - 0.015;
const BEVEL = 0.018;
const LAP = 0.0015; // lo que se pisan dos tramos en el inglete: sin él se cuelan puntos de luz por la junta
const TW = 512, ROW = 32, TH = 128; // textura: dos hiladas de 32 texels y las losas en los 64 de arriba
const TILE = 2.96; // metros que ocupa la textura a lo largo (la de stoneWall.js)

// sección, de la base izquierda a la derecha: [z, y, v de la textura]
const SECTION = (() => {
  const cap = [[-WALL_HALF, CAP_Y], [-WALL_HALF, H - BEVEL], [BEVEL - WALL_HALF, H], [WALL_HALF - BEVEL, H], [WALL_HALF, H - BEVEL], [WALL_HALF, CAP_Y]];
  let run = 0;
  const steps = cap.map(([z, y], i) => (run += i ? Math.hypot(z - cap[i - 1][0], y - cap[i - 1][1]) : 0));
  const bodyV = (y) => (0.5 * y) / CAP_Y;
  return [
    [-BODY_HALF, 0, 0], [-BODY_HALF, 0.09, bodyV(0.09)], [-BODY_HALF, CAP_Y, 0.499],
    ...cap.map(([z, y], i) => [z, y, 0.502 + (0.496 * steps[i]) / run]),
    [BODY_HALF, CAP_Y, 0.499], [BODY_HALF, 0.09, bodyV(0.09)], [BODY_HALF, 0, 0],
  ];
})();
const CAP_FROM = 3, CAP_TO = 8; // puntos de la tapa en SECTION

/**
 * Geometría del muro, centrada en x. ends = [inicio, fin]: null (extremo recto, con WALL_HALF de más como siempre) o la
 * tangente de medio giro de la curva (inglete en el vértice; positiva si gira hacia +z). start corre el despiece.
 */
export function ashlarGeometry(len, { ends = [null, null], start = 0 } = {}) {
  const half = len / 2, inner = half - WALL_HALF;
  const x0 = (z) => (ends[0] === null ? -half : Math.min(-0.002, -inner - LAP + z * ends[0]));
  const x1 = (z) => (ends[1] === null ? half : Math.max(0.002, inner + LAP - z * ends[1]));
  const pos = [], uv = [], col = [];
  // sombra: la base y el hueco bajo el vuelo de la tapa
  const tone = (i) => (i === 0 || i === SECTION.length - 1 ? 0.5 : i === 2 || i === SECTION.length - 3 ? 0.62 : i === CAP_FROM || i === CAP_TO ? 0.82 : 1);
  const put = (x, [z, y], u, v, k) => {
    pos.push(x, y, z);
    uv.push(u, v);
    col.push(k, k, k);
  };
  for (let i = 0; i + 1 < SECTION.length; i++) {
    const p = SECTION[i], q = SECTION[i + 1], cap = i >= CAP_FROM && i < CAP_TO;
    const back = i > SECTION.length / 2 && !cap ? 0.47 : 0; // la cara de atrás no repite el despiece
    const u = (x) => (x + half + start) / TILE + back + (cap ? 0.31 : 0);
    // el vuelo de la tapa por debajo toma la v de la tapa para no cruzar la junta
    const vp = i === CAP_FROM - 1 ? q[2] : p[2], vq = i === CAP_TO ? p[2] : q[2];
    const A = [x0(p[0]), p, vp, tone(i)], B = [x1(p[0]), p, vp, tone(i)], C = [x1(q[0]), q, vq, tone(i + 1)], D = [x0(q[0]), q, vq, tone(i + 1)];
    for (const [x, s, v, k] of [A, C, B, A, D, C]) put(x, s, u(x), v, k);
  }
  // testas: cuerpo y tapa, en abanico. En un inglete no hay: la cara quedaría dentro del vecino y asomaría a puntos
  for (const [xf, right, end] of [[x0, false, ends[0]], [x1, true, ends[1]]]) {
    if (end !== null) continue;
    for (const ring of [[0, 1, 2, 9, 10, 11], [3, 4, 5, 6, 7, 8]]) {
      for (let k = 1; k + 1 < ring.length; k++) {
        const t = right ? [ring[0], ring[k], ring[k + 1]] : [ring[0], ring[k + 1], ring[k]];
        for (const j of t) {
          const s = SECTION[j];
          put(xf(s[0]), s, s[0] / TILE + 0.13, ring[0] === 3 ? 0.55 + s[1] - CAP_Y : (0.5 * s[1]) / CAP_Y, tone(j));
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

function hash(x, y, s) {
  let h = Math.imul(x | 0, 73856093) ^ Math.imul(y | 0, 19349663) ^ Math.imul(s | 0, 83492791);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}
/** Ruido de valor, periódico en x cada TW texels. */
function noise(x, y, cell, s) {
  const n = TW / cell, fx = x / cell, fy = y / cell, i = Math.floor(fx), j = Math.floor(fy);
  const sm = (t) => t * t * (3 - 2 * t), tx = sm(fx - i), ty = sm(fy - j);
  const at = (a, b) => hash(((a % n) + n) % n, b, s);
  const lo = at(i, j) + (at(i + 1, j) - at(i, j)) * tx, hi = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * tx;
  return lo + (hi - lo) * ty;
}
const rgbOf = (hex) => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
const clamp01 = (v) => Math.max(0, Math.min(1, v));

/** Color y normales de la textura. layouts = [despiece del cuerpo, despiece de las losas] (stoneLayout). */
export function ashlarTextures(style, layouts) {
  const color = new Uint8Array(TW * TH * 4), height = new Float32Array(TW * TH), normal = new Uint8Array(TW * TH * 4);
  const rows = [{ y: 0, h: ROW, c: layouts[0][0], pal: style.stones }, { y: ROW, h: ROW, c: layouts[0][1], pal: style.stones }, { y: ROW * 2, h: ROW * 2, c: layouts[1][0], pal: style.cap }];
  const mortar = rgbOf(style.mortar);
  rows.forEach((r, ri) => {
    const joints = r.c.joints;
    for (let x = 0; x < TW; x++) {
      let block = joints.length - 1, dx = Infinity;
      joints.forEach((j, k) => {
        if (j <= x) block = k;
        const d = Math.abs(x + 0.5 - j);
        dx = Math.min(dx, d, TW - d);
      });
      const base = rgbOf(r.pal[Math.floor(hash(block, ri, 5) * r.pal.length)]), tint = 0.92 + 0.16 * hash(block, ri, 9);
      for (let ly = 0; ly < r.h; ly++) {
        const y = r.y + ly, d = Math.min(dx, ly + 0.5, r.h - ly - 0.5) + (noise(x, y, 4, 3) - 0.5) * 2;
        const edge = clamp01((d - 0.9) / 3.2), face = edge * edge * (3 - 2 * edge);
        const grain = 0.8 + 0.2 * noise(x, y, 16, 21 + block) + 0.12 * noise(x, y, 4, 8) + 0.08 * hash(x, y, 4);
        const pit = noise(x, y, 8, 33) > 0.8 ? 0.9 : 1; // picadura de cantera
        const i = (y * TW + x) * 4;
        for (let k = 0; k < 3; k++) color[i + k] = Math.round(255 * clamp01(((mortar[k] * (1 - face) + base[k] * tint * pit * face) / 255) * grain));
        color[i + 3] = 255;
        height[y * TW + x] = face * (0.72 + 0.28 * noise(x, y, 8, 12)) + 0.06 * noise(x, y, 4, 8);
      }
    }
  });
  const at = (x, y) => height[Math.max(0, Math.min(TH - 1, y)) * TW + ((x + TW) % TW)];
  for (let y = 0; y < TH; y++) {
    for (let x = 0; x < TW; x++) {
      const nx = (at(x - 1, y) - at(x + 1, y)) * 1.2, ny = (at(x, y - 1) - at(x, y + 1)) * 1.2, k = 1 / Math.hypot(nx, ny, 1), i = (y * TW + x) * 4;
      normal.set([Math.round(255 * (nx * k * 0.5 + 0.5)), Math.round(255 * (ny * k * 0.5 + 0.5)), Math.round(255 * (k * 0.5 + 0.5)), 255], i);
    }
  }
  return { color, normal };
}

const texture = (data, colorSpace, name) => {
  const t = new THREE.DataTexture(data, TW, TH, THREE.RGBAFormat);
  t.colorSpace = colorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.name = name;
  t.needsUpdate = true;
  return t;
};

/** Material de los sillares de una ficha (theme.decor.walls: { kind: 'ashlar', stones[], cap[], mortar }). */
export function ashlarMaterial(style, layouts) {
  const maps = cached('ashlar', [style.stones, style.cap, style.mortar], 4, () => {
    const { color, normal } = ashlarTextures(style, layouts());
    return { map: texture(color, THREE.SRGBColorSpace, 'ashlar-wall'), normalMap: texture(normal, THREE.NoColorSpace, 'ashlar-wall-normal') };
  });
  const mat = new THREE.MeshStandardMaterial({ ...maps, vertexColors: true, roughness: 0.92, transparent: true });
  mat.name = 'stone-wall';
  return mat;
}
