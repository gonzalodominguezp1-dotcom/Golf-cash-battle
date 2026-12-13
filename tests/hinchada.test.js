import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CROWD_COUNT, HINCHADA_GLSL, OUTFITS, createHinchada, crowdCountFor, lookOf, parseCrowd, trianglesPerPerson } from '../src/game/render/assets/hinchada.js';
import { CROWD_HOP, crowdCheer, crowdHop } from '../src/game/render/courseModelRules.js';

const json = JSON.parse(readFileSync(new URL('../public/models/estadio-crowd.json', import.meta.url), 'utf8'));

test('parseCrowd: lee el JSON del estadio y descarta lo mal formado', () => {
  const c = parseCrowd(json);
  assert.equal(c.count, json.d.length / json.stride);
  assert.ok(c.count >= 1000);
  assert.equal(parseCrowd({ v: 2, stride: 9, d: [] }), null);
  assert.equal(parseCrowd(null), null);
  const bad = parseCrowd({ v: 1, stride: 9, d: [0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 3, 0, 5, 9, 0, 0, 0, 1, 2] });
  assert.equal(bad.count, 1); // la segunda tiene sexo/ropa/piel fuera de rango y la tercera está cortada
});

test('hinchada: hombres y mujeres, 4 ropas intercaladas por igual', () => {
  const { people } = parseCrowd(json);
  const sex = [0, 0], variant = [0, 0, 0, 0];
  for (const p of people) { sex[p.sex]++; variant[p.variant]++; }
  assert.ok(sex[0] > 0 && sex[1] > 0);
  assert.ok(Math.abs(sex[0] - sex[1]) <= 8);
  assert.ok(Math.max(...variant) - Math.min(...variant) <= 8);
  // un prefijo (calidad baja) también va repartido
  const pre = people.slice(0, 240);
  for (let v = 0; v < 4; v++) assert.equal(pre.filter((p) => p.variant === v).length, 60);
  assert.equal(OUTFITS.length, 4);
});

test('lookOf: determinista y con la ropa de su variante', () => {
  const p = { sex: 0, variant: 1, skin: 2, seed: 40 };
  assert.deepEqual(lookOf(p).shirt.toArray(), lookOf(p).shirt.toArray());
  assert.equal(lookOf({ ...p, variant: 2 }).long, 1);
  assert.equal(lookOf({ ...p, variant: 3 }).stripe, 1);
  assert.notDeepEqual(lookOf({ ...p, variant: 0 }).shirt.toArray(), lookOf(p).shirt.toArray());
});

test('createHinchada: dos llamadas de dibujo, nº de instancias por calidad y sin sombras', () => {
  const { people } = parseCrowd(json);
  assert.equal(crowdCountFor(people.length, 'low'), CROWD_COUNT.low);
  assert.equal(crowdCountFor(10, 'high'), 10);
  const h = createHinchada(people, { level: 'medium' });
  assert.equal(h.draws, 2);
  assert.equal(h.count, CROWD_COUNT.medium);
  const total = h.group.children.reduce((n, m) => n + m.count, 0);
  assert.equal(total, CROWD_COUNT.medium);
  assert.ok(h.group.children.every((m) => m.castShadow === false && m.isInstancedMesh));
  h.update(3.2);
  h.dispose();
});

test('hinchada: forma de persona (triángulos razonables, mujer y hombre distintos)', () => {
  const t = trianglesPerPerson();
  assert.ok(t.man >= 120 && t.man <= 230, `hombre ${t.man}`);
  assert.ok(t.woman >= 120 && t.woman <= 230, `mujer ${t.woman}`);
  assert.notEqual(t.man, t.woman);
});

test('crowdHop sigue siendo amp * crowdCheer y el shader repite sus constantes', () => {
  for (const t of [0, 0.7, 2.9]) assert.equal(crowdHop(t, 1.1), CROWD_HOP.amp * crowdCheer(t, 1.1));
  assert.ok(HINCHADA_GLSL.cheer.includes(CROWD_HOP.rate.toFixed(4)));
  assert.ok(HINCHADA_GLSL.cheer.includes(CROWD_HOP.wave.toFixed(4)));
  assert.equal(HINCHADA_GLSL.amp, CROWD_HOP.amp.toFixed(4));
});
