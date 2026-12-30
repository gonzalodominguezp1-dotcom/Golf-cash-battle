// El latido que sale del hoyo de La Gran Operación.
import test from 'node:test';
import assert from 'node:assert/strict';
import { COURSE_SLOTS } from '../src/game/courses.js';
import { CUP_R } from '../src/game/physics.js';
import { THEME_DECOR } from '../src/game/themeDecor.js';
import { CUP_PULSE, CUP_PULSE_MAX, makeCupPulse, pulseRadius } from '../src/game/render/assets/pulsoHoyo.js';
import { BEAT, heartbeat } from '../src/game/render/assets/vidaOperacion.js';

const style = THEME_DECOR.operacion.cupPulse, course = COURSE_SLOTS.find((c) => c?.name === 'La Gran Operación');

test('la onda sale del filo del hoyo y solo va hacia fuera', () => {
  assert.equal(pulseRadius(0, style.r), CUP_R);
  let last = CUP_R;
  for (let a = 0.02; a < CUP_PULSE.life; a += 0.02) { const r = pulseRadius(a, style.r); assert.ok(r > last && r <= style.r); last = r; }
  assert.ok(Math.abs(pulseRadius(CUP_PULSE.life, style.r) - style.r) < 1e-9);
});

test('late con el corazón y el monitor: la onda nace cuando empieza el latido', () => {
  assert.equal(style.beat, BEAT);
  const p = makeCupPulse({ level: 'high', style }), u = p.group.children[0].material.uniforms.uT;
  p.update(BEAT / 2);
  assert.ok(u.value % 1 < 1e-9 && heartbeat(BEAT / 2 + 0.09) > 0.95);
  p.update(3.25);
  assert.ok(Math.abs(u.value - (3.25 / BEAT - 0.5)) < 1e-9);
  p.dispose();
});

test('lámina pegada al suelo que no tapa el hoyo ni la bola; más calmada con movimiento reducido', () => {
  const drape = (x, z) => 0.1 * x - 0.05 * z;
  for (const level of ['low', 'medium', 'high']) {
    const p = makeCupPulse({ level, style, drape }), [m] = p.group.children, a = m.geometry.attributes.position;
    for (let k = 0; k < a.count; k++) {
      const r = Math.hypot(a.getX(k), a.getZ(k));
      assert.ok(r > CUP_R - 1e-6 && r < style.r + 1e-6 && Math.abs(a.getY(k) - drape(a.getX(k), a.getZ(k)) - 0.007) < 1e-6);
    }
    assert.ok(m.material.transparent && !m.material.depthWrite && m.renderOrder < 0 && m.material.uniforms.uStrength.value <= CUP_PULSE_MAX);
    p.dispose();
  }
  const normal = makeCupPulse({ level: 'low', style }), calm = makeCupPulse({ level: 'low', style, still: true }), g = (p) => p.group.children[0].material.uniforms;
  normal.update(8); calm.update(8);
  assert.ok(g(calm).uT.value < g(normal).uT.value / 2 && g(calm).uStrength.value < g(normal).uStrength.value);
});

test('es la única animación del hoyo: nada gira a su alrededor', () => {
  const d = THEME_DECOR.operacion;
  assert.ok(!d.cupSouls && !d.cupSwirl);
  // cabe en el corazón: no se sale por la escotadura
  assert.ok(course.outline.every(([x, z]) => Math.hypot(x - course.cup[0], z - course.cup[1]) > style.r));
});
