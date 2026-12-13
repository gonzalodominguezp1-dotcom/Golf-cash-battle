// Valla de madera en X (camino de madera a la playa) para playa y otoño. Solo visual.
// Postes cada metro, dos rieles y, en cada hueco, dos tablones cruzados en X. Un panel fino
// detrás (sin hueco visible) para que la bola no parezca atravesar la valla.
// Todo el marco va en UNA malla (mergeGeometries) y el panel en otra: 2 llamadas por segmento.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { WALL_HALF } from '../../physics.js';
import { WALL_BODY_H_NEW } from './wallsCommon.js';

const POST_W = 0.12;
const BOARD_W = 0.07; // grosor de los tablones (alto del tablón visto de frente)
const BOARD_D = 0.05; // profundidad de los tablones
const RAIL_Y = [0.1, WALL_BODY_H_NEW - 0.1];
const SPACING = 1.0; // metros entre postes (aprox.)

/** Paleta de madera: `beach` (clara, desgastada) o `autumn` (más oscura, a petición). */
export function fencePalette(variant = 'beach', theme) {
  const cool = new THREE.Color(theme?.skyHorizon ?? 0x000000);
  const base = variant === 'autumn' ? new THREE.Color(0x4a2e18) : new THREE.Color(0xc8a06a);
  const panel = variant === 'autumn' ? new THREE.Color(0x2a180c) : new THREE.Color(0x8a6a44);
  return { board: base.lerp(cool, 0.08), panel: panel.lerp(cool, 0.08) };
}

const matCache = new Map();
function fenceMats(variant, theme) {
  const pal = fencePalette(variant, theme);
  const key = `${variant}|${pal.board.getHexString()}|${pal.panel.getHexString()}`;
  if (!matCache.has(key)) {
    matCache.set(key, {
      frame: new THREE.MeshStandardMaterial({ color: pal.board, roughness: 0.85, transparent: true }),
      panel: new THREE.MeshStandardMaterial({ color: pal.panel, roughness: 0.95, transparent: true }),
    });
  }
  return matCache.get(key);
}

/** Geometría de la valla con la misma longitud y altura de cuerpo que el resto de muros. */
export function fenceFrameGeometry(len) {
  const H = WALL_BODY_H_NEW;
  const n = Math.max(2, Math.round(len / SPACING));
  const parts = [];
  const xs = Array.from({ length: n + 1 }, (_, i) => -len / 2 + (i * len) / n);
  for (const x of xs) {
    const p = new THREE.BoxGeometry(POST_W, H + 0.02, POST_W);
    p.translate(x, (H + 0.02) / 2, 0);
    parts.push(p);
  }
  for (const y of RAIL_Y) {
    const r = new THREE.BoxGeometry(len, BOARD_W, BOARD_D);
    r.translate(0, y, 0);
    parts.push(r);
  }
  for (let i = 0; i < n; i++) {
    const x0 = xs[i], x1 = xs[i + 1];
    const dx = x1 - x0, dy = RAIL_Y[1] - RAIL_Y[0];
    const L = Math.hypot(dx, dy);
    for (const [ya, yb] of [[RAIL_Y[0], RAIL_Y[1]], [RAIL_Y[1], RAIL_Y[0]]]) {
      const b = new THREE.BoxGeometry(L, BOARD_W, BOARD_D);
      const a = Math.atan2(yb - ya, dx);
      b.rotateZ(a);
      b.translate((x0 + x1) / 2, (ya + yb) / 2, 0);
      parts.push(b);
    }
  }
  const merged = mergeGeometries(parts.map((g) => g.toNonIndexed()), false);
  for (const g of parts) g.dispose();
  return merged;
}

/**
 * Segmento de valla. `variant`: 'beach' o 'autumn'. Devuelve un Group con
 * `userData.wall = { len, mats: [marco, panel] }`.
 */
export function makeFenceWall(len, theme, { variant = 'beach' } = {}) {
  const { frame: frameMat, panel: panelMat } = fenceMats(variant, theme);
  const frame = new THREE.Mesh(fenceFrameGeometry(len), frameMat);
  const panelGeo = new THREE.BoxGeometry(len, WALL_BODY_H_NEW - 0.04, 0.02);
  panelGeo.translate(0, WALL_BODY_H_NEW / 2, -0.03); // detrás de los tablones, sin salirse de la franja del muro
  const panel = new THREE.Mesh(panelGeo, panelMat);
  const group = new THREE.Group();
  group.add(frame, panel);
  group.userData.wall = { len, mats: [frameMat, panelMat], baseEmissive: 0 };
  return group;
}
