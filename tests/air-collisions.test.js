import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COURSES } from '../src/game/courses.js';
import { DT, isMoving, segmentsOf, shotVelocity, step } from '../src/game/physics.js';

function roll(course, ball, maxTicks = 120 * 30) {
  const segs = segmentsOf(course);
  const ev = { launched: false, bumper: false, lost: false };
  for (let k = 0; k < maxTicks && (k === 0 || isMoving(ball)); k++) {
    const r = step(course, segs, ball, (k + 1) * DT, DT);
    if (r.launch) ev.launched = true;
    if (r.air && r.bumper >= 0) ev.bumper = true;
    if (r.lava) ev.lost = true;
    if (r.lava || r.sunk) break;
  }
  return ev;
}

test('una bola en el aire más baja que la seta choca con ella', () => {
  const course = {
    tee: [0, 5], cup: [0, -20], noCup: true,
    outline: [[-5, 10], [5, 10], [5, -30], [-5, -30]],
    walls: [], sand: [], spinners: [],
    bumpers: [{ x: 0, z: 0, r: 0.4 }],
  };
  const ball = { x: 0, z: 1, vx: 0, vz: -6, air: { y: 0.2, vy: 1 } };
  const ev = roll(course, ball);
  assert.ok(ev.bumper, 'toca la seta');
  assert.ok(ball.z > 0, `rebota hacia atrás, no la atraviesa (z ${ball.z})`);
  // por encima del sombrero sí la salta
  const high = { x: 0, z: 1, vx: 0, vz: -6, air: { y: 1, vy: 2 } };
  assert.ok(!roll(course, high).bumper);
});

test('Templo: tras el primer salto la bola nunca vuelve rampa abajo', () => {
  const course = COURSES.find((c) => c.name === 'El Templo de la Selva');
  let jumps = 0;
  for (let yaw = -0.25; yaw <= 0.25; yaw += 0.05) {
    for (let power = 0.5; power <= 1; power += 0.05) {
      const ball = { x: -10.4, z: 10, ...shotVelocity(yaw, power) };
      const ev = roll(course, ball);
      if (!ev.launched || ev.lost) continue;
      jumps++;
      assert.ok(ball.z < 4.5, `yaw ${yaw.toFixed(2)} potencia ${power.toFixed(2)}: acaba en z ${ball.z.toFixed(2)}`);
    }
  }
  assert.ok(jumps > 50);
});
