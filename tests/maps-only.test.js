import test from 'node:test';
import assert from 'node:assert/strict';
import { COURSES, MATCH_COURSE_COUNT } from '../src/game/courses.js';

test('mapsOnly: los hoyos solo de Mapas van al final y las partidas no los cuentan', () => {
  const first = COURSES.findIndex((c) => c.mapsOnly);
  assert.ok(first >= 0, 'hay al menos un hoyo solo de Mapas');
  assert.equal(MATCH_COURSE_COUNT, first);
  assert.ok(COURSES.slice(first).every((c) => c.mapsOnly), 'tras el primero mapsOnly, todos lo son');
  assert.ok(COURSES.slice(0, first).every((c) => !c.mapsOnly));
  assert.equal(COURSES[first].name, 'El Santuario Celestial');
});
