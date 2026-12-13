// Muro de roca volcánica (caldera y volcán). Solo visual; la mitad de ancho es WALL_HALF.
// Perfil de picos y trozos más altos y más bajos (la silueta de la roca), extruido en el grosor
// del muro. Una sola malla, color de vértice (más oscuro en la base y en los valles) y grietas
// incandescentes con un mapa de emisivo que no requiere luces nuevas.
import * as THREE from 'three';
import { WALL_HALF } from '../../physics.js';
import { WALL_BODY_H_NEW } from './wallsCommon.js';

const TEX = 128;
const COLS = 16; // columnas del perfil superior en un tramo de 6 m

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

/** Alturas del perfil superior en fracciones de WALL_BODY_H_NEW (picos y valles, sin rng de hoyo). */
export function volcanicProfile(seed = 0x7e1, cols = COLS) {
  const rnd = rng32(seed);
  const hs = [];
  for (let j = 0; j <= cols; j++) {
    const peak = rnd() < 0.3;
    hs.push(peak ? 1 + rnd() * 0.3 : 0.5 + rnd() * 0.4);
  }
  return hs;
}

/** Textura de roca (gris) y mapa de grietas (emisivo), ambos en escala de grises. */
export function volcanicTextureData(seed = 0x0c1d) {
  const rnd = rng32(seed);
  const rock = new Uint8Array(TEX * TEX * 4);
  const glow = new Uint8Array(TEX * TEX * 4);
  // ruido de valor en rejilla 8x8 con interpolación
  const g = 8;
  const grid = Array.from({ length: g * g }, () => rnd());
  const at = (x, y) => grid[(y % g) * g + (x % g)];
  for (let y = 0; y < TEX; y++) {
    for (let x = 0; x < TEX; x++) {
      const gx = (x / TEX) * g, gy = (y / TEX) * g;
      const x0 = Math.floor(gx), y0 = Math.floor(gy);
      const fx = gx - x0, fy = gy - y0;
      const top = at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx;
      const bot = at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx;
      const n = top * (1 - fy) + bot * fy;
      const v = 0.55 + 0.35 * n + (rnd() - 0.5) * 0.08;
      const i = (y * TEX + x) * 4;
      const c = Math.max(0, Math.min(255, Math.round(v * 255)));
      rock[i] = rock[i + 1] = rock[i + 2] = c;
      rock[i + 3] = 255;
      glow[i] = glow[i + 1] = glow[i + 2] = 0;
      glow[i + 3] = 255;
    }
  }
  // grietas: paseos aleatorios que marcan el mapa de emisivo
  for (let w = 0; w < 9; w++) {
    let x = rnd() * TEX, y = rnd() * TEX;
    let dir = rnd() * Math.PI * 2;
    for (let s = 0; s < 70; s++) {
      dir += (rnd() - 0.5) * 0.9;
      x = (x + Math.cos(dir) * 1.6 + TEX) % TEX;
      y = (y + Math.sin(dir) * 1.6 + TEX) % TEX;
      const i = (Math.floor(y) * TEX + Math.floor(x)) * 4;
      glow[i] = glow[i + 1] = glow[i + 2] = 255;
    }
  }
  return { rock, glow };
}

function tex(data, srgb) {
  const t = new THREE.DataTexture(data, TEX, TEX, THREE.RGBAFormat);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

let maps = null;
function getMaps() {
  if (!maps) {
    const d = volcanicTextureData();
    maps = { rock: tex(d.rock, true), glow: tex(d.glow, true) };
  }
  return maps;
}

const matCache = new Map();
function volcanicMat(theme) {
  const cool = new THREE.Color(theme?.skyHorizon ?? 0x000000);
  const rim = theme?.rim ? new THREE.Color(theme.rim[0]) : new THREE.Color(0xff5a14);
  const key = `${cool.getHexString()}|${rim.getHexString()}`;
  if (!matCache.has(key)) {
    const m = getMaps();
    matCache.set(key, new THREE.MeshStandardMaterial({
      map: m.rock,
      color: new THREE.Color(0x5a4a44).lerp(cool, 0.1),
      vertexColors: true,
      roughness: 0.95,
      emissiveMap: m.glow,
      emissive: rim,
      emissiveIntensity: 0.9,
      transparent: true,
    }));
  }
  return matCache.get(key);
}

/** Geometría: perfil de picos extruido en el grosor del muro. Centrada en X, de y=0 a la cima. */
export function volcanicGeometry(len, seed = 0x7e1) {
  const H = WALL_BODY_H_NEW;
  const hs = volcanicProfile(seed);
  const cols = hs.length - 1;
  const shape = new THREE.Shape();
  shape.moveTo(-len / 2, 0);
  hs.forEach((h, j) => shape.lineTo(-len / 2 + (j * len) / cols, h * H));
  shape.lineTo(len / 2, 0);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: WALL_HALF * 2, bevelEnabled: false, steps: 1 });
  geo.translate(0, 0, -WALL_HALF);
  // color de vértice: oscuro en la base y en los valles, un poco más claro en las puntas
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const ao = 0.45 + 0.55 * THREE.MathUtils.smoothstep(y, 0, H * 0.8) * (0.8 + 0.2 * Math.min(1, y / H));
    colors.set([ao, ao, ao], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

/** Muro volcánico. Devuelve un Group con `userData.wall = { len, mats: [roca] }`. */
export function makeVolcanicWall(len, theme) {
  const mat = volcanicMat(theme);
  const mesh = new THREE.Mesh(volcanicGeometry(len), mat);
  const group = new THREE.Group();
  group.add(mesh);
  group.userData.wall = { len, mats: [mat], baseEmissive: 0.9 };
  return group;
}
