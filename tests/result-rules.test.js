import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  verdict, nearMiss, scoreLabel, scoreTone, cardSummary, nextGoal, streakLine, againLabel,
  podiumOrder, legalLine, prizeLine, holeHero, waitingTitle, prestigeUnlocked,
} from '../src/ui/resultRules.js';

test('scoreLabel: misma salida que la función de main.js', () => {
  assert.equal(scoreLabel(1, 3), '¡Hoyo en uno!');
  assert.equal(scoreLabel(1, 4), '¡Hoyo en uno!');
  assert.equal(scoreLabel(2, 5), '¡Albatros!');
  assert.equal(scoreLabel(2, 4), '¡Eagle!');
  assert.equal(scoreLabel(3, 4), '¡Birdie!');
  assert.equal(scoreLabel(4, 4), 'Par');
  assert.equal(scoreLabel(5, 4), 'Bogey');
  assert.equal(scoreLabel(6, 4), 'Doble bogey');
  assert.equal(scoreLabel(7, 4), '+3');
  assert.equal(scoreLabel(8, 3), '+5');
});

test('scoreTone: ace, great, good, par, bad, worse', () => {
  assert.equal(scoreTone(1, 3), 'ace');
  assert.equal(scoreTone(2, 5), 'great');
  assert.equal(scoreTone(2, 4), 'great');
  assert.equal(scoreTone(3, 4), 'good');
  assert.equal(scoreTone(4, 4), 'par');
  assert.equal(scoreTone(5, 4), 'bad');
  assert.equal(scoreTone(6, 4), 'worse');
  assert.equal(scoreTone(7, 4), 'worse');
});

test('verdict: gana con premio', () => {
  const v = verdict({ status: 'settled', position: 1, total: 4, payout: 10.8 });
  assert.deepEqual(v, { kicker: 'VICTORIA', title: '¡Has ganado!', medal: 'gold', tone: 'win' });
});

test('verdict: 2.º y 3.º; el tono es close solo con frase de casi', () => {
  const second = verdict({ status: 'settled', position: 2, total: 4, payout: 0, nearMiss: 'A 1 golpe de la victoria' });
  assert.equal(second.kicker, '2.º PUESTO');
  assert.equal(second.title, 'A 1 golpe de la victoria');
  assert.equal(second.medal, 'silver');
  assert.equal(second.tone, 'close');
  const third = verdict({ status: 'settled', position: 3, total: 4, payout: 0, nearMiss: null });
  assert.equal(third.medal, 'bronze');
  assert.equal(third.title, '3.º de 4');
  assert.equal(third.tone, 'loss');
});

test('verdict: 4.º o peor', () => {
  const v = verdict({ status: 'settled', position: 4, total: 6, payout: 0, nearMiss: null });
  assert.deepEqual(v, { kicker: '4.º PUESTO', title: '4.º de 6', medal: 'none', tone: 'loss' });
});

test('verdict: práctica, ganando y perdiendo', () => {
  const w = verdict({ status: 'practice', position: 1, total: 4, payout: 0 });
  assert.deepEqual(w, { kicker: 'PARTIDA DE PRÁCTICA', title: '¡Has ganado!', medal: 'gold', tone: 'practice' });
  const l = verdict({ status: 'practice', position: 3, total: 4, payout: 0 });
  assert.equal(l.title, '3.º de 4');
  assert.equal(l.medal, 'bronze');
  assert.equal(l.tone, 'practice');
});

test('verdict: cancelada (solo bots) devuelve la entrada', () => {
  const v = verdict({ status: 'cancelled', position: 1, total: 4, payout: 0 });
  assert.deepEqual(v, { kicker: 'ENTRADA DEVUELTA', title: 'Solo jugaron bots', medal: 'none', tone: 'refund' });
});

test('verdict: la reentrada sin XP da el mismo veredicto (la XP va aparte)', () => {
  const a = verdict({ status: 'settled', position: 1, total: 3, payout: 5 });
  const b = verdict({ status: 'settled', position: 1, total: 3, payout: 5, gained: null });
  assert.deepEqual(a, b);
});

test('nearMiss: a un golpe, a varios y diferencia grande', () => {
  assert.equal(nearMiss({ myTotal: 7, winnerTotal: 6 }), 'A 1 golpe de la victoria');
  assert.equal(nearMiss({ myTotal: 9, winnerTotal: 6 }), 'A 3 golpes de la victoria');
  assert.equal(nearMiss({ myTotal: 10, winnerTotal: 6 }), null);
  assert.equal(nearMiss({ myTotal: 12, winnerTotal: 6 }), null);
  assert.equal(nearMiss({ myTotal: 6, winnerTotal: 6 }), null);
});

test('nearMiss: desempate perdido con metros', () => {
  assert.equal(nearMiss({ myTotal: 6, winnerTotal: 6, tiebreak: { mine: 1.5, best: 1.18, position: 2 } }), 'Perdiste el desempate por 0.32 m');
  assert.equal(nearMiss({ myTotal: 6, winnerTotal: 6, tiebreak: { mine: 1, best: 1, position: 1 } }), null);
});

test('cardSummary: par (E), negativo, positivo y mejor hoyo', () => {
  const even = cardSummary([{ strokes: 3, par: 3 }, { strokes: 4, par: 4 }]);
  assert.equal(even.total, 7);
  assert.equal(even.vsPar, 'E');
  assert.equal(even.birdies, 0);
  const neg = cardSummary([{ strokes: 2, par: 3 }, { strokes: 3, par: 4 }, { strokes: 4, par: 4 }]);
  assert.equal(neg.vsPar, '-2');
  assert.equal(neg.birdies, 2);
  assert.equal(neg.best.strokes, 2);
  assert.equal(neg.bestLabel, 'Birdie');
  const pos = cardSummary([{ strokes: 6, par: 3 }, { strokes: 5, par: 4 }]);
  assert.equal(pos.vsPar, '+4');
  assert.equal(cardSummary([{ strokes: 3, par: 3 }, null]).total, 3);
  assert.equal(cardSummary([]).best, null);
  assert.equal(cardSummary([null]).vsPar, 'E');
});

const skin = (id, tier, unlock) => ({ id, name: id, tier, unlock });
const prog = (map) => ({ requirement: (s) => map[s.id] ?? { text: 'x', ratio: 0 } });

test('nextGoal: elige el ratio más alto por debajo de 1', () => {
  const skins = [skin('a', 'rare', { level: 5 }), skin('b', 'rare', { wins: 3 }), skin('c', 'rare', { level: 9 })];
  const g = nextGoal(prog({ a: { text: 'Nivel 5', ratio: 0.4 }, b: { text: '3 victorias', ratio: 0.67 }, c: { text: 'Nivel 9', ratio: 1 } }), skins);
  assert.equal(g.skinId, 'b');
  assert.equal(g.text, '3 victorias · 67 %');
  assert.equal(g.ratio, 0.67);
});

test('nextGoal: empate de ratio, gana el de menor tier; ignora código y de serie', () => {
  const skins = [skin('epic1', 'epic', { level: 8 }), skin('unc', 'uncommon', { level: 3 }), skin('sec', 'common', { code: true }), skin('base', 'common', undefined)];
  const g = nextGoal(prog({ epic1: { text: 'Nivel 8', ratio: 0.5 }, unc: { text: 'Nivel 3', ratio: 0.5 }, sec: { text: 'Código', ratio: 0.9 }, base: { text: 'De serie', ratio: 0.9 } }), skins);
  assert.equal(g.skinId, 'unc');
});

test('nextGoal: null si todo está desbloqueado', () => {
  const skins = [skin('a', 'rare', { level: 5 })];
  assert.equal(nextGoal(prog({ a: { text: 'Nivel 5', ratio: 1 } }), skins), null);
  assert.equal(nextGoal(prog({}), []), null);
});

test('streakLine: solo desde 2 victorias', () => {
  assert.equal(streakLine(0), null);
  assert.equal(streakLine(1), null);
  assert.equal(streakLine(2), 'Racha de 2 victorias');
  assert.equal(streakLine(5), 'Racha de 5 victorias');
});

test('againLabel: gratis y con precio (fmt)', () => {
  assert.deepEqual(againLabel({ entryFee: 0 }), { label: 'Revancha gratis', price: null });
  assert.deepEqual(againLabel({ entryFee: 5 }), { label: 'Revancha', price: '5' });
  assert.deepEqual(againLabel({ entryFee: 2.5 }), { label: 'Revancha', price: '2.50' });
});

test('podiumOrder: 2.º-1.º-3.º y mi fila fuera del top 3', () => {
  const rows = [
    { id: 'a', position: 1 }, { id: 'b', position: 2 }, { id: 'c', position: 3 }, { id: 'me', me: true, position: 4 },
    { id: 'bot', isBot: true, position: '–' },
  ];
  const p = podiumOrder(rows);
  assert.deepEqual(p.podium.map((r) => r.id), ['b', 'a', 'c']);
  assert.equal(p.meOutside.id, 'me');
  assert.equal(podiumOrder([{ id: 'me', me: true, position: 1 }, { id: 'b', position: 2 }]).meOutside, null);
  assert.deepEqual(podiumOrder([{ id: 'x', position: 1 }]).podium.map((r) => r.id), ['x']);
  // en práctica los bots tienen puesto y cuentan
  assert.equal(podiumOrder([{ id: 'bot', isBot: true, position: 1 }, { id: 'me', me: true, position: 2 }]).podium.length, 2);
});

test('legalLine: en vivo, cancelada, local de pago y práctica', () => {
  assert.equal(legalLine({ mode: 'live', pot: 80, commission: 8, prize: 72 }), 'Bote 80 · comisión 8 · premio 72 · los bots no cuentan');
  assert.equal(legalLine({ mode: 'live', cancelled: true }), 'Los bots no cuentan para el premio.');
  assert.equal(legalLine({ mode: 'local', pot: 8, commission: 0.8, prize: 7.2 }), 'Bote 8 · comisión 0.80 · premio 7.20');
  assert.equal(legalLine({ mode: 'practice' }), '');
  assert.equal(legalLine({ mode: 'practice', pot: 0, commission: 0, prize: 0 }), '');
});

test('prizeLine: gana, pierde, práctica y cancelada', () => {
  assert.deepEqual(prizeLine({ status: 'settled', payout: 10.8, pot: 12 }), { kind: 'win', amount: 10.8, label: null });
  assert.deepEqual(prizeLine({ status: 'settled', payout: 0, pot: 12 }), { kind: 'pot', amount: 12, label: 'Bote' });
  assert.deepEqual(prizeLine({ status: 'practice', payout: 0, pot: 0 }), { kind: 'none', amount: null, label: 'Sin dinero en juego' });
  assert.deepEqual(prizeLine({ status: 'cancelled', payout: 0, pot: 0 }), { kind: 'refund', amount: null, label: 'Te hemos devuelto la entrada' });
});

test('holeHero: hoyo normal, descalificado y distancia del desempate libre', () => {
  assert.deepEqual(holeHero({ strokes: 3, par: 4 }), { title: '¡Birdie!', sub: '3 golpes · par 4', tone: 'good' });
  assert.equal(holeHero({ strokes: 1, par: 3 }).sub, '1 golpe · par 3');
  assert.deepEqual(holeHero({ strokes: 8, par: 4, dq: true }), { title: 'Fuera de tiempo', sub: 'Se apuntan 8 golpes', tone: 'worse' });
  const d = holeHero({ strokes: 1, par: 1, distance: 0.456 });
  assert.equal(d.title, 'A 0.46 m de la diana');
  assert.notEqual(d.title, '¡Hoyo en uno!');
});

test('waitingTitle: singular, plural y cierre', () => {
  assert.equal(waitingTitle(1), 'Esperando a 1 jugador');
  assert.equal(waitingTitle(3), 'Esperando a 3 jugadores');
  assert.equal(waitingTitle(0), 'Cerrando la partida…');
});

test('prestigeUnlocked: solo si cruza un nivel de marco', () => {
  const frames = (lvl) => (lvl >= 10 ? ['f1', 'f2'] : lvl >= 5 ? ['f1'] : []).map((n) => ({ name: n }));
  assert.equal(prestigeUnlocked({ levelBefore: 6, level: { level: 7 } }, frames), null);
  const p = prestigeUnlocked({ levelBefore: 9, level: { level: 10 } }, frames);
  assert.equal(p.name, 'f2');
  assert.equal(prestigeUnlocked(null, frames), null);
});
