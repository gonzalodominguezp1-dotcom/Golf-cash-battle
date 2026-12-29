import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// por hueco: los índices son los de las migraciones y las partidas (null = hoyo retirado)
import { COURSE_SLOTS as COURSES, MATCH_COURSE_COUNT } from '../src/game/courses.js';

test('mapsOnly: si queda algún hoyo solo de Mapas, va al final y las partidas no lo cuentan', () => {
  const first = COURSES.findIndex((c) => c?.mapsOnly);
  assert.equal(MATCH_COURSE_COUNT, first < 0 ? COURSES.length : first);
  if (first >= 0) assert.ok(COURSES.slice(first).every((c) => c.mapsOnly), 'tras el primero mapsOnly, todos lo son');
});

test('hoyo a ras: ningún montículo en la copa de El Viejo Roble ni de El Santuario Celestial', () => {
  for (const name of ['El Viejo Roble', 'El Santuario Celestial']) {
    const c = COURSES.find((x) => x?.name === name);
    const [cx, cz] = c.cup;
    const near = (c.mounds ?? []).filter((m) => Math.hypot(m.x - cx, m.z - cz) < m.base + 0.3);
    assert.deepEqual(near, [], `${name}: el hoyo no debe ir hundido en un montículo`);
  }
});

test('los máximos de golpes ya publicados en migraciones coinciden con el juego', () => {
  assert.equal(COURSES[22].name, 'Islas en las Nubes');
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
  assert.equal(count, 23);
  assert.deepEqual(max, { 22: COURSES[22].maxStrokes });
});

test('la migración de los seis mapas activa 29 hoyos con los mismos máximos que el juego, sin tocar los retirados', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261228120000_seis_mapas_online.sql', import.meta.url), 'utf8');
  const max = JSON.parse(sql.match(/value \|\| '(\{[^']*\})'::jsonb where key = 'course_max_strokes'/)[1]);
  const count = JSON.parse(sql.match(/value = '(\d+)'::jsonb where key = 'course_count'/)[1]);
  assert.equal(count, 29);
  assert.deepEqual(max, Object.fromEntries([23, 24, 25, 26, 27, 28].map((i) => [i, COURSES[i].maxStrokes])));
  assert.doesNotMatch(sql.replace(/--.*/g, ''), /retired_courses/);
});

test('la migración de El Barco del Kraken activa 30 hoyos con el mismo máximo que el juego, sin tocar los retirados', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261228200000_barco_kraken_online.sql', import.meta.url), 'utf8');
  const max = JSON.parse(sql.match(/value \|\| '(\{[^']*\})'::jsonb where key = 'course_max_strokes'/)[1]);
  const count = JSON.parse(sql.match(/value = '(\d+)'::jsonb where key = 'course_count'/)[1]);
  assert.equal(count, 30);
  assert.deepEqual(max, { 29: COURSES[29].maxStrokes });
  assert.doesNotMatch(sql.replace(/--.*/g, ''), /retired_courses/);
});

test('la migración de La Fortaleza de los Espectros activa 31 hoyos con el mismo máximo que el juego, sin tocar los retirados', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261229210000_fortaleza_espectros_online.sql', import.meta.url), 'utf8');
  const max = JSON.parse(sql.match(/value \|\| '(\{[^']*\})'::jsonb where key = 'course_max_strokes'/)[1]);
  const count = JSON.parse(sql.match(/value = '(\d+)'::jsonb where key = 'course_count'/)[1]);
  assert.equal(count, MATCH_COURSE_COUNT);
  assert.equal(count, 31);
  assert.deepEqual(max, { 30: COURSES[30].maxStrokes });
  assert.doesNotMatch(sql.replace(/--.*/g, ''), /retired_courses/);
});
