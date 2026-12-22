// La Galaxia Arcoíris: una sola cinta de la salida al núcleo. Se comprueba que se puede jugar (salto, corte, looping,
// bordes), que la copia de Blender (layout.json) es la misma pista y que el modelo no se pasa de peso.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { COURSES, COURSE_SLOTS, MATCH_COURSE_COUNT } from '../src/game/courses.js';
import { inPit, insidePoly, isMoving, segmentsOf, shotVelocity, step } from '../src/game/physics.js';
import { groundHeight } from '../src/game/render/terrain.js';

const index = COURSE_SLOTS.findIndex((c) => c?.name === 'La Galaxia Arcoíris');
const course = COURSE_SLOTS[index];
const segs = segmentsOf(course);
const layout = JSON.parse(readFileSync(new URL('../01-TOOLS/blender/galaxia/layout.json', import.meta.url), 'utf8'));
const GLB = new URL('../public/models/galaxia-blender.glb', import.meta.url);

/** Tira desde (x, z) y devuelve dónde para y qué le ha pasado. */
function shoot(x, z, yaw, power, t0 = 0) {
  const ball = { x, z, ...shotVelocity(yaw, power) };
  const seen = { air: false, burned: false, loop: false };
  for (let i = 0; i < 120 * 25; i++) {
    const r = step(course, segs, ball, t0 + i / 120, 1 / 120);
    if (ball.air) seen.air = true;
    if (ball.track) seen.loop = true;
    if (r?.lava) seen.burned = true;
    if (r?.sunk || !isMoving(ball)) break;
  }
  return { ball, ...seen };
}

test('es el hoyo 24 (índice 23), solo en Mapas, con par 12 y 20 golpes', () => {
  assert.equal(index, 23);
  assert.ok(course.mapsOnly && index >= MATCH_COURSE_COUNT);
  assert.equal(course.par, 12);
  assert.equal(course.maxStrokes, 20);
});

test('la física y Blender usan la misma pista', () => {
  assert.deepEqual(course.outline, layout.contorno);
  assert.deepEqual(course.pits.map((p) => p.poly), [...layout.bordes, layout.hueco, layout.labio]);
  assert.deepEqual(course.cup, layout.cup);
});

test('una sola cinta: la línea central va de la salida al hoyo por suelo firme, sin cortarse', () => {
  const on = layout.linea.filter(([x, z]) => insidePoly(course.outline, x, z) && !inPit(course, x, z));
  // lo único que se interrumpe es el hueco del corte, y la línea pasa por su paso estrecho
  assert.equal(on.length, layout.linea.length);
  const [x, z] = layout.linea.at(-1);
  assert.ok(Math.hypot(x - course.cup[0], z - course.cup[1]) < 0.05);
});

test('salida, hoyo y puntos de paso en suelo firme', () => {
  for (const [x, z] of [course.tee, course.cup, ...course.waypoints]) {
    assert.ok(insidePoly(course.outline, x, z) && !inPit(course, x, z), `(${x}, ${z})`);
  }
});

test('el salto: casi a tope vuela por encima de la ola y cae en el andén; más flojo, al vacío', () => {
  for (const power of [0.9, 0.95, 1]) {
    const s = shoot(2.6, 19, 0, power);
    assert.ok(s.air && !s.burned, `fuerza ${power}`);
    assert.ok(s.ball.z > 2.2 && s.ball.z < 6.5, `fuerza ${power}: para en z ${s.ball.z.toFixed(1)}`);
  }
  const weak = shoot(2.6, 19, 0, 0.8);
  assert.ok(weak.burned && Math.abs(weak.ball.z - 19) < 1e-6, 'floja: vuelve al sitio del golpe');
});

test('el corte: la rampa cruza el hueco y el paso de la derecha también sirve', () => {
  const jump = shoot(9.1, 2.6, 0, 0.7);
  assert.ok(jump.air && !jump.burned && jump.ball.z < -2.2, `rampa: z ${jump.ball.z.toFixed(1)}`);
  const side = shoot(10.55, 2, 0, 0.7);
  assert.ok(!side.air && !side.burned && side.ball.z < -2.2, `paso: z ${side.ball.z.toFixed(1)}`);
});

test('el looping: el acelerador da para la vuelta entera', () => {
  const s = shoot(-3.6, 3.56, Math.PI / 2, 0.5);
  assert.ok(s.loop, 'entra en el looping');
  assert.ok(s.ball.x > 2.8, `sale por el otro lado: x ${s.ball.x.toFixed(1)}`);
});

test('los bordes sin barandilla: la bola cae y vuelve al sitio del golpe', () => {
  const [x, z] = [0, 9.9];
  const s = shoot(x, z, 0, 0.4);
  assert.ok(s.burned);
  assert.ok(Math.hypot(s.ball.x - x, s.ball.z - z) < 1e-6);
});

test('alturas: la cinta no tiene escalones en ningún punto, tampoco junto a los bordes', () => {
  const firm = (x, z) => insidePoly(course.outline, x, z) && !inPit(course, x, z);
  for (let x = -10.5; x < 11.5; x += 0.15) for (let z = -14.5; z < 21; z += 0.15) {
    if (!firm(x, z)) continue;
    const h = groundHeight(course, x, z);
    for (const [ax, az] of [[x + 0.1, z], [x, z + 0.1]]) {
      if (firm(ax, az)) assert.ok(Math.abs(groundHeight(course, ax, az) - h) < 0.12, `escalón en (${x.toFixed(1)}, ${z.toFixed(1)})`);
    }
  }
  assert.ok(groundHeight(course, ...course.tee) > 0.8);
  assert.ok(groundHeight(course, 0.4, -7) > 2.5);
});

test('el modelo existe, con sus luces y texturas, y cabe en 150k triángulos y 4 MB', () => {
  assert.equal(course.model.url, '/models/galaxia-blender.glb');
  assert.ok(existsSync(GLB));
  assert.ok(statSync(GLB).size <= 4 * 1024 * 1024);
  const buf = readFileSync(GLB);
  const json = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString('utf8'));
  const count = (p) => json.accessors[p.indices ?? p.attributes.POSITION].count / 3;
  const tris = json.meshes.reduce((a, m) => a + m.primitives.reduce((b, p) => b + count(p), 0), 0);
  assert.ok(tris <= 150000, `${tris} triángulos`);
  assert.ok((json.images ?? []).length >= 3, 'la versión anterior se rechazó por no llevar texturas');
});
