// La miniatura de El Umbral Rúnico enseña solo el campo, como los demás mapas: el bosque, el fondo, el arroyo y la
// cascada de fuera y la piedra lejana se ocultan (previewSceneryOf). Este test lee el .glb real y comprueba que la
// lista no se come nada del campo.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COURSE_SLOTS } from '../src/game/courses.js';
import { isSceneryNode, previewSceneryOf } from '../src/game/render/courseModelRules.js';

const GLB = new URL('../public/models/runas-blender.glb', import.meta.url);
const course = COURSE_SLOTS.find((c) => c?.name === 'El Umbral Rúnico');

/** Nodos del glb con el mismo encadenado de padres que three.js (name y parent), desde el JSON del chunk 0. */
function sceneNodes() {
  const b = readFileSync(GLB);
  const json = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8'));
  const parentOf = new Map();
  json.nodes.forEach((n, i) => (n.children ?? []).forEach((c) => parentOf.set(c, i)));
  const nodes = json.nodes.map((n, i) => ({ name: n.name ?? '', parent: null, i }));
  nodes.forEach((n) => { const p = parentOf.get(n.i); n.parent = p === undefined ? null : nodes[p]; });
  return nodes;
}

test('la lista solo existe para El Umbral Rúnico', () => {
  assert.ok(previewSceneryOf(course).length > 0);
  assert.deepEqual(previewSceneryOf({ name: 'El Viejo Roble' }), []);
});

test('el bosque y el fondo se ocultan y el campo no', () => {
  const nodes = sceneNodes();
  const list = previewSceneryOf(course);
  const is = (re) => nodes.filter((n) => re.test(n.name));
  // decorado: árboles, copas, raíces, fondo, terreno de fuera, piedra lejana y arroyo con cascada
  const decor = [/arbol/, /copa/, /raices/, /fondo/, /terreno/, /piedra_lejos/, /anim_water_(arroyo|fall)/];
  for (const re of decor) {
    const found = is(re);
    assert.ok(found.length > 0, `el modelo no tiene nodos ${re}`);
    for (const n of found) assert.equal(isSceneryNode(n, list), true, `debería ocultarse: ${n.name}`);
  }
  // campo: suelo, musgo, setas, runas y helechos de la pista
  const field = [/floor_cesped/, /floor_losas/, /musgo/, /runas_cian/, /setas_c/, /runas_root/];
  for (const re of field) {
    const found = is(re);
    assert.ok(found.length > 0, `el modelo no tiene nodos ${re}`);
    for (const n of found) assert.equal(isSceneryNode(n, list), false, `no debería ocultarse: ${n.name}`);
  }
});
