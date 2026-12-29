import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COURSES, COURSE_SLOTS, MATCH_COURSE_IDS, TIEBREAK_POOL, readTiebreak, tiebreakCourseId, tiebreakScore } from '../src/game/courses.js';
import { tiebreakText } from '../src/ui/resultRules.js';
import { segmentsOf } from '../src/game/physics.js';
import { Bot } from '../src/game/bots.js';
import { readFileSync } from 'node:fs';
import { SPIN_CURVE, TICK_MIN_GAP_MS, rouletteStrip, rouletteTicks } from '../src/ui/tiebreakRouletteRules.js';

test('el mapa del desempate sale del id de la partida: el mismo para todos y solo entre los hoyos en juego', () => {
  const seen = new Set();
  for (let i = 0; i < 2000; i++) {
    const id = `partida-${i}`;
    const c = tiebreakCourseId(id);
    assert.equal(tiebreakCourseId(id), c);
    assert.ok(MATCH_COURSE_IDS.includes(c) && COURSE_SLOTS[c], `hoyo ${c}`);
    seen.add(c);
  }
  assert.equal(seen.size, MATCH_COURSE_IDS.length, 'pueden salir todos');
});

test('desempate: menos golpes; a igualdad, quien emboca antes; sin embocar, quien queda más cerca', () => {
  const s = (strokes, sunk, sunkTick, distance = 0) => tiebreakScore({ strokes, sunk, sunkTick, distance });
  const order = [s(2, true, 9000), s(3, true, 1200), s(3, true, 2400), s(3, false, null, 0.4), s(3, false, null, 6), s(8, false, null, 0.1)];
  assert.deepEqual([...order].sort((a, b) => a - b), order);
  assert.ok(s(30, false, null, 1e4) < s(31, true, 0), 'un golpe más siempre pierde, aunque sea sin embocar');
  assert.deepEqual(readTiebreak(s(3, true, 1200)), { strokes: 3, sunk: true, seconds: 10 });
  const miss = readTiebreak(s(8, false, null, 2.5));
  assert.equal(miss.sunk, false);
  assert.ok(Math.abs(miss.distance - 2.5) < 1e-6);
});

test('un bot juega el hoyo del desempate entero y queda puntuado', () => {
  const course = COURSE_SLOTS[MATCH_COURSE_IDS[0]];
  let n = 7;
  const bot = new Bot({ id: 'b', skill: 0.9 }, course, segmentsOf(course), () => ((n = (n * 16807) % 2147483647) / 2147483647));
  bot.finishInstantly(0);
  assert.equal(bot.done, true, 'el bot termina el hoyo');
  const r = bot.result();
  assert.ok(r.strokes >= 1, 'un bot que juega el hoyo da al menos un golpe');
  assert.equal(r.strokes, bot.strokes);
  assert.equal(r.sunk, r.distance === 0);
  if (r.sunk) assert.ok(r.sunkTick > 0);
  else assert.ok(Number.isFinite(r.distance) && r.distance > 0, 'sin embocar, la distancia al hoyo es un número positivo');
});

test('ruleta: pasan todos los mapas y se para en el que toca', () => {
  const winner = COURSES[4];
  const { cards, index } = rouletteStrip(COURSES, winner);
  assert.equal(cards[index], winner);
  assert.ok(index >= COURSES.length * 3 && cards.length > index + 2, 'quedan mapas a la derecha al parar');
});

test('ruleta: los tics siguen el frenado: cada vez más espaciados, sin pasarse del final', () => {
  const ms = 4800;
  const { index } = rouletteStrip(COURSES, COURSES[4]);
  const ticks = rouletteTicks(index, ms);
  const gaps = ticks.slice(1).map((k, i) => k.at - ticks[i].at);
  assert.ok(ticks[0].at > 0 && ticks.at(-1).at < ms);
  assert.ok(gaps.every((g) => g >= TICK_MIN_GAP_MS), 'nunca un zumbido');
  // el arranque puede agrupar pasadas; desde que se separan solas suena cada mapa y cada hueco es mayor
  const slow = ticks.slice(-12);
  slow.slice(1).forEach((k, i) => assert.equal(k.card, slow[i].card + 1, 'no se salta ninguno'));
  const slowGaps = gaps.slice(-11);
  slowGaps.slice(1).forEach((g, i) => assert.ok(g > slowGaps[i], 'se espacian'));
  assert.equal(ticks.at(-1).card, index, 'el último tic es la entrada del ganador');
});

test('ruleta: el instante de cada tic es el de la curva CSS', () => {
  // y(s)=1/2 con (0.12,0.72,0.12,1): comprobado contra la curva evaluada paso a paso
  const [x1, y1, x2, y2] = SPIN_CURVE;
  const bez = (a, b, s) => 3 * (1 - s) ** 2 * s * a + 3 * (1 - s) * s ** 2 * b + s ** 3;
  for (const { card, at } of rouletteTicks(48, 4800)) {
    let s = 0;
    while (bez(x1, x2, s) < at / 4800) s += 1e-5;
    assert.ok(Math.abs(bez(y1, y2, s) - (card - 0.5) / 48) < 1e-3, `mapa ${card}`);
  }
  const css = readFileSync(new URL('../src/ui/tiebreakRoulette.css', import.meta.url), 'utf8');
  assert.ok(css.includes(`cubic-bezier(${SPIN_CURVE.join(', ')})`), 'la misma curva que la animación');
});

test('la ruleta gira sobre el mismo pool que sortea el desempate: sin mapas que no puede tocar', () => {
  assert.equal(TIEBREAK_POOL.length, MATCH_COURSE_IDS.length);
  assert.deepEqual(TIEBREAK_POOL.map((c) => COURSE_SLOTS.indexOf(c)), MATCH_COURSE_IDS);
  assert.equal(TIEBREAK_POOL.some((c) => c.mapsOnly), false, 'los hoyos solo de Mapas no salen');
  for (const id of ['partida-1', 'partida-2', 'x']) assert.ok(TIEBREAK_POOL.includes(COURSE_SLOTS[tiebreakCourseId(id)]));
});

// El servidor y el cliente reciben el uuid canónico de la base; la normalización a minúsculas cubre la forma en mayúsculas.
test('el mismo uuid en mayúsculas da el mismo mapa que el canónico', () => {
  const canon = '3f2b9c1e-8a4d-4e7b-9c21-5d6e7f8a9b0c';
  assert.equal(tiebreakCourseId(canon.toUpperCase()), tiebreakCourseId(canon));
});

// la ruleta para en el mapa que sortea tiebreakCourseId: cableado en main.js (no hay DOM en los tests de la lógica)
test('main.js: la ruleta gira sobre TIEBREAK_POOL y para en COURSE_SLOTS[courseId]', () => {
  const src = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(src, /showTiebreakRoulette\(\{ courses: TIEBREAK_POOL, winner: COURSE_SLOTS\[courseId\] \}\)/);
  // la ruta local (sin dinero) sortea con el id; la ruta en vivo usa el servidor. Las dos líneas están fijadas.
  assert.match(src, /const courseId = tiebreakCourseId\(match\.id\);/);
  assert.match(src, /const courseId = await revealTiebreak\(live\);/);
});

// La lista de retirados vive en dos sitios: la migración (lo que sortea el servidor) y los null de COURSE_SLOTS (lo que
// juega el cliente). Si divergen, el servidor sortea un hoyo que el cliente no tiene, o al revés.
test('migración y COURSE_SLOTS: los mismos índices retirados', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261226120000_retirar_hoyos_simples.sql', import.meta.url), 'utf8');
  const fromSql = JSON.parse(sql.match(/'retired_courses', '(\[[^\]]*\])'/)[1]);
  const fromSlots = COURSE_SLOTS.flatMap((c, i) => (c ? [] : [i]));
  assert.deepEqual(fromSql, fromSlots);
  assert.deepEqual(fromSlots, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 13, 14, 18]);
});

// El mapa del desempate en partidas en vivo lo sortea el servidor y no sale de una cuenta del id (ver la migración).
test('desempate secreto: el servidor sortea y guarda el mapa; el cliente lo pide al revelarse', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261223120000_desempate_secreto.sql', import.meta.url), 'utf8');
  assert.match(sql, /alter table public\.tiebreak_draws enable row level security/);
  assert.match(sql, /revoke all on function public\._tiebreak_draw\(uuid\) from public, anon, authenticated/);
  assert.match(sql, /grant execute on function public\.tiebreak_course\(uuid\) to authenticated/);
  assert.match(sql, /raise exception 'not_ready'/);
  const fn = readFileSync(new URL('../supabase/functions/submit-hole/index.ts', import.meta.url), 'utf8');
  assert.match(fn, /admin\.rpc\('_tiebreak_draw'/);
  assert.doesNotMatch(fn, /tiebreakCourseId/);
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(main, /const courseId = await revealTiebreak\(live\);/);
  const svc = readFileSync(new URL('../src/match/TournamentService.js', import.meta.url), 'utf8');
  assert.match(svc, /'tiebreak_course', \{ p_t: matchId \}/);
});

// Comportamiento del orden del desempate en los casos de frontera (que un cambio de los topes no pase en silencio).
test('tiebreakScore: sin embocar nunca gana a embocado con más golpes; el tiempo y la distancia tienen tope', () => {
  const s = tiebreakScore;
  assert.ok(s({ strokes: 3, sunk: false, distance: 600 }) < s({ strokes: 4, sunk: true, sunkTick: 0 }), 'un golpe menos gana aunque no emboque (la distancia tiene tope y no pasa al golpe siguiente)');
  assert.ok(s({ strokes: 3, sunk: true, sunkTick: 72000 }) < 3000 + 500, 'el tiempo no pasa del tope de embocado (499 s)');
  assert.equal(readTiebreak(s({ strokes: 3, sunk: true, sunkTick: 72000 })).seconds, 499);
  const back = readTiebreak(s({ strokes: 3, sunk: true, sunkTick: 72000 }));
  assert.equal(back.sunk, true, 'un embocado lento sigue siendo embocado');
});

// El pool del servidor sale de course_count (32 en la última migración) menos los retirados de la migración.
test('pool del servidor = pool del cliente: course_count 32 menos los retirados de la migración', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261229230000_ruleta_mesas.sql', import.meta.url), 'utf8');
  const count = Number(sql.match(/set value = '(\d+)'::jsonb where key = 'course_count'/)?.[1]);
  assert.equal(count, 32);
  const retired = JSON.parse(readFileSync(new URL('../supabase/migrations/20261226120000_retirar_hoyos_simples.sql', import.meta.url), 'utf8').match(/'retired_courses', '(\[[^\]]*\])'/)[1]);
  const serverPool = Array.from({ length: count }, (_, i) => i).filter((i) => !retired.includes(i));
  assert.deepEqual(serverPool, MATCH_COURSE_IDS);
});

// Un jugador desconectado no bloquea el mapa; quien llega al desempate sin terminar sus hoyos normales no lo recibe.
test('desempate secreto: los desconectados no bloquean y el mapa exige haber terminado los hoyos normales', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261223120000_desempate_secreto.sql', import.meta.url), 'utf8');
  assert.match(sql, /e\.last_seen > now\(\) - make_interval\(secs => 90\)/);
  assert.match(sql, /e\.deadline \+ interval '2 minutes' > now\(\)/);
  assert.match(sql, /coalesce\(array_length\(e\.scores, 1\), 0\) >= array_length\(t\.courses, 1\)/);
  const fn = readFileSync(new URL('../supabase/functions/submit-hole/index.ts', import.meta.url), 'utf8');
  assert.match(fn, /\(member\.scores \?\? \[\]\)\.length < t\.courses\.length\) return json\(\{ error: 'not_ready' \}, 409\)/);
});

// Filas anteriores al desempate con mapa sorteado guardaban la distancia en metros; no se leen como golpes.
test('readTiebreak: un valor antiguo (distancia en metros) se lee como legacy y se muestra en metros', () => {
  const old = readTiebreak(37.5);
  assert.equal(old.legacy, true);
  assert.equal(old.distance, 37.5);
  assert.equal(tiebreakText(old), '37.50 m');
  assert.equal(readTiebreak(tiebreakScore({ strokes: 2, sunk: true, sunkTick: 1200 })).legacy, undefined, 'un resultado nuevo no es legacy');
});

test('submit-hole: el desempate pasa course -1 al antibots, no el mapa sorteado', () => {
  const fn = readFileSync(new URL('../supabase/functions/submit-hole/index.ts', import.meta.url), 'utf8');
  assert.match(fn, /hole, tiebreak \|\| roulette \? -1 : courseIndex, r,/);
});

// La devolución de mesas abiertas cubre justo los hoyos que se retiran en esa migración.
test('retirada de los sencillos: se anulan las mesas con esos ocho hoyos, en sus hoyos o en el desempate', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261226120000_retirar_hoyos_simples.sql', import.meta.url), 'utf8');
  const arrays = [...sql.matchAll(/array\[([\d, ]+)\]/g)].map((m) => m[1].split(',').map(Number));
  assert.deepEqual(arrays, [[0, 2, 5, 9, 10, 12, 13, 14], [0, 2, 5, 9, 10, 12, 13, 14]]);
});
