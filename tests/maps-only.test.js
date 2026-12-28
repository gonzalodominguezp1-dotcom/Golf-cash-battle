import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// por hueco: los índices son los de las migraciones y las partidas (null = hoyo retirado)
import { COURSE_SLOTS as COURSES, MATCH_COURSE_COUNT } from '../src/game/courses.js';

test('mapsOnly: los hoyos solo de Mapas van al final y las partidas no los cuentan (hoy, La Galaxia Arcoíris, El Gran Cañón, El Umbral Rúnico, El Estanque de las Luciérnagas, Salón Arcade, La Mansión Encantada y El Barco del Kraken)', () => {
  const first = COURSES.findIndex((c) => c?.mapsOnly);
  assert.equal(MATCH_COURSE_COUNT, first);
  assert.deepEqual(COURSES.slice(first).map((c) => c.name), ['La Galaxia Arcoíris', 'El Gran Cañón', 'El Umbral Rúnico', 'El Estanque de las Luciérnagas', 'Salón Arcade', 'La Mansión Encantada', 'El Barco del Kraken']);
  assert.ok(COURSES.slice(first).every((c) => c.mapsOnly), 'tras el primero mapsOnly, todos lo son');
});

test('hoyo a ras: ningún montículo en la copa de El Viejo Roble ni de El Santuario Celestial', () => {
  for (const name of ['El Viejo Roble', 'El Santuario Celestial']) {
    const c = COURSES.find((x) => x?.name === name);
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

test('las migraciones del estadio y de la estación activan su hoyo y sus golpes, como el juego', () => {
  // registro histórico: [archivo, hueco, hoyos activos tras ella]
  for (const [file, slot, active] of [['20261209200000_gran_estadio_online', 20, 21], ['20261216120000_estacion_orbital_online', 21, 22]]) {
    const sql = readFileSync(new URL(`../supabase/migrations/${file}.sql`, import.meta.url), 'utf8');
    const max = JSON.parse(sql.match(/value \|\| '(\{[^']*\})'::jsonb where key = 'course_max_strokes'/)[1]);
    const count = JSON.parse(sql.match(/value = '(\d+)'::jsonb where key = 'course_count'/)[1]);
    assert.equal(count, active, file);
    assert.deepEqual(max, { [slot]: COURSES[slot].maxStrokes }, file);
  }
});

test('la migración de Islas en las Nubes activa 23 hoyos y 20 golpes en el hoyo 22, como el juego', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261222120000_islas_nubes_online.sql', import.meta.url), 'utf8');
  const max = JSON.parse(sql.match(/value \|\| '(\{[^']*\})'::jsonb where key = 'course_max_strokes'/)[1]);
  const count = JSON.parse(sql.match(/value = '(\d+)'::jsonb where key = 'course_count'/)[1]);
  assert.equal(count, MATCH_COURSE_COUNT);
  assert.deepEqual(max, { 22: COURSES[22].maxStrokes });
});
