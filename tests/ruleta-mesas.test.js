// La Ruleta en las partidas de mesa: puesto en el sorteo, secreto del número, salidas por jugador, pleno y migración.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Bot } from '../src/game/bots.js';
import { COURSES, COURSE_SLOTS, MATCH_COURSE_COUNT, MATCH_COURSE_IDS, readTiebreak, tiebreakScore } from '../src/game/courses.js';
import { quantizeShot, segmentsOf } from '../src/game/physics.js';
import { RemoteBall, newFeed } from '../src/game/remoteBall.js';
import { replayHole } from '../src/game/replay.js';
import { cineTimes } from '../src/game/render/rouletteCine.js';
import { ROULETTE_BASE, ROULETTE_TABLE_MAX, cellCenter, tableRouletteCourse, teeOfZone } from '../src/game/roulette/rouletteCourse.js';
import { scoreboard } from '../src/ui/resultRules.js';
import { MAX_FAILS, botZone, pickLocal, pickOnline, rouletteTable } from '../src/match/rouletteTable.js';
import { tableRouletteCourse as serverCourse } from '../supabase/functions/submit-hole/game/roulette/rouletteCourse.js';
import { replayHole as serverReplay } from '../supabase/functions/submit-hole/game/replay.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const sql = read('../supabase/migrations/20261229230000_ruleta_mesas.sql');
const code = sql.replace(/--.*/g, '');
const rngOf = (n) => () => ((n = (n * 16807) % 2147483647) / 2147483647);
const now = () => Promise.resolve();

test('ocupa el puesto 31 del sorteo y no se cuela en la lista de Mapas', () => {
  const slot = COURSE_SLOTS[31];
  assert.equal(slot.name, 'La Ruleta');
  assert.ok(slot.rouletteTable && MATCH_COURSE_IDS.includes(31) && MATCH_COURSE_COUNT === 32);
  assert.equal(MATCH_COURSE_IDS.length, 17);
  assert.ok(!COURSES.some((c) => c.name === 'La Ruleta'));
  assert.deepEqual([slot.par, slot.maxStrokes], [3, 8]);
  assert.equal(ROULETTE_BASE.maxStrokes, 12, 'el modo de Mapas no cambia');
});

test('la migración lleva los mismos números que el juego', () => {
  assert.equal(Number(code.match(/value = '(\d+)'::jsonb where key = 'course_count'/)[1]), MATCH_COURSE_COUNT);
  assert.deepEqual(JSON.parse(code.match(/value \|\| '(\{[^']*\})'::jsonb where key = 'course_max_strokes'/)[1]), { 31: ROULETTE_TABLE_MAX });
  assert.match(code, /\('roulette_course', '31'\)/);
  assert.doesNotMatch(code, /retired_courses/);
  assert.doesNotMatch(code, /grant execute on function public\._(fair_int|roulette_play)[^;]*to[^;]*(anon|authenticated)/);
});

test('submit-hole saca franja y número de la base, no de la petición, y el pleno no enciende el contador', () => {
  const index = read('../supabase/functions/submit-hole/index.ts');
  assert.match(index, /const \{ tournament, hole, shots, aim, end \} = body/);
  assert.match(index, /rpc\('_roulette_play', \{ p_t: t\.id, p_hole: hole, p_user: auth\.user\.id \}\)/);
  assert.match(index, /plenary = isPlenary\(play\.zone, play\.number\);/);
  assert.match(index, /const r = plenary\s*\? \{ ok: true, strokes: 0, sunk: true, sunkTick: null/);
  assert.match(index, /p_shots: plenary \? \[\] : clean/);
});

test('el servidor repite igual que el juego con cualquier franja y número', () => {
  for (let zone = 0; zone < 4; zone++) for (let number = 0; number < 37; number += 3) {
    if (zone === 0 && number === 0) continue;
    const rng = rngOf(1 + zone * 41 + number), a = tableRouletteCourse({ zone, number }), b = serverCourse({ zone, number });
    assert.deepEqual([a.tee, a.cup, a.maxStrokes], [b.tee, b.cup, 8]);
    const shots = [1, 2, 3].map((i) => ({ tick: i * 2400, ...quantizeShot((rng() - 0.5) * 7, 0.05 + rng() * 0.95) }));
    assert.deepEqual(serverReplay(b, shots, { endTick: 9600 }), replayHole(a, shots, { endTick: 9600 }));
  }
});

test('cada jugador sale de su franja; los bots eligen igual en todos los móviles', () => {
  const players = [{ id: 'me', seat: 0 }, { id: 'ana', seat: 1 }, { id: 'bot5', seat: 5, isBot: true }];
  const args = { match: { id: 'p1' }, hole: 1, players, zone: 2, number: 17, zones: { 0: 2, 1: 3 } };
  const t = rouletteTable(args);
  assert.deepEqual(t.course.cup, cellCenter(17));
  assert.deepEqual(t.course.tee, teeOfZone(2));
  assert.deepEqual(t.players.map((p) => p.tee), [teeOfZone(2), teeOfZone(3), teeOfZone(botZone('p1', 1, 'bot5'))]);
  assert.deepEqual(rouletteTable(args), t);
  const zones = Array.from({ length: 400 }, (_, i) => botZone(`m${i}`, 0, 'bot1'));
  for (let z = 0; z < 4; z++) assert.ok(zones.filter((v) => v === z).length > 60, `franja ${z}`);
  assert.ok(!('tee' in players[0]), 'no toca a los jugadores de la partida');
  const plenary = (number, zones) => rouletteTable({ ...args, number, zones }).players.slice(0, 2).map((p) => p.plenary);
  assert.deepEqual(plenary(0, { 1: 0 }), [false, true], 'pleno solo de quien eligió el 0');
  assert.deepEqual(plenary(5, { 1: 0 }), [false, false]);
  assert.deepEqual(rouletteTable({ ...args, zones: {} }).players[1].tee, teeOfZone(1), 'sin franja conocida, la 1');
});

test('las bolas de rivales salen de su franja, y con pleno acaban en 0 golpes', () => {
  const course = tableRouletteCourse({ zone: 1, number: 0 }), segs = segmentsOf(course);
  const at = (b) => [b.ball.x, b.ball.z];
  assert.deepEqual(at(new Bot({ skill: 0.7, tee: teeOfZone(3) }, course, segs, rngOf(5))), teeOfZone(3));
  const feed = newFeed(), remote = new RemoteBall({ tee: teeOfZone(2) }, course, segs, feed);
  assert.deepEqual(at(remote), teeOfZone(2));
  assert.equal(remote.tick(), null);
  for (const b of [new Bot({ skill: 0.7, tee: teeOfZone(0), plenary: true }, course, segs, rngOf(5)), new RemoteBall({ tee: teeOfZone(0), plenary: true }, course, segs, feed)]) {
    assert.ok(b.done && b.sunk);
    assert.equal(b.strokes, 0);
    assert.equal(b.tick(0, 1 / 120), null, 'no da eventos: no enciende el contador');
  }
});

test('los rivales terminan desde cualquier franja casi siempre dentro de los 8 golpes', () => {
  let sunk = 0, n = 0;
  for (let zone = 0; zone < 4; zone++) for (let number = 1; number < 37; number += 4) {
    const course = tableRouletteCourse({ zone, number });
    const b = new Bot({ skill: 0.7, tee: teeOfZone(zone) }, course, segmentsOf(course), rngOf(7 + zone * 100 + number));
    b.finishInstantly(0);
    n++;
    if (b.result().sunk) sunk++;
    assert.ok(b.strokes >= 1 && b.strokes <= 8);
  }
  assert.ok(sunk / n > 0.8, `${sunk} de ${n}`);
});

test('desempate: el pleno gana a cualquiera y se lee como 0 golpes', () => {
  const plenary = tiebreakScore({ strokes: 0, sunk: true, sunkTick: null, distance: 0 });
  assert.equal(plenary, 0);
  assert.ok(plenary < tiebreakScore({ strokes: 1, sunk: true, sunkTick: 1, distance: 0 }));
  assert.deepEqual(readTiebreak(plenary), { strokes: 0, sunk: true, seconds: 0 });
});

test('marcador: un pleno se ve como 0, no como un hoyo sin jugar', () => {
  const row = (scores, total) => scoreboard({ rows: [{ id: 'me', me: true, name: 'Tú', position: 1, scores, total }], pars: [3, 4] }).rows[0];
  const a = row([0], 0);
  assert.deepEqual([a.cells[0].strokes, a.cells[1].strokes, a.total], [0, null, 0]);
  assert.equal(row([], 0).total, null, 'sin jugar aún no hay total');
});

test('el giro dura lo mismo para todos en una partida, también con movimiento reducido', () => {
  assert.ok(Math.abs(cineTimes(true, true).total - cineTimes(false).total) < 1e-9);
  assert.ok(cineTimes(true).total < cineTimes(false).total);
});

test('online: el número solo vale cuando lo da el servidor; aguanta cortes y sabe cerrarse', async () => {
  const asked = [], states = [];
  let choose, step = 0;
  const picked = new Promise((r) => { choose = r; });
  const got = await pickOnline({
    picked, alive: () => true, wait: now, onState: (s) => states.push(s),
    ask: async (zone) => {
      asked.push(zone);
      step++;
      if (step === 1) return { zone: null, left: 20, number: null, zones: null };
      if (step === 2) throw Object.assign(new Error('network'), { code: 'network' });
      if (step === 3) { choose(3); return { zone: null, left: 18, number: null }; }
      if (zone == null) return { zone: null, left: 18, number: null };
      return step < 8 ? { zone, left: 10, number: null } : { zone, left: 0, number: 22, zones: { 0: 3 } };
    },
  });
  assert.deepEqual(got, { zone: 3, number: 22, zones: { 0: 3 } });
  assert.ok(asked[0] === null && asked.at(-1) === 3 && states.some((s) => s.offline));
  // a quien no elige a tiempo le toca la franja del servidor
  const late = await pickOnline({ picked: new Promise(() => {}), alive: () => true, wait: now, ask: async () => ({ zone: 1, left: 0, number: 0, zones: { 0: 1 } }) });
  assert.deepEqual(late, { zone: 1, number: 0, zones: { 0: 1 } });
  const closed = await pickOnline({ picked: new Promise(() => {}), alive: () => true, wait: now, ask: async () => { throw Object.assign(new Error('x'), { code: 'match_closed' }); } });
  assert.deepEqual(closed, { closed: 'match_closed' });
  let fails = 0;
  const lost = await pickOnline({ picked: new Promise(() => {}), alive: () => true, wait: now, ask: async () => { fails++; throw Object.assign(new Error('x'), { code: 'not_authenticated' }); } });
  assert.ok(lost.offline && fails === MAX_FAILS, 'no insiste para siempre');
  assert.equal(await pickOnline({ picked: new Promise(() => {}), alive: () => false, wait: now, ask: async () => assert.fail('ya no pregunta') }), null);
});

test('sin servidor: gira después de elegir', async () => {
  let spun = 0, choose;
  const p = pickLocal({ picked: new Promise((r) => { choose = r; }), spin: () => { spun++; return 9; } });
  await now();
  assert.equal(spun, 0);
  choose(2);
  assert.deepEqual(await p, { zone: 2, number: 9 });
});
