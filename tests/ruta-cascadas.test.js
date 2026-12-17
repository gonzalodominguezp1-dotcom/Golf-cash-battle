import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COURSES } from '../src/game/courses.js';
import { DT, isMoving, segmentsOf, shotVelocity, step } from '../src/game/physics.js';
import { ballPose, groundHeight, hasRelief } from '../src/game/render/terrain.js';

const c = COURSES.find((x) => x.name === 'La Ruta de las Cascadas');
const segs = segmentsOf(c);
const still = { ...c, spinners: [], movers: [] };

/** Golpe desde (x, z): dónde para, si entra, si se pierde (agua o vacío) y si rebota en el roble. */
function shot([x, z], yaw, power) {
  const b = { x, z, vx: 0, vz: 0, ...shotVelocity(yaw, power) };
  let tree = false;
  for (let t = 1; isMoving(b) && t < 120 * 25; t++) {
    const r = step(still, segs, b, 0, DT);
    if (r.tree >= 0) tree = true;
    if (r.sunk) return { sunk: true, tree };
    if (r.lava) return { lost: true, tree };
  }
  return { x: b.x, z: b.z, tree };
}

test('la ruta baja por terrazas: salida a 3 m, valle a 0 y el hoyo a 1 m', () => {
  assert.ok(hasRelief(c));
  assert.equal(groundHeight(c, ...c.tee), 3);
  assert.equal(groundHeight(c, 1, 14.9), 2.2);
  assert.equal(groundHeight(c, -9.5, 10.5), 1.2);
  assert.equal(groundHeight(c, 8, 3.5), 0);
  assert.ok(Math.abs(groundHeight(c, -3, 0) - 1) < 1e-9);
  // el hoyo está en un embudo, un poco por debajo de la terraza
  const hc = groundHeight(c, ...c.cup);
  assert.ok(hc < 1 && hc > 0.6, `hoyo a ${hc}`);
});

test('las cuestas empalman con sus terrazas sin escalón', () => {
  for (const s of c.slopes) {
    const len = s.dir[0] !== 0 ? s.w : s.d;
    // pie (abajo) y labio (arriba), un pelo por dentro y por fuera
    const foot = [s.x + s.dir[0] * (len / 2), s.z + s.dir[1] * (len / 2)];
    const lip = [s.x - s.dir[0] * (len / 2), s.z - s.dir[1] * (len / 2)];
    for (const [x, z] of [foot, lip]) {
      const a = groundHeight(c, x + s.dir[0] * 0.02, z + s.dir[1] * 0.02);
      const b = groundHeight(c, x - s.dir[0] * 0.02, z - s.dir[1] * 0.02);
      assert.ok(Math.abs(a - b) < 0.02, `${c.name}: escalón de ${(a - b).toFixed(3)} m en (${x}, ${z})`);
    }
  }
});

test('la última cuesta se sube: floja, la bola vuelve rodando al valle', () => {
  const weak = shot([3, 0], -Math.PI / 2, 0.3);
  assert.ok(!weak.sunk && weak.x > 1.9, `para en ${weak.x}`);
  const strong = shot([3, 0], -Math.PI / 2, 0.75);
  assert.ok(strong.sunk || strong.x < -1, `para en ${strong.x}`);
});

test('atajo 1: desde la salida, la rampa salta el vacío hasta el segundo tramo (bien medido)', () => {
  const ok = shot(c.tee, 0, 0.78);
  assert.ok(!ok.lost && ok.z > 12.3 && ok.z < 15.7, `para en ${ok.x}, ${ok.z}`);
  assert.ok(shot(c.tee, 0, 0.5).lost, 'flojo cae al vacío');
  assert.ok(shot(c.tee, 0, 1).lost, 'a tope se pasa');
});

test('atajo 2: rebotando en el roble a tope la bola cae junto al hoyo (y hasta entra)', () => {
  const from = [0.2, 8.4];
  const ace = shot(from, 0.02, 0.98);
  assert.ok(ace.sunk && ace.tree, 'hoyo en uno por el roble');
  // recta a media fuerza cae en la cuesta de subida y vuelve al valle
  const mid = shot(from, 0, 0.8);
  assert.ok(!mid.lost && mid.x > 1.9 && mid.z < 1.7, `para en ${mid.x}, ${mid.z}`);
});

test('en el aire la bola pasa poco a poco de la altura del salto a la de la caída', () => {
  const b = { x: c.tee[0], z: c.tee[1], vx: 0, vz: 0, ...shotVelocity(0, 0.78) };
  const ys = [];
  for (let t = 1; isMoving(b) && t < 120 * 10; t++) {
    step(still, segs, b, 0, DT);
    if (b.air && b.air.lx !== undefined) ys.push(ballPose(c, b).y);
    else if (ys.length) break;
  }
  assert.ok(ys.length > 20);
  for (let i = 1; i < ys.length; i++) assert.ok(Math.abs(ys[i] - ys[i - 1]) < 0.15, `tirón de ${(ys[i] - ys[i - 1]).toFixed(2)} m`);
  assert.ok(ys.at(-1) < ys[0], 'cae a un tramo más bajo');
});
