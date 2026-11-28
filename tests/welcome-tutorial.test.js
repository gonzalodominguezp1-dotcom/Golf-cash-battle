import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startWelcome, seenKey } from '../src/ui/welcomeFlow.js';

const memStorage = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m };
};
// reloj manual: tick() ejecuta el intervalo
const fakeTimer = () => {
  let fn = null;
  return { every: (f) => { fn = f; return () => { fn = null; }; }, tick: () => fn?.(), get on() { return !!fn; } };
};
const ready = { routeId: 'hub', inMatch: false, splashVisible: false, blocked: false };
const flush = () => new Promise((r) => setImmediate(r));

function setup({ justVerified = true, storage = memStorage(), claim = async () => true, state = () => ready } = {}) {
  const timer = fakeTimer();
  const opened = [];
  const stop = startWelcome({
    uid: 'u1', takeJustVerified: () => justVerified, storage, claim, getState: state,
    open: () => opened.push(1), every: timer.every,
  });
  return { timer, opened, storage, stop };
}

test('cuenta antigua (sin verificar ahora): no espera ni llama al servidor', async () => {
  let calls = 0;
  const s = setup({ justVerified: false, claim: async () => { calls++; return true; } });
  assert.equal(s.timer.on, false);
  await flush();
  assert.equal(calls, 0);
  assert.equal(s.opened.length, 0);
});

test('recién verificada: espera al hub, reclama y abre; queda marcada en local', async () => {
  let st = { ...ready, splashVisible: true };
  const s = setup({ state: () => st });
  s.timer.tick();
  await flush();
  assert.equal(s.opened.length, 0);
  st = ready;
  s.timer.tick();
  await flush();
  assert.equal(s.opened.length, 1);
  assert.equal(s.storage.getItem(seenKey('u1')), '1');
  assert.equal(s.timer.on, false);
  s.timer.tick();
  await flush();
  assert.equal(s.opened.length, 1);
});

test('el servidor dice que ya lo vio (otro dispositivo): no abre', async () => {
  const s = setup({ claim: async () => false });
  s.timer.tick();
  await flush();
  assert.equal(s.opened.length, 0);
  assert.equal(s.storage.getItem(seenKey('u1')), '1');
});

test('el servidor falla (RPC sin desplegar): abre igual y marca en local', async () => {
  const s = setup({ claim: async () => { throw new Error('404'); } });
  s.timer.tick();
  await flush();
  assert.equal(s.opened.length, 1);
});

test('ya marcado en este navegador: no sale aunque llegue recién verificado', async () => {
  const s = setup({ storage: memStorage({ [seenKey('u1')]: '1' }) });
  assert.equal(s.timer.on, false);
});

test('dos ticks seguidos mientras se espera al servidor: una sola llamada', async () => {
  let calls = 0;
  const s = setup({ claim: async () => { calls++; return true; } });
  s.timer.tick();
  s.timer.tick();
  await flush();
  assert.equal(calls, 1);
  assert.equal(s.opened.length, 1);
});
