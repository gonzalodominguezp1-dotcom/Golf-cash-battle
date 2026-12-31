// Esquinas de muro por familia (sustituyen al poste redondo y la bola de antes). Solo visual: la física (WALL_HALF,
// wallSegmentsOf, segmentsOf, collideSegment, bounce) no cambia y este módulo no la toca.
//
// Regla: cada esquina ocupa exactamente el cuadrado 2·WALL_HALF x 2·WALL_HALF del extremo (llega a los cuatro lados y
// no se sale) y mide 0,5 m de alto (CORNER_H). Excepción: en los hoyos con model.decks, course.js la gira y la ensancha
// lo que diga cornerFit para que tape las puntas de los muros oblicuos (la física no cambia). Las vallas de playa y otoño no llevan esquina.
// Planta siempre cuadrada, con esquinas vivas (el usuario descartó las variantes redondeadas el 2026-11-28).
//
// Técnica: prismas de planta cuadrada (ExtrudeGeometry de un polígono hecho a mano, sin puntos repetidos),
// apilados y unidos en una malla por material. Los vértices se mueven con una función de la posición (los vértices
// repetidos de una malla no indexada se mueven igual: sin grietas). Los materiales son los de la familia del muro
// (mismas texturas, que salen del propio módulo del muro) clonados una vez con polygonOffset, para que la esquina gane
// a las caras del muro con las que coincide. Determinista: sin Math.random.
//
// Neón: cyber2078 lleva la tira y la línea de la esquina con el color fijo del tema (fixedNeonColor de neonWalls.js).
// Recreativa (tema neon): poste de metal sin luz; el tubo del muro acaba antes, en su casquillo (arcadeWalls.js).
//
// No está conectado al juego: course.js sigue con su bloque genérico hasta el visto bueno del usuario.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { WALL_HALF } from '../../physics.js';
import { THEMES } from '../../themes.js';
import { WALL_BODY_H_NEW } from './wallsCommon.js';
import { treeLevel } from './treeKit.js';
import { makePlankWall } from './walls.js';
import { makeStoneWall, stoneLayout } from './stoneWall.js';
import { ashlarCornerUv } from './sillares.js';
import { makeVolcanicWall } from './volcanicWall.js';
import { makeIceWall } from './iceWalls.js';
import { fixedNeonColor } from './neonWalls.js';
import { ARCADE_SELF_GLSL, arcadeWallStyleOf } from './arcadeWalls.js';
import { stadiumWallStyleOf } from './stadiumWalls.js';
import { CASINO_RAIL, casinoWallStyleOf } from './casinoWalls.js';
import { spaceWallStyleOf } from './spaceWalls.js';
import { RUNE_TILE, runeWallMaterial, runeWallStyleOf } from './runeWalls.js';

/** Lado de la esquina (= grosor del muro). */
export const CORNER_SIZE = WALL_HALF * 2;
/** Alto de la esquina: 0,5 m (antes WALL_H + 0,05 = 0,37; el usuario pidió más altura el 2026-11-28). */
export const CORNER_H = 0.5;
/** Familias con esquina propia, más el bloque genérico. Las vallas de playa y otoño no llevan esquina (se conectan a seco). */
export const CORNER_FAMILIES = Object.freeze(['wood', 'stone', 'volcanic', 'neon', 'ice', 'stadium', 'casino', 'space', 'arcade', 'generic']);
/** Familias sin esquina: makeWallCorner devuelve un grupo vacío para ellas. */
export const NO_CORNER_FAMILIES = Object.freeze(['fence-beach', 'fence-autumn']);

// tema -> familia: la misma tabla que WALL_FAMILY de course.js (el test lo comprueba). Copia aquí para no importar
// course.js desde un asset (ciclo en cuanto course.js use este módulo).
const THEME_FAMILY = Object.freeze({
  meadowDay: 'stone', meadow: 'stone', jungle: 'stone', sunset: 'stone', canyon: 'stone', night: 'stone', gardenNight: 'stone',
  beach: 'fence-beach', beachNight: 'fence-beach', autumn: 'fence-autumn',
  caldera: 'volcanic', volcano: 'volcanic',
  neon: 'arcade', cyber2078: 'neon',
  snow: 'ice', glacier: 'ice',
  heaven: 'stone', skyIsles: 'stone', granCanon: 'stone',
  stadium: 'stadium',
  casino: 'casino',
  space: 'space',
  galaxia: 'space',
  runas: 'stone',
  mansion: 'stone',
  ventas: 'fence-autumn', // La Plaza de Las Ventas, como en course.js
  fortaleza: 'stone', // sillería de La Fortaleza de los Espectros, como en course.js
  operacion: 'space', // como en course.js
  tumba: 'stone', // como en course.js
  barco: 'fence-autumn',
});

/** Familia de muro del tema (o null: el tema usa el bloque genérico). */
export function cornerFamilyOf(theme) {
  if (!theme) return null;
  const key = Object.keys(THEMES).find((k) => THEMES[k] === theme);
  return (key && THEME_FAMILY[key]) || null;
}

/**
 * Giro y ensanche de una esquina para que tape las puntas de los muros que llegan a ella. dirs: ángulos (rad, en planta)
 * de esos muros. Cada muro pasa WALL_HALF del vértice, así que en un ángulo que no es recto su canto se sale del
 * cuadrado sin girar. Devuelve { angle, scale }: el giro que menos ensancha y cuánto (de 1 a √2).
 */
export function cornerFit(dirs) {
  const quarter = Math.PI / 2;
  const need = (a) => Math.max(1, ...dirs.map((d) => Math.abs(Math.cos(d - a)) + Math.abs(Math.sin(d - a))));
  const off = [...new Set(dirs.map((d) => ((d % quarter) + quarter) % quarter))].sort((a, b) => a - b);
  let best = { angle: 0, scale: need(0) };
  // el mejor giro es el de un muro o el del medio entre dos (en giros de 90°)
  off.forEach((a, i) => {
    const next = i + 1 < off.length ? off[i + 1] : off[0] + quarter;
    for (const angle of [a, (a + next) / 2]) {
      const scale = need(angle);
      if (scale < best.scale - 1e-6) best = { angle, scale };
    }
  });
  return best;
}

const W = WALL_HALF;
const H = CORNER_H;
const STEPS = { low: 1, medium: 2, high: 3 }; // anillos a lo alto (hielo y roca)
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smooth = (a, b, v) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

// hash entero de la posición (cuantizada a 0,1 mm) y la semilla, 0..1
function hash3(x, y, z, seed) {
  let h = (Math.round(x * 1e4) * 73856093) ^ (Math.round(y * 1e4) * 19349663) ^ (Math.round(z * 1e4) * 83492791) ^ Math.imul(seed | 0, 0x27d4eb2d);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** Planta: cuadrado de mitad `half` (esquinas vivas), en sentido antihorario. */
const squareFootprint = (half) => [[half, half], [-half, half], [-half, -half], [half, -half]].map(([x, y]) => new THREE.Vector2(x, y));

/** Prisma de planta cuadrada de y0 a y1 (escala `scale` de la planta; arriba `top` de escala). No indexado. */
function prism(y0, y1, { steps = 1, scale = 1, top = 1 } = {}) {
  const shape = new THREE.Shape(squareFootprint(W * scale));
  const geo = new THREE.ExtrudeGeometry(shape, { depth: y1 - y0, steps, bevelEnabled: false });
  geo.rotateX(-Math.PI / 2); // la extrusión sube en y; la planta queda en xz
  geo.translate(0, y0, 0);
  if (top !== 1) {
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) if (Math.abs(p.getY(i) - y1) < 1e-5) p.setXYZ(i, p.getX(i) * top, y1, p.getZ(i) * top);
  }
  geo.deleteAttribute('normal');
  return geo;
}

/** Bloque con canto superior biselado (chaflán de `c` m): cuerpo + tronco de pirámide. */
function chamferBlock(y0, y1, c, { scale = 1, steps = 1 } = {}) {
  if (c <= 0) return prism(y0, y1, { scale, steps });
  const s = (W * scale - c) / (W * scale);
  return mergeGeometries([prism(y0, y1 - c, { scale, steps }), prism(y1 - c, y1, { scale, top: s })], false);
}

/**
 * Acaba una geometría: mueve vértices (deform(v) en sitio, función de la posición), normales con pliegue (curvas
 * suaves, aristas vivas), uv en metros por cara y color de vértice (color(x, y, z, ny) -> [r, g, b]).
 */
function finish(parts, { deform, crease = Math.PI / 3, uv, color } = {}) {
  let geo = parts.length === 1 ? parts[0] : mergeGeometries(parts, false);
  geo.clearGroups();
  if (deform) {
    const p = geo.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      deform(v.fromBufferAttribute(p, i));
      p.setXYZ(i, v.x, v.y, v.z);
    }
  }
  geo.computeVertexNormals();
  geo = toCreasedNormals(geo, crease);
  const p = geo.attributes.position, n = geo.attributes.normal;
  if (uv) {
    const { tu, tv, off = [0, 0.37, 0.71, 1.13] } = uv;
    const a = geo.attributes.uv ?? new THREE.BufferAttribute(new Float32Array(p.count * 2), 2);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), nx = n.getX(i), ny = n.getY(i), nz = n.getZ(i);
      if (Math.abs(ny) > 0.7) a.setXY(i, x / tu, z / tu + 0.25);
      else if (Math.abs(nz) >= Math.abs(nx)) a.setXY(i, (nz > 0 ? x : -x) / tu + off[nz > 0 ? 0 : 1], y / tv);
      else a.setXY(i, (nx > 0 ? -z : z) / tu + off[nx > 0 ? 2 : 3], y / tv);
    }
    geo.setAttribute('uv', a);
  }
  if (color) {
    const cols = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) cols.set(color(p.getX(i), p.getY(i), p.getZ(i), n.getY(i)), i * 3);
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  }
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

const ao = (lo, span) => (x, y) => {
  const k = lo + (1 - lo) * smooth(0, span, y);
  return [k, k, k];
};

// ---------- materiales ----------

// clon de cada material del muro con polygonOffset (la esquina coincide con las caras del extremo del muro)
const cornerMats = new Map();
function cornerMat(base) {
  if (!cornerMats.has(base)) {
    const m = base.clone();
    m.polygonOffset = true;
    m.polygonOffsetFactor = -1;
    m.polygonOffsetUnits = -1;
    m.name = `${base.name || 'wall'}-corner`;
    cornerMats.set(base, m);
  }
  return cornerMats.get(base);
}

/**
 * Materiales de la familia: los de un tramo de muro de 1 m hecho con su propio módulo (que los comparte por paleta).
 * Del tramo se liberan las geometrías y los materiales propios del tramo (`perWall`), nunca los compartidos. Se
 * guarda por tema, familia y calidad: cada esquina no vuelve a construir el tramo.
 */
const baseCache = new Map();
const NO_THEME = {};
function baseMats(theme, key, build, keep, perWall = () => []) {
  const t = theme ?? NO_THEME;
  if (!baseCache.has(t)) baseCache.set(t, new Map());
  const byKey = baseCache.get(t);
  if (!byKey.has(key)) {
    const group = build();
    const mats = keep(group);
    group.traverse((o) => o.isMesh && (o.isInstancedMesh ? o.dispose() : o.geometry.dispose()));
    for (const m of perWall(group)) m.dispose();
    byKey.set(key, mats);
  }
  return byKey.get(key);
}

const own = (opts) => {
  const m = new THREE.MeshStandardMaterial({ transparent: true, ...opts });
  m.polygonOffset = true;
  m.polygonOffsetFactor = -1;
  m.polygonOffsetUnits = -1;
  return m;
};
const ownMats = new Map();
const ownMat = (k, mk) => ownMats.get(k) ?? ownMats.set(k, mk()).get(k);
const genericMat = () => ownMat('generic', () => own({ color: 0xf5f5f5, roughness: 0.4, name: 'wall-corner-generic' }));

function mesh(geo, mat, name) {
  const m = new THREE.Mesh(geo, mat);
  m.name = name;
  m.castShadow = m.receiveShadow = true;
  return m;
}

// ---------- familias ----------

// material del cuerpo de cada familia (el del muro, clonado con polygonOffset)
const woodMat = (theme) => cornerMat(baseMats(theme, 'wood', () => makePlankWall(1, theme), (g) => [g.children[0].material])[0]);
const stoneMat = (theme) => cornerMat(baseMats(theme, 'stone', () => makeStoneWall(1, theme), (g) => [g.children[0].material])[0]);
const volcanicMat = (theme) => cornerMat(baseMats(theme, 'volcanic', () => makeVolcanicWall(1, theme), (g) => [g.children[0].material])[0]);
// del tramo de hielo solo se libera la malla de grietas (su material es por tramo); las esquirlas comparten material
const iceMat = (theme, level) => cornerMat(baseMats(theme, `ice|${level}`, () => makeIceWall(1, theme, { level }), (g) => [g.userData.wall.mats[0]], (g) => [g.userData.wall.crack.material])[0]);

// madera: poste de tablas (las mismas del muro, en vertical) con el canto de arriba biselado 1,5 cm
function woodCorner(theme) {
  const geo = finish([chamferBlock(0, H, 0.015)], { uv: { tu: 1, tv: H }, color: ao(0.5, 0.08) });
  return [mesh(geo, woodMat(theme), 'wall-corner-wood')];
}

// piedra: piedra angular de dos sillares (las dos hiladas del muro, junta a media altura), cada uno con el canto de
// arriba biselado: la junta se ve en la luz y no solo en la textura
const STONE_TILE = 512 * (WALL_BODY_H_NEW / 64); // ancho de la tesela de stoneWall.js (TEX_W · PX)
const STONE_UV = { tu: STONE_TILE, tv: H, off: [0.04, 0.21, 0.47, 0.73] };
function stoneCorner(theme) {
  const parts = [chamferBlock(0, H / 2, 0.01), chamferBlock(H / 2, H, 0.012)];
  // cada cara toma otro trozo de la tesela (en uv): las cuatro caras no repiten el mismo sillar
  const geo = finish(parts, { uv: STONE_UV, color: ao(0.45, 0.1) });
  // sillares con albardilla: su textura no reparte igual, cada cara toma una sola piedra
  if (theme?.decor?.walls?.kind === 'ashlar') ashlarCornerUv(geo, H, [stoneLayout(0x57a1), stoneLayout(0x3c19)]);
  return [mesh(geo, stoneMat(theme), 'wall-corner-stone')];
}

// ruina rúnica: pilar de tres piezas, con el material del muro. Zócalo y capitel llenan el cuadrado, el fuste va algo metido
// y la coronilla es una pirámide baja de losa partida
function runeCorner(style, level) {
  const inner = 0.86, parts = [
    chamferBlock(0, 0.07, 0.01), prism(0.07, 0.36, { scale: inner }), prism(0.36, 0.38, { scale: inner, top: 1 / inner }),
    chamferBlock(0.38, 0.45, 0.012), prism(0.45, H, { scale: 0.9, top: 0.5 }),
  ];
  const geo = finish(parts, { uv: { tu: RUNE_TILE, tv: 1 }, color: (x, y) => {
    const k = (0.55 + 0.45 * smooth(0, 0.1, y)) * (y > 0.3 && y < 0.375 ? 0.7 : 1) * (y > 0.44 ? 1.12 : 0.95);
    return [k, k, k];
  } });
  // la mitad de arriba de la textura es piedra lisa (la de abajo lleva la greca)
  const { uv, position: p, normal: n } = geo.attributes;
  for (let i = 0; i < uv.count; i++) {
    const flat = n.getY(i) > 0.5, across = Math.abs(n.getX(i)) > Math.abs(n.getZ(i));
    uv.setXY(i, (flat || !across ? p.getX(i) : p.getZ(i)) / RUNE_TILE + 0.31, 0.62 + (flat ? p.getZ(i) : p.getY(i) - 0.2) * 0.42);
  }
  const base = runeWallMaterial(style, level), mat = cornerMat(base);
  // clone() no copia el sombreador propio (el musgo)
  Object.assign(mat, { onBeforeCompile: base.onBeforeCompile, customProgramCacheKey: base.customProgramCacheKey });
  return [mesh(geo, mat, 'wall-corner-stone')];
}

// volcán: pedrusco de roca con grietas incandescentes (el material del muro). La base llena el cuadrado; arriba se
// estrecha y los vértices se hunden hacia dentro (hasta 2,5 cm) y bajan en la coronilla (hasta 3 cm): roca partida.
function volcanicCorner(theme, level, seed) {
  const steps = STEPS[level] + 1;
  const geo0 = prism(0, H, { steps });
  // altura de la coronilla: la más alta exactamente a H
  const p0 = geo0.attributes.position;
  let dMin = Infinity;
  for (let i = 0; i < p0.count; i++) if (Math.abs(p0.getY(i) - H) < 1e-5) dMin = Math.min(dMin, hash3(p0.getX(i), 0, p0.getZ(i), seed) * 0.03);
  const deform = (v) => {
    const t = v.y / H;
    if (t < 1e-6) return; // base intacta: llena el cuadrado
    const ox = v.x, oz = v.z;
    const k = (1 - 0.18 * smooth(0.55, 1, t)) * (1 - (0.025 / W) * t * hash3(ox, v.y, oz, seed ^ 0x51));
    if (t > 1 - 1e-6) v.y = H - (hash3(ox, 0, oz, seed) * 0.03 - dMin);
    v.x = ox * k;
    v.z = oz * k;
  };
  const geo = finish([geo0], {
    deform,
    crease: Math.PI / 5,
    uv: { tu: 1, tv: 1 },
    color: (x, y) => {
      const k = 0.45 + 0.55 * smooth(0, H * 0.8, y) * (0.8 + 0.2 * Math.min(1, y / H));
      return [k, k, k];
    },
  });
  return [mesh(geo, volcanicMat(theme), 'wall-corner-volcanic')];
}

// neón: poste oscuro metálico (el panel del muro) con la tira de luz arriba (neón A del tema, como la del muro) y una
// línea fina del segundo neón a media altura. cyber2078: tira y línea del mismo color fijo del tema.
const NEON = { strip: 0.03, band: 0.012, panel: 0x0d0c1c, glow: 0.9 };
const DEFAULT_NEON = [0x00f0ff, 0xff007f, 0xffd23f];
const neonBodyMat = () => ownMat('neon-body', () => own({ color: NEON.panel, roughness: 0.4, metalness: 0.5, name: 'wall-corner-neon-body' }));
function neonCorner(theme, colorIndex) {
  const neon = theme?.neon?.length ? theme.neon : theme?.wallNeon?.length ? theme.wallNeon : DEFAULT_NEON;
  const fixed = fixedNeonColor(theme);
  const a = fixed ?? neon[colorIndex % neon.length], b = fixed ?? neon[(colorIndex + 1) % neon.length];
  const glow = (c) => ownMat(`neon|${c}`, () => own({ color: new THREE.Color(c).multiplyScalar(0.2), emissive: c, emissiveIntensity: NEON.glow, roughness: 0.3, name: 'wall-corner-neon-glow' }));
  const yb = H * 0.5;
  const bodyGeo = finish([prism(0, yb - NEON.band / 2), prism(yb + NEON.band / 2, H - NEON.strip)]);
  const band = finish([prism(yb - NEON.band / 2, yb + NEON.band / 2)]);
  const strip = finish([prism(H - NEON.strip, H)]);
  return [mesh(bodyGeo, neonBodyMat(), 'wall-corner-neon-body'), mesh(band, glow(b), 'wall-corner-neon-band'), mesh(strip, glow(a), 'wall-corner-neon-strip')];
}

// hielo: bloque de hielo opaco (el material del muro, con facetas) con la coronilla en dentelladas (hasta 3 cm más
// baja, el pico más alto a H), caras hundidas unos milímetros y escarcha blanca arriba
function iceCorner(theme, level, seed) {
  const geo0 = prism(0, H, { steps: STEPS[level] });
  const p0 = geo0.attributes.position;
  let dMin = Infinity;
  for (let i = 0; i < p0.count; i++) if (Math.abs(p0.getY(i) - H) < 1e-5) dMin = Math.min(dMin, hash3(p0.getX(i), 0, p0.getZ(i), seed ^ 0x1ce) * 0.03);
  const deform = (v) => {
    if (v.y < 1e-6) return; // base intacta
    const top = v.y > H - 1e-6;
    const k = 1 - (0.006 / W) * hash3(v.x, v.y, v.z, seed ^ 0xd3);
    if (top) v.y = H - (hash3(v.x, 0, v.z, seed ^ 0x1ce) * 0.03 - dMin);
    v.x *= k;
    v.z *= k;
  };
  const geo = finish([geo0], {
    deform,
    uv: { tu: 0.6, tv: 0.6 },
    color: (x, y, z, ny) => {
      if (ny > 0.5) return [1, 1, 1];
      const t = smooth(0, 0.16, y), frost = smooth(H - 0.07, H, y) * 0.6;
      const c = [0.62 + 0.26 * t, 0.79 + 0.16 * t, 0.93 + 0.07 * t];
      return c.map((v) => v + (1 - v) * frost);
    },
  });
  return [mesh(geo, iceMat(theme, level), 'wall-corner-ice')];
}

// estadio: poste de la valla LED. Carcasa oscura (la de la valla), un anillo de LED azul, otro oro más arriba y una
// tapa blanca, todo apilado en la planta del muro (sin redondeo). Colores de la ficha walls del tema.
const STADIUM_POST = { blue: [0.3, 0.335], gold: [0.42, 0.44], cap: 0.475, glow: 0.9 };
function stadiumCorner(theme) {
  const s = stadiumWallStyleOf(theme);
  const body = ownMat(`stadium-body|${s.housing}`, () => own({ color: s.housing, roughness: 0.55, metalness: 0.35, vertexColors: true, name: 'wall-corner-stadium-body' }));
  const glow = (c) => ownMat(`stadium-glow|${c}`, () => own({ color: new THREE.Color(c).multiplyScalar(0.25), emissive: c, emissiveIntensity: STADIUM_POST.glow, roughness: 0.35, name: 'wall-corner-stadium-glow' }));
  const cap = ownMat(`stadium-cap|${s.trim}`, () => own({ color: s.trim, roughness: 0.4, name: 'wall-corner-stadium-cap' }));
  const { blue, gold } = STADIUM_POST;
  const shell = finish([prism(0, blue[0]), prism(blue[1], gold[0]), prism(gold[1], STADIUM_POST.cap)], { color: ao(0.55, 0.12) });
  return [
    mesh(shell, body, 'wall-corner-stadium-body'),
    mesh(finish([prism(blue[0], blue[1])]), glow(s.stripe), 'wall-corner-stadium-blue'),
    mesh(finish([prism(gold[0], gold[1])]), glow(s.lane), 'wall-corner-stadium-gold'),
    mesh(finish([prism(STADIUM_POST.cap, H)]), cap, 'wall-corner-stadium-cap'),
  ];
}

// casino: poste de latón con bola, en la planta del muro. Pie de caoba (el zócalo de la barandilla) con el junquillo y
// la cenefa de latón a la altura de las de la barandilla, fuste de latón cuadrado algo metido, tapa de latón que llena el
// cuadrado y, encima, cuello torneado y bola de latón pulido (la bola toca CORNER_H). Colores de la ficha walls.
const CASINO_POST = { shaft: 0.012, cap: [0.385, 0.4], neck: [0.4, 0.43], ball: 0.055 };
const CASINO_LATHE = { low: 8, medium: 12, high: 16 };
function casinoCorner(theme, level) {
  const s = casinoWallStyleOf(theme);
  const { foot, band } = CASINO_RAIL;
  const brass = ownMat(`casino-brass|${s.brass}`, () => own({ color: s.brass, roughness: 0.25, metalness: 0.85, emissive: s.brass, emissiveIntensity: 0.12, vertexColors: true, name: 'wall-corner-casino-brass' }));
  const wood = ownMat(`casino-wood|${s.wood}`, () => own({ color: s.wood, roughness: 0.32, vertexColors: true, name: 'wall-corner-casino-wood' }));
  const { shaft, cap, neck, ball } = CASINO_POST;
  const inner = (W - shaft) / W;
  // madera: el pie (zócalo) y el cuerpo hasta la cenefa, como la barandilla
  const woodGeo = finish([prism(0, foot), prism(foot, band[0], { scale: inner })], { color: ao(0.45, 0.1) });
  // latón: cenefa, fuste, tapa (llena el cuadrado, canto biselado), cuello y bola torneados
  const n = CASINO_LATHE[level];
  const turned = new THREE.LatheGeometry([
    new THREE.Vector2(0.001, neck[0]), new THREE.Vector2(0.05, neck[0]), new THREE.Vector2(0.032, neck[0] + 0.012),
    new THREE.Vector2(0.026, neck[1]), new THREE.Vector2(0.036, neck[1] + 0.006),
  ], n);
  turned.deleteAttribute('uv');
  const sphere = new THREE.SphereGeometry(ball, n, Math.max(6, n / 2)).translate(0, H - ball, 0);
  sphere.deleteAttribute('uv');
  const parts = [prism(band[0], band[1]), prism(band[1], cap[0], { scale: inner }), chamferBlock(cap[0], cap[1], 0.006)];
  const brassGeo = finish(parts, {
    crease: Math.PI / 4,
    color: (x, y) => {
      // las juntas entre piezas algo más oscuras: se lee el filo de la cenefa y de la tapa
      const k = 0.78 + 0.22 * smooth(band[0], band[0] + 0.05, y);
      return [k, k, k];
    },
  });
  const turnedGeo = mergeGeometries([turned.toNonIndexed(), sphere.toNonIndexed()], false);
  turnedGeo.deleteAttribute('normal');
  turnedGeo.computeVertexNormals();
  const tp = turnedGeo.attributes.position, tcol = new Float32Array(tp.count * 3);
  for (let i = 0; i < tp.count; i++) {
    const k = 0.85 + 0.15 * smooth(neck[0], H, tp.getY(i));
    tcol.set([k, k, k], i * 3);
  }
  turnedGeo.setAttribute('color', new THREE.BufferAttribute(tcol, 3));
  brassGeo.deleteAttribute('uv');
  const brassAll = mergeGeometries([brassGeo, turnedGeo], false);
  brassAll.clearGroups();
  brassAll.computeBoundingBox();
  brassAll.computeBoundingSphere();
  return [mesh(woodGeo, wood, 'wall-corner-casino-wood'), mesh(brassAll, brass, 'wall-corner-casino-brass')];
}

// space: poste de casco (el gris oscuro del mamparo) con un collar de aviso amarillo y negro a la altura de la franja del
// muro y la tapa de luz LED cian arriba
const SPACE_POST = { collar: [0.25, 0.315], cap: 0.035 };
function spaceCorner(theme) {
  const s = spaceWallStyleOf(theme);
  const hull = ownMat(`space-hull|${s.hullDark}`, () => own({ color: s.hullDark, roughness: 0.45, metalness: 0.75, name: 'wall-corner-space-hull' }));
  const warn = ownMat(`space-warn|${s.stripeA}`, () => own({ color: s.stripeA, roughness: 0.6, emissive: s.stripeA, emissiveIntensity: 0.08, name: 'wall-corner-space-warn' }));
  const led = ownMat(`space-led|${s.led}`, () => own({ color: new THREE.Color(s.led).multiplyScalar(0.3), emissive: s.led, emissiveIntensity: s.glow, roughness: 0.25, name: 'wall-corner-space-led' }));
  const [c0, c1] = SPACE_POST.collar;
  const body = finish([prism(0, c0), prism(c1, H - SPACE_POST.cap)]);
  return [mesh(body, hull, 'wall-corner-space-hull'), mesh(finish([prism(c0, c1)]), warn, 'wall-corner-space-warn'), mesh(finish([prism(H - SPACE_POST.cap, H)]), led, 'wall-corner-space-led')];
}

// recreativa: poste de metal azul noche. Zócalo y tapa llenan el cuadrado, el fuste va algo metido y la tapa lleva el canto
// biselado. Sin luz: remata los tubos de los muros que llegan a él. Color de vértice sobre blanco: los tres metales de la
// ficha walls en un solo material
const ARCADE_POST = { metal: 0x3a446f, metalLight: 0x6f7db0, metalDark: 0x232a4c };
function arcadeCorner(theme) {
  const s = arcadeWallStyleOf(theme) ?? ARCADE_POST;
  const [dark, body, light] = [s.metalDark, s.metal, s.metalLight].map((c) => new THREE.Color(c).toArray());
  const inner = 0.93, foot = 0.055, cap = 0.41;
  const mat = ownMat('arcade-post', () => {
    const m = own({ color: 0xffffff, roughness: 0.42, metalness: 0.35, vertexColors: true, name: 'wall-corner-arcade' });
    // la misma luz propia que el metal del muro
    m.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${ARCADE_SELF_GLSL}\ntotalEmissiveRadiance += diffuseColor.rgb * awSelf;`);
    };
    m.customProgramCacheKey = () => 'gcb-arcade-post';
    return m;
  });
  const parts = [chamferBlock(0, foot, 0.01), prism(foot, cap, { scale: inner }), chamferBlock(cap, H, 0.022)];
  const geo = finish(parts, {
    uv: { tu: 1, tv: 1 },
    // la junta de debajo de la tapa va oscura; el fuste, algo más claro hacia arriba
    color: (x, y, z, ny) => (y <= foot + 1e-6 ? dark : y >= cap - 1e-6 && Math.max(Math.abs(x), Math.abs(z)) > W * (inner + 0.01) ? (ny < -0.5 ? dark : light) : ny > 0.5 ? light : body),
  });
  return [mesh(geo, mat, 'wall-corner-arcade')];
}

// genérico: el bloque de hoy de course.js (RoundedBox de canto 3 cm, el muro de hoy también lo lleva)
function genericCorner() {
  const geo = new RoundedBoxGeometry(W * 2, H, W * 2, 2, 0.03).translate(0, H / 2, 0);
  return [mesh(geo, genericMat(), 'wall-corner-generic')];
}

const MAKERS = {
  wood: (t) => woodCorner(t),
  stone: (t, l) => (runeWallStyleOf(t) ? runeCorner(runeWallStyleOf(t), l) : stoneCorner(t)),
  volcanic: (t, l, o) => volcanicCorner(t, l, o.seed),
  neon: (t, l, o) => neonCorner(t, o.colorIndex),
  ice: (t, l, o) => iceCorner(t, l, o.seed),
  stadium: (t) => stadiumCorner(t),
  casino: (t, l) => casinoCorner(t, l),
  space: (t) => spaceCorner(t),
  arcade: (t) => arcadeCorner(t),
};

/**
 * Esquina de muro de la familia del tema, centrada en el extremo (x = z = 0), de y = 0 a y = CORNER_H, dentro del
 * cuadrado 2·WALL_HALF, con planta cuadrada (esquinas vivas). Siempre la esquina normal de la familia. opts: {
 * level ('low'|'medium'|'high' o 0..2), family (fuerza una familia; si no existe, genérico), colorIndex (neón de la
 * esquina; se ignora en cyber2078, de color fijo), seed (roca y hielo) }.
 * Devuelve un Group con userData.corner = { family, none, size, h, level, mats }.
 */
export function makeWallCorner(theme, { level = 'medium', family, colorIndex = 0, seed = 0 } = {}) {
  level = treeLevel(level);
  const want = family !== undefined ? family : cornerFamilyOf(theme);
  const none = NO_CORNER_FAMILIES.includes(want);
  const fam = none || MAKERS[want] ? want : 'generic';
  const o = { colorIndex: colorIndex | 0, seed: seed | 0 };
  const meshes = none ? [] : fam === 'generic' ? genericCorner() : MAKERS[fam](theme, level, o);
  const group = new THREE.Group();
  group.name = 'wall-corner';
  if (meshes.length) group.add(...meshes); // sin esquina (valla de playa u otoño) no hay nada que añadir
  group.userData.corner = {
    family: fam,
    none,
    size: CORNER_SIZE,
    h: none ? 0 : CORNER_H,
    level,
    mats: [...new Set(meshes.map((m) => m.material))],
  };
  return group;
}
