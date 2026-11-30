// Paso M1 — muros de madera por tipo de mapa (src/game/render/assets/walls.js).
// Solo visual: la mitad de ancho sale de WALL_HALF (física). Sin losa superior ni esquinas redondeadas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { WALL_HALF } from '../src/game/physics.js';
import { WALL_BODY_H, WALL_TRIS_PER_SEGMENT, makePlankWall, plankTextureData, woodPalette } from '../src/game/render/assets/walls.js';
import { THEMES } from '../src/game/themes.js';

// Tope: el muro de hoy (redondeado + remate) son 600 triángulos por segmento; el nuevo no debe pasar de ahí.
const WALL_TRIS_MAX = 600;

const trisOf = (o) => {
  let n = 0;
  o.traverse((m) => {
    if (m.isMesh) n += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3;
  });
  return n;
};
const meshesOf = (o) => { let n = 0; o.traverse((m) => m.isMesh && n++); return n; };

test('presupuesto: una caja de caras planas por segmento (12 triángulos), por debajo del tope', () => {
  assert.equal(WALL_TRIS_PER_SEGMENT, 12);
  for (const len of [2, 6, 14]) assert.equal(trisOf(makePlankWall(len, THEMES.sunset)), 12);
  assert.ok(WALL_TRIS_PER_SEGMENT <= WALL_TRIS_MAX);
});

test('una sola malla por segmento, sin losa superior', () => {
  const g = makePlankWall(6, THEMES.meadow);
  assert.equal(meshesOf(g), 1);
  assert.equal(g.userData.wall.mats.length, 1);
});

test('colisiones: el cuerpo tiene el ancho de WALL_HALF y va de 0 a WALL_BODY_H', () => {
  const b = new THREE.Box3().setFromObject(makePlankWall(6, THEMES.meadow));
  assert.ok(Math.abs(b.max.z - WALL_HALF) < 1e-6 && Math.abs(b.min.z + WALL_HALF) < 1e-6);
  assert.ok(Math.abs(b.min.y) < 1e-6 && Math.abs(b.max.y - WALL_BODY_H) < 1e-6);
  assert.ok(Math.abs(b.max.x - 3) < 1e-6 && Math.abs(b.min.x + 3) < 1e-6);
});

test('esquinas vivas: la caja tiene 8 vértices únicos (sin redondeo)', () => {
  const g = makePlankWall(6, THEMES.meadow);
  const pos = g.children[0].geometry.attributes.position;
  const uniq = new Set();
  for (let i = 0; i < pos.count; i++) uniq.add(`${pos.getX(i).toFixed(4)},${pos.getY(i).toFixed(4)},${pos.getZ(i).toFixed(4)}`);
  assert.equal(uniq.size, 8);
});

test('textura de tablones determinista (misma semilla, mismos píxeles)', () => {
  const a = plankTextureData();
  const b = plankTextureData();
  assert.ok(a.every((v, i) => v === b[i]));
  assert.notDeepEqual(a, plankTextureData(7));
});

test('transparencia para tapar la bola: material transparente', () => {
  const { mats } = makePlankWall(6, THEMES.night).userData.wall;
  assert.equal(mats[0].transparent, true);
});

test('materiales compartidos: mismo tema, mismo material', () => {
  const a = makePlankWall(4, THEMES.sunset).userData.wall.mats[0];
  const b = makePlankWall(9, THEMES.sunset).userData.wall.mats[0];
  assert.equal(a, b);
});

test('la paleta depende del tema (el cielo tiñe la madera)', () => {
  assert.notEqual(woodPalette(THEMES.meadow).base.getHexString(), woodPalette(THEMES.night).base.getHexString());
});
