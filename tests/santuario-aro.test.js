import test from 'node:test';
import assert from 'node:assert/strict';
import { COURSES } from '../src/game/courses.js';
import * as P from '../src/game/physics.js';
import { nodeFlags } from '../src/game/render/courseModelRules.js';

const hole = COURSES.find((c) => c.name === 'El Santuario Celestial');
const course = { ...hole, spinners: [], movers: [] };
const segs = P.segmentsOf(course);

// Dispara desde el tee con un ángulo y una potencia, y devuelve el golpe más alto que la bola hace al pasar por el aro
// (z 14,6) y si la toca alguna vez.
function shoot(x, yaw, power) {
  const ball = { x, z: 20.2, vx: 0, vz: 0, ...P.shotVelocity(yaw, power) };
  let touched = 0, atRing = null;
  for (let i = 0; i < 120 * 12 && P.isMoving(ball); i++) {
    const r = P.step(course, segs, ball, 0, P.DT);
    if (r.hit > 0.05) touched += 1;
    if (!atRing && ball.z <= 14.6 && ball.air) atRing = { x: ball.x, y: ball.air.y };
  }
  return { touched, atRing };
}

test('el aro: 20 tubos de aro y 4 de alas, todos en el plano z 14,6 y sobre el vacío', () => {
  const rods = course.rods;
  assert.equal(rods.length, 24);
  for (const rd of rods) {
    assert.equal(rd.a[1], 14.6);
    assert.equal(rd.b[1], 14.6);
    assert.ok(rd.r > 0 && rd.r < 0.1);
    assert.ok(Math.max(rd.a[2], rd.b[2]) < 1.8, 'el aro no sube de 1,8 m');
  }
});

test('el labio del aro tiene el mismo salto que El Abismo (sin tope de velocidad)', () => {
  const ring = course.ramps.find((r) => r.z === 16.6);
  assert.ok(ring, 'el labio del aro existe');
  assert.equal(ring.maxV, undefined, 'sin maxV: el salto no se recorta');
  assert.equal(ring.lift, 0.42, 'mismo lift por defecto que las rampas de El Abismo');
});

test('la bola que pasa por el centro del aro no lo choca', () => {
  const { touched, atRing } = shoot(0, 0, 0.78);
  assert.equal(touched, 0, 'no toca el aro en el centro');
  assert.ok(atRing && atRing.y > 0.3 && atRing.y < 1.2, `pasa a una altura razonable (${atRing?.y})`);
});

test('la bola desviada hacia el aro choca con su tubo', () => {
  const { touched } = shoot(-0.6, 0, 0.78);
  assert.ok(touched > 0, 'el choque con el tubo del aro existe');
});

test('nodeFlags: el oro del aro gira (anim_spin) y las alas no', () => {
  assert.equal(nodeFlags('anim_spin_ring').kind, 'spin');
  assert.equal(nodeFlags('anim_spin_ring').anim, true);
  assert.equal(nodeFlags('vis_ring_wings').kind, null);
});
