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

test('hoyo en uno rebotando en el roble: casi remoto pero alcanzable', () => {
  const aces = [];
  let tries = 0;
  for (let yaw = 1.2; yaw <= 1.95; yaw += 0.004) {
    for (let p = 0.4; p <= 1; p += 0.01) {
      tries++;
      const r = shoot(yaw, p);
      if (r.sunk) aces.push(r);
    }
  }
  assert.ok(aces.length >= 5, `solo ${aces.length} hoyos en uno`);
  // ventana mínima: el hoyo en uno es casi remoto (el hoyo está a ras, sin embudo), pero posible
  const yaws = aces.map((a) => a.q.yaw);
  assert.ok(Math.max(...yaws) - Math.min(...yaws) > 0.004, 'la ventana de dirección es demasiado estrecha');
  // todos pasan por el roble: sin él no se llega al rincón del hoyo
  assert.ok(aces.every((a) => a.tree));
  // pero no es regalado: la mayoría de tiros por la rampa no entran
  assert.ok(aces.length / tries < 0.15, `${aces.length}/${tries} entran: demasiado fácil`);
  // el servidor lo cuenta igual: 1 golpe
  const [a] = aces;
  const r = replayHole(c, [{ tick: 10, ...a.q }], { maxStrokes: 1 });
  assert.ok(r.ok && r.strokes === 1, JSON.stringify(r));
});

test('la cámara sale mirando al camino largo, no a la rampa', () => {
  assert.equal(c.aimYaw, 0);
  assert.ok(c.tee[0] < -2, 'la salida está a la izquierda');
});

test('si la bola no da en el roble, cae fuera y vuelve a la salida', () => {
  // tiro a la rampa apuntando por delante del roble
  const r = shoot(1.48, 0.95);
  assert.ok(!r.sunk && !r.tree && r.outside);
});

test('sin el roble no hay hoyo en uno: la arena de la entrada frena los tiros de banda', () => {
  let aces = 0;
  for (let yaw = 0.3; yaw < 0.5; yaw += 0.004) {
    for (const t0 of [0, 37, 211]) {
      const ball = { x: c.tee[0], z: c.tee[1], vx: 0, vz: 0, ...shotVelocity(yaw, 1) };
      for (let t = t0 + 1; isMoving(ball) && t < t0 + 120 * 30; t++) if (step(c, segs, ball, t * DT, DT).sunk) { aces++; break; }
    }
  }
  assert.equal(aces, 0);
});
