// La Fortaleza de los Espectros (hoyo 31, índice 30): trazado, rutas y obstáculos. El trazado sale de
// 01-TOOLS/blender/fortaleza/trazado.py: aquí las coordenadas se leen del hoyo.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COURSE_SLOTS, MATCH_COURSE_COUNT, MATCH_COURSE_IDS, TIEBREAK_POOL } from '../src/game/courses.js';
import { BALL_R, CUP_R, DT, inLava, inPit, insidePoly, isMoving, moverPos, segmentsOf, shotVelocity, step, windmillBlocks } from '../src/game/physics.js';
import { groundHeight } from '../src/game/render/terrain.js';

const index = COURSE_SLOTS.findIndex((c) => c?.name === 'La Fortaleza de los Espectros');
const course = COURSE_SLOTS[index];
const trazado = JSON.parse(readFileSync(new URL('../01-TOOLS/blender/fortaleza/trazado.json', import.meta.url), 'utf8'));
const segs = segmentsOf(course);
const [gate] = course.windmills, [ramp] = course.ramps, [cage] = course.portals;
const [doorA, doorB, pendA, pendB, ghost] = course.movers;
const POWERS = Array.from({ length: 46 }, (_, i) => 0.1 + i * 0.02);

/** Tira desde (x, z) en el instante t0 y sigue la bola hasta que para, cae o entra. */
function shoot(x, z, yaw, power, t0 = 0, c = course, s = segs) {
  const ball = { x, z, ...shotVelocity(yaw, power) };
  let lost = false, sunk = false, portal = false, minZ = z, maxZ = z;
  for (let i = 1; i <= 120 * 25 && (i === 1 || isMoving(ball)); i++) {
    const r = step(c, s, ball, t0 + i * DT, DT);
    if (r.portal >= 0) portal = true;
    minZ = Math.min(minZ, ball.z);
    maxZ = Math.max(maxZ, ball.z);
    if (r.lava || r.sunk) {
      lost = !!r.lava;
      sunk = !!r.sunk;
      break;
    }
  }
  return { x: ball.x, z: ball.z, lost, sunk, portal, minZ, maxZ };
}
const calm = { ...course, windmills: [], movers: [], spinners: [] }; // sin nada que se mueva
const NORTH = 0, SOUTH = Math.PI, WEST = -Math.PI / 2;
const some = (x, z, yaw, ok, c = calm) => POWERS.some((p) => ok(shoot(x, z, yaw, p, 0, c)));

test('courses.js lleva el mismo hoyo que trazado.json (trazado.py --courses)', () => {
  assert.deepEqual(course, trazado);
});

test('es el índice 30, el último, solo en Mapas: ni sorteo ni desempate', () => {
  assert.equal(index, 30);
  assert.equal(index, COURSE_SLOTS.length - 1);
  assert.equal(COURSE_SLOTS[29].name, 'El Barco del Kraken');
  assert.equal(course.mapsOnly, true);
  assert.equal(MATCH_COURSE_COUNT, 30);
  assert.ok(!MATCH_COURSE_IDS.includes(index) && !TIEBREAK_POOL.includes(course));
  assert.ok(course.maxStrokes > course.par && course.maxStrokes <= 40);
});

test('salida, hoyo y puntos de paso están en suelo firme', () => {
  for (const [x, z] of [course.tee, course.cup, ...course.waypoints]) {
    assert.ok(insidePoly(course.outline, x, z), `(${x}, ${z}) dentro`);
    assert.ok(!inLava(course, x, z) && !inPit(course, x, z), `(${x}, ${z}) seco`);
  }
});

test('alturas: mazmorra abajo, cima arriba, y las cuestas unen los niveles sin escalón', () => {
  const g = (x, z) => groundHeight(course, x, z);
  assert.ok(g(7.5, 0) < g(0, 15) && g(0, 15) < g(-2.6, -6));
  for (const s of course.slopes) {
    for (const e of [-1, 1]) {
      const z = s.z + (e * s.d) / 2;
      assert.ok(Math.abs(g(s.x, z - 0.02) - g(s.x, z + 0.02)) < 0.03, `cuesta en z ${z}`);
    }
  }
});

test('rastrillo: cada ciclo deja 2,5 s o más de paso y cerrado rebota', () => {
  let open = 0, best = 0, shut = 0;
  for (let t = 0; t < 20; t += DT) {
    if (windmillBlocks(gate, t)) { shut++; open = 0; } else best = Math.max(best, (open += DT));
  }
  assert.ok(best >= 2.5 && shut > 0);
  let tShut = 0;
  while (!windmillBlocks(gate, tShut + 0.15) || !windmillBlocks(gate, tShut)) tShut += 0.01;
  const c = { ...calm, windmills: [gate] };
  assert.ok(shoot(0, gate.gateZ + 1, NORTH, 0.5, tShut, c).minZ > gate.gateZ, 'cerrado');
  assert.ok(some(0, gate.gateZ + 1, NORTH, (e) => e.minZ < gate.gateZ - 2), 'abierto');
});

test('rejas, péndulos y espectro: siempre queda un paso de 0,6 m, y quien se mueve no se sale de su sitio', () => {
  const [x0, x1] = [-10.2, -7.8];
  for (let t = 0; t < 30; t += 0.05) {
    for (const d of [doorA, doorB]) {
      const { x } = moverPos(d, t), left = x - d.w / 2 - x0, right = x1 - (x + d.w / 2);
      assert.ok(left > -0.01 && right > -0.01);
      assert.ok(Math.max(left, right) - 0.15 >= 0.6, `reja: ${Math.max(left, right).toFixed(2)} m`);
    }
    for (const p of [pendA, pendB]) {
      const { z } = moverPos(p, t);
      const south = -13 - (z + p.d / 2), north = z - p.d / 2 - (-17.2 + 0.5); // hasta el muro y hasta los pilares
      assert.ok(south > 0 && north > 0);
      assert.ok(Math.max(south - 0.15, north) >= 0.6, 'por un lado del péndulo se pasa');
    }
    assert.ok(Math.abs(moverPos(ghost, t).x) + ghost.w / 2 < 4.5);
  }
});

test('galería y mazmorra: las dos llegan a la gran sala', () => {
  assert.ok(some(-9, 8, NORTH, (e) => !e.lost && e.z < -5));
  assert.ok(some(-9, -5.5, NORTH, (e) => !e.lost && e.z < -13.2));
  assert.ok(some(7.6, 8.8, NORTH, (e) => !e.lost && Math.abs(e.z) < 2.4), 'pasarela A');
  assert.ok(some(9.4, -1, NORTH, (e) => !e.lost && e.z < -13.2), 'pasarela B y cuesta');
  assert.ok(some(8.3, 8.8, NORTH, (e) => e.z < -5 && !e.lost), 'el tiro largo se ahorra el giro');
  assert.ok(some(7.6, 8.8, 0.35, (e) => e.lost), 'desviado cae al agua');
});

test('torre: se sube por la cuesta con fuerza o por la jaula, y sin fuerza la bola vuelve', () => {
  assert.ok(some(2.5, -11.4, SOUTH, (e) => !e.lost && e.z > -7), 'cuesta');
  const weak = shoot(2.5, -11.4, SOUTH, 0.25, 0, calm);
  assert.ok(weak.z < -10.5 && !weak.lost);
  const up = POWERS.map((p) => shoot(0, cage.a[1], WEST, p, 0, calm)).filter((e) => e.portal);
  assert.ok(up.length >= 5 && up.some((e) => !e.lost && e.z > -7.4), 'jaula');
});

test('puente: con fuerza se salta, flojo cae, y ninguna fuerza entra sola en el hoyo', () => {
  const ends = POWERS.map((p) => shoot(ramp.x, ramp.z - ramp.d / 2 - 0.35, SOUTH, p, 0, calm));
  assert.ok(ends.some((e) => e.lost), 'flojo');
  assert.ok(ends.filter((e) => !e.lost && e.z > 0.2).length >= 15, 'con fuerza');
  assert.ok(ends.every((e) => !e.sunk));
});

test('puente: el rodeo cruza rodando', () => {
  assert.ok(some(2.95, -5.8, SOUTH, (e) => !e.lost && e.z > 0.4 && e.z < 7.9));
});

test('cima: llana alrededor del hoyo, y se puede embocar', () => {
  const [cx, cz] = course.cup, h = groundHeight(course, cx, cz);
  for (let a = 0; a < 16; a++) for (const r of [0.3, 1, 2, 2.6]) assert.equal(groundHeight(course, cx + r * Math.cos(a * Math.PI / 8), cz + r * Math.sin(a * Math.PI / 8)), h);
  assert.ok(some(cx + 2, cz, WEST, (e) => e.sunk));
});

test('sin atajos: ningún golpe se salta una zona y ninguna bola se queda donde no hay salida', () => {
  // zonas en orden de juego; de cada una solo se llega a las vecinas
  const zone = (x, z) => (z > 20.8 ? 'calzada' : z > 9 ? 'patio' : z < -13 ? 'sala' : x < -7.7 ? 'galeria' : x > 6 ? 'mazmorra' : z < -5.4 ? 'torre' : z < 0.2 ? 'puente' : 'cima');
  const next = { calzada: ['patio'], patio: ['calzada', 'galeria', 'mazmorra'], galeria: ['patio', 'sala'], mazmorra: ['patio', 'sala'], sala: ['galeria', 'mazmorra', 'torre'], torre: ['sala', 'puente', 'cima'], puente: ['torre', 'cima'], cima: ['puente', 'torre'] };
  // un tiro largo puede cruzar dos zonas seguidas rodando; lo que no puede es pasar por encima de un muro
  const two = Object.fromEntries(Object.entries(next).map(([k, v]) => [k, new Set([k, ...v, ...v.flatMap((n) => next[n])])]));
  const starts = [course.tee, [0, 15], [-9, 5], [-9, -8], [7.5, 6], [9.4, -6], [-6, -15], [4, -14.5], [1, -11.8], [-2, -11.6], [-2.6, -6.4], [2.9, -6.3], [2.9, 1], [-2.6, 1], [0, 7.5]];
  for (const [x, z] of starts) {
    for (let a = 0; a < 32; a++) {
      for (const p of [0.35, 0.7, 1]) {
        const e = shoot(x, z, (a / 32) * 2 * Math.PI, p, a * 0.7);
        if (e.lost) continue;
        assert.ok(insidePoly(course.outline, e.x, e.z), `(${x}, ${z}) → (${e.x.toFixed(2)}, ${e.z.toFixed(2)}) fuera`);
        const from = zone(x, z), to = zone(e.x, e.z);
        assert.ok(two[from].has(to), `de ${from} a ${to} con giro ${a} y fuerza ${p}`);
      }
    }
  }
  assert.ok(CUP_R > BALL_R);
});
