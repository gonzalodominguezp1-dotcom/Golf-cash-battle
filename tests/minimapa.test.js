import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';

// environment.js (courseBounds) crea texturas con canvas al usarse: en node basta un doble mínimo.
const ctx = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ctx()), set: (t, k, v) => ((t[k] = v), true) });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => ctx(), addEventListener() {} }) };

const { hiddenInMap, mapFrame, routeArrows, routeOf, toImagePixels, worldToMap } = await import('../src/game/render/minimap.js');
const { courseBounds } = await import('../src/game/render/environment.js');
const { decksOf } = await import('../src/game/render/courseModelRules.js');
const { COURSES } = await import('../src/game/courses.js');

const con = COURSES.filter((c) => c.minimap);
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg ?? ''} ${a} ≠ ${b}`);

test('hay minimapa solo donde el hoyo lo pide', () => {
  assert.deepEqual(con.map((c) => c.name), ['El Templo de la Selva', 'El Santuario Celestial', 'El Gran Estadio', 'La Estación Orbital', 'Islas en las Nubes', 'La Galaxia Arcoíris', 'El Gran Cañón', 'El Umbral Rúnico', 'Salón Arcade', 'La Mansión Encantada', 'El Barco del Kraken', 'La Fortaleza de los Espectros', 'La Plaza de Las Ventas', 'La Gran Operación', 'La Tumba del Faraón']);
});

test('norte (-z) arriba, este (+x) a la derecha y el centro del encuadre en medio', () => {
  const f = { cx: 2, cz: -3, half: 10 };
  assert.deepEqual(worldToMap(f, 2, -3, 200), [100, 100]);
  assert.deepEqual(worldToMap(f, -8, -13, 200), [0, 0]);
  assert.deepEqual(worldToMap(f, 12, 7, 200), [200, 200]);
});

test('la proyección coincide con la de la cámara cenital de la foto', () => {
  const f = { cx: 2, cz: -3, half: 10 };
  const cam = new THREE.OrthographicCamera(-10, 10, 10, -10, 1, 60);
  cam.position.set(2, 40, -3);
  cam.up.set(0, 0, -1);
  cam.lookAt(2, 0, -3);
  cam.updateMatrixWorld();
  for (const [x, z] of [[2, -3], [9, -11], [-6, 5]]) {
    const v = new THREE.Vector3(x, 1.7, z).project(cam);
    const [px, py] = worldToMap(f, x, z, 100);
    near((v.x * 0.5 + 0.5) * 100, px, 'x');
    near((-v.y * 0.5 + 0.5) * 100, py, 'y');
  }
});

test('en el encuadre caben el contorno, los puentes, la salida, el hoyo y la ruta', () => {
  for (const c of con) {
    const f = mapFrame(c, courseBounds(c));
    for (const [x, z] of [...c.outline, ...routeOf(c), ...decksOf(c).flatMap((d) => [d.a, d.b])]) {
      for (const v of worldToMap(f, x, z, 100)) assert.ok(v > 1 && v < 99, `${c.name}: (${x}, ${z}) se sale`);
    }
  }
});

test('un puente que sale del contorno agranda el encuadre', () => {
  const b = { minX: 0, maxX: 10, minZ: 0, maxZ: 10 };
  const c = { model: { decks: [{ id: 'p', a: [5, 5], b: [19, 5], w: 2 }] } };
  assert.deepEqual(mapFrame({}, b, 0), { cx: 5, cz: 5, half: 5 });
  assert.deepEqual(mapFrame(c, b, 0), { cx: 10, cz: 5, half: 10 });
});

test('la ruta va de la salida al hoyo por los puntos de paso', () => {
  const c = { tee: [0, 0], cup: [4, 4], waypoints: [[0, 4]] };
  assert.deepEqual(routeOf(c), [[0, 0], [0, 4], [4, 4]]);
  assert.deepEqual(routeOf({ ...c, noCup: true, waypoints: undefined }), [[0, 0]]);
});

test('flechas: repartidas por igual y mirando hacia donde avanza la ruta', () => {
  const a = routeArrows([[0, 0], [0, -4], [4, -4]], 2);
  assert.deepEqual(a.map((p) => [p.x, p.z]), [[0, -1], [0, -3], [1, -4], [3, -4]]);
  near(a[0].yaw, 0, 'norte');
  near(a[2].yaw, Math.PI / 2, 'este');
  assert.deepEqual(routeArrows([[1, 1], [1, 1]], 2), []); // tramo nulo: sin NaN
});

test('la foto deja fuera nubes, cielo, copas e islas lejanas, y nada del campo', () => {
  const o = (name, extra) => Object.assign(new THREE.Mesh(), { name }, extra);
  for (const n of ['flora-tree-a-leaf', 'flora-tree-b-wood', 'nocast_vis_rock_lejos', 'nocast_vis_far_trees']) assert.ok(hiddenInMap(o(n)), n);
  for (const gcbLayer of ['cloudsea', 'terrain', 'decor', 'backdrop']) assert.ok(hiddenInMap(o('', { userData: { gcbLayer } })), gcbLayer);
  for (const gcbLayer of ['floor', 'walls', 'sand', 'ramps']) assert.ok(!hiddenInMap(o('', { userData: { gcbLayer } })), gcbLayer);
  assert.ok(hiddenInMap(o('', { material: new THREE.ShaderMaterial({ side: THREE.BackSide }) })));
  assert.ok(hiddenInMap(new THREE.Points()));
  for (const n of ['nocast_floor_field', 'vis_rock_en', 'flora-bush-a-leaf', 'flora-fine', 'nocast_anim_water_pool', '']) assert.ok(!hiddenInMap(o(n)), n);
});

test('píxeles: da la vuelta a las filas y deshace el alfa multiplicado', () => {
  const src = new Uint8Array([10, 20, 30, 255, 0, 0, 0, 0, 100, 50, 25, 128, 1, 2, 3, 255]);
  assert.deepEqual([...toImagePixels(src, 2)], [199, 100, 50, 128, 1, 2, 3, 255, 10, 20, 30, 255, 0, 0, 0, 0]);
});

test('la foto siempre repone escena y renderer, y el juego suelta el minimapa', () => {
  const src = readFileSync(new URL('../src/game/render/minimap.js', import.meta.url), 'utf8');
  const fin = src.slice(src.indexOf('} finally {'), src.indexOf('return final;'));
  for (const s of ['visible = true', 'fog.near', 'shadow.intensity', 'background', 'autoUpdate', 'needsUpdate', 'autoClear', 'setClearColor', 'setRenderTarget']) assert.ok(fin.includes(s), s);
  const game = readFileSync(new URL('../src/game/GolfGame.js', import.meta.url), 'utf8');
  const dispose = game.slice(game.indexOf('  dispose() {'), game.indexOf('  // ---------- escena ----------'));
  assert.match(dispose, /this\.setMinimap\(null\)/);
});
