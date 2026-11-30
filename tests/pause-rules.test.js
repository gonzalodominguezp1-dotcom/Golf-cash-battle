import { test } from 'node:test';
import assert from 'node:assert/strict';
import { quitWarning, pauseTitle, pauseChips, clockLine, holePlace, livePlace } from '../src/ui/pauseRules.js';

test('quitWarning: Modo Libre no pierde nada', () => {
  assert.equal(quitWarning({ mode: 'free' }), 'Saldrás al lobby. No pierdes nada.');
});

test('quitWarning: práctica gratis y práctica de pago local', () => {
  assert.equal(quitWarning({ mode: 'practice', entryFee: 0 }), 'La partida de práctica se pierde.');
  const paid = quitWarning({ mode: 'practice', entryFee: 2.5 });
  assert.match(paid, /2\.50/);
  assert.match(paid, /no se devuelve/);
});

test('quitWarning: en vivo con hoyos pendientes explica el abandono y el precio con fmt', () => {
  const w = quitWarning({ mode: 'live', entryFee: 10, holesLeft: 2 });
  assert.match(w, /abandonas/);
  assert.match(w, /máximo de golpes/);
  assert.match(w, /entrada de 10 monedas no se devuelve/);
  assert.match(quitWarning({ mode: 'live', entryFee: 2.5, holesLeft: 1 }), /2\.50/);
});

test('quitWarning: en vivo en el desempate pierdes el desempate', () => {
  const w = quitWarning({ mode: 'live', entryFee: 5, holesLeft: 0, tiebreak: true });
  assert.match(w, /pierdes el desempate/);
  assert.match(w, /5/);
  assert.doesNotMatch(w, /máximo de golpes/);
});

test('quitWarning: en vivo con la ronda completa no habla de perder un desempate que no existe', () => {
  const w = quitWarning({ mode: 'live', entryFee: 5, holesLeft: 0 });
  assert.match(w, /Si hay empate en cabeza, se juega un desempate: si sales ahora, renuncias a él/);
  assert.doesNotMatch(w, /pierdes el desempate|máximo de golpes|abandonas/);
});

test('quitWarning: en vivo con este hoyo ya enviado solo penaliza los que faltan', () => {
  const w = quitWarning({ mode: 'live', entryFee: 5, holesLeft: 2, sent: true });
  assert.match(w, /los hoyos que te faltan cuentan con el máximo/);
  assert.doesNotMatch(w, /este hoyo/);
});

test('quitWarning: si el servidor ya te da por terminado, el premio llega igual, pero no sumas XP, victoria ni racha (tampoco en el desempate)', () => {
  for (const tiebreak of [false, true]) {
    const w = quitWarning({ mode: 'live', entryFee: 5, holesLeft: 0, tiebreak, finished: true });
    assert.match(w, /el premio te llega igual/);
    assert.match(w, /no sumas la XP, la victoria ni la racha/);
    assert.doesNotMatch(w, /pierdes|renuncias/);
  }
});

test('holePlace: el índice es el del hoyo que se ve, también después de enviarlo', () => {
  assert.deepEqual(holePlace({ index: 2, holes: 3, sent: false }), { holeIndex: 2, holes: 3, holesLeft: 1, sent: false, tiebreak: false, finished: false });
  const sent = holePlace({ index: 2, holes: 3, sent: true });
  assert.equal(sent.holesLeft, 0);
  assert.equal(pauseTitle({ mode: 'live', ...sent }), 'Hoyo 3 de 3');
  assert.match(quitWarning({ mode: 'live', entryFee: 5, ...sent }), /renuncias/);
  assert.equal(holePlace({ index: 0, holes: 3, sent: true }).holesLeft, 2);
  assert.equal(holePlace({ index: 3, holes: 3, sent: false, tiebreak: true }).holesLeft, 0);
});

test('livePlace: pausa y «atrás» salen de los mismos datos en cada momento de la partida en vivo', () => {
  const at = (hole, me, tying = false) => livePlace({ hole, tying, match: { holes: 3, me } });
  assert.deepEqual(at(0, { holesPlayed: 0 }), holePlace({ index: 0, holes: 3, sent: false }));
  assert.deepEqual(at(0, { holesPlayed: 1 }), holePlace({ index: 0, holes: 3, sent: true }));
  // ronda completa: aún no hay desempate
  const done = at(2, { holesPlayed: 3 });
  assert.equal(done.tiebreak, false);
  assert.equal(done.holesLeft, 0);
  assert.equal(pauseTitle({ mode: 'live', ...done }), 'Hoyo 3 de 3');
  // al volver a entrar con la ronda ya jugada no hay hoyo en pantalla (-1)
  assert.equal(at(-1, { holesPlayed: 3 }).holesLeft, 0);
  assert.equal(pauseTitle({ mode: 'live', ...at(-1, { holesPlayed: 3 }) }), 'Hoyo 3 de 3');
  assert.equal(at(-1, { holesPlayed: 1 }).holesLeft, 2);
  // desempate: desde el aviso (tying) hasta enviarlo
  assert.equal(at(2, { holesPlayed: 3 }, true).tiebreak, true);
  assert.equal(at(3, { holesPlayed: 3 }).tiebreak, true);
  assert.equal(at(3, { holesPlayed: 3, finished: true }).finished, true);
});

test('pauseTitle: hoyo, desempate y Modo Libre', () => {
  assert.equal(pauseTitle({ mode: 'practice', holeIndex: 1, holes: 3 }), 'Hoyo 2 de 3');
  assert.equal(pauseTitle({ mode: 'live', tiebreak: true }), 'Desempate');
  assert.equal(pauseTitle({ mode: 'free', courseNumber: 7 }), 'Modo Libre · Hoyo 7');
  assert.equal(pauseTitle({ mode: 'free', tiebreak: true }), 'Modo Libre · Desempate');
});

test('pauseChips: par, golpes (singular y plural), campo y mesa', () => {
  const chips = pauseChips({ par: 3, strokes: 1, courseName: 'Dunas', tier: { name: 'Plata', entryFee: 5 } });
  assert.deepEqual(chips.map((c) => c.text), ['Par 3', '1 golpe', 'Dunas', 'Plata']);
  assert.equal(chips.at(-1).fee, 5);
  assert.equal(pauseChips({ par: 4, strokes: 2, courseName: 'X', tier: { name: 'Práctica', entryFee: 0 } }).at(-1).fee, null);
  assert.equal(pauseChips({ par: 4, strokes: 0, courseName: 'X' }).length, 3);
});

test('clockLine: en vivo, en práctica y sin límite', () => {
  assert.match(clockLine({ mode: 'live', secs: 12 }), /en directo.*12 s/);
  assert.match(clockLine({ mode: 'practice', secs: 7 }), /Los rivales siguen jugando.*7 s/);
  assert.equal(clockLine({ mode: 'live', secs: null }), null);
  assert.equal(clockLine({ mode: 'live', secs: 0 }), null, 'a 0 no se queda «quedan 0 s»');
  assert.match(clockLine({ mode: 'live', secs: 1 }), /1 s/);
});
