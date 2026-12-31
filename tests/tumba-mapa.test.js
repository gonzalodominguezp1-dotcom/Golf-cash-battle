// La Tumba del Faraón: su alta en el catálogo. El recorrido va en tumba-trazado y tumba-corredor-*; el tema, en tumba-tema.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COURSE_SLOTS, MATCH_COURSE_COUNT, MATCH_COURSE_IDS, TIEBREAK_POOL, tiebreakCourseId } from '../src/game/courses.js';
import { COURSE_SLOTS as SERVER_SLOTS } from '../supabase/functions/submit-hole/game/courses.js';

const index = COURSE_SLOTS.findIndex((c) => c?.name === 'La Tumba del Faraón'), course = COURSE_SLOTS[index];
const trazado = JSON.parse(readFileSync(new URL('../01-TOOLS/blender/tumba/trazado.json', import.meta.url), 'utf8'));

// los 34 huecos que había antes de la tumba (commit e0e62676^): las partidas y las migraciones guardan el índice
const R = null;
const ANTES = [
  R, R, R, R, R, R, R, R, R, R, R, 'Dentro del Volcán', R, R, R, 'El Templo de la Selva', 'El Glaciar', 'El Viejo Roble', R,
  'El Santuario Celestial', 'El Gran Estadio', 'La Estación Orbital', 'Islas en las Nubes', 'La Galaxia Arcoíris',
  'El Gran Cañón', 'El Umbral Rúnico', 'El Estanque de las Luciérnagas', 'Salón Arcade', 'La Mansión Encantada',
  'El Barco del Kraken', 'La Fortaleza de los Espectros', 'La Ruleta', 'La Plaza de Las Ventas', 'La Gran Operación',
];

test('es el hoyo 35 (índice 34), al final, par 10 y 22 golpes', () => {
  assert.equal(index, 34);
  assert.equal(COURSE_SLOTS.length, 35);
  assert.deepEqual([course.par, course.maxStrokes, course.theme], [10, 22, 'tumba']);
});

test('los 34 huecos anteriores no cambian de sitio', () => {
  assert.deepEqual(COURSE_SLOTS.slice(0, 34).map((c) => c?.name ?? null), ANTES);
});

test('solo sale en Mapas: ni en las mesas ni en el desempate', () => {
  assert.ok(course.mapsOnly);
  assert.equal(MATCH_COURSE_COUNT, 32);
  assert.ok(!MATCH_COURSE_IDS.includes(index));
  assert.ok(!TIEBREAK_POOL.includes(course));
  for (let i = 0; i < 500; i++) assert.notEqual(tiebreakCourseId(`partida-${i}`), index);
});

test('courses.js coincide con trazado.json en todo lo que toca la física (trazado.py --courses)', () => {
  // lo que solo se ve puede añadirlo el escenario; cualquier otra clave, incluida una nueva, tiene que coincidir
  const fisica = ({ levels, model, minimap, ...resto }) => resto;
  assert.deepEqual(fisica(course), fisica(trazado));
});

test('la copia del servidor lleva el mismo hoyo, en el mismo hueco', () => {
  assert.equal(SERVER_SLOTS.length, COURSE_SLOTS.length);
  assert.deepEqual(SERVER_SLOTS[index], course);
});
