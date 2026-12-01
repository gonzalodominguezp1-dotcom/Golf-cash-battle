import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWelcome, seenKey, PENDING_KEY, MAX_WAIT_MS } from '../src/ui/welcomeFlow.js';

const memStorage = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
};
// reloj manual: tick() ejecuta el intervalo
const fakeTimer = () => {
  let fn = null;
  let active = 0;
  return {
    every: (f) => { fn = f; active++; let on = true; return () => { if (on) { on = false; active--; } fn = null; }; },
    tick: () => fn?.(),
    get on() { return !!fn; },
    get active() { return active; },
  };
};
const ready = { routeId: 'hub', inMatch: false, splashVisible: false, blocked: false };
const flush = () => new Promise((r) => setImmediate(r));
const VIEW = { id: 'view' };

// marca «recién verificado» de la pestaña (sessionStorage): se lee sin borrarla y se borra aparte
function marker(on = true) {
  const m = { on, consumed: 0 };
  m.peek = () => m.on;
  m.consume = () => { m.consumed++; m.on = false; };
  return m;
}

function setup({
  justVerified = true, storage = memStorage(), claim = async () => true, state = () => ready,
  load = async () => VIEW, claimTimeoutMs, loadTimeoutMs, now, session = memStorage(), open,
} = {}) {
  const timer = fakeTimer();
  const mk = marker(justVerified);
  const opened = [];
  const errors = [];
  const w = createWelcome({
    uid: 'u1', justVerified: mk.peek, consumeJustVerified: mk.consume, storage, session, claim, load, getState: state,
    open: open ?? ((view) => opened.push(view)), every: timer.every, claimTimeoutMs, loadTimeoutMs, now,
    onError: (e) => errors.push(e),
  });
  w.start();
  return { timer, opened, storage, session, mk, w, errors };
}

test('cuenta antigua (sin verificar ahora): no espera ni llama al servidor', async () => {
  let calls = 0;
  const s = setup({ justVerified: false, claim: async () => { calls++; return true; } });
  assert.equal(s.timer.on, false);
  await flush();
  assert.equal(calls, 0);
  assert.equal(s.opened.length, 0);
});

test('recién verificada: espera al hub, carga la vista, reclama y abre; marca local y borra la marca de la pestaña', async () => {
  let st = { ...ready, splashVisible: true };
  const s = setup({ state: () => st });
  s.timer.tick();
  await flush();
  assert.equal(s.opened.length, 0);
  assert.equal(s.mk.on, true);
  st = ready;
  s.timer.tick();
  await flush();
  assert.deepEqual(s.opened, [VIEW]);
  assert.equal(s.storage.getItem(seenKey('u1')), '1');
  assert.equal(s.mk.on, false);
  assert.equal(s.timer.on, false);
  s.timer.tick();
  s.w.start(); // volver al hub en la misma sesión: ya está hecho
  await flush();
  assert.equal(s.opened.length, 1);
});

test('el servidor dice que ya lo vio (otro dispositivo): no abre', async () => {
  const s = setup({ claim: async () => false });
  s.timer.tick();
  await flush();
  assert.equal(s.opened.length, 0);
  assert.equal(s.storage.getItem(seenKey('u1')), '1');
  assert.equal(s.mk.on, false);
});

test('el servidor falla (RPC sin desplegar): abre igual y marca en local', async () => {
  const s = setup({ claim: async () => { throw new Error('404'); } });
  s.timer.tick();
  await flush();
  assert.equal(s.opened.length, 1);
  assert.equal(s.storage.getItem(seenKey('u1')), '1');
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

test('la espera caduca sin llegar al hub: la marca sigue y se reintenta al volver a montar el hub', async () => {
  let t = 0;
  let st = { ...ready, inMatch: true };
  let calls = 0;
  const s = setup({ state: () => st, now: () => t, claim: async () => { calls++; return true; } });
  s.timer.tick();
  t = MAX_WAIT_MS + 1;
  s.timer.tick();
  await flush();
  assert.equal(s.timer.on, false); // dejó de esperar
  assert.equal(s.mk.on, true); // sin perder la marca
  assert.equal(s.mk.consumed, 0);
  assert.equal(s.storage.getItem(seenKey('u1')), null);
  st = ready;
  s.w.start(); // el hub se vuelve a montar
  assert.equal(s.timer.on, true);
  s.timer.tick();
  await flush();
  assert.equal(calls, 1);
  assert.equal(s.opened.length, 1);
  assert.equal(s.mk.on, false);
});

test('start() mientras ya espera: no arranca otra espera', async () => {
  let calls = 0;
  const s = setup({ claim: async () => { calls++; return true; } });
  s.w.start();
  s.w.start();
  s.timer.tick();
  await flush();
  assert.equal(calls, 1);
});

test('falla la carga de la vista: no reclama ni marca, y se reintenta al volver al hub', async () => {
  let calls = 0;
  let fail = true;
  const s = setup({
    claim: async () => { calls++; return true; },
    load: async () => { if (fail) throw new Error('chunk'); return VIEW; },
  });
  s.timer.tick();
  await flush();
  assert.equal(calls, 0);
  assert.equal(s.opened.length, 0);
  assert.equal(s.storage.getItem(seenKey('u1')), null);
  assert.equal(s.mk.on, true);
  assert.equal(s.timer.on, false);
  fail = false;
  s.w.start();
  s.timer.tick();
  await flush();
  assert.equal(calls, 1);
  assert.equal(s.opened.length, 1);
});

test('el servidor no responde: vence el plazo, abre con el respaldo local y no se queda ocupado', async () => {
  const s = setup({ claim: () => new Promise(() => {}), claimTimeoutMs: 15 });
  s.timer.tick();
  await flush();
  assert.equal(s.opened.length, 0);
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(s.opened.length, 1);
  assert.equal(s.storage.getItem(seenKey('u1')), '1');
  assert.equal(s.mk.on, false);
});

test('el jugador sale del hub mientras responde el servidor: queda pendiente y sale una vez al volver, sin reclamar', async () => {
  let st = ready;
  let release;
  let calls = 0;
  const s = setup({ state: () => st, claim: () => { calls++; return new Promise((r) => { release = r; }); } });
  s.timer.tick();
  await flush();
  st = { ...ready, routeId: 'tables' };
  release(true);
  await flush();
  assert.equal(s.opened.length, 0);
  assert.equal(s.session.getItem(PENDING_KEY), 'u1'); // atada a la cuenta
  assert.equal(s.timer.on, false);
  st = ready;
  s.w.start(); // vuelve al hub en esta pestaña
  s.timer.tick();
  await flush();
  assert.equal(calls, 1); // no vuelve a reclamar
  assert.deepEqual(s.opened, [VIEW]);
  assert.equal(s.session.getItem(PENDING_KEY), null);
  assert.equal(s.storage.getItem(seenKey('u1')), '1');
  assert.equal(s.mk.on, false);
  s.w.start();
  s.timer.tick();
  await flush();
  assert.equal(s.opened.length, 1); // no sale dos veces
});

test('pendiente de otra cuenta en la pestaña: no se abre', async () => {
  const session = memStorage({ [PENDING_KEY]: 'u2' });
  const s = setup({ justVerified: false, session });
  assert.equal(s.timer.on, false);
  await flush();
  assert.equal(s.opened.length, 0);
});

test('la vista no carga a tiempo: no reclama ni marca, y se reintenta al volver al hub', async () => {
  let calls = 0;
  let hang = true;
  const s = setup({
    claim: async () => { calls++; return true; },
    load: () => (hang ? new Promise(() => {}) : Promise.resolve(VIEW)),
    loadTimeoutMs: 15,
  });
  s.timer.tick();
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(calls, 0);
  assert.equal(s.opened.length, 0);
  assert.equal(s.storage.getItem(seenKey('u1')), null);
  assert.equal(s.mk.on, true);
  hang = false;
  s.w.start(); // ya no espera: arranca otra vez
  assert.equal(s.timer.on, true);
  s.timer.tick();
  await flush();
  assert.equal(calls, 1);
  assert.equal(s.opened.length, 1);
});

test('abrir lanza: se captura, no consume la marca local y queda pendiente para el próximo hub', async () => {
  let fail = true;
  let calls = 0;
  const opened = [];
  const s = setup({
    claim: async () => { calls++; return true; },
    open: (view) => { if (fail) throw new Error('pintura'); opened.push(view); },
  });
  s.timer.tick();
  await flush();
  assert.equal(s.errors.length, 1); // registrado, sin rechazo suelto
  assert.equal(s.mk.on, true);
  assert.equal(s.mk.consumed, 0);
  assert.equal(s.storage.getItem(seenKey('u1')), null);
  assert.equal(s.session.getItem(PENDING_KEY), 'u1');
  fail = false;
  s.w.start();
  s.timer.tick();
  await flush();
  assert.equal(calls, 1);
  assert.deepEqual(opened, [VIEW]);
  assert.equal(s.mk.on, false);
  assert.equal(s.session.getItem(PENDING_KEY), null);
});

test('pendiente de esta cuenta sin recién verificada: se abre (rama !pending() de start)', async () => {
  const s = setup({ justVerified: false, session: memStorage({ [PENDING_KEY]: 'u1' }) });
  assert.equal(s.timer.on, true);
  s.timer.tick();
  await flush();
  assert.deepEqual(s.opened, [VIEW]);
  assert.equal(s.session.getItem(PENDING_KEY), null);
});

test('bloqueado por una ventana pero aún en el hub: queda pendiente y vuelve a sondear solo, sin duplicar intervalos', async () => {
  let st = ready;
  let release;
  let calls = 0;
  const s = setup({ state: () => st, claim: () => { calls++; return new Promise((r) => { release = r; }); } });
  s.timer.tick();
  await flush();
  st = { ...ready, blocked: true }; // un overlay tapa el hub, la ruta sigue siendo 'hub'
  release(true);
  await flush();
  assert.equal(s.opened.length, 0);
  assert.equal(s.session.getItem(PENDING_KEY), 'u1');
  assert.equal(s.timer.on, true); // sondea otra vez sin esperar al próximo montaje
  assert.equal(s.timer.active, 1);
  s.w.start();
  assert.equal(s.timer.active, 1); // start() extra no abre otro intervalo
  st = ready;
  s.timer.tick();
  await flush();
  assert.equal(calls, 1);
  assert.deepEqual(s.opened, [VIEW]);
  assert.equal(s.session.getItem(PENDING_KEY), null);
  assert.equal(s.timer.active, 0);
});

test('fuera del hub (otra ruta): queda pendiente y no sondea hasta el próximo montaje', async () => {
  let st = ready;
  let release;
  const s = setup({ state: () => st, claim: () => new Promise((r) => { release = r; }) });
  s.timer.tick();
  await flush();
  st = { ...ready, routeId: 'tables' };
  release(true);
  await flush();
  assert.equal(s.session.getItem(PENDING_KEY), 'u1');
  assert.equal(s.timer.active, 0);
});

test('al abrir no se borra la pendiente de otra cuenta', async () => {
  const session = memStorage({ [PENDING_KEY]: 'u2' });
  const s = setup({ session }); // u1 recién verificada; la pendiente de la pestaña es de u2
  s.timer.tick();
  await flush();
  assert.deepEqual(s.opened, [VIEW]);
  assert.equal(session.getItem(PENDING_KEY), 'u2');
});

test('pendiente pero este navegador ya lo vio (pestaña duplicada): no se abre y se descarta la pendiente', async () => {
  const storage = memStorage();
  const s = setup({ justVerified: false, storage, session: memStorage({ [PENDING_KEY]: 'u1' }) });
  storage.setItem(seenKey('u1'), '1'); // la otra pestaña lo enseñó entre medias
  s.timer.tick();
  await flush();
  assert.equal(s.opened.length, 0);
  assert.equal(s.session.getItem(PENDING_KEY), null);
});
