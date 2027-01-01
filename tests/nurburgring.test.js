// Modo carrera, Nürburgring corto: 9 turbos sobre su número del plano, parrilla, sentido, misma velocidad que el
// Burgueño y que un bot completa la vuelta sin salirse.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createLapTracker, nearestSample } from '../src/game/race/raceRules.js';
import { BOOST_SPEED, raceCourse, RACE_RIVALS, RACE_TIME_LIMIT } from '../src/game/race/raceCourse.js';
import { NURBURGRING_TRACK as T } from '../src/game/race/nurburgringTrack.data.js';
import { RACE_TRACKS, raceTrackId } from '../src/game/race/raceTracks.js';
import { RaceBot } from '../src/game/race/raceBots.js';
import { DT, insidePoly, onBoost, segmentsOf, step } from '../src/game/physics.js';

const { corners } = JSON.parse(readFileSync(new URL('../01-TOOLS/blender/nurburgring/layout.json', import.meta.url), 'utf8'));
const course = raceCourse({ slot: 0, track: 'nurburgring-corto' });
const C = course.race.center;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const onTrack = (x, z) => insidePoly(T.outline, x, z) && !T.islands.some((h) => insidePoly(h, x, z));

test('nürburgring: está en el catálogo y sin circuito (versión vieja) sigue siendo el Burgueño', () => {
  assert.deepEqual(RACE_TRACKS.map((t) => t.id), ['montmelo', 'nurburgring-corto', 'angel-burgueno']);
  assert.equal(course.race.id, 'nurburgring-corto');
  assert.equal(course.name, 'Nürburgring corto');
  assert.equal(raceCourse().race.id, 'angel-burgueno');
  assert.equal(raceCourse({ slot: 2 }).name, 'Circuito Ángel Burgueño');
  assert.equal(raceTrackId('no-existe'), 'angel-burgueno');
});

test('nürburgring: 9 turbos en orden sobre la línea central, cada uno junto a su número del plano', () => {
  assert.equal(course.boosts.length, 9);
  assert.equal(corners.length, 9);
  course.boosts.forEach((b, k) => {
    assert.ok(Math.min(...C.map((c) => dist(c, [b.x, b.z]))) < 0.3, `turbo ${k + 1}: fuera de la línea central`);
    const d = dist([b.x, b.z], corners[k]);
    assert.ok(d < 5.1, `turbo ${k + 1}: a ${d.toFixed(2)} m de su número`);
  });
  // en el orden de la vuelta: la posición sobre la línea central crece del 1 al 9 (con una sola vuelta al índice 0)
  const at = course.boosts.map((b) => nearestSample(C, b.x, b.z));
  for (let k = 1; k < at.length; k++) assert.ok((at[k] - at[k - 1]) * (course.race.length / C.length) > 20, `turbos ${k} y ${k + 1} muy juntos`);
  assert.equal(at.filter((i, k) => at[(k + 1) % at.length] < i).length, 1, `orden: ${at}`);
});

test('nürburgring: las piezas de cada turbo son convexas, van en pista y empujan hacia delante', () => {
  for (const b of course.boosts) {
    assert.ok(b.pieces.length >= 1);
    for (const pc of b.pieces) {
      assert.equal(pc.p.length, 4);
      for (const [x, z] of pc.p) {
        assert.ok(onTrack(x, z), `vértice (${x}, ${z}) fuera de la pista`);
        assert.ok(dist([x, z], [b.x, b.z]) <= b.r);
      }
      const cr = pc.p.map((a, i) => { const q = pc.p[(i + 1) % 4], c = pc.p[(i + 2) % 4]; return (q[0] - a[0]) * (c[1] - q[1]) - (q[1] - a[1]) * (c[0] - q[0]); });
      assert.ok(cr.every((c) => c > 0) || cr.every((c) => c < 0), 'convexa');
    }
    const i = nearestSample(C, b.x, b.z), n = C.length;
    assert.ok(b.dir[0] * (C[(i + 1) % n][0] - C[(i - 1 + n) % n][0]) + b.dir[1] * (C[(i + 1) % n][1] - C[(i - 1 + n) % n][1]) > 0, 'el turbo empuja hacia atrás');
  }
});

test('nürburgring: los turbos tienen la misma velocidad que los del Burgueño, también en la física', () => {
  for (const b of course.boosts) {
    assert.equal(b.speed, BOOST_SPEED);
    for (const pc of b.pieces) {
      assert.equal(pc.speed, BOOST_SPEED);
      const hit = onBoost(course, pc.p.reduce((a, q) => a + q[0], 0) / 4, pc.p.reduce((a, q) => a + q[1], 0) / 4);
      assert.equal(hit?.speed, BOOST_SPEED);
    }
  }
  // el empujón en la física, en el centro de cada turbo de los dos circuitos: la bola sale a la misma velocidad
  const push = (c, b) => {
    const pc = b.pieces[1] ?? b.pieces[0];
    const ball = { x: pc.p.reduce((a, q) => a + q[0], 0) / 4, z: pc.p.reduce((a, q) => a + q[1], 0) / 4, vx: pc.dir[0] * 8, vz: pc.dir[1] * 8 };
    const segs = segmentsOf(c);
    for (let i = 0; i < 6; i++) step(c, segs, ball, i * DT, DT);
    return ball.vx * pc.dir[0] + ball.vz * pc.dir[1];
  };
  const other = raceCourse({ slot: 0 });
  // margen de 1,2 m/s: en una curva la pieza siguiente gira el empujón unos grados
  for (const b of course.boosts) {
    const v = push(course, b);
    assert.ok(v >= 19.5 && Math.abs(v - push(other, other.boosts[0])) < 1.2, `${v} m/s`);
  }
});

test('nürburgring: parrilla de 8 en pista, tras la meta y mirando en el sentido de carrera', () => {
  const grid = [course.tee, ...course.race.grid];
  assert.equal(grid.length, RACE_RIVALS + 1);
  for (const [x, z] of grid) assert.ok(onTrack(x, z), `casilla ${x},${z} fuera`);
  const idx = grid.map(([x, z]) => nearestSample(C, x, z));
  assert.ok(idx.every((i) => i > 0 && i < C.length * 0.15), `parrilla: ${idx}`);
  assert.equal(Math.max(...idx), idx[0], 'la casilla 0 (pole) es la de delante');
  const i = idx[0];
  const yaw = Math.atan2(C[i + 2][0] - C[i - 2][0], -(C[i + 2][1] - C[i - 2][1]));
  assert.ok(Math.abs(Math.atan2(Math.sin(course.aimYaw - yaw), Math.cos(course.aimYaw - yaw))) < 0.05);
});

test('nürburgring: un bot completa la vuelta antes del límite y su bola no sale de la pista', () => {
  let seed = 3;
  const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const c = raceCourse({ slot: 3, track: 'nurburgring-corto' });
  const bot = new RaceBot({ id: 'b', name: 'b', skill: 0.8 }, c, segmentsOf(c), rng);
  const lap = createLapTracker(C, { x: bot.ball.x, z: bot.ball.z });
  let tick = 0, out = 0;
  for (; tick < 120 * RACE_TIME_LIMIT && !lap.finished; tick++) {
    bot.tick(tick / 120, 1 / 120);
    lap.update(bot.ball.x, bot.ball.z);
    if (!onTrack(bot.ball.x, bot.ball.z)) out++;
  }
  assert.ok(lap.finished, `no acaba: ${(lap.progress * 100).toFixed(0)} %`);
  assert.equal(out, 0, `${out} pasos fuera de la pista`);
  assert.ok(tick / 120 < RACE_TIME_LIMIT, `tiempo ${tick / 120} s`);
});
