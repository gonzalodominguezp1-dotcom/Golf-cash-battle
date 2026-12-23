// La vista previa de Mapas de La Galaxia Arcoíris enseña solo el campo, como los demás mapas: el cielo, las estrellas,
// las rocas, el faro, el astrolabio, la manta y la puerta del modelo de Blender se ocultan (previewSceneryOf).
// Este test lee el .glb real y comprueba que esa lista no se come nada del campo.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COURSE_SLOTS } from '../src/game/courses.js';
import { isSceneryNode, previewSceneryOf } from '../src/game/render/courseModelRules.js';

const GLB = new URL('../public/models/galaxia-blender.glb', import.meta.url);
const course = COURSE_SLOTS.find((c) => c?.name === 'La Galaxia Arcoíris');

/** Nodos del glb con el mismo encadenado de padres que three.js (name y parent), desde el JSON del chunk 0. */
function sceneNodes() {
  const buf = readFileSync(GLB);
  const json = JSON.parse(buf.slice(20, 20 + buf.readUInt32LE(12)).toString('utf8'));
  const nodes = json.nodes.map((n) => ({ name: n.name ?? '', parent: null }));
  json.nodes.forEach((n, i) => (n.children ?? []).forEach((c) => { nodes[c].parent = nodes[i]; }));
  return nodes;
}

test('La Galaxia Arcoíris tiene lista de decorado para su vista previa; los demás mapas no', () => {
  assert.ok(previewSceneryOf(course).length > 0);
  assert.deepEqual(previewSceneryOf({ name: 'El Viejo Roble' }), []);
});

test('el decorado del fondo se oculta y el campo no', () => {
  const nodes = sceneNodes();
  const list = previewSceneryOf(course);
  const hidden = (name) => nodes.filter((n) => n.name === name).some((n) => isSceneryNode(n, list));
  // decorado: cielo, estrellas, rocas, rocas flotantes (jardín), faro, astrolabio, manta, puerta, gigante
  for (const name of ['nofog_nocast_cielo', 'nofog_nocast_estrellas', 'nocast_vis_roca_2', 'nocast_nofog_faro_haz', 'vis_astrolabio', 'nocast_anim_orbit_manta', 'nocast_puerta_aro', 'nofog_nocast_gigante', 'vis_jardin_0']) {
    assert.equal(hidden(name), true, `debería ocultarse: ${name}`);
  }
  // campo: la cinta, su faldón y su núcleo, las barandillas de latón y metal y el aviso del suelo
  for (const name of ['floor_cinta', 'floor_faldon', 'floor_nucleo', 'vis_laton', 'vis_metal', 'nocast_floor_aviso']) {
    assert.equal(hidden(name), false, `debería verse: ${name}`);
  }
});
