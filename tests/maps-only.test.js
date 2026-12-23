import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COURSES } from './helpers/catalog.js';
import { MATCH_COURSE_COUNT } from '../src/game/courses.js';

test('mapsOnly: los hoyos solo de Mapas van al final y las partidas no los cuentan (hoy ninguno)', () => {
  const first = COURSES.findIndex((c) => c.mapsOnly);
  assert.equal(MATCH_COURSE_COUNT, first < 0 ? COURSES.length : first);
  if (first >= 0) assert.ok(COURSES.slice(first).every((c) => c.mapsOnly), 'tras el primero mapsOnly, todos lo son');
});

test('hoyo a ras: ningún montículo en la copa de El Viejo Roble ni de El Santuario Celestial', () => {
  for (const name of ['El Viejo Roble', 'El Santuario Celestial']) {
    const c = COURSES.find((x) => x.name === name);
    const [cx, cz] = c.cup;
    const near = (c.mounds ?? []).filter((m) => Math.hypot(m.x - cx, m.z - cz) < m.base + 0.3);
    assert.deepEqual(near, [], `${name}: el hoyo no debe ir hundido en un montículo`);
  }
});

test('Islas en las Nubes es el último hoyo de mesa (índice 22) y su máximo de golpes coincide con la migración', () => {
  assert.equal(COURSES[MATCH_COURSE_COUNT - 1].name, 'Islas en las Nubes');
  assert.equal(MATCH_COURSE_COUNT, 23);
  assert.equal(COURSES[22].maxStrokes, 20); // 20261222120000: course_max_strokes {"22":20}, course_count 23
  assert.equal(COURSES[21].maxStrokes, 22); // 20261216120000: course_max_strokes {"21":22}, course_count 22
  assert.equal(COURSES[19].maxStrokes, 20); // 20261209120000: course_max_strokes {"19":20}
  assert.equal(COURSES[20].maxStrokes, 30); // 20261209200000: course_max_strokes {"20":30}, course_count 21
});

test('la migración del estadio activa 21 hoyos y 30 golpes en el hoyo 20, como el juego', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261209200000_gran_estadio_online.sql', import.meta.url), 'utf8');
  const max = JSON.parse(sql.match(/value \|\| '(\{[^']*\})'::jsonb where key = 'course_max_strokes'/)[1]);
  const count = JSON.parse(sql.match(/value = '(\d+)'::jsonb where key = 'course_count'/)[1]);
  assert.equal(count, 21); // registro histórico: la migración del estadio activó 21 hoyos
  assert.deepEqual(max, { 20: COURSES[20].maxStrokes });
});

test('la migración de La Estación Orbital activa 22 hoyos y 22 golpes en el hoyo 21, como el juego', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261216120000_estacion_orbital_online.sql', import.meta.url), 'utf8');
  const max = JSON.parse(sql.match(/value \|\| '(\{[^']*\})'::jsonb where key = 'course_max_strokes'/)[1]);
  const count = JSON.parse(sql.match(/value = '(\d+)'::jsonb where key = 'course_count'/)[1]);
  assert.equal(count, 22); // registro histórico: la migración de la estación activó 22 hoyos
  assert.deepEqual(max, { 21: COURSES[21].maxStrokes });
});

test('la migración de Islas en las Nubes activa 23 hoyos y 20 golpes en el hoyo 22, como el juego', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261222120000_islas_nubes_online.sql', import.meta.url), 'utf8');
  const max = JSON.parse(sql.match(/value \|\| '(\{[^']*\})'::jsonb where key = 'course_max_strokes'/)[1]);
  const count = JSON.parse(sql.match(/value = '(\d+)'::jsonb where key = 'course_count'/)[1]);
  assert.equal(count, MATCH_COURSE_COUNT);
  assert.deepEqual(max, { 22: COURSES[22].maxStrokes });
});
