// Rejilla de paredes (physics.js nearWalls): el circuito de carrera tiene ~480 paredes y probarlas todas en cada paso
// de cada bola gastaba más CPU que todo lo demás. La rejilla tiene que devolver, en su orden, TODAS las paredes que
// pueden tocar la bola (las que quedan a menos de 1 m); si falta alguna, la física cambiaría.
import test from 'node:test';
import assert from 'node:assert/strict';
import { COURSES } from '../src/game/courses.js';
import { raceCourse } from '../src/game/race/raceCourse.js';
import { WALL_GRID_MIN, nearWalls, segmentsOf, step, DT } from '../src/game/physics.js';

const dist = (x, z, [[ax, az], [bx, bz]]) => {
  const vx = bx - ax, vz = bz - az;
  const t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz)));
  return Math.hypot(x - (ax + vx * t), z - (az + vz * t));
};
const rngOf = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

test('rejilla de paredes: incluye todas las que están a menos de 1 m, en su orden', () => {
  const rng = rngOf(11);
  for (const course of [raceCourse({ slot: 0 }), ...COURSES]) {
    const segs = segmentsOf(course);
    if (segs.length < WALL_GRID_MIN) {
      assert.equal(nearWalls(segs, 0, 0), segs, `${course.name}: con pocas paredes devuelve todas`);
      continue;
    }
    const xs = segs.flatMap(([a, b]) => [a[0], b[0]]), zs = segs.flatMap(([a, b]) => [a[1], b[1]]);
    const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    for (let i = 0; i < 400; i++) {
      const x = x0 + rng() * (x1 - x0), z = z0 + rng() * (z1 - z0);
      const near = nearWalls(segs, x, z);
      const need = segs.filter((s) => dist(x, z, s) < 1);
      for (const s of need) assert.ok(near.includes(s), `${course.name}: falta una pared a ${dist(x, z, s).toFixed(2)} m`);
      const idx = near.map((s) => segs.indexOf(s));
      assert.deepEqual(idx, [...idx].sort((a, b) => a - b), 'orden de siempre');
    }
  }
});

test('carrera: una bola sigue rebotando en las paredes con la rejilla (no se sale del circuito)', () => {
  const course = raceCourse({ slot: 0 });
  const segs = segmentsOf(course);
  assert.ok(segs.length >= WALL_GRID_MIN);
  const rng = rngOf(5);
  for (let shot = 0; shot < 20; shot++) {
    const ball = { x: course.tee[0], z: course.tee[1], vx: (rng() - 0.5) * 40, vz: (rng() - 0.5) * 40 };
    for (let i = 0; i < 1500; i++) step(course, segs, ball, i * DT, DT);
    // sigue dentro de la caja del circuito (con las paredes, no puede salir)
    assert.ok(ball.x > -40 && ball.x < 40 && ball.z > -25 && ball.z < 25, `bola fuera: ${ball.x.toFixed(1)}, ${ball.z.toFixed(1)}`);
  }
});
