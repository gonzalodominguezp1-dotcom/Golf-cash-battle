import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHubWatch } from '../src/match/hubWatch.js';
import { createPartyWatch } from '../src/match/partyWatch.js';

const setup = (name = 'yo') => {
  const pw = createPartyWatch({
    parties: { mine: async () => ({ party: null, invites: [] }) },
    tournaments: {}, tiers: [],
    timers: { setTimeout: () => 1, clearTimeout() {} }, storage: { getItem: () => null, setItem() {} },
  });
  const hub = createHubWatch({ getPartyWatch: () => pw, rootId: 'hub', hasName: () => name });
  return { pw, hub };
};

test('hub: al entrar se hace start y al salir se libera (users vuelve a 0)', () => {
  const { pw, hub } = setup();
  hub('hub');
  assert.equal(pw.users(), 1);
  hub('tables');
  assert.equal(pw.users(), 0);
});

test('hub: volver a notificar el hub no suma de más, y entrar-salir-entrar sigue contando 1', () => {
  const { pw, hub } = setup();
  hub('hub'); hub('hub');
  assert.equal(pw.users(), 1);
  hub('sala'); hub('hub');
  assert.equal(pw.users(), 1);
  hub('sala');
  assert.equal(pw.users(), 0);
});

test('hub: sin nombre de usuario no se sondea; sin partyWatch no falla', () => {
  const { pw, hub } = setup('');
  hub('hub');
  assert.equal(pw.users(), 0);
  const none = createHubWatch({ getPartyWatch: () => null, rootId: 'hub', hasName: () => 'yo' });
  assert.doesNotThrow(() => { none('hub'); none('x'); });
});

test('hub: tras un stop forzado, volver al hub vuelve a sondear', () => {
  const { pw, hub } = setup();
  hub('hub');
  pw.stop({ force: true });
  assert.equal(pw.users(), 0);
  hub('hub');
  assert.equal(pw.users(), 1);
});
