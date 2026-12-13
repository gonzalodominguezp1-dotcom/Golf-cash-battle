import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

// course.js crea texturas con canvas: en node no hay, y un doble mínimo basta (como walls-course).
const ctx = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ctx()), set: (t, k, v) => ((t[k] = v), true) });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => ctx(), addEventListener() {} }) };

const { buildCourse, wallFamilyOf } = await import('../src/game/render/course.js');
const { COURSES } = await import('../src/game/courses.js');
const { THEMES } = await import('../src/game/themes.js');

const templo = COURSES.find((c) => c.name === 'El Templo de la Selva');

test('El Templo de la Selva: sigue en tema jungle y sus muros son de valla de playa', () => {
  assert.ok(templo, 'el mapa existe');
  assert.equal(templo.theme, 'jungle');
  assert.equal(templo.wallTheme, 'beach');
  assert.equal(wallFamilyOf(THEMES[templo.wallTheme]), 'fence-beach');
});

test('El Templo de la Selva: se construye y sus muros salen de la familia de valla', () => {
  const scene = new THREE.Scene();
  buildCourse(scene, templo, THEMES[templo.theme]);
  // las vallas de playa llevan material con color y rugosidad 0,85 (como en walls-course)
  let fence = 0, stone = 0;
  scene.traverse((o) => {
    if (!o.isMesh) return;
    if (o.material?.name === 'stone-wall') stone++;
    if (o.material && !Array.isArray(o.material) && o.material.color && o.material.roughness === 0.85 && !o.material.name) fence++;
  });
  assert.ok(fence > 0, 'hay vallas');
  assert.equal(stone, 0, 'no quedan muros de piedra');
});

test('otro mapa jungle sin wallTheme sigue con piedra', () => {
  const other = COURSES.find((c) => c.theme === 'jungle' && c !== templo);
  if (!other) return;
  assert.equal(other.wallTheme, undefined);
  assert.equal(wallFamilyOf(THEMES.jungle), 'stone');
});
