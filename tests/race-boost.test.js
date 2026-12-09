// Turbos del modo carrera: empujón claro (>= 20 m/s); en los hoyos normales siguen con su velocidad de siempre.
import test from 'node:test';
import assert from 'node:assert/strict';
import { raceCourse } from '../src/game/race/raceCourse.js';
import { DT, MAX_SHOT_SPEED, segmentsOf, step } from '../src/game/physics.js';
import { themeOf, THEMES } from '../src/game/themes.js';

const run = (course) => {
  const b = course.boosts[0];
  const ball = { x: b.x - b.dir[0] * 1.5, z: b.z - b.dir[1] * 1.5, vx: b.dir[0] * 8, vz: b.dir[1] * 8 };
  const segs = segmentsOf(course);
  let max = 0;
  for (let i = 0; i < 300; i++) {
    step(course, segs, ball, i * DT, DT);
    max = Math.max(max, Math.hypot(ball.vx, ball.vz));
  }
  return max;
};

test('carrera: un turbo lanza la bola por encima del golpe máximo', () => {
  const c = raceCourse({ slot: 0 });
  assert.ok(run(c) >= 19.9);
  assert.ok(run(c) > MAX_SHOT_SPEED * 1.4);
});

test('fuera de la carrera el turbo no cambia: no pasa de su velocidad', () => {
  const c = { ...raceCourse({ slot: 0 }), race: undefined };
  assert.ok(run(c) <= Math.max(8, c.boosts[0].speed) + 0.05); // empuja poco a poco (40 m/s2), sin tope de carrera
});

test('carrera: el tema es siempre la hora dorada', () => {
  assert.equal(themeOf(raceCourse({ slot: 0 })), THEMES.goldenHour);
  assert.equal(themeOf({ theme: 'meadowDay' }), THEMES.meadowDay);
  assert.equal(themeOf({}), THEMES.meadow);
});
