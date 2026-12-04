// Muros de pista, familia madera (Paso M1). Solo visual: la física (WALL_HALF y los segmentos)
// no cambia. Sin losa superior y con esquinas vivas (BoxGeometry).
//
// Técnica: caja de caras planas, DataTexture de tablones pintada en JS (sin canvas: igual en node
// y en el navegador), color de vértice para la sombra de la base y materiales compartidos por
// paleta. El material es transparente para que el muro que tapa la bola se pueda volver translúcido.
import * as THREE from 'three';
import { WALL_HALF } from '../../physics.js';
import { WALL_BODY_H_NEW } from './wallsCommon.js';

/** Altura del cuerpo del muro nuevo (+15 % respecto a los 0,32 m de hoy). */
export const WALL_BODY_H = WALL_BODY_H_NEW;

const TEX = 128; // píxeles de la tesela de tablones
const PLANKS = 4; // tablones por tesela (una tesela = 1 m de muro)

/** Triángulos de un segmento nuevo: una caja de caras planas (12). Hoy son 600 (muro redondeado + remate). */
export const WALL_TRIS_PER_SEGMENT = (() => {
  const box = new THREE.BoxGeometry(1, WALL_BODY_H, WALL_HALF * 2);
  const n = box.index.count / 3;
  box.dispose();
  return n;
})();

// Mulberry32 con semilla fija: la textura es la misma en cada carga.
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

let plankTexture = null;

/** Tablones en escala de grises (el color lo pone el material): juntas oscuras, veta y clavos. */
export function plankTextureData(seed = 0x5a17) {
  const rnd = rng32(seed);
  const pw = TEX / PLANKS;
  const shade = Array.from({ length: PLANKS }, () => 0.86 + rnd() * 0.22);
  const phase = Array.from({ length: PLANKS }, () => rnd() * 10);
  const data = new Uint8Array(TEX * TEX * 4);
  for (let y = 0; y < TEX; y++) {
    for (let x = 0; x < TEX; x++) {
      const p = Math.floor(x / pw);
      const local = x - p * pw;
      let v = shade[p] * (0.93 + 0.07 * Math.sin(y * 0.21 + phase[p] + Math.sin(y * 0.05 + p) * 2.5));
      if (local < 2) v *= 0.42; // junta entre tablones
      const nailX = pw / 2;
      const nailY = y % (TEX / 2);
      if (Math.hypot(local - nailX, nailY - TEX * 0.1) < 2.2 && nailY > 0) v = 0.22; // clavo
      const i = (y * TEX + x) * 4;
      const c = Math.max(0, Math.min(255, Math.round(v * 255)));
      data[i] = data[i + 1] = data[i + 2] = c;
      data[i + 3] = 255;
    }
  }
  return data;
}

function getPlankTexture() {
  if (plankTexture) return plankTexture;
  const tex = new THREE.DataTexture(plankTextureData(), TEX, TEX, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  plankTexture = tex;
  return tex;
}

/** Paleta de la madera a partir del tema: un poco más fría donde el cielo lo es. */
export function woodPalette(theme) {
  const cool = new THREE.Color(theme?.skyHorizon ?? 0x000000);
  return { base: new THREE.Color(0x8d5a2e).lerp(cool, 0.12) };
}

const matCache = new Map();

function woodMat(theme) {
  const pal = woodPalette(theme);
  const key = pal.base.getHexString();
  if (!matCache.has(key)) {
    matCache.set(key, new THREE.MeshStandardMaterial({
      map: getPlankTexture(),
      color: pal.base,
      vertexColors: true,
      roughness: 0.8,
      transparent: true,
    }));
  }
  return matCache.get(key);
}

/**
 * Segmento de muro de madera: caja de WALL_BODY_H_NEW de alto y 2·WALL_HALF de grosor, sin
 * losa superior. Devuelve un Group con `userData.wall = { len, mats: [madera] }`.
 */
export function makePlankWall(len, theme, _opts = {}) {
  const mat = woodMat(theme);
  const H = WALL_BODY_H;
  const geo = new THREE.BoxGeometry(len, H, WALL_HALF * 2);
  geo.translate(0, H / 2, 0);
  // una tesela de tablones por metro: las uv se estiran a lo largo del muro
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * len);
  // sombra de contacto: más oscuro en la base
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const t = THREE.MathUtils.smoothstep(pos.getY(i), 0, 0.08);
    const ao = 0.5 + 0.5 * t;
    colors.set([ao, ao, ao], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const group = new THREE.Group();
  group.add(new THREE.Mesh(geo, mat));
  group.userData.wall = { len, mats: [mat], baseEmissive: 0 };
  return group;
}
