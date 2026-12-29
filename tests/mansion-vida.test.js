// La vida de La Mansión Encantada (assets/vidaMansion.js): solo dibujo, y nada estorba a la bola ni a la cámara.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { COURSES } from '../src/game/courses.js';
import { insidePoly } from '../src/game/physics.js';
import { groundHeight } from '../src/game/render/terrain.js';
import { crowFlight, darVidaMansion, handRise, parseVida } from '../src/game/render/assets/vidaMansion.js';

const course = COURSES.find((c) => c.theme === 'mansion');
const buf = readFileSync(new URL('../public/models/mansion-blender.glb', import.meta.url));
const json = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString('utf8'));
const raw = json.nodes.find((n) => n.extras?.vida).extras.vida;
const make = (opts) => {
  const root = new THREE.Group();
  root.userData.vida = raw;
  return darVidaMansion(root, new THREE.Scene(), opts);
};
/** Posiciones de todas las piezas instanciadas. */
const spots = (v) => {
  const out = [], m = new THREE.Matrix4(), p = new THREE.Vector3();
  v.group.traverse((o) => { if (o.isInstancedMesh) for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); out.push(p.setFromMatrixPosition(m).toArray()); } });
  return out;
};

test('el hoyo está en llano: ningún montículo lo toca', () => {
  for (const m of course.mounds) assert.ok(Math.hypot(m.x - course.cup[0], m.z - course.cup[1]) > m.base);
});

test('el modelo trae los sitios y otro modelo no tiene vida', () => {
  assert.ok(parseVida(raw).cuervos.length >= 6);
  assert.equal(parseVida('{"cuervos":1}'), null);
  assert.equal(darVidaMansion(new THREE.Group(), new THREE.Scene()), null);
});

test('nada se mueve sobre la pista a la altura de la bola o de la cámara (2 m)', () => {
  const v = make({ level: 'high' });
  const perches = parseVida(raw).cuervos;
  for (let t = 0; t < 90; t += 0.7) {
    v.update(t, { x: 0, z: 5 });
    for (const [x, y, z] of spots(v)) {
      assert.ok([x, y, z].every(Number.isFinite));
      if (!insidePoly(course.outline, x, z) || y - groundHeight(course, x, z) > 2) continue;
      // salvo un cuervo al posarse o despegar de su percha
      assert.ok(perches.some((c) => Math.hypot(c[0] - x, c[2] - z) < 2.5), `t ${t}: (${x.toFixed(1)}, ${y.toFixed(1)}, ${z.toFixed(1)})`);
    }
  }
  v.dispose();
});

test('con movimiento reducido no se mueve nada; sin él, sí', () => {
  const still = make({ still: true }), a = spots(still);
  still.update(12, null);
  assert.deepEqual(spots(still), a);
  const live = make({ level: 'low' }), b = spots(live);
  live.update(12, null);
  assert.notDeepEqual(spots(live), b);
});

test('los cuervos vuelven a su percha y las manos se esconden', () => {
  for (let i = 0; i < 7; i++) {
    const on = Array.from({ length: 400 }, (_, k) => crowFlight(i, k * 0.1));
    assert.ok(on.some(Boolean) && on.some((f) => !f));
    assert.ok(handRise(i, 5) >= 0 && handRise(i, 5) <= 1);
  }
});
