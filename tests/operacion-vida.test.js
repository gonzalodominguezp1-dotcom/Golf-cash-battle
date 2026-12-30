// Lo que se mueve en La Gran Operación: la bilis hierve, el corazón late con el monitor y los pulmones respiran.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { COURSE_SLOTS } from '../src/game/courses.js';
import { BEAT, BILE, BREATH, bileSpots, breathing, bubbleAt, darVidaOperacion, heartbeat } from '../src/game/render/assets/vidaOperacion.js';

const course = COURSE_SLOTS.find((c) => c?.name === 'La Gran Operación');
const inPoly = (poly, x, z) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [ax, az] = poly[i], [bx, bz] = poly[j]; if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) c = !c; } return c; };
const modelo = () => {
  const root = new THREE.Group();
  for (const name of ['nocast_luz_acido', 'nocast_luz_burbujas', 'nocast_luz_pulso', 'nocast_pulmones', 'nocast_corazon', 'vis_arterias', 'vis_asas']) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial());
    m.name = name;
    root.add(m);
  }
  return root;
};

test('cada burbuja crece, revienta y vuelve a salir', () => {
  for (let i = 0; i < BILE.high; i++) {
    let last = bubbleAt(i, 0).r, pops = 0, k = null;
    for (let t = 0; t < 12; t += 1 / 60) {
      const b = bubbleAt(i, t);
      assert.ok(b.r >= 0 && b.r < 0.3 && b.r - last < 0.12, `burbuja ${i} en t=${t.toFixed(2)}`); // solo encoge de golpe al reventar
      if (last > 0 && b.r === 0) pops++;
      last = b.r; k = b.k;
    }
    assert.ok(pops >= 3 && k !== null, `burbuja ${i}: ${pops}`);
  }
});

test('las burbujas salen dentro del foso, sin tocar su borde', () => {
  const spots = bileSpots(course);
  assert.ok(spots.length >= 40, `${spots.length}`);
  for (const [x, z] of spots) assert.ok(inPoly(course.pits[0].poly, x, z) && inPoly(course.outline, x, z));
});

test('el corazón late una vez por pico del monitor y los pulmones van y vienen sin saltos', () => {
  for (const [f, period, jump] of [[heartbeat, BEAT, 0.3], [breathing, BREATH, 0.05]]) {
    let lo = 1, hi = 0, last = f(0);
    for (let t = 0; t < period * 3; t += 1 / 60) { const v = f(t); assert.ok(Math.abs(v - last) < jump); assert.ok(Math.abs(v - f(t + period)) < 1e-6); lo = Math.min(lo, v); hi = Math.max(hi, v); last = v; }
    assert.ok(lo < 0.02 && hi > 0.95, `${lo} ${hi}`);
  }
  assert.ok(heartbeat(BEAT / 2 - 0.02) < 0.01 && heartbeat(BEAT / 2 + 0.09) > 0.95, 'justo tras el pico');
});

test('solo cobra vida su modelo; con movimiento reducido se queda quieto', () => {
  assert.equal(darVidaOperacion(new THREE.Group(), course), null);
  for (const still of [false, true]) {
    const root = modelo(), vida = darVidaOperacion(root, course, { level: 'medium', still }), b = vida.group.getObjectByName('bilis-burbujas'), foto = () => b.instanceMatrix.array.slice();
    assert.ok(!root.getObjectByName('nocast_luz_burbujas').visible);
    const antes = foto();
    vida.update(1.3, null, null);
    assert.equal(foto().some((v, i) => v !== antes[i]), !still);
    assert.ok(b.instanceMatrix.array.every(Number.isFinite));
    vida.dispose();
    assert.equal(vida.group.parent, null);
  }
});
