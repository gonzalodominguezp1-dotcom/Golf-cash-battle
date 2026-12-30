// La entrada de La Gran Operación: el asterisco que se abre y se cierra, su fondo negro y la vuelta a la luz.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { COURSE_SLOTS } from '../src/game/courses.js';
import { BALL_R, DT, segmentsOf, step, windmillBlocks } from '../src/game/physics.js';
import { THEME_DECOR } from '../src/game/themeDecor.js';
import { ASTERISK, VEIL, asteriskOpen, makeAsterisk, skinPoint } from '../src/game/render/assets/asterisco.js';

const course = COURSE_SLOTS.find((c) => c?.name === 'La Gran Operación');
const [wm] = course.windmills, style = THEME_DECOR.operacion.mill;
const make = (o = {}) => makeAsterisk(wm, { lift: 0.9, style, ...o });

test('se cierra solo cuando la física cierra el paso, y se mueve sin saltos', () => {
  let last = asteriskOpen(wm, 0), full = 0;
  for (let t = 0; t < 30; t += 1 / 60) {
    const o = asteriskOpen(wm, t);
    assert.equal(o === 0, windmillBlocks(wm, t), `t=${t.toFixed(2)}`);
    assert.ok(Math.abs(o - last) < 0.12, `salto en t=${t.toFixed(2)}`);
    if (o > 0.99) full++;
    last = o;
  }
  assert.ok(full > 30 * 60 * 0.35, 'pasa abierto buena parte del ciclo');
});

test('abierto, la bola cabe por todo el ancho del paso; cerrado, no queda agujero', () => {
  const p = new THREE.Vector3();
  let halfAtBall = 0, hole = 0;
  for (let i = 0; i < 720; i++) {
    const a = (i / 720) * Math.PI * 2;
    skinPoint(a, 0, 1, p);
    if (Math.abs(p.y + ASTERISK.y - BALL_R) < 0.02) halfAtBall = Math.max(halfAtBall, Math.abs(p.x));
    hole = Math.max(hole, skinPoint(a, 0, 0, p).setZ(0).length());
  }
  assert.ok(halfAtBall > wm.w / 2 - 0.03, `${halfAtBall}`);
  assert.ok(hole < 0.03, `${hole}`);
});

test('es la única entrada al cuerpo: cerrado, ningún tiro lo cruza', () => {
  const shut = { ...course, windmills: [{ ...wm, speed: 0 }] }, segs = segmentsOf(shut);
  for (let k = 0; k < 240; k++) {
    const yaw = ((k % 40) / 39 - 0.5) * 1.6, v = 5 + (k % 6) * 1.6;
    const ball = { x: ((k % 5) - 2) * 0.4, z: 23, vx: Math.sin(yaw) * v, vz: -Math.cos(yaw) * v };
    for (let i = 0; i < 700; i++) { step(shut, segs, ball, i * DT, DT); assert.ok(ball.z > wm.gateZ - 0.1, `tiro ${k}`); }
  }
});

test('al entrar, la pantalla se pone negra y se aclara; fuera y al empezar dentro, no', () => {
  const a = make(), cam = new THREE.Vector3(0, 3, 22), dark = () => a.veil.material.uniforms.uDark.value;
  a.update(1, { x: 0, z: 18 }, cam);
  assert.ok(a.front.visible && !a.veil.visible);
  let t = 1, peak = 0, last = 9;
  for (let i = 0; i < 180; i++) {
    a.update((t += 1 / 60), { x: 0, z: 16 }, cam);
    if (i / 60 > VEIL.dark + VEIL.hold + 0.05) { assert.ok(dark() <= last + 1e-9, 'solo se aclara'); last = dark(); }
    peak = Math.max(peak, dark());
  }
  assert.ok(peak > 0.98 && !a.veil.visible && !a.front.visible);
  a.update(t + 0.02, { x: 0, z: 25 }, cam);
  assert.ok(a.front.visible && !a.veil.visible, 'de vuelta a la cama, el paño está otra vez');
  const b = make();
  b.update(3, { x: 0, z: 0 }, cam);
  assert.ok(!b.veil.visible && !b.front.visible);
  a.dispose(); b.dispose();
});

test('con la bola dentro, quien mira atrás ve la compuerta abrirse y cerrarse', () => {
  const a = make(), ball = { x: 0, z: 13 }, inside = new THREE.Vector3(0, 2.4, 10), skin = a.inner.getObjectByName('asterisco-mucosa');
  const period = (Math.PI * 2) / wm.blades / wm.speed, seen = new Set(), radius = () => Math.hypot(skin.geometry.attributes.position.getX(0), skin.geometry.attributes.position.getY(0));
  a.update(0, ball, inside);
  for (let t = 0; t < period * 2; t += 1 / 60) {
    a.update(t, ball, inside);
    assert.ok(a.inner.visible && a.front.visible, `t=${t.toFixed(2)}`);
    seen.add(windmillBlocks(wm, t) ? 'cerrada' : radius() > 0.9 ? 'abierta' : 'media');
  }
  assert.equal(seen.size, 3);
  assert.ok(radius() >= 0 && skin.geometry === a.front.getObjectByName('asterisco-piel').geometry, 'las dos caras se mueven a la vez');
  // la cámara detrás del paño y la bola dentro: no se tapa la bola; desde muy arriba no estorba y se ve
  a.update(20, ball, new THREE.Vector3(0, 3, 20));
  assert.ok(!a.front.visible && !a.inner.visible);
  a.update(20.02, ball, new THREE.Vector3(0, 40, 24));
  assert.ok(a.front.visible);
  a.dispose();
});

test('avisa una vez por cierre', () => {
  let hits = 0;
  const a = make({ onHit: () => hits++, level: 'low' }), period = (Math.PI * 2) / wm.blades / wm.speed;
  for (let t = 0; t < period * 5 - 0.7; t += 1 / 60) a.update(t, null, null);
  assert.equal(hits, 4);
  a.dispose();
});
