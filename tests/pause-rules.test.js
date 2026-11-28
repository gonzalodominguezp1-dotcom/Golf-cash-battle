import { test } from 'node:test';
import assert from 'node:assert/strict';
import { quitWarning, pauseTitle, pauseChips, clockLine } from '../src/ui/pauseRules.js';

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
});
