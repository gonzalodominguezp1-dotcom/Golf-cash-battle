// Muros de pista de hielo (Paso M, tema glacier). Solo visual: la física (WALL_HALF y los segmentos de
// wallSegmentsOf) no cambia; el ancho del muro es el mismo.
//
// Técnica:
// - Cuerpo: BoxGeometry de esquinas vivas (sin RoundedBox y sin remate aparte, regla del Paso M para neón e hielo)
//   troceada a lo largo (columnas) y a lo alto (filas), con los vértices movidos en JS: borde de arriba en dentelladas
//   (picos a WALL_BODY_H_NEW, valles más bajos), cresta en el centro (Medio y Alto) y vértices de las caras hundidos
//   unos milímetros hacia dentro (facetas con flatShading). La base y los extremos no se mueven: la caja del cuerpo
//   sigue siendo exactamente len x WALL_BODY_H_NEW x 2·WALL_HALF. Sin la cara de abajo (no se ve).
// - Hielo OPACO (petición del usuario): MeshStandardMaterial con DataTexture pintada en JS (celdas de Voronoi con
//   facetas y grietas finas; sin canvas, determinista) y color de vértice (más azul y oscuro en la base, escarcha
//   blanca arriba). Material compartido por paleta, como el de madera.
// - Golpe: hit(x, s) enseña una malla de grietas ya creada (dos cuadriláteros, uno por cara, ocultos hasta el golpe)
//   con una textura de grietas radiales cuyo alfa guarda la distancia al centro: bajar alphaTest las «abre» desde el
//   impacto hacia fuera y subirlo las cierra (sin transparencia ni recompilar). Y suelta unas pocas esquirlas de un
//   InstancedMesh con un pool fijo (ICE_WALL_BUDGET[level].pool, como mucho ICE_SHARD_POOL) que se reutiliza: caen con
//   gravedad, rebotan en el suelo y se encogen hasta desaparecer.
// - update(t, dt) mueve las esquirlas y abre o cierra las grietas sin crear objetos (vectores de trabajo del módulo).
// - Determinista: la semilla del muro sale de opts.seed o del largo; los golpes usan su propio rng con semilla fija.
import * as THREE from 'three';
import { WALL_BODY_H_NEW, WALL_HALF } from './wallsCommon.js';
import { treeLevel } from './treeKit.js';

/** Esquirlas como mucho por muro (en cualquier nivel). */
export const ICE_SHARD_POOL = 12;

/**
 * Por calidad: columnas por metro y tope, filas, gajos de fondo (2 = cresta), esquirlas por golpe y pool.
 */
const LEVEL_CFG = {
  low: { perM: 2, maxCols: 12, rows: 1, depth: 1, perHit: 3, pool: 6 },
  medium: { perM: 4, maxCols: 28, rows: 2, depth: 2, perHit: 5, pool: 10 },
  high: { perM: 6, maxCols: 36, rows: 3, depth: 2, perHit: 7, pool: ICE_SHARD_POOL },
};
const MIN_COLS = 2;
const TEX = 128;
const TILE_M = 0.6; // metros por tesela de textura
const DENT = 0.006; // hundimiento máximo de las facetas (m)
const VALLEY = [0.016, 0.04]; // profundidad de los valles de las dentelladas (m)
const PEAK = 0.012; // variación de los picos (m)
const BEVEL = [0.012, 0.018]; // bajada del borde de la cara hasta la cresta (m)
const CRACK = { size: 0.28, y: 0.165, open: 0.12, hold: 1.4, heal: 0.9, lift: 0.0015 };
const SHARD = { gravity: 9.8, bounce: 0.3, friction: 0.6, life: [0.9, 1.5], shrink: 0.6 };
const SHARD_TRIS = 8; // octaedro

const tris = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
const colsFor = (len, level) => {
  const c = LEVEL_CFG[level];
  return Math.max(MIN_COLS, Math.min(c.maxCols, Math.round(len * c.perM)));
};
/** Triángulos del cuerpo con N columnas (caja troceada sin la cara de abajo). */
function bodyTris(level, cols) {
  const { rows: R, depth: D } = LEVEL_CFG[level];
  return 4 * cols * R + 2 * cols * D + 4 * R * D;
}

/**
 * Presupuesto por segmento (medido de la geometría; el largo solo sube las columnas hasta el tope):
 * trisRest = cuerpo con el tope de columnas; trisMax = cuerpo + grietas (4) + esquirlas del pool (8 cada una);
 * callsRest = 1 (cuerpo); callsHit = 3 (cuerpo + grietas + esquirlas, solo mientras dura el golpe).
 */
export const ICE_WALL_BUDGET = Object.freeze(
  Object.fromEntries(
    Object.entries(LEVEL_CFG).map(([level, c]) => {
      const rest = bodyTris(level, c.maxCols);
      return [level, Object.freeze({ trisRest: rest, trisMax: rest + 4 + SHARD_TRIS * c.pool, callsRest: 1, callsHit: 3, pool: c.pool, perHit: c.perHit })];
    }),
  ),
);

// Mulberry32 con semilla fija: misma salida en cada carga.
function rng32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smooth = (a, b, v) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

// ---------- texturas pintadas en JS ----------

/** Hielo (RGBA 128 x 128, tesela): celdas de Voronoi con facetas, grietas finas blancas con borde azul y grano. */
export function iceTextureData(seed = 0x1ce) {
  const rnd = rng32(seed);
  const K = 14;
  const pts = Array.from({ length: K }, () => [rnd() * TEX, rnd() * TEX, 0.84 + rnd() * 0.12, rnd() * Math.PI * 2]);
  const crackOf = (a, b) => {
    // la misma arista siempre igual de marcada: hash del par
    const h = Math.sin((Math.min(a, b) * 31 + Math.max(a, b) * 17 + seed) * 12.9898) * 43758.5453;
    return h - Math.floor(h);
  };
  const wrap = (d) => (d > TEX / 2 ? d - TEX : d < -TEX / 2 ? d + TEX : d);
  const data = new Uint8Array(TEX * TEX * 4);
  for (let y = 0; y < TEX; y++) {
    for (let x = 0; x < TEX; x++) {
      let d1 = Infinity, d2 = Infinity, k1 = 0, k2 = 0, dx1 = 0, dy1 = 0;
      for (let k = 0; k < K; k++) {
        const dx = wrap(x - pts[k][0]), dy = wrap(y - pts[k][1]);
        const d = Math.hypot(dx, dy);
        if (d < d1) {
          d2 = d1, k2 = k1, d1 = d, k1 = k, dx1 = dx, dy1 = dy;
        } else if (d < d2) {
          d2 = d, k2 = k;
        }
      }
      const [, , shade, ang] = pts[k1];
      // faceta: cada celda inclinada hacia su lado
      let v = shade * (1 + 0.05 * ((dx1 * Math.cos(ang) + dy1 * Math.sin(ang)) / 20));
      const e = d2 - d1;
      const c = crackOf(k1, k2);
      if (c > 0.35) {
        if (e < 1.1) v = v + (1.02 - v) * (0.35 + 0.5 * c); // grieta: blanca
        else if (e < 2.6) v *= 0.9; // borde más azul y oscuro
      }
      v += (rnd() - 0.5) * 0.03; // grano
      const i = (y * TEX + x) * 4;
      data[i] = Math.round(255 * clamp01(v * 0.93));
      data[i + 1] = Math.round(255 * clamp01(v * 0.98));
      data[i + 2] = Math.round(255 * clamp01(v));
      data[i + 3] = 255;
    }
  }
  return data;
}

/**
 * Grietas radiales (RGBA 128 x 128): rayos con quiebros y ramas desde el centro. RGB blanco azulado; alfa = 1 en el
 * centro y baja hacia fuera solo donde hay grieta (0 fuera): alphaTest = 1 - apertura las va abriendo.
 */
export function iceCrackTextureData(seed = 0xc4ac) {
  const rnd = rng32(seed);
  const c = TEX / 2, rMax = TEX / 2 - 2;
  const alpha = new Float32Array(TEX * TEX);
  const stamp = (x, y, w) => {
    const a = Math.max(0.02, 1 - (Math.hypot(x - c, y - c) / rMax) * 0.97);
    for (let yy = Math.floor(y - w); yy <= Math.ceil(y + w); yy++) {
      for (let xx = Math.floor(x - w); xx <= Math.ceil(x + w); xx++) {
        if (xx < 0 || yy < 0 || xx >= TEX || yy >= TEX) continue;
        if (Math.hypot(xx - x, yy - y) > w) continue;
        const k = yy * TEX + xx;
        alpha[k] = Math.max(alpha[k], a);
      }
    }
  };
  const walk = (x, y, ang, len, w0, depth) => {
    for (let s = 0; s < len; s += 1.2) {
      ang += (rnd() - 0.5) * 0.35;
      x += Math.cos(ang) * 1.2;
      y += Math.sin(ang) * 1.2;
      if (Math.hypot(x - c, y - c) > rMax) return;
      stamp(x, y, w0 * (1 - (0.55 * s) / len));
      if (depth < 1 && rnd() < 0.035) walk(x, y, ang + (rnd() < 0.5 ? -1 : 1) * (0.4 + rnd() * 0.5), len * (0.25 + rnd() * 0.25), w0 * 0.7, depth + 1);
    }
  };
  const rays = 7 + Math.floor(rnd() * 3);
  for (let k = 0; k < rays; k++) {
    const ang = ((k + (rnd() - 0.5) * 0.6) / rays) * Math.PI * 2;
    walk(c, c, ang, rMax * (0.65 + rnd() * 0.35), 1.3, 0);
  }
  stamp(c, c, 3.2); // punto de impacto
  const data = new Uint8Array(TEX * TEX * 4);
  for (let i = 0; i < TEX * TEX; i++) {
    data[i * 4] = 232;
    data[i * 4 + 1] = 246;
    data[i * 4 + 2] = 255;
    data[i * 4 + 3] = Math.round(255 * alpha[i]);
  }
  return data;
}

let iceTex = null;
let crackTex = null;
function getIceTexture() {
  if (iceTex) return iceTex;
  const t = new THREE.DataTexture(iceTextureData(), TEX, TEX, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.name = 'ice-wall';
  t.needsUpdate = true;
  return (iceTex = t);
}
function getCrackTexture() {
  if (crackTex) return crackTex;
  const t = new THREE.DataTexture(iceCrackTextureData(), TEX, TEX, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  // sin mipmaps: el alfa es un orden de aparición, no una cobertura que se pueda promediar
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  t.name = 'ice-wall-cracks';
  t.needsUpdate = true;
  return (crackTex = t);
}

/** Paleta del hielo: azul-blanco, apenas teñido por el horizonte del tema. */
export function icePalette(theme) {
  const sky = new THREE.Color(theme?.skyHorizon ?? 0xe4f1fa);
  return {
    body: new THREE.Color(0xe4f4fc).lerp(sky, 0.05),
    shard: new THREE.Color(0xd6eefc).lerp(sky, 0.05),
  };
}

const matCache = new Map();
function iceMats(theme) {
  const pal = icePalette(theme);
  const key = `${pal.body.getHexString()}|${pal.shard.getHexString()}`;
  if (!matCache.has(key)) {
    const body = new THREE.MeshStandardMaterial({ map: getIceTexture(), color: pal.body, vertexColors: true, roughness: 0.22, metalness: 0.02, flatShading: true, transparent: false });
    body.name = 'ice-wall';
    const shard = new THREE.MeshStandardMaterial({ color: pal.shard, roughness: 0.18, metalness: 0.02, flatShading: true, transparent: false });
    shard.name = 'ice-wall-shards';
    matCache.set(key, { body, shard });
  }
  return matCache.get(key);
}

// ---------- geometría ----------

/** Cuerpo: BoxGeometry troceada con los vértices movidos (dentelladas, cresta y facetas). */
function iceBodyGeometry(len, level, rnd) {
  const { rows: R, depth: D } = LEVEL_CFG[level];
  const N = colsFor(len, level);
  const H = WALL_BODY_H_NEW, W = WALL_HALF, half = len / 2;
  const ridge = D === 2;
  // columnas: x (extremos fijos), altura de la dentellada, bajada hasta la cresta, z de la cresta, tono
  const xs = new Float64Array(N + 1), depthTop = new Float64Array(N + 1), bev = new Float64Array(N + 1), ridgeZ = new Float64Array(N + 1), tone = new Float64Array(N + 1);
  const step = len / N;
  for (let i = 0; i <= N; i++) {
    xs[i] = i === 0 ? -half : i === N ? half : -half + step * i + (rnd() - 0.5) * 0.5 * step;
    depthTop[i] = rnd() < 0.5 ? rnd() * PEAK : VALLEY[0] + rnd() * (VALLEY[1] - VALLEY[0]);
    bev[i] = ridge ? BEVEL[0] + rnd() * (BEVEL[1] - BEVEL[0]) : 0;
    ridgeZ[i] = ridge ? (rnd() - 0.5) * 0.06 : 0;
    tone[i] = 0.95 + rnd() * 0.08;
  }
  const dMin = Math.min(...depthTop);
  const h = Array.from(depthTop, (d) => H - (d - dMin)); // el pico más alto, exactamente a H
  // filas interiores (fracción de la altura) y hundimiento por cara (0 en la base: el ancho no cambia)
  const frac = new Float64Array((N + 1) * (R + 1)), dz = [new Float64Array((N + 1) * (R + 1)), new Float64Array((N + 1) * (R + 1))];
  for (let i = 0; i <= N; i++) {
    for (let r = 0; r <= R; r++) {
      const k = i * (R + 1) + r;
      frac[k] = r === 0 ? 0 : r === R ? 1 : r / R + (rnd() - 0.5) * (0.25 / R);
      dz[0][k] = r === 0 ? 0 : rnd() * DENT;
      dz[1][k] = r === 0 ? 0 : rnd() * DENT;
    }
  }

  const geo = new THREE.BoxGeometry(len, H, W * 2, N, R, D);
  geo.translate(0, H / 2, 0);
  const pos = geo.attributes.position, nor = geo.attributes.normal, uv = geo.attributes.uv;
  const colors = new Float32Array(pos.count * 3);
  for (let v = 0; v < pos.count; v++) {
    const x0 = pos.getX(v), y0 = pos.getY(v), z0 = pos.getZ(v);
    const i = Math.round(((x0 + half) / len) * N);
    const r = Math.round((y0 / H) * R);
    const d = Math.round(((z0 + W) / (2 * W)) * D);
    const edge = d === 0 || d === D;
    const side = d === D ? 1 : 0;
    const k = i * (R + 1) + r;
    const y = r === R ? (edge ? h[i] - bev[i] : h[i]) : (h[i] - bev[i]) * frac[k];
    const z = edge ? (side ? 1 : -1) * (W - dz[side][k]) : r === R ? ridgeZ[i] : z0;
    const x = xs[i];
    pos.setXYZ(v, x, y, z);
    // uv plana en metros por cara (la de la caja es 0..1 por cara)
    const nx = nor.getX(v), ny = nor.getY(v), nz = nor.getZ(v);
    if (nz > 0.5) uv.setXY(v, x / TILE_M, y / TILE_M);
    else if (nz < -0.5) uv.setXY(v, -x / TILE_M + 0.37, y / TILE_M);
    else if (ny > 0.5) uv.setXY(v, x / TILE_M, z / TILE_M + 0.5);
    else if (nx > 0.5) uv.setXY(v, -z / TILE_M + 0.21, y / TILE_M);
    else uv.setXY(v, z / TILE_M + 0.63, y / TILE_M);
    // color: base azul y más oscura, arriba blanco escarcha
    let cr, cg, cb;
    if (ny > 0.5) cr = cg = cb = 1;
    else {
      const t = smooth(0, 0.16, y);
      cr = 0.62 + 0.26 * t;
      cg = 0.79 + 0.16 * t;
      cb = 0.93 + 0.07 * t;
      const frost = smooth(H - 0.07, H, y) * 0.6;
      cr += (1 - cr) * frost, cg += (1 - cg) * frost, cb += (1 - cb) * frost;
    }
    const s = tone[i];
    colors.set([Math.min(1, cr * s), Math.min(1, cg * s), Math.min(1, cb * s)], v * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  // fuera la cara de abajo (grupo 3 de BoxGeometry: -y): no se ve nunca
  const index = geo.index.array;
  const keep = [];
  for (const g of geo.groups) if (g.materialIndex !== 3) for (let j = g.start; j < g.start + g.count; j++) keep.push(index[j]);
  geo.setIndex(keep);
  geo.clearGroups();
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/** Dos cuadriláteros 1 x 1 (cara de delante y de atrás) para la malla de grietas. */
function crackGeometry() {
  const z = WALL_HALF + CRACK.lift;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, z, 0.5, -0.5, z, 0.5, 0.5, z, -0.5, 0.5, z, 0.5, -0.5, -z, -0.5, -0.5, -z, -0.5, 0.5, -z, 0.5, 0.5, -z], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  return g;
}

/** Semilla del muro, determinista. */
function wallSeed(seed, len) {
  let a = (seed ?? Math.round(len * 1000)) >>> 0;
  a = Math.imul(a ^ (a >>> 16), 0x45d9f3b);
  a = Math.imul(a ^ (a >>> 16), 0x45d9f3b);
  return (a ^ (a >>> 16)) >>> 0;
}

// vectores de trabajo (sin asignaciones por fotograma)
const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
// estado de una esquirla (Float32Array con este paso)
const S = { px: 0, py: 1, pz: 2, vx: 3, vy: 4, vz: 5, rx: 6, ry: 7, rz: 8, wx: 9, wy: 10, wz: 11, sx: 12, sy: 13, sz: 14, age: 15, life: 16, stride: 17 };

/**
 * Segmento de muro de hielo opaco. Mismo sitio y pivote que el muro de hoy: el cuerpo va de y=0 a
 * y=WALL_BODY_H_NEW (los picos de las dentelladas; los valles quedan algo más bajos), centrado en x y z; sin remate
 * aparte. opts: { level ('low'|'medium'|'high' o 0..2), seed }. Devuelve un Group con userData.wall = { len,
 * mats: [cuerpo, grietas, esquirlas], baseEmissive: 0, crack, shards, activeShards(), hit(x = 0, strength = 1),
 * update(t, dt) }.
 */
export function makeIceWall(len, theme, { level = 'medium', seed } = {}) {
  level = treeLevel(level);
  const cfg = LEVEL_CFG[level];
  const half = len / 2;
  const s0 = wallSeed(seed, len);
  const { body: bodyMat, shard: shardMat } = iceMats(theme);

  const body = new THREE.Mesh(iceBodyGeometry(len, level, rng32(s0)), bodyMat);
  body.name = 'ice-wall-body';

  // grietas: por muro (su alphaTest es el estado del golpe)
  const crackMat = new THREE.MeshStandardMaterial({
    map: getCrackTexture(),
    color: 0xffffff,
    emissive: 0x9fd8ff,
    emissiveIntensity: 0.25,
    roughness: 0.3,
    alphaTest: 1,
    transparent: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  crackMat.name = 'ice-wall-cracks';
  const crack = new THREE.Mesh(crackGeometry(), crackMat);
  crack.name = 'ice-wall-cracks';
  crack.visible = false;
  crack.position.set(0, CRACK.y, 0);
  crack.scale.set(CRACK.size, CRACK.size, 1);
  crack.raycast = () => {};

  // esquirlas: un InstancedMesh con pool fijo
  const pool = cfg.pool;
  const shards = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), shardMat, pool);
  shards.name = 'ice-wall-shards';
  shards.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < pool; i++) shards.setMatrixAt(i, ZERO);
  shards.visible = false;
  shards.frustumCulled = false; // se mueven: la esfera de las instancias no vale
  shards.castShadow = shards.receiveShadow = false;
  shards.raycast = () => {};
  const st = new Float32Array(pool * S.stride); // life = 0: libre

  const group = new THREE.Group();
  group.name = 'ice-wall';
  group.add(body, crack, shards);

  const rnd = rng32(s0 ^ 0x5eed);
  let now = 0;
  let crackT0 = -1;
  let crackOn = false;
  let next = 0;
  let active = 0;

  function spawn(x, strength) {
    const n = Math.min(pool, Math.round(cfg.perHit * strength));
    const push = 0.6 + 0.4 * Math.min(1, strength);
    for (let k = 0; k < n; k++) {
      const o = next * S.stride;
      next = (next + 1) % pool;
      const side = k % 2 === 0 ? 1 : -1;
      st[o + S.px] = Math.max(-half, Math.min(half, x + (rnd() - 0.5) * 0.15));
      st[o + S.py] = 0.12 + rnd() * 0.2;
      st[o + S.pz] = side * (WALL_HALF + 0.01);
      st[o + S.vx] = (rnd() - 0.5) * 1.2;
      st[o + S.vy] = 0.6 + rnd() * 1.4;
      st[o + S.vz] = side * (0.4 + rnd() * 1.1) * push;
      st[o + S.rx] = rnd() * 6.28;
      st[o + S.ry] = rnd() * 6.28;
      st[o + S.rz] = rnd() * 6.28;
      st[o + S.wx] = (rnd() - 0.5) * 16;
      st[o + S.wy] = (rnd() - 0.5) * 16;
      st[o + S.wz] = (rnd() - 0.5) * 16;
      const a = 0.018 + rnd() * 0.025;
      st[o + S.sx] = a * (0.6 + rnd() * 0.4);
      st[o + S.sy] = a * (1 + rnd() * 0.8);
      st[o + S.sz] = a * (0.5 + rnd() * 0.4);
      st[o + S.age] = 0;
      st[o + S.life] = SHARD.life[0] + rnd() * (SHARD.life[1] - SHARD.life[0]);
    }
  }

  group.userData.wall = {
    len,
    mats: [bodyMat, crackMat, shardMat],
    baseEmissive: 0,
    crack,
    shards,
    /** Esquirlas en el aire ahora mismo (nunca más que el pool). */
    activeShards: () => active,
    /** Golpe en x (m desde el centro del tramo; se limita al muro) con fuerza 0..1,5. */
    hit(x = 0, strength = 1) {
      strength = Math.max(0, Math.min(1.5, strength));
      if (strength <= 0) return;
      // grietas: más grandes con más fuerza, sin salirse del tramo ni asomar por las dentelladas
      const size = Math.min(CRACK.size * (0.55 + 0.45 * Math.min(1, strength)), len * 0.95);
      const cx = Math.max(-half + size / 2, Math.min(half - size / 2, x));
      crack.position.x = cx;
      crack.scale.set(size * (rnd() < 0.5 ? -1 : 1), size, 1);
      crackT0 = now;
      crackOn = true;
      crackMat.alphaTest = 1;
      crack.visible = true;
      spawn(x, strength);
    },
    /** Avanza al tiempo t (s): grietas que se abren y se cierran, esquirlas con gravedad. Sin asignaciones. */
    update(t, dt) {
      now = t;
      dt = Math.max(0, Math.min(0.1, dt || 0));
      if (crackOn) {
        const a = t - crackT0;
        const reveal = a < CRACK.open ? a / CRACK.open : a < CRACK.open + CRACK.hold ? 1 : 1 - (a - CRACK.open - CRACK.hold) / CRACK.heal;
        if (a > CRACK.open && reveal <= 0) {
          crackOn = false;
          crack.visible = false;
          crackMat.alphaTest = 1;
        } else {
          crackMat.alphaTest = Math.max(0.03, Math.min(1, 1 - Math.max(0, reveal) * 0.97));
        }
      }
      let n = 0;
      let dirty = false;
      for (let i = 0; i < pool; i++) {
        const o = i * S.stride;
        if (st[o + S.life] <= 0) continue;
        dirty = true;
        st[o + S.age] += dt;
        const k = st[o + S.age] / st[o + S.life];
        if (k >= 1) {
          st[o + S.life] = 0;
          shards.setMatrixAt(i, ZERO);
          continue;
        }
        n++;
        st[o + S.vy] -= SHARD.gravity * dt;
        st[o + S.px] += st[o + S.vx] * dt;
        st[o + S.py] += st[o + S.vy] * dt;
        st[o + S.pz] += st[o + S.vz] * dt;
        const floor = st[o + S.sy];
        if (st[o + S.py] < floor) {
          st[o + S.py] = floor;
          st[o + S.vy] = -st[o + S.vy] * SHARD.bounce;
          st[o + S.vx] *= SHARD.friction;
          st[o + S.vz] *= SHARD.friction;
          st[o + S.wx] *= 0.5;
          st[o + S.wy] *= 0.5;
          st[o + S.wz] *= 0.5;
        }
        st[o + S.rx] += st[o + S.wx] * dt;
        st[o + S.ry] += st[o + S.wy] * dt;
        st[o + S.rz] += st[o + S.wz] * dt;
        const fade = k < SHARD.shrink ? 1 : 1 - (k - SHARD.shrink) / (1 - SHARD.shrink);
        _e.set(st[o + S.rx], st[o + S.ry], st[o + S.rz]);
        _q.setFromEuler(_e);
        _p.set(st[o + S.px], st[o + S.py], st[o + S.pz]);
        _s.set(st[o + S.sx] * fade, st[o + S.sy] * fade, st[o + S.sz] * fade);
        _m.compose(_p, _q, _s);
        shards.setMatrixAt(i, _m);
      }
      active = n;
      shards.visible = n > 0;
      if (dirty) shards.instanceMatrix.needsUpdate = true;
    },
  };
  return group;
}
