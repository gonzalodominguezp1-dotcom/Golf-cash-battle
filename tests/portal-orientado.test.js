// Portal con salida orientada (`face`): conserva la rapidez y sale hacia face. Lo usa El Umbral Rúnico, donde se entra
// hacia el norte y se sale hacia el sur. Sin `face`, los portales de siempre no cambian ni un bit.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DT, PORTAL_MIN_EXIT, isMoving, portalAt, segmentsOf, shotVelocity, step } from '../src/game/physics.js';

const hyp = (x, z) => Math.sqrt(x * x + z * z);
/** Campo llano de 40 x 60 con un portal de (0, 0) a (10, -20). */
const field = (extra = {}, more = {}) => ({
  outline: [[-20, -30], [20, -30], [20, 30], [-20, 30]], tee: [0, 3], cup: [-15, 25], walls: [], bumpers: [], sand: [], spinners: [],
  portals: [{ a: [0, 0], b: [10, -20], r: 0.8, ...extra }], ...more,
});
/** Tira desde (x, z) con velocidad (vx, vz): cada cruce, con la bola antes y después, y dónde para. */
function run(course, x, z, vx, vz, maxTicks = 120 * 30) {
  const segs = segmentsOf(course), ball = { x, z, vx, vz }, crossings = [], trail = [];
  let t = 0;
  do {
    const before = { ...ball };
    const r = step(course, segs, ball, ++t * DT, DT);
    trail.push([ball.x, ball.z, ball.vx, ball.vz]);
    if (r.portal >= 0) crossings.push({ before, after: { ...ball } });
  } while (isMoving(ball) && t < maxTicks);
  return { ball, crossings, trail, t };
}

test('face: sale por b con la misma rapidez y mirando a face, entre por donde entre', () => {
  for (const face of [[0, 1], [1, 0], [-1, 0], [0.6, 0.8]]) {
    for (const speed of [3, 6, 9, 13]) {
      for (const deg of [-25, 0, 25, 90, 180]) {
        const a = (deg * Math.PI) / 180, dx = Math.sin(a), dz = -Math.cos(a);
        const course = field({ face });
        const { crossings } = run(course, -dx * 1.2, -dz * 1.2, dx * speed, dz * speed);
        assert.equal(crossings.length, 1, `face ${face}, ${speed} m/s, ${deg}°`);
        // la rapidez justo antes de cruzar: la del mismo paso sin face
        const plain = run(field(), -dx * 1.2, -dz * 1.2, dx * speed, dz * speed).crossings[0].after;
        const { after } = crossings[0], v = hyp(plain.vx, plain.vz);
        assert.deepEqual([after.x, after.z], [10, -20]);
        assert.ok(Math.abs(hyp(after.vx, after.vz) - v) < 1e-12);
        assert.ok(Math.abs(after.vx - face[0] * v) < 1e-12 && Math.abs(after.vz - face[1] * v) < 1e-12);
      }
    }
  }
});

test('face: la que entra casi parada sale con la rapidez mínima, se aparta de b y acaba quieta', () => {
  const course = field({ face: [0, 1] });
  // justo fuera del borde, con lo mínimo para entrar
  const { ball, crossings } = run(course, 0, 0.8004, 0, -0.12);
  assert.equal(crossings.length, 1);
  assert.equal(crossings[0].after.vx, 0);
  assert.equal(crossings[0].after.vz, PORTAL_MIN_EXIT);
  assert.ok(!isMoving(ball));
  assert.ok(ball.x === 10 && ball.z > -20 + 0.5 && ball.z < -20 + 1.2, `para en ${ball.z}`);
  assert.equal(portalAt(course, ball.x, ball.z), -1);
});

test('face: una bola quieta que un bloque mete en el portal tampoco se queda en él', () => {
  const course = field({ face: [0, 1] }), ball = { x: 0, z: 0.3, vx: 0, vz: 0 };
  const r = step(course, segmentsOf(course), ball, DT, DT);
  assert.equal(r.portal, 0);
  assert.deepEqual(ball, { x: 10, z: -20, vx: 0, vz: PORTAL_MIN_EXIT });
});

test('sin face: trayectoria idéntica, bit a bit, a la de antes (posición nueva, velocidad intacta)', () => {
  for (const [yaw, power] of [[0, 0.3], [0.1, 0.6], [-0.15, 1], [0.02, 0.25]]) {
    const { vx, vz } = shotVelocity(yaw, power);
    const { trail, crossings } = run(field(), 0, 3, vx, vz);
    assert.equal(crossings.length, 1);
    // referencia: el mismo tiro en un campo sin portal, que se lleva a b a mano en el paso del cruce
    const open = field({}, { portals: [] }), segs = segmentsOf(open), ball = { x: 0, z: 3, vx, vz };
    let jumped = false;
    for (let i = 0; i < trail.length; i++) {
      step(open, segs, ball, (i + 1) * DT, DT);
      if (!jumped && ball.x * ball.x + ball.z * ball.z < 0.64) {
        jumped = true;
        ball.x = 10;
        ball.z = -20;
      }
      assert.deepEqual([ball.x, ball.z, ball.vx, ball.vz], trail[i], `paso ${i}`);
    }
    assert.ok(jumped);
  }
});

test('un tubo (out) no hace caso de face', () => {
  const a = run(field({ out: [0, 1], tube: true }), 0, 3, 0, -6), b = run(field({ out: [0, 1], tube: true, face: [1, 0] }), 0, 3, 0, -6);
  assert.deepEqual(a.trail, b.trail);
});

test('la física sigue sin funciones que cambian según el motor', () => {
  const code = readFileSync(new URL('../src/game/physics.js', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(code, /Math\.(sin|cos|tan|atan2?|hypot|pow|exp|log)\b/);
});
