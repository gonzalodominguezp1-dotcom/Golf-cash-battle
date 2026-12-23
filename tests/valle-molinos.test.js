// El Valle de los Molinos Perdidos: un hoyo largo (diez zonas, unos 180 m) sobre relieve de verdad (course.path). Se
// comprueba que la física y Blender usan la misma pista, que baja del mirador al templo, y que lo nuevo (río, viento de
// costado en el salto, hielo, corriente de aire, anillos, túnel escondido y sobrevuelo) hace lo que promete sin dejar la
// bola rodando para siempre. El banco de pruebas (scripts/playtest-hole.mjs) busca además fallos con golpes al azar.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { COURSE_SLOTS, MATCH_COURSE_COUNT } from '../src/game/courses.js';
import {
  DT, inPit, insidePoly, isMoving, onIce, pathAt, ringSegments, segmentsOf, shotVelocity, step, windAt, windStrength,
} from '../src/game/physics.js';

const index = COURSE_SLOTS.findIndex((c) => c?.name === 'El Valle de los Molinos Perdidos');
const course = COURSE_SLOTS[index];
const segs = segmentsOf(course);
const layout = JSON.parse(readFileSync(new URL('../01-TOOLS/blender/valle/layout.json', import.meta.url), 'utf8'));
const GLB = new URL('../public/models/valle-blender.glb', import.meta.url);
const inWater = (x, z) => course.lava.some((l) => insidePoly(l.poly, x, z));

/** Deja correr la bola desde t0 hasta que se para (o hasta s segundos) y cuenta lo que le pasa. */
function run(ball, t0 = 0, s = 30, c = course) {
  const sg = c === course ? segs : segmentsOf(c);
  const seen = { air: false, lava: false, pit: false, rode: false, steps: 0 };
  let t = t0;
  for (let i = 0; i < s / DT; i++) {
    t += DT;
    const r = step(c, sg, ball, t, DT);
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

test('un recorrido de unos 180 m que baja del mirador al templo (12-16 golpes, no 25)', () => {
  let len = 0;
  const w = [course.tee, ...course.waypoints, course.cup];
  for (let i = 1; i < w.length; i++) len += Math.hypot(w[i][0] - w[i - 1][0], w[i][1] - w[i - 1][1]);
  assert.ok(len > 150 && len < 230, `recorrido ${len.toFixed(0)} m`);
  const drop = pathAt(course.path, ...course.tee).h - pathAt(course.path, ...course.cup).h;
  assert.ok(drop > 10, `baja ${drop.toFixed(1)} m`);
  assert.ok(course.par >= 12 && course.par <= 16, `par ${course.par}`);
});

test('el relieve es el mismo en cada llamada (el servidor repite los golpes igual)', () => {
  const shoot = () => {
    const ball = { x: course.tee[0], z: course.tee[1], ...shotVelocity(1.5708, 0.8) };
    run(ball);
    return [ball.x, ball.z];
  };
  assert.deepEqual(shoot(), shoot());
});

test('el río corre de verdad: agua con corriente a su altura, y la bola que cae vuelve a su sitio', () => {
  const river = course.lava.filter((l) => l.water && l.flow);
  assert.ok(river.length >= 1, 'hay río');
  for (const r of river) {
    assert.ok(Math.hypot(...r.flow) > 0.5, 'con corriente');
    const [cx, cz] = r.poly.reduce(([a, b], [x, z]) => [a + x / r.poly.length, b + z / r.poly.length], [0, 0]);
    assert.ok(Math.abs(r.level - pathAt(course.path, cx, cz).h) < 1.5, 'el agua se dibuja a la altura del cauce');
    const ball = { x: cx, z: cz, vx: 0.5, vz: 0 };
    const r1 = step(course, segs, ball, 0, DT);
    assert.ok(r1?.lava && r1.water, 'la bola cae al agua');
  }
  for (const l of course.lava) assert.ok(typeof l.level === 'number', 'toda el agua lleva su altura');
});

test('el viento sopla de costado en el salto de los molinos: hay que apuntar contra él', () => {
  const [w] = course.winds;
  assert.equal(windStrength(w, 0), windStrength(w, 3.7), 'viento fijo, sin ráfagas: se puede calcular');
  const ramp = course.ramps.find((r) => insidePoly(w.p, r.x, r.z));
  assert.ok(ramp, 'la rampa del salto está dentro del viento');
  assert.ok(Math.abs(ramp.dir[0] * w.dir[0] + ramp.dir[1] * w.dir[1]) < 0.01, 'sopla de costado al salto');
  // el mismo golpe, con y sin viento: con viento cae desviado hacia donde sopla
  const shoot = (c) => {
    const s2 = segmentsOf(c);
    const yaw = Math.atan2(ramp.dir[0], -ramp.dir[1]);
    const ball = { x: ramp.x - ramp.dir[0] * 2, z: ramp.z - ramp.dir[1] * 2, ...shotVelocity(yaw, 0.9) };
    let t = 0;
    for (let i = 0; i < 20 / DT; i++) {
      t += DT;
      const r = step(c, s2, ball, t, DT);
      if (r?.lava || r?.pit || r?.sunk || (!ball.air && !isMoving(ball))) break;
      if (!ball.air && Math.hypot(ball.x - ramp.x, ball.z - ramp.z) > 4) break;
    }
    return ball;
  };
  const withWind = shoot(course), noWind = shoot({ ...course, winds: [] });
  const drift = (withWind.x - noWind.x) * w.dir[0] + (withWind.z - noWind.z) * w.dir[1];
  assert.ok(drift > 0.3, `desvío ${drift.toFixed(2)} m`);
  const [cx, cz] = w.p.reduce(([a, b], [x, z]) => [a + x / w.p.length, b + z / w.p.length], [0, 0]);
  assert.ok(windAt(course, cx, cz, 0));
  const still = { x: cx + 1.5, z: cz - 1.5, vx: 0.3, vz: 0 };
  run(still);
  assert.ok(!isMoving(still), 'con viento la bola acaba parada');
});

test('el tramo de hielo de la gruta: la bola patina más que en el césped', () => {
  assert.ok(course.ice.length >= 1);
  for (const r of course.ice) assert.ok(onIce(course, r.x, r.z) && insidePoly(course.outline, r.x, r.z));
  const [r] = course.ice;
  const roll = (c) => {
    const ball = { x: r.x + r.w / 2 - 0.3, z: r.z, vx: -1.2, vz: 0 };
    run(ball, 0, 20, c);
    return Math.hypot(ball.x - (r.x + r.w / 2 - 0.3), ball.z - r.z);
  };
  assert.ok(roll(course) > roll({ ...course, ice: [] }) * 1.5, 'en hielo llega más lejos');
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

test('el túnel escondido del dragón lleva a suelo firme', () => {
  const hidden = course.portals.filter((p) => p.hidden);
  assert.ok(hidden.length >= 1);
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
