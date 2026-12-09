import test from 'node:test';
import assert from 'node:assert/strict';
import { COURSES, MATCH_COURSE_COUNT } from '../src/game/courses.js';

test('mapsOnly: los hoyos solo de Mapas van al final y las partidas no los cuentan', () => {
  const first = COURSES.findIndex((c) => c.mapsOnly);
  assert.ok(first >= 0, 'hay al menos un hoyo solo de Mapas');
  assert.equal(MATCH_COURSE_COUNT, first);
  assert.ok(COURSES.slice(first).every((c) => c.mapsOnly), 'tras el primero mapsOnly, todos lo son');
  assert.ok(COURSES.slice(0, first).every((c) => !c.mapsOnly));
  assert.equal(COURSES[first].name, 'El Gran Estadio');
});

test('hoyo a ras: ningún montículo en la copa de El Viejo Roble ni de El Santuario Celestial', () => {
  for (const name of ['El Viejo Roble', 'El Santuario Celestial']) {
    const c = COURSES.find((x) => x.name === name);
    const [cx, cz] = c.cup;
    const near = (c.mounds ?? []).filter((m) => Math.hypot(m.x - cx, m.z - cz) < m.base + 0.3);
    assert.deepEqual(near, [], `${name}: el hoyo no debe ir hundido en un montículo`);
  }
});

test('el Santuario Celestial es el último hoyo de mesa (índice 19) y su máximo de golpes coincide con la migración', () => {
  assert.equal(COURSES[MATCH_COURSE_COUNT - 1].name, 'El Santuario Celestial');
  assert.equal(MATCH_COURSE_COUNT, 20);
  assert.equal(COURSES[19].maxStrokes, 20); // supabase/migrations/20261209120000: course_max_strokes {"19":20}, course_count 20
});
