// Familias de muros nuevas (piedra, valla en X, roca volcánica). Solo visual.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { WALL_HALF } from '../src/game/physics.js';
import { WALL_BODY_H_NEW } from '../src/game/render/assets/wallsCommon.js';
import { makeStoneWall, stoneLayout, stoneTextureData } from '../src/game/render/assets/stoneWall.js';
import { makeFenceWall, fencePalette } from '../src/game/render/assets/fenceWall.js';
import { makeVolcanicWall, volcanicProfile, volcanicTextureData } from '../src/game/render/assets/volcanicWall.js';
import { makeIceWall } from '../src/game/render/assets/iceWalls.js';
import { THEMES } from '../src/game/themes.js';

const trisOf = (o) => {
  let n = 0;
  o.traverse((m) => { if (m.isMesh) n += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3; });
  return n;
};
const meshesOf = (o) => { let n = 0; o.traverse((m) => m.isMesh && n++); return n; };

test('piedra: como mucho 300 triángulos y 1 malla por segmento de 6 m', () => {
  const g = makeStoneWall(6, THEMES.meadowDay);
  assert.ok(trisOf(g) <= 300, 'piedra con ' + trisOf(g));
  assert.equal(meshesOf(g), 1);
});

test('piedra: cuerpo de la altura nueva y ancho WALL_HALF', () => {
  const b = new THREE.Box3().setFromObject(makeStoneWall(6, THEMES.meadowDay).children[0]);
  // la coronación de la piedra es irregular: sube hasta 2,5 cm sobre la altura nueva
  assert.ok(b.max.y >= WALL_BODY_H_NEW - 1e-6 && b.max.y <= WALL_BODY_H_NEW + 0.03);
  // las caras de piedra quedan dentro de WALL_HALF (sillares hundidos hasta 1,8 cm)
  assert.ok(b.max.z <= WALL_HALF + 1e-6 && b.max.z > WALL_HALF - 0.03);
  assert.ok(b.min.z >= -WALL_HALF - 1e-6 && b.min.z < -WALL_HALF + 0.03);
});

test('piedra: textura de sillares determinista', () => {
  const a = stoneTextureData(), b = stoneTextureData();
  assert.ok(a.every((v, i) => v === b[i]));
});

test('valla: dos llamadas y como mucho 300 triángulos en 6 m', () => {
  const g = makeFenceWall(6, THEMES.beach);
  assert.equal(meshesOf(g), 2);
  assert.ok(trisOf(g) <= 300, `valla con ${trisOf(g)} triángulos`);
});

test('valla: la de otoño usa una paleta más oscura que la de playa', () => {
  const lum = (c) => c.r + c.g + c.b;
  assert.ok(lum(fencePalette('autumn').board) < lum(fencePalette('beach').board));
});

test('volcán: perfil irregular (picos y valles distintos) y una malla', () => {
  const hs = volcanicProfile();
  assert.ok(Math.max(...hs) - Math.min(...hs) > 0.4);
  const g = makeVolcanicWall(6, THEMES.caldera);
  assert.equal(meshesOf(g), 1);
  assert.ok(trisOf(g) <= 200);
});

test('volcán: grietas emisivas y textura determinista', () => {
  const a = volcanicTextureData(), b = volcanicTextureData();
  assert.ok(a.glow.every((v, i) => v === b.glow[i]));
  const cracks = a.glow.filter((v, i) => i % 4 === 0 && v === 255).length;
  assert.ok(cracks > 20);
});

test('todas las familias: el cuerpo no sale de la franja WALL_HALF de la física', () => {
  for (const g of [makeStoneWall(6, THEMES.meadowDay), makeVolcanicWall(6, THEMES.caldera)]) {
    const b = new THREE.Box3().setFromObject(g.children[0]);
    assert.ok(b.max.z <= WALL_HALF + 1e-6 && b.min.z >= -WALL_HALF - 1e-6);
  }
});

// Metros por texel de la cara delantera (bajo la coronación, que es irregular): x e y por separado.
function frontTexelMm(mesh) {
  const geo = mesh.geometry, pos = geo.attributes.position, uv = geo.attributes.uv, nor = geo.attributes.normal;
  const { width, height } = mesh.material.map.image;
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity, x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    if (nor.getZ(i) < 0.5 || pos.getY(i) > WALL_BODY_H_NEW - 0.04) continue;
    u0 = Math.min(u0, uv.getX(i)), u1 = Math.max(u1, uv.getX(i));
    v0 = Math.min(v0, uv.getY(i)), v1 = Math.max(v1, uv.getY(i));
    x0 = Math.min(x0, pos.getX(i)), x1 = Math.max(x1, pos.getX(i));
    y0 = Math.min(y0, pos.getY(i)), y1 = Math.max(y1, pos.getY(i));
  }
  return { x: (1000 * (x1 - x0)) / ((u1 - u0) * width), y: (1000 * (y1 - y0)) / ((v1 - v0) * height) };
}

test('piedra: la textura no se estira (texel cuadrado en x e y, como el hielo)', () => {
  const stone = frontTexelMm(makeStoneWall(6, THEMES.meadowDay).children[0]);
  const ice = frontTexelMm(makeIceWall(6, THEMES.glacier, { level: 'medium' }).children[0]);
  // el hielo queda bien: texel cuadrado (misma escala en x y en y)
  assert.ok(Math.abs(ice.x / ice.y - 1) < 0.02, `hielo ${ice.x} x ${ice.y} mm`);
  // la piedra igual: antes 7,8 mm en x por 3,1 mm en y (estirada 2,5 veces en horizontal)
  assert.ok(Math.abs(stone.x / stone.y - 1) < 0.02, `piedra ${stone.x.toFixed(2)} x ${stone.y.toFixed(2)} mm por texel`);
  // y nítida: un texel no pasa de 8 mm en ningún eje
  assert.ok(stone.x <= 8 && stone.y <= 8, `piedra ${stone.x.toFixed(2)} x ${stone.y.toFixed(2)} mm por texel`);
});

test('piedra: las hiladas de la textura caen en las hiladas de la geometría', () => {
  const mesh = makeStoneWall(6, THEMES.meadowDay).children[0];
  const { pos, uv, nor } = { pos: mesh.geometry.attributes.position, uv: mesh.geometry.attributes.uv, nor: mesh.geometry.attributes.normal };
  // en la cara delantera, la base es el borde inferior de la hilada 1 (v = 0) y media altura la junta (v = 0,5)
  for (let i = 0; i < pos.count; i++) {
    if (nor.getZ(i) < 0.5) continue;
    if (Math.abs(pos.getY(i)) < 1e-6) assert.ok(Math.abs(uv.getY(i)) < 1e-6);
    if (Math.abs(pos.getY(i) - WALL_BODY_H_NEW / 2) < 1e-6) assert.ok(Math.abs(uv.getY(i) - 0.5) < 1e-6);
  }
});

test('piedra: color de arenisca cálido (rojo > verde > azul), sin tono verdoso', () => {
  const mesh = makeStoneWall(6, THEMES.meadowDay).children[0];
  const data = mesh.material.map.image.data;
  const avg = [0, 0, 0];
  for (let i = 0; i < data.length; i += 4) for (let c = 0; c < 3; c++) avg[c] += data[i + c];
  const n = data.length / 4;
  const col = mesh.material.color.clone().convertLinearToSRGB();
  const [r, g, b] = avg.map((v, c) => (v / n / 255) * [col.r, col.g, col.b][c]);
  assert.ok(r - g >= 0.04 && g - b >= 0.04, `albedo ${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)}`);
  assert.ok((r + g + b) / 3 >= 0.5, 'demasiado oscura: ' + ((r + g + b) / 3).toFixed(3));
});

test('piedra: relieve con mapa de normales de la misma tesela que el color', () => {
  const mesh = makeStoneWall(6, THEMES.meadowDay).children[0];
  const { map, normalMap } = mesh.material;
  assert.ok(normalMap, 'sin normalMap');
  assert.equal(normalMap.image.width, map.image.width);
  assert.equal(normalMap.image.height, map.image.height);
  assert.equal(normalMap.colorSpace, THREE.NoColorSpace);
  // hay juntas: parte de los texels inclinan la normal (no es un mapa plano)
  const d = normalMap.image.data;
  let tilted = 0;
  for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - 128) > 30 || Math.abs(d[i + 1] - 128) > 30) tilted++;
  assert.ok(tilted / (d.length / 4) > 0.03 && tilted / (d.length / 4) < 0.5, 'texels inclinados ' + tilted);
});

test('piedra: juntas a matajunta (ninguna junta vertical alineada con la de la hilada vecina)', () => {
  const { width, height } = makeStoneWall(6, THEMES.meadowDay).children[0].material.map.image;
  const px = WALL_BODY_H_NEW / height; // metros por texel
  const [a, b] = stoneLayout();
  let gap = Infinity;
  for (const p of a.joints) for (const q of b.joints) gap = Math.min(gap, Math.abs(p - q), width - Math.abs(p - q));
  assert.ok(gap * px >= 0.1 - 1e-9, `juntas a ${(gap * px * 100).toFixed(1)} cm`);
  // sillares irregulares: de 20 a 70 cm
  for (const { joints } of [a, b]) {
    const w = joints.map((j, k) => ((joints[(k + 1) % joints.length] - j + width) % width) * px);
    assert.ok(Math.min(...w) >= 0.2 && Math.max(...w) <= 0.7, 'anchos ' + w.map((v) => v.toFixed(2)).join(' '));
    assert.ok(Math.max(...w) - Math.min(...w) > 0.1, 'todos los sillares iguales');
  }
});

test('piedra: un solo material transparente, compartido entre tramos del mismo tema', () => {
  const a = makeStoneWall(6, THEMES.meadowDay).children[0].material;
  const b = makeStoneWall(4, THEMES.meadowDay).children[0].material;
  assert.equal(a, b);
  assert.equal(a.transparent, true);
});
