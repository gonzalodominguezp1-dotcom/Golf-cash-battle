import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COURSES } from '../src/game/courses.js';
import { DT, isMoving, quantizeShot, segmentsOf, shotVelocity, step } from '../src/game/physics.js';
import { replayHole, MAX_SHOTS_PER_HOLE } from '../src/game/replay.js';
import { SIM_VERSION } from '../src/game/simVersion.js';
import { SHARED, simVersion } from '../scripts/sync-functions.mjs';
import { SIM_VERSION as SERVER_VERSION } from '../supabase/functions/submit-hole/game/version.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

// Si alguien cambia física, hoyos o réplica y no vuelve a sincronizar (o no redespliega), estos tests fallan.
test('las copias del servidor son idénticas a src/ (pnpm run sync:functions)', () => {
  for (const [from, to] of SHARED) {
    assert.equal(read(`../supabase/functions/submit-hole/${to}`), read(`../src/${from}`), `${to} desactualizado`);
  }
});

test('el sello de versión del juego y del servidor coincide con los archivos compartidos', () => {
  assert.equal(SIM_VERSION, simVersion(), 'src/game/simVersion.js desactualizado: pnpm run sync:functions');
  assert.equal(SERVER_VERSION, SIM_VERSION, 'la copia del servidor no es de esta versión: pnpm run sync:functions');
});

test('el tope de golpes del servidor no se queda por debajo de ningún hoyo', () => {
  const max = Math.max(...COURSES.map((c) => c.maxStrokes ?? 8));
  assert.ok(MAX_SHOTS_PER_HOLE >= max, `MAX_SHOTS_PER_HOLE (${MAX_SHOTS_PER_HOLE}) < ${max} golpes de algún hoyo`);
});

test('submit-hole usa el tope compartido y no un 20 fijo', () => {
  const index = read('../supabase/functions/submit-hole/index.ts');
  assert.match(index, /MAX_SHOTS_PER_HOLE/);
  assert.doesNotMatch(index, /shots\.length > 20/);
  assert.doesNotMatch(index, /slice\(0, 20\)/);
});

test('El Gran Estadio admite más de 20 golpes en la réplica (no se corta en 20)', () => {
  const idx = COURSES.findIndex((c) => c.name === 'El Gran Estadio');
  const course = COURSES[idx];
  assert.equal(course.maxStrokes, 30);
  // 25 golpes que no embocan: lo que se rechaza debe ser por física o tiempo, nunca por el número de golpes
  const shots = [];
  for (let i = 0; i < 25; i++) shots.push({ tick: 1 + i * 600, ...quantizeShot(i * 0.7, 0.3) });
  const r = replayHole(course, shots);
  assert.notEqual(r.reason, 'too_many_shots');
});

test('el hoyo de 30 golpes se repite hasta el último golpe permitido', () => {
  const course = COURSES.find((c) => c.name === 'El Gran Estadio');
  const segs = segmentsOf(course);
  const ball = { x: course.tee[0], z: course.tee[1], vx: 0, vz: 0 };
  const shots = [];
  let tick = 0;
  // 30 golpes suaves desde la salida, cada uno cuando la bola ya está parada
  while (shots.length < 30 && tick < 120 * 60 * 10) {
    if (!isMoving(ball)) {
      const q = quantizeShot(shots.length * 0.4, 0.1);
      Object.assign(ball, shotVelocity(q.yaw, q.power));
      shots.push({ tick, ...q });
    }
    tick++;
    step(course, segs, ball, tick * DT, DT);
  }
  assert.equal(shots.length, 30, 'no se llegó a 30 golpes en la simulación');
  const r = replayHole(course, shots, { endTick: tick + 1 });
  assert.notEqual(r.reason, 'too_many_shots');
  assert.equal(r.ok, true, r.reason);
});
