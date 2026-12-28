// La Mansión Encantada (hoyo 29, índice 28). El trazado sale de 01-TOOLS/blender/mansion/trazado.py, así que aquí no
// se fijan coordenadas salvo las de los dos saltos que se simulan.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { COURSE_SLOTS, MATCH_COURSE_COUNT } from '../src/game/courses.js';
import { DT, inPit, isMoving, segmentsOf, shotVelocity, step } from '../src/game/physics.js';

const index = COURSE_SLOTS.findIndex((c) => c?.name === 'La Mansión Encantada');
const course = COURSE_SLOTS[index];
const trazado = JSON.parse(readFileSync(new URL('../01-TOOLS/blender/mansion/trazado.json', import.meta.url), 'utf8'));
const GLB = new URL('../public/models/mansion-blender.glb', import.meta.url);

/** Tira desde (x, z) y sigue la bola hasta que para o cae. */
function shoot(x, z, yaw, power, each) {
  const segs = segmentsOf(course), ball = { x, z, ...shotVelocity(yaw, power) };
  let pit = false;
  for (let i = 1; i <= 120 * 20 && (i === 1 || isMoving(ball)); i++) {
    const r = step(course, segs, ball, i * DT, DT);
    each?.(r, ball);
    if (r.pit || r.lava || r.sunk) {
      pit = !!r.pit;
      break;
    }
  }
  return { x: ball.x, z: ball.z, pit };
}

test('courses.js lleva el mismo hoyo que trazado.json (trazado.py --courses)', () => {
  assert.deepEqual(course, trazado);
});

test('es el hoyo 29 (índice 28), el último, en mesas, par 14 y máximo 25', () => {
  assert.equal(index, 28);
  assert.equal(index, COURSE_SLOTS.length - 1);
  assert.ok(index < MATCH_COURSE_COUNT, 'entra en el sorteo de las mesas');
  assert.ok(!course.mapsOnly);
  assert.deepEqual([course.par, course.maxStrokes], [14, 25]);
});

test('el árbol de rebote está dentro de un foso', () => {
  for (const t of course.trees) assert.ok(inPit(course, t.x, t.z), `(${t.x}, ${t.z})`);
});

test('atajo: rampa y rebote en el árbol dejan la bola al otro lado del foso', () => {
  let ok = false;
  for (let deg = -20; deg <= 20 && !ok; deg += 0.5) {
    let tree = false;
    const end = shoot(2.4, 14.6, -Math.PI / 2 + (deg * Math.PI) / 180, 1, (r) => (tree ||= r.tree >= 0));
    ok = tree && !end.pit && end.z < 11.4 && end.x > -2.4;
  }
  assert.ok(ok);
});

test('puente roto: desde el oeste se cruza saltando con alguna potencia', () => {
  const [ramp] = course.ramps;
  const crosses = (power) => {
    const end = shoot(-8.8, 7.2, Math.PI / 2, power);
    return !end.pit && end.x > ramp.x + ramp.w;
  };
  assert.ok(Array.from({ length: 41 }, (_, i) => 0.6 + i * 0.01).some(crosses));
});

test('el modelo de Blender es ligero', () => {
  assert.equal(course.model.url, '/models/mansion-blender.glb');
  assert.ok(existsSync(GLB));
  assert.ok(statSync(GLB).size <= 5 * 1024 * 1024);
  const buf = readFileSync(GLB);
  const json = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString('utf8'));
  const count = (p) => json.accessors[p.indices ?? p.attributes.POSITION].count / 3;
  const tris = json.meshes.reduce((a, m) => a + m.primitives.reduce((b, p) => b + count(p), 0), 0);
  assert.ok(tris <= 150000, `${tris} triángulos`);
});
