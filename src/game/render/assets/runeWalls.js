// Muros de ruina rúnica (theme.decor.walls.kind = 'rune'), dentro de la familia 'stone'. Solo visual: miden lo mismo que
// los demás (2·WALL_HALF de ancho y WALL_BODY_H_NEW de alto) y la física no los lee.
//
// - Perfil: cuerpo algo metido, con una hilada de sillares y una greca grabada bajo el remate, y encima un remate de
//   piedras sueltas, con el canto biselado, juntas hundidas y cada piedra a su altura y con su tono.
// - El despiece va por LONGITUD ACUMULADA a lo largo de la tira de muros (runeRuns), no por tramo: en las esquinas
//   redondeadas, de tramos de 15 a 50 cm, las piedras y la greca siguen sin cortes, y los tramos se juntan a inglete.
// - `inlay`: en lugar de la greca, una pletina de metal con remaches (La Mansión Encantada).
// - El musgo sale en el sombreador, por posición en el mundo: no se repite y pasa de un tramo a otro.
// - En el juego todos los tramos van en UNA malla (mergeRuneWalls); el que tapa la bola se saca de ella y se dibuja solo,
//   con su material transparente, mientras dura.
// - Textura y normales calculadas aquí (sin canvas), una vez por paleta. Determinista.
import * as THREE from 'three';
import { WALL_BODY_H_NEW, WALL_HALF } from './wallsCommon.js';
import { treeLevel } from './treeKit.js';

const T = WALL_HALF, H = WALL_BODY_H_NEW;
/** Media anchura del cuerpo y alto al que empieza el remate (m). */
const BODY = 0.122, LEDGE = 0.255;
const BEVEL = 0.034;
const GROOVE = 0.016; // media junta entre piedras del remate
const TEX_W = 1024, TEX_H = 256, HALF = TEX_H / 2;
/** Largo de la tesela (m): el del cuerpo en 128 texeles da texeles casi cuadrados. */
export const RUNE_TILE = 2.1;
const STEP = 0.4; // en cuesta, una estación al menos cada 40 cm

const DEFAULT_STYLE = { kind: 'rune', stone: 0x72757a, light: 0x9b9ea1, dark: 0x32353a, moss: 0x43592f, mossAmt: 0.5, carve: 0.6 };
/** Ficha del muro rúnico del tema, o null si su muro no es este. */
export const runeWallStyleOf = (theme) => (theme?.decor?.walls?.kind === 'rune' ? theme.decor.walls : null);

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smooth = (a, b, v) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const hash = (n, k = 0) => {
  let h = Math.imul((n | 0) + 1013, 0x27d4eb2d) ^ Math.imul((k | 0) + 71, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};

// ---------- despiece del remate ----------
const STONE_LEN = 0.44;
/** Junta número n del remate (m, a lo largo de la tira): creciente, entre 30 y 58 cm de piedra. */
export const runeJoint = (n) => (n + (hash(n, 1) - 0.5) * 0.32) * STONE_LEN;
/** Piedra n: cuánto baja, cuánto se mete y su tono. */
const stoneOf = (n) => ({ drop: 0.014 * hash(n, 2), inset: 0.008 * hash(n, 3), tone: 0.8 + 0.3 * hash(n, 4) });

/**
 * Desfase y ingletes de cada tramo de una lista de muros [[a, b], ...]: { s0 (longitud acumulada en a), ma, mb (tangente del
 * medio giro en cada extremo), openA, openB (extremo que no sigue en otro tramo) }. `joined(k)`: si el punto 'x,z' es un
 * empalme de curva (sin esquina).
 */
export function runeRuns(segs, joined = () => false) {
  const key = (p) => p.join(',');
  const starts = new Map(), ends = new Map();
  segs.forEach(([a, b], i) => (starts.set(key(a), i), ends.set(key(b), i)));
  const dir = segs.map(([a, b]) => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l, l];
  });
  const next = segs.map(([, b]) => (joined(key(b)) && starts.has(key(b)) ? starts.get(key(b)) : -1));
  const prev = segs.map(([a]) => (joined(key(a)) && ends.has(key(a)) ? ends.get(key(a)) : -1));
  const half = (i, j) => {
    const [ax, az] = dir[i], [bx, bz] = dir[j];
    return (ax * bz - az * bx) / (1 + ax * bx + az * bz);
  };
  const out = segs.map(() => null);
  const walk = (from) => {
    let s = hash(from, 9) * RUNE_TILE;
    for (let i = from; i >= 0 && !out[i]; i = next[i]) {
      out[i] = { s0: s, ma: prev[i] >= 0 ? half(prev[i], i) : 0, mb: next[i] >= 0 ? half(i, next[i]) : 0, openA: prev[i] < 0, openB: next[i] < 0 };
      s += dir[i][2];
    }
  };
  segs.forEach((_, i) => prev[i] < 0 && walk(i));
  segs.forEach((_, i) => !out[i] && walk(i)); // tiras cerradas
  return out;
}

// ---------- geometría ----------
/**
 * Muro centrado en x y z, eje +x. len: largo dibujado (tramo + 2·WALL_HALF). run: lo que da runeRuns (sin él, muro
 * suelto). lift(x): altura del suelo a lo largo; raise: la base también sube (muro sobre el vacío).
 * courses: en los muros de contención altos, hiladas de más en vez de estirar el dibujo.
 */
export function runeWallGeometry(len, { level = 'medium', run = null, lift = null, raise = true, sink = 0, courses = false } = {}) {
  const half = len / 2, seg = half - T; // extremos del tramo de la física en ±seg
  const s0 = run?.s0 ?? 0, xa = run && !run.openA ? -seg : -half, xb = run && !run.openB ? seg : half;
  const ma = run && !run.openA ? run.ma : 0, mb = run && !run.openB ? run.mb : 0;
  const pos = [], nor = [], uv = [], col = [], idx = [];
  const sOf = (x) => s0 + x + seg;
  const up = (x) => (lift ? lift(x) : 0);
  // a inglete: cerca de cada extremo unido la x depende de z
  const skew = (x, z) => {
    if (ma && x === xa) return x + ma * z;
    if (mb && x === xb) return x - mb * z;
    return x;
  };
  const quad = (p, tone, tex, dark) => {
    const [a, b, , d] = p;
    const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    const n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
    const l = Math.hypot(...n);
    if (l < 1e-9) return;
    const at = pos.length / 3;
    p.forEach((v, k) => {
      pos.push(...v);
      nor.push(n[0] / l, n[1] / l, n[2] / l);
      uv.push(...tex[k]);
      const c = tone[k] * dark[k];
      col.push(c, c, c);
    });
    idx.push(at, at + 1, at + 2, at, at + 2, at + 3);
  };
  // estaciones a lo largo: extremos, juntas del remate y, en cuesta, puntos intermedios
  const cuts = new Set([xa, xb]);
  if (lift) {
    const steps = Math.ceil((xb - xa) / STEP), l0 = up(xa), l1 = up(xb);
    for (let k = 1; k < steps; k++) {
      const x = xa + ((xb - xa) * k) / steps;
      if (Math.abs(up(x) - (l0 + ((l1 - l0) * k) / steps)) > 0.004) cuts.add(x);
    }
  }
  const body = [...cuts].sort((p, q) => p - q);
  const n0 = Math.floor(sOf(xa) / STONE_LEN) - 1, n1 = Math.ceil(sOf(xb) / STONE_LEN) + 1;
  const joints = [];
  for (let n = n0; n <= n1; n++) joints.push([n, runeJoint(n) - s0 - seg]);
  const stoneAt = (x) => {
    let k = joints[0][0];
    for (const [n, j] of joints) if (j <= x) k = n;
    return k;
  };
  const fine = level !== 'low';
  const top = new Set(body);
  for (const [, j] of joints) {
    for (const o of fine ? [-GROOVE, 0, GROOVE] : [0]) if (j + o > xa + 1e-4 && j + o < xb - 1e-4) top.add(j + o);
  }
  const cope = [...top].sort((p, q) => p - q);
  // hondura de la junta en x (0 fuera, 1 en el centro)
  const groove = (x) => {
    if (!fine) return 0;
    let g = 0;
    for (const [, j] of joints) g = Math.max(g, 1 - Math.abs(x - j) / GROOVE);
    return clamp01(g);
  };
  const base = -sink;
  const foot = (x) => (raise ? up(x) : 0) + base;
  // cuerpo: una cara por lado (hilada y greca van en la textura)
  for (let i = 0; i + 1 < body.length; i++) {
    const x0 = body[i], x1 = body[i + 1];
    for (const sz of [1, -1]) {
      const z = sz * BODY;
      const off = sz > 0 ? 0 : 0.37;
      const u0 = (sz * sOf(x0)) / RUNE_TILE + off, u1 = (sz * sOf(x1)) / RUNE_TILE + off;
      const panel = ([a0, a1], [b0, b1], [v0, v1], [d0, d1], du = 0) => {
        const p = [[skew(x0, z), a0, z], [skew(x1, z), a1, z], [skew(x1, z), b1, z], [skew(x0, z), b0, z]];
        const t = [[u0 + du, v0], [u1 + du, v0], [u1 + du, v1], [u0 + du, v1]], dark = [d0, d0, d1, d1];
        if (sz > 0) quad(p, [1, 1, 1, 1], t, dark);
        else quad([p[1], p[0], p[3], p[2]], [1, 1, 1, 1], [t[1], t[0], t[3], t[2]], dark);
      };
      const lo = [foot(x0), foot(x1)], hi = [up(x0), up(x1)], tall = Math.max(hi[0] - lo[0], hi[1] - lo[1]);
      if (!courses || tall < 0.08) {
        panel(lo, [hi[0] + LEDGE, hi[1] + LEDGE], [0.004, 0.496], [0.5, 0.86]);
        continue;
      }
      // contención alta: el dibujo de siempre mide lo de siempre, arriba, y por debajo van más hiladas de sillares
      panel(hi, [hi[0] + LEDGE, hi[1] + LEDGE], [0.004, 0.496], [0.72, 0.86]);
      const rows = Math.ceil(tall / 0.15), y = (k) => lo.map((v, e) => v + ((hi[e] - v) * k) / rows);
      for (let k = 0; k < rows; k++) panel(y(k), y(k + 1), [0.004, 0.215], [k ? 0.72 : 0.5, 0.72], 0.29 * (rows - k));
    }
  }
  // remate: vuelo, canto, bisel y cara de arriba, piedra a piedra
  const profile = (x, n) => {
    const g = groove(x), { drop, inset } = stoneOf(n);
    const w = T - inset - 0.016 * g, h = H - drop - 0.03 * g;
    return [[BODY - 0.012, LEDGE - 0.004], [w, LEDGE + 0.006 + 0.008 * g], [w, h - BEVEL], [w - BEVEL, h]];
  };
  const V = [0, 0.05, 0.17, 0.24];
  for (let i = 0; i + 1 < cope.length; i++) {
    const x0 = cope[i], x1 = cope[i + 1], n = stoneAt((x0 + x1) / 2), { tone } = stoneOf(n);
    const A = profile(x0, n), B = profile(x1, n), y0 = up(x0), y1 = up(x1);
    const u0 = sOf(x0) / RUNE_TILE, u1 = sOf(x1) / RUNE_TILE, vo = 0.51 + 0.2 * hash(n, 6);
    const d0 = 1 - 0.55 * groove(x0), d1 = 1 - 0.55 * groove(x1), tn = [tone, tone, tone, tone];
    for (const sz of [1, -1]) {
      for (let k = 0; k < 3; k++) {
        const at = (x, y, P) => [skew(x, sz * P[0]), y + P[1], sz * P[0]];
        const p = [at(x0, y0, A[k]), at(x1, y1, B[k]), at(x1, y1, B[k + 1]), at(x0, y0, A[k + 1])];
        const t = [[u0, vo + V[k]], [u1, vo + V[k]], [u1, vo + V[k + 1]], [u0, vo + V[k + 1]]];
        const shade = k === 0 ? 0.42 : k === 1 ? 0.92 : 1.12, dk = [d0 * shade, d1 * shade, d1 * shade, d0 * shade];
        if (sz > 0) quad(p, tn, t, dk);
        else quad([p[1], p[0], p[3], p[2]], tn, [t[1], t[0], t[3], t[2]], [dk[1], dk[0], dk[3], dk[2]]);
      }
    }
    const a = A[3], b = B[3];
    quad(
      [[skew(x0, a[0]), y0 + a[1], a[0]], [skew(x1, b[0]), y1 + b[1], b[0]], [skew(x1, -b[0]), y1 + b[1], -b[0]], [skew(x0, -a[0]), y0 + a[1], -a[0]]],
      tn, [[u0, vo], [u1, vo], [u1, vo + 0.24], [u0, vo + 0.24]], [d0, d1, d1, d0],
    );
  }
  // tapas de los extremos sueltos (la esquina las cubre; sin esquina, el muro no queda hueco)
  for (const [x, sx, free] of [[xa, -1, !run || run.openA], [xb, 1, !run || run.openB]]) {
    if (!free) continue;
    const y = up(x), n = stoneAt(x), P = profile(x, n), t4 = [0.8, 0.8, 0.8, 0.8];
    const cap = (w0, h0, w1, h1) => {
      const p = [[x, h0, sx * w0], [x, h0, -sx * w0], [x, h1, -sx * w1], [x, h1, sx * w1]];
      quad(p, t4, p.map((v) => [v[2] / RUNE_TILE, 0.55 + (v[1] - y) * 0.9]), [1, 1, 1, 1]);
    };
    cap(BODY, foot(x), BODY, y + P[1][1]);
    cap(P[1][0], y + P[1][1], P[2][0], y + P[2][1]);
    cap(P[2][0], y + P[2][1], P[3][0], y + P[3][1]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  return geo;
}

// ---------- textura ----------
// greca: una vuelta en espiral cuadrada, enlazada por abajo con la siguiente (de arriba abajo)
const KEY = ['1111110', '1000010', '1011010', '1010010', '1011110', '1000000', '1111111'];
const KEYS = 14; // vueltas por tesela (15 cm cada una)
const BAND = [0.46, 0.9]; // la greca, en alto del cuerpo (0..1)

function tileNoise(seed, cx, cy, h) {
  const g = Float32Array.from({ length: cx * cy }, (_, i) => hash(i, seed));
  return (x, y) => {
    const fx = (x / TEX_W) * cx, fy = (y / h) * cy, i = Math.floor(fx), j = Math.floor(fy);
    const u = fx - i, v = fy - j, su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
    const at = (p, q) => g[(((q % cy) + cy) % cy) * cx + (((p % cx) + cx) % cx)];
    return (at(i, j) * (1 - su) + at(i + 1, j) * su) * (1 - sv) + (at(i, j + 1) * (1 - su) + at(i + 1, j + 1) * su) * sv;
  };
}

/** Color (sRGB, y ruido en el alfa) y normales de la tesela: abajo el cuerpo (v 0..0,5), arriba piedra lisa para el remate. */
export function runeTextureData(style = DEFAULT_STYLE) {
  const rgb = (hex) => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
  const [stone, light, dark] = [rgb(style.stone), rgb(style.light), rgb(style.dark)];
  const inlay = style.inlay === undefined ? null : rgb(style.inlay);
  const big = tileNoise(1, 14, 4, TEX_H), mid = tileNoise(2, 56, 14, TEX_H), small = tileNoise(3, 200, 50, TEX_H), moss = tileNoise(4, 24, 6, TEX_H);
  const color = new Uint8Array(TEX_W * TEX_H * 4), hgt = new Float32Array(TEX_W * TEX_H);
  // hilada de abajo: 6 sillares desiguales por tesela
  const joints = Array.from({ length: 6 }, (_, k) => ((k + 0.5 + (hash(k, 21) - 0.5) * 0.45) / 6) * TEX_W);
  const cell = TEX_W / KEYS;
  for (let y = 0; y < TEX_H; y++) {
    for (let x = 0; x < TEX_W; x++) {
      const i = y * TEX_W + x, b = big(x, y), m = mid(x, y), s = small(x, y);
      let h = 0.6 + 0.22 * (b - 0.5) + 0.22 * (m - 0.5) + 0.16 * (s - 0.5), tone = 0, cut = 0, metal = 0;
      // picaduras y grietas de la piedra vieja
      const crack = 1 - smooth(0, 0.035, Math.abs(m * 0.6 + b * 0.4 - 0.5));
      h -= 0.1 * crack * smooth(0.5, 0.7, s);
      if (y < HALF) {
        const v = (y + 0.5) / HALF;
        if (v < BAND[0] - 0.02) {
          let d = Infinity, k = 0;
          joints.forEach((j, n) => {
            const dd = Math.min(Math.abs(x - j), TEX_W - Math.abs(x - j));
            if (dd < d) d = dd;
            if (x >= j) k = n + 1;
          });
          const edge = Math.min(d, y + 6, (BAND[0] - 0.02) * HALF - y) + (s - 0.5) * 3;
          const face = smooth(1, 7, edge);
          tone = (hash(k % 6, 31) - 0.5) * 0.34;
          h = h * 0.6 + 0.4 * face;
          cut = 1 - smooth(0.5, 4, edge);
        } else if (v < BAND[0] + 0.03 || v > BAND[1]) {
          h += 0.16; // listeles que enmarcan la greca
          tone = 0.1;
          if (v > BAND[1]) cut = smooth(0.94, 1, v) * 0.6; // sombra del vuelo del remate
        } else if (inlay) {
          // pletina lisa, algo bombeada, con un remache cada media vuelta y la sombra de su encaje
          const u = (v - BAND[0] - 0.03) / (BAND[1] - BAND[0] - 0.03), edge = Math.min(u - 0.2, 0.8 - u);
          metal = smooth(0, 0.05, edge);
          cut = metal ? 0 : 0.7 * smooth(-0.16, -0.02, edge);
          const half = cell / 2, rivet = 1 - smooth(4, 7, Math.hypot((x % half) - half / 2, (u - 0.5) * (BAND[1] - BAND[0]) * HALF));
          h = metal ? 0.72 + 0.16 * smooth(0, 0.25, edge) + 0.2 * rivet + 0.05 * (s - 0.5) : h - 0.2;
          tone = metal * (0.22 * rivet - 0.12 * smooth(0.55, 0.8, m));
        } else {
          const row = Math.min(6, Math.floor(((BAND[1] - v) / (BAND[1] - BAND[0] - 0.03)) * 7.6 - 0.3));
          const c = Math.floor(((x % cell) / cell) * 7);
          const on = row >= 0 && KEY[row][c] === '1';
          // surco con el borde gastado: donde el ruido manda, la talla casi se ha perdido
          const worn = smooth(0.62, 0.85, b * 0.6 + m * 0.4);
          h += on ? -style.carve * 0.55 * (1 - worn) : 0.05;
          cut = on ? style.carve * (1 - worn) : 0;
        }
      }
      hgt[i] = h;
      const k = clamp01(0.42 + (b - 0.5) * 0.7 + (m - 0.5) * 0.5 + (s - 0.5) * 0.35 + tone);
      for (let c = 0; c < 3; c++) {
        let val = k < 0.5 ? dark[c] + (stone[c] - dark[c]) * (0.45 + 0.55 * (k / 0.5)) : stone[c] + (light[c] - stone[c]) * ((k - 0.5) / 0.5);
        val *= 1 - 0.3 * crack * smooth(0.5, 0.7, s);
        val += (dark[c] * 0.75 - val) * clamp01(cut);
        if (metal) val += (inlay[c] * (0.86 + 0.3 * (b - 0.5) + tone) - val) * metal;
        color[i * 4 + c] = Math.max(0, Math.min(255, val));
      }
      color[i * 4 + 3] = 255 * clamp01(moss(x, y) * 0.62 + m * 0.38);
    }
  }
  const normal = new Uint8Array(TEX_W * TEX_H * 4);
  const at = (x, y) => hgt[Math.max(0, Math.min(TEX_H - 1, y)) * TEX_W + ((x + TEX_W) % TEX_W)];
  for (let y = 0; y < TEX_H; y++) {
    for (let x = 0; x < TEX_W; x++) {
      const nx = -(at(x + 1, y) - at(x - 1, y)) * 2.1, ny = -(at(x, y + 1) - at(x, y - 1)) * 2.1, l = 1 / Math.hypot(nx, ny, 1), i = (y * TEX_W + x) * 4;
      normal[i] = 127.5 + 127.5 * nx * l;
      normal[i + 1] = 127.5 + 127.5 * ny * l;
      normal[i + 2] = 127.5 + 127.5 * l;
      normal[i + 3] = 255;
    }
  }
  return { color, normal };
}

const cache = new Map();
/** Material compartido por paleta y calidad (opaco; las copias por tramo llevan `transparent`). */
export function runeWallMaterial(style = DEFAULT_STYLE, level = 'medium') {
  const L = treeLevel(level), rich = L !== 'low';
  const pal = [style.stone, style.light, style.dark, style.carve, style.inlay].join('|');
  const key = `${pal}|${style.moss}|${style.mossAmt}|${rich}`;
  if (cache.has(key)) return cache.get(key);
  if (!cache.has(pal)) {
    const data = runeTextureData(style);
    const tex = (d, space, name) => {
      const t = new THREE.DataTexture(d, TEX_W, TEX_H);
      t.colorSpace = space;
      t.wrapS = t.wrapT = THREE.RepeatWrapping; // el musgo la lee por posición en el mundo, en los dos ejes
      t.magFilter = THREE.LinearFilter;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.generateMipmaps = true;
      t.anisotropy = 4; // el muro se ve casi siempre de canto
      t.name = name;
      t.userData.gcbShared = true;
      t.needsUpdate = true;
      return t;
    };
    cache.set(pal, { map: tex(data.color, THREE.SRGBColorSpace, 'rune-wall'), normalMap: tex(data.normal, THREE.NoColorSpace, 'rune-wall-normal') });
  }
  const { map, normalMap } = cache.get(pal);
  const mat = new THREE.MeshStandardMaterial({ map, ...(rich ? { normalMap, normalScale: new THREE.Vector2(0.9, 0.9) } : {}), vertexColors: true, roughness: 0.86, metalness: 0 });
  mat.name = 'stone-wall'; // la familia es la de la piedra
  const uniforms = { uMoss: { value: new THREE.Color(style.moss) }, uMossAmt: { value: style.mossAmt } };
  const patch = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRuneAt;\nvarying vec3 vRuneUp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRuneAt = (modelMatrix * vec4(position, 1.0)).xyz;\nvRuneUp = mat3(modelMatrix) * normal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRuneAt;\nvarying vec3 vRuneUp;\nuniform vec3 uMoss;\nuniform float uMossAmt;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        diffuseColor.a = opacity; // el alfa de la textura es ruido, no transparencia
        // musgo: almohadillas en lo que mira arriba y chorretones por las caras, a trozos
        float runeUp = clamp(normalize(vRuneUp).y, 0.0, 1.0);
        float runePatch = texture2D(map, vRuneAt.xz * vec2(0.19, 0.31) + vec2(vRuneAt.y * 0.35, 0.0)).a;
        float runeFine = sampledDiffuseColor.a;
        float runeTuft = texture2D(map, vRuneAt.zx * vec2(1.1, 2.3) + vec2(vRuneAt.y * 1.7, 0.3)).a;
        float runeMoss = runePatch * 0.62 + runeTuft * 0.34 + runeFine * 0.24 + 0.04 * runeUp;
        runeMoss = smoothstep(0.76 - 0.2 * uMossAmt, 0.86 - 0.2 * uMossAmt, runeMoss);
        diffuseColor.rgb = mix(diffuseColor.rgb, uMoss * (0.25 + 0.9 * runeFine + 0.35 * runeTuft), runeMoss * (0.5 + 0.42 * runeUp));`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor - 0.12 * runeFine, 1.0, runeMoss);');
  };
  mat.onBeforeCompile = patch;
  mat.customProgramCacheKey = () => 'gcb-rune-wall';
  cache.set(key, mat);
  return mat;
}

/** Muro rúnico: un Group con una malla y userData.wall = { len, mats, baseEmissive, placed }. */
export function makeRuneWall(len, theme, { level = 'medium', run = null, lift = null, raise = true, sink = 0 } = {}) {
  const L = treeLevel(level), mat = runeWallMaterial(runeWallStyleOf(theme) ?? DEFAULT_STYLE, L);
  const group = new THREE.Group();
  group.add(new THREE.Mesh(runeWallGeometry(len, { level: L, run, lift, raise, sink, courses: runeWallStyleOf(theme)?.inlay !== undefined }), mat));
  // placed: la geometría ya sigue el relieve (course.js no la trocea)
  group.userData.wall = { len, mats: [mat], baseEmissive: 0, placed: true };
  return group;
}

/** Une geometrías indexadas ya en coordenadas del mundo. Devuelve { geometry, ranges: [[inicio, cuántos], ...] } del índice. */
function mergeWorld(meshes) {
  const verts = meshes.reduce((n, m) => n + m.geometry.attributes.position.count, 0);
  const index = meshes.reduce((n, m) => n + (m.geometry.index?.count ?? m.geometry.attributes.position.count), 0);
  const names = [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]];
  const out = Object.fromEntries(names.map(([k, n]) => [k, new Float32Array(verts * n)]));
  const idx = new Uint32Array(index), ranges = [], v = new THREE.Vector3(), nm = new THREE.Matrix3();
  let at = 0, ix = 0;
  for (const m of meshes) {
    m.updateWorldMatrix(true, false);
    nm.getNormalMatrix(m.matrixWorld);
    const g = m.geometry, n = g.attributes.position.count;
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(g.attributes.position, i).applyMatrix4(m.matrixWorld).toArray(out.position, (at + i) * 3);
      v.fromBufferAttribute(g.attributes.normal, i).applyMatrix3(nm).normalize().toArray(out.normal, (at + i) * 3);
      out.uv.set([g.attributes.uv.getX(i), g.attributes.uv.getY(i)], (at + i) * 2);
      out.color.set([g.attributes.color.getX(i), g.attributes.color.getY(i), g.attributes.color.getZ(i)], (at + i) * 3);
    }
    const count = g.index?.count ?? n;
    for (let i = 0; i < count; i++) idx[ix + i] = at + (g.index ? g.index.getX(i) : i);
    ranges.push([ix, count]);
    at += n;
    ix += count;
  }
  const geometry = new THREE.BufferGeometry();
  for (const [k, n] of names) geometry.setAttribute(k, new THREE.BufferAttribute(out[k], n));
  geometry.setIndex(new THREE.BufferAttribute(idx, 1));
  return { geometry, ranges };
}

/**
 * Todos los tramos (entradas de `walls` de course.js, con `group`) y las esquinas (`corners`, grupos) en dos mallas como mucho.
 * Cada tramo se queda oculto y entry.solo(true) lo saca de la malla y lo enseña (se está transparentando); solo(false) lo
 * devuelve. name: nombre del grupo (los muros de recreativa, arcadeWalls.js, también se unen aquí). Devuelve { group, dispose() }.
 */
export function mergeRuneWalls(entries, corners, material, name = 'rune-walls') {
  const group = new THREE.Group();
  group.name = name;
  const add = (geometry, mat, part) => {
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.name = `${name}-${part}`;
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  };
  if (entries.length) {
    const bodies = entries.map((e) => e.group.children[0]);
    const { geometry, ranges } = mergeWorld(bodies);
    const index = geometry.index, full = index.array.slice();
    entries.forEach((e, i) => {
      const [from, count] = ranges[i], body = bodies[i];
      // oculto por capas (ni se dibuja ni da sombra): la malla sigue `visible` y midiendo lo suyo
      body.layers.disableAll();
      let alone = false;
      e.solo = (on) => {
        if (on === alone) return;
        alone = on;
        if (on) body.layers.set(0);
        else body.layers.disableAll();
        if (on) index.array.fill(0, from, from + count); // triángulos sin área
        else index.array.set(full.subarray(from, from + count), from);
        index.addUpdateRange(from, count);
        index.needsUpdate = true;
      };
    });
    add(geometry, material, 'body');
  }
  const posts = corners.flatMap((c) => c.children);
  if (posts.length) add(mergeWorld(posts).geometry, posts[0].material, 'corners');
  return {
    group,
    dispose() {
      group.removeFromParent();
      for (const m of group.children) m.geometry.dispose();
    },
  };
}
