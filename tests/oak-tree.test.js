import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DT, insidePoly, isMoving, quantizeShot, segmentsOf, shotVelocity, step } from '../src/game/physics.js';
import { replayHole } from '../src/game/replay.js';
import { COURSES } from '../src/game/courses.js';

const c = COURSES.find((x) => x.name === 'El Viejo Roble');
const segs = segmentsOf(c);

// tiro desde la salida: si emboca, si ha tocado el roble y si ha caído fuera
function shoot(yaw, power) {
  const q = quantizeShot(yaw, power);
  const ball = { x: c.tee[0], z: c.tee[1], vx: 0, vz: 0, ...shotVelocity(q.yaw, q.power) };
  let tree = false, outside = false;
  for (let t = 1; isMoving(ball) && t < 120 * 30; t++) {
    const r = step(c, segs, ball, t * DT, DT);
    if (r.tree >= 0) tree = true;
    if (r.outside) outside = true;
    if (r.sunk) return { sunk: true, tree, outside, q };
  }
  return { sunk: false, tree, outside, q };
}

test('el roble está fuera del campo, detrás de la valla', () => {
  for (const t of c.trees) assert.ok(!insidePoly(c.outline, t.x, t.z));
});

test('hoyo en uno rebotando en el roble: difícil pero posible', () => {
  const aces = [];
  let tries = 0;
  for (let yaw = 1.40; yaw <= 1.58; yaw += 0.002) {
    for (let p = 0.68; p <= 0.88; p += 0.008) {
      tries++;
      const r = shoot(yaw, p);
      if (r.sunk) aces.push(r);
    }
  }
  assert.ok(aces.length >= 10, `solo ${aces.length} hoyos en uno`);
  // todos pasan por el roble: sin él no se llega al rincón del hoyo
  assert.ok(aces.every((a) => a.tree));
  // pero no es regalado: la mayoría de tiros por la rampa no entran
  assert.ok(aces.length / tries < 0.15, `${aces.length}/${tries} entran: demasiado fácil`);
  // el servidor lo cuenta igual: 1 golpe
  const [a] = aces;
  const r = replayHole(c, [{ tick: 10, ...a.q }], { maxStrokes: 1 });
  assert.ok(r.ok && r.strokes === 1, JSON.stringify(r));
});

test('si la bola no da en el roble, cae fuera y vuelve a la salida', () => {
  // tiro a la rampa apuntando por delante del roble
  const r = shoot(1.75, 0.9);
  assert.ok(!r.sunk && !r.tree && r.outside);
});
