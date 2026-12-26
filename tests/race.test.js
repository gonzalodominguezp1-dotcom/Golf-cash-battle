// Modo carrera: vueltas, clasificación, crono y que los bots completan el circuito de karting.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createLapTracker, formatRaceTime, nearestSample, raceOrder, saveBestTime, bestTime } from '../src/game/race/raceRules.js';
import { raceCourse, RACE_RIVALS, RACE_TIME_LIMIT } from '../src/game/race/raceCourse.js';
import { RACE_TRACKS } from '../src/game/race/raceTracks.js';
import { RaceBot } from '../src/game/race/raceBots.js';
import { insidePoly, segmentsOf, step } from '../src/game/physics.js';

const course = raceCourse({ slot: 0 });
const C = course.race.center;

test('carrera: el circuito está bien formado (parrilla en pista, 8 casillas, sin hoyo)', () => {
  assert.ok(course.race);
  assert.equal(course.race.grid.length, RACE_RIVALS);
  for (const [x, z] of [course.tee, ...course.race.grid]) assert.ok(insidePoly(course.outline, x, z), `casilla ${x},${z} fuera`);
  assert.ok(course.race.length > 200 && course.race.length < 300);
  assert.equal(course.race.width, 3.2);
  assert.ok(course.waypoints.length > 100);
});

test('carrera: sentido horario, la pole es la casilla de delante y la parrilla va tras la meta', () => {
  // área con signo de la línea central (x a la derecha, z hacia abajo): > 0 = horario visto desde arriba
  let area = 0;
  for (let i = 0; i < C.length; i++) {
    const [x0, z0] = C[i], [x1, z1] = C[(i + 1) % C.length];
    area += x0 * z1 - x1 * z0;
  }
  assert.ok(area > 0, 'el circuito debe recorrerse en sentido horario');
  const idx = [course.tee, ...course.race.grid].map(([x, z]) => nearestSample(C, x, z));
  assert.ok(idx.every((i) => i > 2 && i < 40), `parrilla fuera de la recta tras la meta: ${idx}`);
  assert.equal(Math.max(...idx), idx[0], 'la casilla 0 (pole) es la de delante');
  // la bola apunta en el sentido de carrera
  const [tx, tz] = [C[idx[0] + 2][0] - C[idx[0] - 2][0], C[idx[0] + 2][1] - C[idx[0] - 2][1]];
  assert.ok(Math.abs(Math.atan2(Math.sin(course.aimYaw - Math.atan2(tx, -tz)), Math.cos(course.aimYaw - Math.atan2(tx, -tz)))) < 0.05);
});

test('carrera: los turbos están en pista, repartidos y empujan en el sentido de carrera', () => {
  assert.equal(course.boosts.length, 7);
  const at = course.boosts.map((b) => nearestSample(C, b.x, b.z));
  for (const [k, b] of course.boosts.entries()) {
    // el turbo son piezas curvas (no un rectángulo): todos sus vértices tienen que estar en pista
    for (const pc of b.pieces) for (const [x, z] of pc.p) assert.ok(insidePoly(course.outline, x, z), `vértice de un turbo fuera de pista`);
    assert.ok(b.w >= 2.2 && b.w <= course.race.width && b.speed >= 15);
    const i = at[k];
    const dot = b.dir[0] * (C[i + 1][0] - C[i - 1][0]) + b.dir[1] * (C[i + 1][1] - C[i - 1][1]);
    assert.ok(dot > 0, 'el turbo empuja hacia atrás');
  }
  const sorted = [...at].sort((a, b) => a - b);
  for (let k = 1; k < sorted.length; k++) assert.ok(sorted[k] - sorted[k - 1] > 20, 'turbos muy juntos');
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
  const bot = new RaceBot({ id: 'b', name: 'b', skill: 0.8 }, course, segs, rng);
  const lap = createLapTracker(C, { x: bot.ball.x, z: bot.ball.z });
  let tick = 0;
  for (; tick < 120 * 400 && !lap.finished; tick++) {
    bot.tick(tick / 120, 1 / 120);
    lap.update(bot.ball.x, bot.ball.z);
  }
  assert.ok(lap.finished, `no acaba: ${(lap.progress * 100).toFixed(0)} %`);
  const s = tick / 120;
  // conduciendo sin parar, una vuelta de 251 m dura alrededor de medio minuto
  assert.ok(s > 20 && s < 45 && s < RACE_TIME_LIMIT, `tiempo ${s} s`);
});

test('carrera: ningún rival se atasca en ninguno de los dos circuitos (un turbo no le hace perder la cuenta)', () => {
  for (const { id } of RACE_TRACKS) for (let k = 0; k < 8; k++) {
    let seed = 1000 + k * 77;
    const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 5; i++) rng();
    const c = raceCourse({ slot: k, track: id });
    const bot = new RaceBot({ id: 'b', name: 'b', skill: 0.55 + k * 0.05 }, c, segmentsOf(c), rng);
    const lap = createLapTracker(c.race.center, { x: bot.ball.x, z: bot.ball.z });
    let tick = 0;
    for (; tick < 120 * 240 && !lap.finished; tick++) { bot.tick(tick / 120, 1 / 120); lap.update(bot.ball.x, bot.ball.z); }
    assert.ok(lap.finished, `${id}, rival ${k}: se queda en el ${(lap.progress * 100).toFixed(0)} %`);
  }
});

test('carrera: el tiempo estimado de los que aún corren es instantáneo, a su ritmo y respeta el límite', async () => {
  const { estimateRaceTime } = await import('../src/game/race/raceRules.js');
  assert.equal(estimateRaceTime({ progress: 0.5, elapsed: 60, laps: 1, limit: 420 }), 120);
  assert.equal(estimateRaceTime({ progress: 1, elapsed: 60, laps: 2, limit: 420 }), 120);
  assert.equal(estimateRaceTime({ progress: 0.1, elapsed: 60, laps: 1, limit: 420 }), null); // 600 s > límite
  assert.equal(estimateRaceTime({ progress: 0.01, elapsed: 60, laps: 1, limit: 420 }), null); // casi parado
  assert.ok(estimateRaceTime({ progress: 0.9, elapsed: 100, laps: 1, limit: 420 }) > 100); // nunca antes de ahora
});
