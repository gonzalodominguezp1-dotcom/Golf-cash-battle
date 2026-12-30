import { test } from 'node:test';
import assert from 'node:assert/strict';
import { quantizeShot } from '../src/game/physics.js';
import { replayHole } from '../src/game/replay.js';
import { COURSES, COURSE_SLOTS } from '../src/game/courses.js';
import { replayHole as serverReplay } from '../supabase/functions/submit-hole/game/replay.js';
import { COURSE_SLOTS as SERVER_SLOTS } from '../supabase/functions/submit-hole/game/courses.js';

const ALL = COURSES;
// el mismo filtro que COURSES (sin La Ruleta): los dos catálogos se comparan por posición
const SERVER_ALL = SERVER_SLOTS.filter((c) => c && !c.rouletteTable);

// golpes al azar (ya redondeados) bien separados para que la bola se pare
function randomShots(seed, n) {
  let s = seed;
  const rng = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  let tick = 0;
  return Array.from({ length: n }, () => {
    tick += 1 + Math.floor(rng() * 2400);
    return { tick, ...quantizeShot((rng() - 0.5) * 7, 0.05 + rng() * 0.95) };
  });
}

test('repetir los mismos golpes da siempre el mismo resultado', () => {
  for (const course of ALL) {
    for (let seed = 1; seed <= 15; seed++) {
      const shots = randomShots(seed * 104729, 1 + (seed % 8));
      const a = replayHole(course, shots);
      const b = replayHole(course, structuredClone(shots));
      assert.deepEqual(b, a, `${course.name} ${seed}`);
    }
  }
});

test('el juego y la función del servidor calculan lo mismo', () => {
  assert.deepEqual(SERVER_SLOTS.map((c) => c?.name ?? null), COURSE_SLOTS.map((c) => c?.name ?? null), 'mismos hoyos en los mismos huecos');
  for (let i = 0; i < ALL.length; i++) {
    for (let seed = 1; seed <= 10; seed++) {
      const shots = randomShots(seed * 7727 + i, 1 + (seed % 8));
      assert.deepEqual(serverReplay(SERVER_ALL[i], shots), replayHole(ALL[i], shots), `${ALL[i].name} ${seed}`);
    }
  }
});

test('un hoyo no guarda estado entre partidas', () => {
  // los obstáculos móviles dependen del tiempo, no de partidas anteriores
  const course = COURSES.find((c) => c.spinners?.length || c.movers?.length) ?? COURSES[0];
  const shots = randomShots(99991, 4);
  const first = replayHole(course, shots);
  for (const other of ALL) replayHole(other, randomShots(31337, 3));
  assert.deepEqual(replayHole(course, shots), first);
});

const inside = ([x, z], poly) => {
  let ok = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) ok = !ok;
  }
  return ok;
};

test('los hoyos están bien definidos', () => {
  const names = new Set();
  for (const c of ALL) {
    assert.ok(!names.has(c.name), `nombre repetido: ${c.name}`);
    names.add(c.name);
    // los hoyos largos llevan su propio máximo de golpes, siempre por encima del par
    assert.ok(Number.isInteger(c.par) && c.par >= 1 && c.par < (c.maxStrokes ?? 9), `${c.name}: par`);
    // la salida puede estar en una zona elevada (el sendero del volcán)
    assert.ok([c.outline, ...(c.tiers ?? []).map((t) => t.poly)].some((p) => inside(c.tee, p)), `${c.name}: salida fuera del campo`);
    assert.ok(inside(c.cup, c.outline), `${c.name}: hoyo fuera del campo`);
  }
});

test('la función del servidor usa la misma física que el juego', async () => {
  const { readFileSync } = await import('node:fs');
  const { SHARED } = await import('../scripts/sync-functions.mjs');
  for (const [f, to] of SHARED) {
    const src = readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
    const fn = readFileSync(new URL(`../supabase/functions/submit-hole/${to}`, import.meta.url), 'utf8');
    assert.equal(fn, src, `${f} desactualizado: pnpm run sync:functions`);
  }
});
