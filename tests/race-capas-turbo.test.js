// Los turbos se pintan con un desplazamiento fijo, justo encima de la segunda capa plana del glb (layerFlatFloors en
// courseModel.js ordena por altura media). Si el asfalto no es esa segunda capa, tapa los turbos vistos de lejos.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { raceCourse } from '../src/game/race/raceCourse.js';
import { RACE_TRACKS } from '../src/game/race/raceTracks.js';

function floors(url) {
  const b = readFileSync(new URL(`../public${url}`, import.meta.url));
  const j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8'));
  return j.nodes.filter((n) => n.mesh != null && /^nocast_floor_/.test(n.name)).map((n) => {
    const acc = j.meshes[n.mesh].primitives.map((p) => j.accessors[p.attributes.POSITION]);
    const k = acc[0].normalized ? 1 / 32767 : 1;
    const mid = (Math.min(...acc.map((a) => a.min[1])) + Math.max(...acc.map((a) => a.max[1]))) / 2;
    return { name: n.name, y: mid * k * (n.scale?.[1] ?? 1) + (n.translation?.[1] ?? 0) };
  }).sort((a, b2) => a.y - b2.y);
}

for (const { id, name } of RACE_TRACKS.slice(0, 1)) {
  test(`${name}: el asfalto es la segunda capa del suelo (los turbos se ven de lejos)`, () => {
    const f = floors(raceCourse({ track: id }).model.url);
    assert.deepEqual(f.slice(0, 2).map((x) => x.name), ['nocast_floor_field', 'nocast_floor_asphalt'], JSON.stringify(f));
    assert.ok(f[2].y - f[1].y >= 0.001, 'la tercera capa va por encima, sin empates');
  });
}
