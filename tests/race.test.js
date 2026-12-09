// Modo carrera: vueltas, clasificación, crono y que los bots completan el circuito de karting.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createLapTracker, formatRaceTime, raceOrder, saveBestTime, bestTime } from '../src/game/race/raceRules.js';
import { raceCourse, RACE_RIVALS } from '../src/game/race/raceCourse.js';
import { Bot } from '../src/game/bots.js';
import { insidePoly, segmentsOf, step } from '../src/game/physics.js';

const course = raceCourse({ slot: 0 });
const C = course.race.center;

test('carrera: el circuito está bien formado (parrilla en pista, 8 casillas, sin hoyo)', () => {
  assert.ok(course.race && course.lookahead > 0);
  assert.equal(course.race.grid.length, RACE_RIVALS);
  for (const [x, z] of [course.tee, ...course.race.grid]) assert.ok(insidePoly(course.outline, x, z), `casilla ${x},${z} fuera`);
  assert.ok(course.race.length > 200 && course.race.length < 260);
  assert.ok(course.waypoints.length > 100);
});

test('carrera: la bola nunca emboca (no hay hoyo)', () => {
  const ball = { x: course.cup[0], z: course.cup[1], vx: 0.01, vz: 0 };
  const r = step(course, segmentsOf(course), ball, 0, 1 / 120);
  assert.equal(r.sunk, false);
});

test('carrera: la vuelta cuenta solo hacia delante y acaba al cruzar la meta', () => {
  const lap = createLapTracker(C, { x: course.tee[0], z: course.tee[1] });
  // hacia atrás desde la parrilla: no acaba
  for (let k = lap.index; k > lap.index - 10; k--) assert.equal(lap.update(...C[(k + C.length) % C.length]), false);
  const lap2 = createLapTracker(C, { x: course.tee[0], z: course.tee[1] });
  let done = false;
  for (let k = lap2.index; k <= C.length + 2 && !done; k += 3) done = lap2.update(...C[k % C.length]);
  assert.ok(done && lap2.finished);
  assert.equal(lap2.progress, 1);
});

test('carrera: la vuelta no salta a otro tramo de la pista que pase al lado', () => {
  const lap = createLapTracker(C, { x: course.tee[0], z: course.tee[1] });
  // un punto de la recta de atrás (lejos en la vuelta pero no tan lejos en el plano)
  lap.update(...C[Math.floor(C.length * 0.6)]);
  assert.ok(lap.progress < 0.12, `progreso ${lap.progress}`);
  assert.equal(lap.finished, false);
});

test('carrera: clasificación por llegada y luego por lo recorrido; crono', () => {
  const o = raceOrder([
    { id: 'a', finishTick: null, progress: 0.5 },
    { id: 'b', finishTick: 900, progress: 1 },
    { id: 'c', finishTick: 800, progress: 1 },
    { id: 'd', finishTick: null, progress: 0.9 },
    { id: 'e', finishTick: null, progress: 0.95, dnf: true },
  ]);
  assert.deepEqual(o.map((r) => r.id), ['c', 'b', 'd', 'a', 'e']);
  assert.equal(formatRaceTime(83.456), '1:23.46');
  assert.equal(formatRaceTime(5), '0:05.00');
  assert.equal(formatRaceTime(null), '—');
});

test('carrera: el récord solo se guarda si mejora', () => {
  const mem = new Map();
  const store = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  assert.equal(bestTime(store, 'x'), null);
  assert.equal(saveBestTime(store, 'x', 150), true);
  assert.equal(saveBestTime(store, 'x', 160), false);
  assert.equal(saveBestTime(store, 'x', 140.5), true);
  assert.equal(bestTime(store, 'x'), 140.5);
});

test('carrera: un bot completa la vuelta en un tiempo razonable', () => {
  let seed = 3;
  const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const segs = segmentsOf(course);
  const bot = new Bot({ id: 'b', name: 'b', skill: 0.8 }, course, segs, rng);
  const lap = createLapTracker(C, { x: bot.ball.x, z: bot.ball.z });
  let tick = 0;
  for (; tick < 120 * 400 && !lap.finished; tick++) {
    bot.tick(tick / 120, 1 / 120);
    lap.update(bot.ball.x, bot.ball.z);
  }
  assert.ok(lap.finished, `no acaba: ${(lap.progress * 100).toFixed(0)} %`);
  const s = tick / 120;
  assert.ok(s > 60 && s < 300, `tiempo ${s} s`);
});
