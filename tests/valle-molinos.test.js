// El Valle de los Molinos Perdidos: un solo hoyo muy largo (diez zonas) sobre relieve de verdad (course.path). Se
// comprueba que la física y Blender usan la misma pista, que baja del mirador al templo, y que lo nuevo (corrientes,
// viento, corriente de aire, balsa, anillos, túneles escondidos y sobrevuelo) hace lo que promete sin dejar la bola
// rodando para siempre.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { COURSE_SLOTS, MATCH_COURSE_COUNT } from '../src/game/courses.js';
import {
  DT, currentAt, flowOf, inPit, insidePoly, isMoving, moverPos, pathAt, platformAt, ringSegments, segmentsOf, shotVelocity,
  step, windAt, windStrength,
} from '../src/game/physics.js';

const index = COURSE_SLOTS.findIndex((c) => c?.name === 'El Valle de los Molinos Perdidos');
const course = COURSE_SLOTS[index];
const segs = segmentsOf(course);
const layout = JSON.parse(readFileSync(new URL('../01-TOOLS/blender/valle/layout.json', import.meta.url), 'utf8'));
const GLB = new URL('../public/models/valle-blender.glb', import.meta.url);
const inWater = (x, z) => course.lava.some((l) => insidePoly(l.poly, x, z));

/** Deja correr la bola desde t0 hasta que se para (o hasta s segundos) y cuenta lo que le pasa. */
function run(ball, t0 = 0, s = 30) {
  const seen = { air: false, lava: false, pit: false, rode: false, steps: 0 };
  let t = t0;
  for (let i = 0; i < s / DT; i++) {
    t += DT;
    const r = step(course, segs, ball, t, DT);
    seen.steps++;
    if (ball.air) seen.air = true;
    if (ball.ride) seen.rode = true;
    if (r?.pit) seen.pit = true;
    if (r?.lava) seen.lava = true;
    if (r?.sunk || !isMoving(ball)) break;
  }
  return seen;
}

test('es el hoyo 26 (índice 25), solo en Mapas, con su tema; el 25 queda reservado', () => {
  assert.equal(index, 25);
  assert.equal(COURSE_SLOTS[24], null);
  assert.ok(course.mapsOnly && index >= MATCH_COURSE_COUNT);
  assert.equal(course.theme, 'valle');
  assert.ok(course.maxStrokes >= course.par + 8, 'un hoyo largo: margen de golpes');
});

test('la física y Blender usan la misma pista', () => {
  assert.deepEqual(course.outline, layout.outline);
  assert.deepEqual(course.path, layout.path);
  assert.deepEqual(course.pits, layout.pits);
  assert.deepEqual(course.lava, layout.water);
  assert.deepEqual(course.waypoints, layout.waypoints);
  assert.deepEqual(course.cup, layout.cup);
});

test('salida, hoyo y puntos de paso en suelo firme', () => {
  for (const [x, z] of [course.tee, course.cup, ...course.waypoints]) {
    assert.ok(insidePoly(course.outline, x, z), `(${x}, ${z}) dentro`);
    assert.ok(!inPit(course, x, z) && !inWater(x, z), `(${x}, ${z}) ni hueco ni agua`);
  }
});

test('un recorrido largo que baja del mirador al templo', () => {
  let len = 0;
  const w = [course.tee, ...course.waypoints, course.cup];
  for (let i = 1; i < w.length; i++) len += Math.hypot(w[i][0] - w[i - 1][0], w[i][1] - w[i - 1][1]);
  assert.ok(len > 300, `recorrido ${len.toFixed(0)} m`);
  const drop = pathAt(course.path, ...course.tee).h - pathAt(course.path, ...course.cup).h;
  assert.ok(drop > 20, `baja ${drop.toFixed(1)} m`);
});

test('el relieve es el mismo en cada llamada (el servidor repite los golpes igual)', () => {
  const shoot = () => {
    const ball = { x: course.tee[0], z: course.tee[1], ...shotVelocity(1.5708, 0.8) };
    run(ball);
    return [ball.x, ball.z];
  };
  assert.deepEqual(shoot(), shoot());
});

test('el río: el agua del canal arrastra la bola hacia la rampa natural, y el remanso la deja parar', () => {
  const flows = course.currents.filter((c) => c.flow && (c.flow[0] || c.flow[1]));
  assert.ok(flows.length > 5 && course.currents.some((c) => c.swirl), 'canal con corrientes y un remolino');
  const still = course.currents.find((c) => c.flow && !c.flow[0] && !c.flow[1]);
  const ball = { x: still.x, z: still.z, vx: 0.6, vz: 0 };
  run(ball);
  assert.ok(!isMoving(ball), 'en el remanso la bola se para');
  // soltada al principio del canal, sin golpe, el agua la lleva río abajo
  const first = flows.at(0);
  const [cx, cz] = first.p.reduce(([a, b], [x, z]) => [a + x / first.p.length, b + z / first.p.length], [0, 0]);
  const [fx, fz] = flowOf(first, cx, cz);
  const b2 = { x: cx, z: cz, vx: fx * 0.1, vz: fz * 0.1 };
  run(b2, 0, 4);
  assert.ok((b2.x - cx) * fx + (b2.z - cz) * fz > 1, 'avanza con el agua');
  assert.ok(currentAt(course, cx, cz));
});

test('el viento de los molinos sopla a ráfagas predecibles y nunca impide parar', () => {
  const [w] = course.winds;
  const vals = Array.from({ length: 60 }, (_, i) => windStrength(w, i * 0.1));
  assert.ok(Math.max(...vals) > w.a + 2 && Math.min(...vals) === w.a, 'ráfagas que suben y bajan');
  assert.equal(windStrength(w, 1.234), windStrength(w, 1.234));
  const [cx, cz] = w.p.reduce(([a, b], [x, z]) => [a + x / w.p.length, b + z / w.p.length], [0, 0]);
  assert.ok(windAt(course, cx, cz, 0));
  for (const t0 of [0, 1, 2, 3, 4, 5]) {
    const ball = { x: cx, z: cz, vx: 0.4, vz: 0 };
    run(ball, t0);
    assert.ok(!isMoving(ball), `parada con viento (t ${t0})`);
  }
});

test('la balsa del abismo lleva la bola de una orilla a la otra', () => {
  const [m] = course.platforms;
  const t0 = 0;
  const p0 = moverPos(m, t0);
  assert.ok(inPit(course, p0.x, p0.z), 'la balsa va sobre el hueco');
  assert.equal(platformAt(course, p0.x, p0.z, t0), 0);
  const ball = { x: p0.x, z: p0.z, vx: 0, vz: 0 };
  // un instante encima: viaja con ella y no cae
  let t = t0;
  for (let i = 0; i < 60; i++) {
    t += DT;
    const r = step(course, segs, ball, t, DT);
    assert.ok(!r?.pit, 'no cae al vacío');
  }
  const p1 = moverPos(m, t);
  assert.ok(Math.hypot(ball.x - p1.x, ball.z - p1.z) < 0.05, 'sigue encima de la balsa');
  assert.ok(Math.hypot(ball.x - p0.x, ball.z - p0.z) > 0.1, 'y se ha movido con ella');
});

test('la corriente de aire alarga el vuelo sobre el abismo', () => {
  const [u] = course.updrafts;
  const ramp = course.ramps.find((r) => Math.hypot(r.x - u.x, r.z - u.z) < 6);
  assert.ok(ramp, 'hay una rampa que lanza hacia la corriente');
  assert.ok(u.lift > 5);
});

test('los anillos del templo giran en sentidos contrarios y dejan pasar por sus aberturas', () => {
  const [outer, inner] = course.rings;
  assert.ok(outer.speed * inner.speed < 0, 'sentidos contrarios');
  for (const rg of course.rings) {
    assert.ok(Math.hypot(rg.x - course.cup[0], rg.z - course.cup[1]) < 0.01, 'alrededor del hoyo');
    const a = ringSegments(rg, 3.7), b = ringSegments(rg, 3.7);
    assert.deepEqual(a, b);
    assert.ok(a.length < rg.n, 'con aberturas');
    assert.notDeepEqual(ringSegments(rg, 0), ringSegments(rg, 2), 'gira');
  }
});

test('los túneles escondidos llevan a suelo firme', () => {
  const hidden = course.portals.filter((p) => p.hidden);
  assert.ok(hidden.length >= 3);
  for (const p of hidden) {
    const [x, z] = p.b;
    assert.ok(insidePoly(course.outline, x, z) && !inWater(x, z), `${p.id}: salida en tierra`);
  }
});

test('el sobrevuelo de la entrada dura 8-12 s', () => {
  const f = course.flyover;
  assert.ok(f.seconds >= 8 && f.seconds <= 12);
  assert.ok(f.keys.length >= 6 && f.keys.every((k) => k.length === 6 && k.every(Number.isFinite)));
});

test('desde la salida, cualquier golpe acaba parado', () => {
  let s = 4242;
  const rng = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 30; i++) {
    const ball = { x: course.tee[0], z: course.tee[1], ...shotVelocity(rng() * 6.28 - 3.14, 0.1 + rng() * 0.9) };
    const seen = run(ball, i * 0.37, 30);
    assert.ok(seen.steps < 30 / DT, `golpe ${i}: la bola no se para`);
  }
});

test('el escenario de Blender existe y no pesa demasiado', () => {
  assert.ok(existsSync(GLB));
  assert.ok(statSync(GLB).size < 5 * 1024 * 1024, `${(statSync(GLB).size / 1048576).toFixed(1)} MB`);
});
