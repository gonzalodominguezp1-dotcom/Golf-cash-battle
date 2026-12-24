// Muro de piedra (sillares) para la pradera de día. Solo visual; la mitad de ancho es WALL_HALF.
// Sin losa superior y con esquinas vivas (BoxGeometry). Dos hiladas de sillares de largo irregular.
//
// Un solo despiece (stoneLayout) manda en todo: la textura de color, el mapa de normales (relieve de juntas
// y cantos) y el bulto de la geometría salen de los mismos cortes, así las juntas del color, de la luz y de la
// malla caen en el mismo sitio.
//
// uv en metros por cara, como el muro de hielo: un texel mide lo mismo en x que en y (PX). Antes la uv iba
// 0..len en x pero 0..1 en y sobre una textura cuadrada: un texel medía 7,8 mm de ancho por 2,9 mm de alto
// (estirada 2,7 veces en horizontal), de ahí las franjas borrosas y las juntas como bandas anchas.
// Texturas DataTexture pintadas en JS (sin canvas, deterministas). Color de vértice: sombra de la base.
import * as THREE from 'three';
import { WALL_HALF } from '../../physics.js';
import { WALL_BODY_H_NEW } from './wallsCommon.js';
import { ashlarGeometry, ashlarMaterial, ashlarSlab } from './sillares.js';

const ROWS = 2; // hiladas de sillares
const ROW_PX = 32; // alto de una hilada en la textura
const TEX_H = ROWS * ROW_PX; // la tesela cubre en alto todo el cuerpo (las dos hiladas)
const TEX_W = 512;
const PX = WALL_BODY_H_NEW / TEX_H; // metros por texel, igual en x y en y (5,8 mm)
const TILE_W = TEX_W * PX; // ancho de la tesela (2,96 m): poca repetición a lo largo del tramo
const BACK_OFF = TILE_W * 0.5; // la cara de atrás no repite el despiece de la de delante
const JOINT = 0.012; // profundidad de la junta (m)
const BULGE = 0.018; // cuánto se hunde cada sillar como máximo bajo el borde (m)
const SEG_X = 0.5; // un vértice cada 50 cm a lo largo del muro (cara frontal y trasera)
const SEG_Y = 4;
const STAGGER = 0.1; // separación mínima entre juntas verticales de hiladas vecinas (m)
const MORTAR = 1; // media junta en la textura (texels)
const EDGE = 3.5; // ancho del canto redondeado del sillar (texels)
const RELIEF = 1.1; // fuerza del mapa de normales

// arenisca: tonos de cada sillar (sRGB 0..1)
const SANDSTONE = [
  [0.86, 0.76, 0.6],
  [0.8, 0.7, 0.55],
  [0.88, 0.8, 0.66],
  [0.77, 0.66, 0.52],
  [0.84, 0.72, 0.58],
];
const MORTAR_RGB = [0.64, 0.58, 0.5];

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

/**
 * Despiece de una tesela (periódico en x): por hilada, las juntas verticales en texels (0..TEX_W, ordenadas) y por
 * sillar su tono, su bulto (m) y su fase de ruido. La hilada de arriba empieza a medio sillar (juntas a matajunta).
 */
export function stoneLayout(seed = 0x57a1) {
  const rnd = rng32(seed);
  const minW = Math.round(0.24 / PX), spanW = Math.round(0.32 / PX); // sillares de 24 a 56 cm
  const stagger = Math.ceil(STAGGER / PX);
  const courses = [];
  let offset = 0;
  for (let r = 0; r < ROWS; r++) {
    // a matajunta: ninguna junta vertical a menos de STAGGER de una junta de la hilada de abajo
    const below = r > 0 ? courses[r - 1].joints : [];
    const near = (j) => below.some((b) => {
      const d = Math.abs((j % TEX_W) - b);
      return Math.min(d, TEX_W - d) < stagger;
    });
    const end = offset + TEX_W;
    const raw = [offset];
    let x = offset;
    for (;;) {
      let w = minW + Math.round(rnd() * spanW);
      while (near(x + w)) w += 2;
      if (x + w > end - minW) {
        // el último sillar cierra la tesela; si saldría muy largo se parte en dos
        const rest = end - x;
        if (rest > minW + spanW) {
          let mid = x + Math.round(rest / 2);
          while (near(mid) && mid < end - minW) mid += 2;
          raw.push(mid);
        }
        break;
      }
      x += w;
      raw.push(x);
    }
    const joints = raw.map((j) => j % TEX_W).sort((a, b) => a - b);
    const blocks = joints.map(() => ({
      rgb: SANDSTONE[Math.floor(rnd() * SANDSTONE.length)].map((c) => c * (0.93 + rnd() * 0.1)),
      bulge: rnd() * BULGE,
      phase: rnd() * 100,
    }));
    courses.push({ joints, blocks });
    if (r === 0) offset = Math.round((joints[1] - joints[0]) / 2);
  }
  return courses;
}

/** Sillar que contiene la x (texels, cualquier valor) de una hilada y distancia (texels) a la junta más cercana. */
function blockAt(course, px) {
  const { joints } = course;
  const x = ((px % TEX_W) + TEX_W) % TEX_W;
  let b = joints.length - 1;
  for (let k = 0; k < joints.length; k++) if (joints[k] <= x) b = k;
  let d = Infinity;
  for (const j of joints) {
    const dd = Math.abs(x - j);
    d = Math.min(d, dd, TEX_W - dd);
  }
  return { b, d };
}

let layoutCache = null;
const layout = () => (layoutCache ??= stoneLayout());

/** Geometría del muro: caja con las caras delanteras y traseras trabajadas como sillería. */
export function stoneGeometry(len, seed = 0x57a1) {
  const H = WALL_BODY_H_NEW;
  const T = WALL_HALF * 2;
  const cols = Math.max(4, Math.round(len / SEG_X));
  const geo = new THREE.BoxGeometry(len, H, T, cols, SEG_Y, 1);
  geo.translate(len / 2, H / 2, 0); // x de 0 a len: el despiece empieza en una junta en el extremo
  const courses = layout();
  const rnd = rng32(seed ^ 0x9e37);
  // coronación irregular: una altura por columna, la misma para la cara y para la tapa (sin rendijas en la arista)
  const crown = Array.from({ length: cols + 1 }, () => (rnd() - 0.5) * 0.05);
  const pos = geo.attributes.position, nor = geo.attributes.normal, uv = geo.attributes.uv;
  const hc = H / ROWS;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const nx = nor.getX(i), ny = nor.getY(i), nz = nor.getZ(i); // normales de la caja: la cara de cada vértice
    const front = Math.abs(z - T / 2) < 1e-6;
    const back = Math.abs(z + T / 2) < 1e-6;
    // todos los vértices en z = ±T/2 (cara, aristas de la tapa y de los extremos) se mueven igual
    if (front || back) {
      const sign = front ? 1 : -1;
      const r = Math.max(0, Math.min(ROWS - 1, Math.floor(y / hc))); // y puede quedar en -1e-17
      const yl = y - r * hc;
      const along = sign > 0 ? x : len - x + BACK_OFF; // metros sobre la cara, vista desde fuera
      const { b, d } = blockAt(courses[r], along / PX);
      const dx = d * PX;
      const dy = Math.min(yl, hc - yl);
      const joint = dx < JOINT || dy < JOINT || x < 1e-6 || x > len - 1e-6;
      // todo queda dentro de WALL_HALF: el sillar sobresale hasta T/2, la junta se hunde más
      const zz = joint ? T / 2 - JOINT - 0.006 : T / 2 - BULGE + courses[r].blocks[b].bulge + (rnd() - 0.5) * 0.004;
      z = sign * Math.min(T / 2, zz); // ni el ruido puede sacar la cara de WALL_HALF
    }
    if (Math.abs(y - H) < 1e-6) y += crown[Math.round((x / len) * cols)];
    pos.setXYZ(i, x, y, z);
    // uv en metros por cara (texel cuadrado de PX). En las caras, v = 0 en la base y 0,5 en la junta de las hiladas;
    // la coronación que sube sobre H no pasa del último texel (si no, asomaría la junta de la base).
    const vy = Math.min(y, H - PX / 2) / H;
    if (nz > 0.5) uv.setXY(i, x / TILE_W, vy);
    else if (nz < -0.5) uv.setXY(i, (len - x + BACK_OFF) / TILE_W, vy);
    else if (Math.abs(ny) > 0.5) uv.setXY(i, x / TILE_W, z / H + 0.25);
    else uv.setXY(i, (nx > 0 ? -z : z) / TILE_W, vy);
  }
  geo.computeVertexNormals();
  // sombra de contacto: más oscuro en la base
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const ao = 0.45 + 0.55 * THREE.MathUtils.smoothstep(pos.getY(i), 0, 0.1);
    colors.set([ao, ao, ao], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.translate(-len / 2, 0, 0); // centrado en X como el resto de muros
  return geo;
}

// ruido de valor periódico en la tesela (celdas de `cell` texels), determinista
function valueNoise(seed, cell) {
  const cw = TEX_W / cell, ch = TEX_H / cell;
  const rnd = rng32(seed);
  const g = Float32Array.from({ length: cw * ch }, () => rnd());
  const at = (i, j) => g[(((j % ch) + ch) % ch) * cw + (((i % cw) + cw) % cw)];
  return (x, y) => {
    const fx = x / cell, fy = y / cell;
    const i = Math.floor(fx), j = Math.floor(fy);
    const tx = fx - i, ty = fy - j;
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const a = at(i, j) + (at(i + 1, j) - at(i, j)) * sx;
    const c = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * sx;
    return a + (c - a) * sy;
  };
}

/**
 * Color (RGBA sRGB) y altura (0..1) de la tesela TEX_W x TEX_H: sillares de arenisca con veta y grano, cantos
 * redondeados y juntas de mortero. Devuelve { color, height }.
 */
function paintStone(seed) {
  const courses = layout();
  const rnd = rng32(seed);
  const big = valueNoise(seed ^ 0x51, 16), mid = valueNoise(seed ^ 0x52, 4), chip = valueNoise(seed ^ 0x53, 2);
  const color = new Uint8Array(TEX_W * TEX_H * 4);
  const height = new Float32Array(TEX_W * TEX_H);
  for (let y = 0; y < TEX_H; y++) {
    const r = Math.floor(y / ROW_PX);
    const ly = y + 0.5 - r * ROW_PX;
    for (let x = 0; x < TEX_W; x++) {
      const { b, d: dx } = blockAt(courses[r], x + 0.5);
      const blk = courses[r].blocks[b];
      const d = Math.min(dx, ly, ROW_PX - ly) + (chip(x, y) - 0.5) * 1.6; // cantos algo desportillados
      const edge = smooth(MORTAR, MORTAR + EDGE, d); // 0 en la junta, 1 en la cara del sillar
      const vein = 0.9 + 0.12 * big(x + blk.phase * 7, y) + 0.06 * mid(x, y + blk.phase);
      const grain = 0.95 + 0.08 * rnd();
      let rgb;
      if (d < MORTAR) rgb = MORTAR_RGB.map((c) => c * (0.92 + 0.12 * mid(x, y)) * grain);
      else rgb = blk.rgb.map((c) => c * vein * grain * (0.86 + 0.14 * edge)); // canto algo más oscuro
      const i = (y * TEX_W + x) * 4;
      color[i] = Math.round(255 * clamp01(rgb[0]));
      color[i + 1] = Math.round(255 * clamp01(rgb[1]));
      color[i + 2] = Math.round(255 * clamp01(rgb[2]));
      color[i + 3] = 255;
      height[y * TEX_W + x] = d < MORTAR ? 0.1 * mid(x, y) : 0.25 + 0.6 * edge + 0.15 * mid(x, y) * edge;
    }
  }
  return { color, height };
}

/** Color de los sillares (RGBA sRGB, TEX_W x TEX_H). */
export function stoneTextureData(seed = 0x57a1) {
  return paintStone(seed).color;
}

/** Mapa de normales (RGBA, espacio tangente, +y arriba) sacado de la altura de los mismos sillares. */
export function stoneNormalData(seed = 0x57a1) {
  const { height: h } = paintStone(seed);
  const at = (x, y) => h[(((y % TEX_H) + TEX_H) % TEX_H) * TEX_W + (((x % TEX_W) + TEX_W) % TEX_W)];
  const data = new Uint8Array(TEX_W * TEX_H * 4);
  for (let y = 0; y < TEX_H; y++) {
    for (let x = 0; x < TEX_W; x++) {
      const nx = -(at(x + 1, y) - at(x - 1, y)) * RELIEF;
      const ny = -(at(x, y + 1) - at(x, y - 1)) * RELIEF;
      const k = 1 / Math.hypot(nx, ny, 1);
      const i = (y * TEX_W + x) * 4;
      data[i] = Math.round(255 * (nx * k * 0.5 + 0.5));
      data[i + 1] = Math.round(255 * (ny * k * 0.5 + 0.5));
      data[i + 2] = Math.round(255 * (k * 0.5 + 0.5));
      data[i + 3] = 255;
    }
  }
  return data;
}

function makeTex(data, colorSpace, name) {
  const tex = new THREE.DataTexture(data, TEX_W, TEX_H, THREE.RGBAFormat);
  tex.colorSpace = colorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4; // el muro se ve casi siempre de canto: sin esto las juntas se emborronan
  tex.name = name;
  tex.needsUpdate = true;
  return tex;
}

let stoneTex = null;
let stoneNormal = null;
const getStoneTexture = () => (stoneTex ??= makeTex(stoneTextureData(), THREE.SRGBColorSpace, 'stone-wall'));
const getStoneNormal = () => (stoneNormal ??= makeTex(stoneNormalData(), THREE.NoColorSpace, 'stone-wall-normal'));

/** Paleta: el color lo pone la textura; el tema solo la tiñe un poco (sin llevarla al verde del horizonte). */
export function stonePalette(theme) {
  const sky = new THREE.Color(theme?.skyHorizon ?? 0xffffff);
  return { base: new THREE.Color(0xffffff).lerp(sky, 0.06) };
}

const matCache = new Map();
let capSlab = null;
const slabOfCap = () => (capSlab ??= ashlarSlab(stoneLayout(0x3c19)[0]));
/** Ficha de sillares con albardilla del tema (sillares.js), o null: el muro de arenisca de siempre. */
const ashlarOf = (theme) => (theme?.decor?.walls?.kind === 'ashlar' ? theme.decor.walls : null);
function stoneMat(theme) {
  const ashlar = ashlarOf(theme);
  if (ashlar) {
    if (!matCache.has(ashlar)) matCache.set(ashlar, ashlarMaterial(ashlar, () => [stoneLayout(0x57a1), stoneLayout(0x3c19)]));
    return matCache.get(ashlar);
  }
  const pal = stonePalette(theme);
  const key = pal.base.getHexString();
  if (!matCache.has(key)) {
    const mat = new THREE.MeshStandardMaterial({
      map: getStoneTexture(),
      normalMap: getStoneNormal(),
      color: pal.base,
      vertexColors: true,
      roughness: 0.9,
      transparent: true,
    });
    mat.name = 'stone-wall';
    matCache.set(key, mat);
  }
  return matCache.get(key);
}

/**
 * Muro de sillares. Un solo material y una sola malla. `userData.wall = { len, mats: [piedra] }`. index y ends solo los
 * usan los sillares con albardilla: dónde empieza el despiece y los ingletes de los extremos (ashlarGeometry).
 */
export function makeStoneWall(len, theme, { index = 0, ends } = {}) {
  const mat = stoneMat(theme);
  const mesh = new THREE.Mesh(ashlarOf(theme) ? ashlarGeometry(len, { ends, start: (index * 0.83) % 2.96, slab: slabOfCap() }) : stoneGeometry(len), mat);
  const group = new THREE.Group();
  group.add(mesh);
  group.userData.wall = { len, mats: [mat], baseEmissive: 0 };
  return group;
}
