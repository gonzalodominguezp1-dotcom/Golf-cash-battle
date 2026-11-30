// Reglas del marcador de golf de la pantalla de resultado: marcas, filas, huecos, empates y bots.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardStats, coinsText, entryDelays, medalOf, scoreboard, scrollFor, strokeMark } from '../src/ui/resultRules.js';
import { buildRoster, liveStandings } from '../src/match/liveRules.js';

const row = (id, position, scores, over = {}) => ({
  id, name: id, me: id === 'me', isBot: false, position, scores, total: scores.reduce((a, b) => a + b, 0), payout: 0, ...over,
});

test('marcas: doble círculo, círculo, sin marca, cuadrado y doble cuadrado', () => {
  const cases = [
    [1, 2, 'ring2'], [1, 3, 'ring2'], [1, 5, 'ring2'], // hoyo en uno, sea cual sea el par
    [2, 5, 'ring2'], [2, 4, 'ring2'], // albatros y eagle
    [3, 4, 'ring'], [2, 3, 'ring'],
    [4, 4, 'none'], [2, 2, 'none'],
    [5, 4, 'box'],
    [6, 4, 'box2'], [8, 3, 'box2'],
  ];
  for (const [strokes, par, mark] of cases) assert.equal(strokeMark(strokes, par), mark, `${strokes} en par ${par}`);
});

test('marcas: sin golpes o sin par conocido no hay marca (tampoco con un golpe)', () => {
  assert.equal(strokeMark(null, 4), 'none');
  assert.equal(strokeMark(1, null), 'none');
  assert.equal(strokeMark(3, undefined), 'none');
});

test('marcador de práctica: hoyos con su par, celdas con marca y nombre accesible, total y premio', () => {
  const b = scoreboard({
    pars: [3, 4, 4], final: true,
    rows: [row('me', 1, [2, 4, 5], { payout: 18 }), row('b', 2, [1, 6, 7])],
  });
  assert.deepEqual(b.holes, [{ n: 1, par: 3 }, { n: 2, par: 4 }, { n: 3, par: 4 }]);
  assert.equal(b.par, 11);
  assert.equal(b.hasPay, true);
  const [me, other] = b.rows;
  assert.deepEqual(me.cells, [
    { strokes: 2, mark: 'ring', label: 'Birdie' },
    { strokes: 4, mark: 'none', label: 'Par' },
    { strokes: 5, mark: 'box', label: 'Bogey' },
  ]);
  assert.equal(me.total, 11);
  assert.equal(me.payout, 18);
  assert.deepEqual(other.cells.map((c) => [c.mark, c.label]), [['ring2', 'Hoyo en uno'], ['box2', 'Doble bogey'], ['box2', '+3 sobre el par']]);
  assert.equal(other.payout, null);
});

test('hoyos pendientes: hueco sin marca, y el par de la cabecera solo suma si se conocen todos', () => {
  const b = scoreboard({ pars: [3, null, 4], rows: [row('me', 1, [2])] });
  assert.deepEqual(b.rows[0].cells.slice(1), [
    { strokes: null, mark: 'none', label: 'Sin jugar' },
    { strokes: null, mark: 'none', label: 'Sin jugar' },
  ]);
  assert.equal(b.par, null);
  assert.equal(b.rows[0].total, 2);
  assert.equal(b.hasPay, false);
});

test('par desconocido: se ven los golpes, sin marca ni nombre', () => {
  const [me] = scoreboard({ pars: [null], rows: [row('me', null, [1])] }).rows;
  assert.deepEqual(me.cells, [{ strokes: 1, mark: 'none', label: null }]);
});

test('sin datos no se inventa nada: ni golpes, ni total, ni un 0', () => {
  const b = scoreboard({
    pars: [3, 4], final: true,
    rows: [
      row('me', 1, [3, 4]),
      { id: 'x', name: 'x', position: 2, scores: null, total: 0 },
      { id: 'y', name: 'y', position: 3, scores: null, total: 9 }, // el servidor manda el total sin los hoyos
      { id: 'z', name: 'z', position: 4, scores: [0, 'a'], total: null },
    ],
  });
  assert.deepEqual(b.rows.map((r) => r.total), [7, null, 9, null]);
  for (const r of b.rows.slice(1)) {
    assert.deepEqual(r.cells, Array(2).fill({ strokes: null, mark: 'none', label: 'Sin datos' }), r.id);
  }
});

for (const n of [1, 2, 4, 8]) {
  test(`${n} jugadores: una fila cada uno, en su orden, con medalla solo en los tres primeros`, () => {
    const rows = Array.from({ length: n }, (_, i) => row(i === n - 1 ? 'me' : `p${i}`, i + 1, [3, 3, 3 + i]));
    const b = scoreboard({ pars: [3, 3, 3], rows, final: true });
    assert.deepEqual(b.rows.map((r) => r.id), rows.map((r) => r.id));
    assert.deepEqual(b.rows.map((r) => r.medal), ['gold', 'silver', 'bronze', 'none', 'none', 'none', 'none', 'none'].slice(0, n));
    assert.equal(b.rows.at(-1).me, true);
  });
}

test('empates de puesto: se respeta el puesto que llega, no el orden de la lista', () => {
  const b = scoreboard({ pars: [3], rows: [row('a', 1, [2]), row('me', 2, [3]), row('c', 2, [3]), row('d', 4, [4])], final: true });
  assert.deepEqual(b.rows.map((r) => r.position), [1, 2, 2, 4]);
  assert.deepEqual(b.rows.map((r) => r.medal), ['gold', 'silver', 'silver', 'none']);
});

test('bots: en vivo van sin puesto y avisan de que no cobran; en práctica puntúan como los demás', () => {
  const b = scoreboard({
    pars: [3], final: true,
    rows: [row('me', 1, [3]), row('bot1', '–', [2], { isBot: true }), row('bot2', 2, [4], { isBot: true })],
  });
  assert.deepEqual(b.rows.map((r) => [r.position, r.medal]), [[1, 'gold'], [null, 'none'], [2, 'silver']]);
  assert.deepEqual(b.rows.map((r) => r.notes), [[], ['sin premio'], []]);
});

test('desempate: cada participante lleva su distancia con dos decimales', () => {
  const b = scoreboard({ pars: [3], final: true, rows: [row('me', 1, [3], { tiebreak: 0.8 }), row('b', 2, [3], { tiebreak: 1.234 }), row('c', 3, [4])] });
  assert.deepEqual(b.rows.map((r) => r.notes), [['Desempate 0.80 m'], ['Desempate 1.23 m'], []]);
});

test('el hoyo fuera de tiempo se dice en tu fila y solo en la tuya', () => {
  const rows = [row('b', 1, [3]), row('me', 2, [8])];
  const b = scoreboard({ pars: [3], rows, final: true, outOfTime: 1 });
  assert.deepEqual(b.rows.map((r) => r.notes), [[], ['Hoyo 1 fuera de tiempo']]);
});

test('en vivo, los golpes de un bot no cambian de hoyo si falta uno, y sin todos no hay total final', () => {
  const match = { id: 'm', seats: 2, holes: 3, players: [{ id: 'me', seat: 0, name: 'Yo', scores: [2, 3, 4], total: 9 }] };
  const roster = buildRoster(match);
  const botScores = [];
  botScores[1] = { bot1: 5 }; // se volvió a entrar con el hoyo 1 ya jugado
  const bot = liveStandings(match, roster, botScores).find((r) => r.isBot);
  assert.equal(bot.total, 5, 'el orden de siempre no cambia');
  const [shown] = scoreboard({ pars: [3, 3, 3], final: true, rows: [{ ...bot, position: '–' }] }).rows;
  assert.deepEqual(shown.cells.map((c) => c.strokes), [null, 5, null]);
  assert.equal(shown.total, null);
  // tras recargar con la partida acabada no se sabe nada de los bots
  const none = liveStandings(match, roster, []).find((r) => r.isBot);
  const [empty] = scoreboard({ pars: [3, 3, 3], final: true, rows: [{ ...none, position: '–' }] }).rows;
  assert.deepEqual([empty.total, empty.cells.map((c) => c.strokes)], [null, [null, null, null]]);
});

test('los rivales ocultos antes de tiempo siguen ocultos: solo salen los hoyos que manda el servidor', () => {
  const match = {
    id: 'm', seats: 2, holes: 3,
    players: [{ id: 'me', seat: 0, name: 'Yo', scores: [2], total: 2 }, { id: 'b', seat: 1, name: 'Ana', holesPlayed: 3, scores: [4], total: 4 }],
  };
  const rows = liveStandings(match, buildRoster(match), []);
  const ana = scoreboard({ pars: [3, 3, 3], rows }).rows.find((r) => r.id === 'b');
  assert.deepEqual(ana.cells.map((c) => c.strokes), [4, null, null]);
});

test('medalOf: oro, plata y bronce; el resto y los puestos desconocidos, nada', () => {
  assert.deepEqual([1, 2, 3, 4, null, '–'].map(medalOf), ['gold', 'silver', 'bronze', 'none', 'none', 'none']);
});

test('detalles: total, vs par, birdies y mejor hoyo; vacío sin hoyos jugados', () => {
  assert.deepEqual(cardStats([{ strokes: 3, par: 3 }, { strokes: 2, par: 4 }, { strokes: 5, par: 4 }]), [
    { label: 'Total', value: '10' },
    { label: 'Vs par', value: '-1' },
    { label: 'Birdies', value: '1' },
    { label: 'Mejor hoyo', value: '2 · Eagle' },
  ]);
  assert.deepEqual(cardStats([null, null]), []);
  assert.deepEqual(cardStats(null), []);
});

test('detalles: sin el par de un hoyo no se calcula nada contra el par', () => {
  assert.deepEqual(cardStats([{ strokes: 1, par: null }]), [{ label: 'Total', value: '1' }]);
});

test('monedas en singular y en plural', () => {
  assert.equal(coinsText(1), '1 moneda');
  assert.equal(coinsText(5), '5 monedas');
  assert.equal(coinsText(0.9), '0.90 monedas');
  assert.equal(coinsText(1234.5), '1234.50 monedas');
});

test('entrada de las filas: del último al primero, cada 60 ms, con tope de 400 ms y la tuya al final', () => {
  const rows = (n, me) => Array.from({ length: n }, (_, i) => ({ me: i === me }));
  assert.deepEqual(entryDelays(rows(1, 0)), [0]);
  assert.deepEqual(entryDelays(rows(4, 1)), [120, 180, 60, 0]);
  assert.deepEqual(entryDelays(rows(3, -1)), [120, 60, 0]);
  const eight = entryDelays(rows(8, 7));
  assert.equal(eight[7], 400);
  assert.equal(Math.max(...eight), 400);
  assert.deepEqual(eight.slice(0, 7), [...eight.slice(0, 7)].sort((a, b) => b - a));
  assert.deepEqual(entryDelays([]), []);
});

test('tu fila a la vista: si ya se ve no se mueve; si no, lo justo con media fila de la siguiente', () => {
  assert.equal(scrollFor({ top: 100, height: 44, view: 164 }), 0);
  assert.equal(scrollFor({ top: 340, height: 44, view: 164 }), 242); // 340 + 66 - 164
  assert.equal(scrollFor({ top: 120, height: 44, view: 164 }), 0);
  assert.equal(scrollFor({ top: undefined, height: undefined, view: undefined }), 0);
});
