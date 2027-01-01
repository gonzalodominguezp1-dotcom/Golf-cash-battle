// Utilidad de tests/replay*.test.js (no es una prueba).
import assert from 'node:assert/strict';
import { DT, isMoving, newBall, quantizeShot, segmentsOf, shotVelocity, step } from '../../src/game/physics.js';
import { replayHole } from '../../src/game/replay.js';

// Juega un hoyo como lo hace GolfGame (paso fijo, golpe entre pasos) con un
// jugador que apunta más o menos al hoyo, y devuelve lo que vio el cliente.
export function playLikeClient(course, seed, maxStrokes = 8) {
  let s = seed;
  const rng = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const segs = segmentsOf(course);
  const ball = newBall(course.tee[0], course.tee[1]);
  const shots = [];
  let tick = 0, wait = 60 + Math.floor(rng() * 200), result = null;
  while (tick < 120 * 120 && !result) {
    if (!isMoving(ball) && --wait <= 0 && shots.length < maxStrokes) {
      const yaw = Math.atan2(course.cup[0] - ball.x, -(course.cup[1] - ball.z)) + (rng() - 0.5) * 0.6;
      const q = quantizeShot(yaw, 0.2 + rng() * 0.8);
      Object.assign(ball, shotVelocity(q.yaw, q.power));
      shots.push({ tick, ...q });
      wait = 30 + Math.floor(rng() * 300);
    }
    const was = isMoving(ball);
    tick++;
    const r = step(course, segs, ball, tick * DT, DT);
    if (r.sunk) result = { strokes: shots.length, sunk: true };
    else if (was && !isMoving(ball) && shots.length >= maxStrokes) {
      result = { strokes: shots.length, sunk: false, distance: Math.sqrt((ball.x - course.cup[0]) * (ball.x - course.cup[0]) + (ball.z - course.cup[1]) * (ball.z - course.cup[1])) };
    }
  }
  return { shots, result };
}

export function servidorIgualQueCliente(courses) {
  let checked = 0;
  for (const course of courses) {
    for (let seed = 1; seed <= 40; seed++) {
      const { shots, result } = playLikeClient(course, seed * 7919, course.maxStrokes ?? 8);
      if (!result) continue;
      const r = replayHole(course, shots);
      assert.equal(r.ok, true, `${course.name} ${seed}: ${r.reason}`);
      assert.equal(r.strokes, result.strokes);
      assert.equal(r.sunk, result.sunk);
      checked++;
    }
  }
  assert.ok(checked > 75);
}
