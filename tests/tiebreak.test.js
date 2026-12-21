import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COURSES, COURSE_SLOTS, MATCH_COURSE_IDS, readTiebreak, tiebreakCourseId, tiebreakScore } from '../src/game/courses.js';
import { segmentsOf } from '../src/game/physics.js';
import { Bot } from '../src/game/bots.js';
import { rouletteStrip } from '../src/ui/tiebreakRouletteRules.js';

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
  assert.ok(s(30, false, null, 1e4) < 1e6, 'por debajo del «sin desempate» del servidor');
  assert.deepEqual(readTiebreak(s(3, true, 1200)), { strokes: 3, sunk: true, seconds: 10 });
  const miss = readTiebreak(s(8, false, null, 2.5));
  assert.equal(miss.sunk, false);
  assert.ok(Math.abs(miss.distance - 2.5) < 1e-6);
});

test('un bot juega el hoyo del desempate entero y queda puntuado', () => {
  const course = COURSE_SLOTS[0];
  let n = 7;
  const bot = new Bot({ id: 'b', skill: 0.9 }, course, segmentsOf(course), () => ((n = (n * 16807) % 2147483647) / 2147483647));
  bot.finishInstantly(0);
  const r = bot.result();
  assert.equal(r.strokes, bot.strokes);
  assert.equal(r.sunk, r.distance === 0);
  if (r.sunk) assert.ok(r.sunkTick > 0);
});

test('ruleta: pasan todos los mapas y se para en el que toca', () => {
  const winner = COURSES[4];
  const { cards, index } = rouletteStrip(COURSES, winner);
  assert.equal(cards[index], winner);
  assert.ok(index >= COURSES.length * 3 && cards.length > index + 2, 'quedan mapas a la derecha al parar');
});
