// Modo carrera, Circuito de Montmeló: silueta del plano de 16 curvas, chicane final exagerada, turbos separados (los de
// la recta piden carril), parrilla, tramos vecinos que no se confunden y que siete rivales completan la vuelta.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createLapTracker, nearestSample } from '../src/game/race/raceRules.js';
import { BOOST_SPEED, raceCourse, RACE_RIVALS, RACE_TIME_LIMIT } from '../src/game/race/raceCourse.js';
import { MONTMELO_TRACK as T } from '../src/game/race/montmeloTrack.data.js';
import { RACE_TRACKS, raceTrackId } from '../src/game/race/raceTracks.js';
import { RaceBot } from '../src/game/race/raceBots.js';
import { insidePoly, onBoost, segmentsOf } from '../src/game/physics.js';

const layout = JSON.parse(readFileSync(new URL('../01-TOOLS/blender/montmelo/layout.json', import.meta.url), 'utf8'));
const course = raceCourse({ slot: 0, track: 'montmelo' });
const C = course.race.center, n = C.length, gap = course.race.length / n;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const onTrack = (x, z) => insidePoly(T.outline, x, z) && !T.islands.some((h) => insidePoly(h, x, z));
const turn = (k) => nearestSample(C, ...layout.turns[k - 1]);
const toSegment = (p, a, b) => {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz)));
  return dist(p, [a[0] + dx * t, a[1] + dz * t]);
};
const toPlan = (p) => Math.min(...layout.plan.map((a, i) => toSegment(p, a, layout.plan[(i + 1) % layout.plan.length])));

test('montmeló: está en el catálogo, con su nombre, y no cambia el circuito por defecto', () => {
  assert.equal(RACE_TRACKS[0].id, 'montmelo');
  assert.equal(course.name, 'Circuito de Montmeló');
  assert.equal(course.race.id, 'montmelo');
  assert.equal(course.race.laps, 1);
  assert.equal(raceTrackId('no-existe'), 'angel-burgueno');
});

test('montmeló: sigue el plano de 16 curvas; solo se aparta en la chicane final', () => {
  assert.equal(layout.turns.length, 16);
  const at = layout.turns.map((_, k) => turn(k + 1));
  for (let k = 1; k < 16; k++) assert.ok(at[k] > at[k - 1], `curva ${k + 1} fuera de orden: ${at}`);
  C.forEach((p, i) => {
    const d = toPlan(p);
    assert.ok(d <= (i <= at[12] ? 1.6 : 4), `muestra ${i}: a ${d.toFixed(2)} m del plano`);
  });
});

test('montmeló: mide unos 400 m y los tramos vecinos dejan sitio', () => {
  assert.ok(T.length >= 380 && T.length <= 420, `${T.length} m`);
  let min = Infinity;
  for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) {
    const arc = Math.min(i - j, n - i + j) * gap, d = dist(C[i], C[j]);
    if (arc > 3.2 * d) min = Math.min(min, d);
  }
  assert.ok(min >= 4.1, `${min.toFixed(2)} m entre ejes`);
});

test('montmeló: la chicane salta de lado 6,5-8 m y no se cruza en línea recta', () => {
  const i = turn(14), j = turn(15);
  const jump = C[j + 8][0] - C[i - 8][0]; // 4 m antes de la 14 y 4 m después de la 15
  assert.ok(jump >= 6.5 && jump <= 8, `${jump.toFixed(2)} m`);
  // ninguna recta entre dos puntos a los que llega la bola (1,3 m del eje), 4 m antes de la 14 y 4 m después de la 15 del zigzag, queda entera dentro
  const across = (k) => {
    const a = C[k - 1], b = C[k + 1], l = dist(a, b), nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l;
    return [-1.3, -0.9, -0.45, 0, 0.45, 0.9, 1.3].map((o) => [C[k][0] + nx * o, C[k][1] + nz * o]);
  };
  for (const a of across(i - 8)) for (const b of across(j + 8)) {
    let inside = true;
    for (let s = 0; s <= 100 && inside; s++) inside = onTrack(a[0] + (b[0] - a[0]) * s / 100, a[1] + (b[1] - a[1]) * s / 100);
    assert.ok(!inside, 'se cruza recta');
  }
});

test('montmeló: 11 turbos en orden, a 15 m o más, en pista y empujando hacia delante', () => {
  assert.equal(course.boosts.length, 11);
  const at = course.boosts.map((b) => nearestSample(C, b.x, b.z));
  at.forEach((i, k) => {
    const next = at[(k + 1) % at.length];
    if (k < at.length - 1) assert.ok(next > i, `orden: ${at}`);
    const free = ((next - i + n) % n) * gap - course.boosts[k].d;
    assert.ok(free >= 15, `turbos ${k + 1} y siguiente: ${free.toFixed(1)} m`);
  });
  for (const b of course.boosts) for (const pc of b.pieces) {
    for (const [x, z] of pc.p) assert.ok(onTrack(x, z));
    const i = nearestSample(C, b.x, b.z), a = C[(i - 1 + n) % n], q = C[(i + 1) % n];
    assert.ok(pc.dir[0] * (q[0] - a[0]) + pc.dir[1] * (q[1] - a[1]) > 0);
    const m = [0, 1].map((k) => pc.p.reduce((s, v) => s + v[k], 0) / 4);
    assert.equal(onBoost(course, ...m)?.speed, BOOST_SPEED);
  }
});

test('montmeló: los tres turbos de la recta alternan de carril y dejan libre el otro', () => {
  const sides = course.boosts.slice(0, 3).map((b) => Math.sign(b.z - C[nearestSample(C, b.x, b.z)][1]));
  assert.equal(sides[0], sides[2]);
  assert.equal(sides[0], -sides[1]);
  course.boosts.slice(0, 3).forEach((b, k) => {
    const z = C[nearestSample(C, b.x, b.z)][1] - sides[k] * 0.7;
    assert.equal(onBoost(course, b.x, z), undefined);
  });
});

test('montmeló: parrilla de 8 en pista, tras la meta, con la pole delante', () => {
  const grid = [course.tee, ...course.race.grid];
  assert.equal(grid.length, RACE_RIVALS + 1);
  for (const [x, z] of grid) assert.ok(onTrack(x, z));
  const idx = grid.map(([x, z]) => nearestSample(C, x, z));
  assert.ok(idx.every((i) => i > 0 && i < n * 0.1), `${idx}`);
  assert.equal(Math.max(...idx), idx[0]);
});

test('montmeló: el avance no salta a un tramo vecino, ni pegado a su muro', () => {
  for (const side of [-1.3, 0, 1.3]) {
    const lap = createLapTracker(C, { x: C[4][0], z: C[4][1] });
    for (let i = 5; i < n - 1; i++) {
      const a = C[i - 1], b = C[i + 1], l = dist(a, b);
      lap.update(C[i][0] - ((b[1] - a[1]) / l) * side, C[i][1] + ((b[0] - a[0]) / l) * side);
      assert.ok(Math.abs(lap.index - i) <= 3, `lado ${side}: en ${i} cree estar en ${lap.index}`);
    }
  }
});

test('montmeló: los siete rivales completan la vuelta antes del límite sin salirse', () => {
  let seed = 3;
  const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const times = [];
  for (let slot = 1; slot <= RACE_RIVALS; slot++) {
    const c = raceCourse({ slot, track: 'montmelo' });
    const bot = new RaceBot({ id: `b${slot}`, name: 'b', skill: 0.4 + slot * 0.08 }, c, segmentsOf(c), rng);
    const lap = createLapTracker(C, { x: bot.ball.x, z: bot.ball.z });
    let tick = 0, out = 0;
    for (; tick < 120 * RACE_TIME_LIMIT && !lap.finished; tick++) {
      bot.tick(tick / 120, 1 / 120);
      lap.update(bot.ball.x, bot.ball.z);
      if (!onTrack(bot.ball.x, bot.ball.z)) out++;
    }
    assert.ok(lap.finished, `rival ${slot}: ${(lap.progress * 100).toFixed(0)} %`);
    assert.equal(out, 0);
    times.push(+(tick / 120).toFixed(1));
  }
  console.log('tiempos de los rivales (s):', times.join(' '));
});
