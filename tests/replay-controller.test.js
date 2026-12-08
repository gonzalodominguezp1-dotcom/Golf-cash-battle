import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createReplayController } from '../src/match/replayController.js';
import { LocalReplay } from '../src/match/LocalReplay.js';
import { REPLAY_GRACE_MS } from '../src/match/replayRules.js';

// reloj y temporizadores falsos: el tiempo avanza a mano
function clock() {
  let t = 1_000_000;
  let id = 0;
  const q = new Map();
  const timers = {
    setTimeout: (fn, ms) => { q.set(++id, { fn, at: t + ms }); return id; },
    clearTimeout: (i) => { q.delete(i); },
  };
  const flush = () => new Promise((r) => setImmediate(r));
  return {
    now: () => t,
    timers,
    async advance(ms) {
      const end = t + ms;
      for (;;) {
        const next = [...q.entries()].filter(([, v]) => v.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        q.delete(next[0]);
        t = Math.max(t, next[1].at);
        next[1].fn(); // sin esperarla: una petición colgada espera a un temporizador que aún no ha vencido
        await flush();
      }
      t = end;
    },
  };
}

function setup({ others, canLaunch, offline } = {}) {
  const c = clock();
  const server = new LocalReplay({ me: 'Ana', others: others ?? [{ name: 'Leo', acceptAfterMs: 3000 }], now: c.now, canLaunch, seconds: 10 });
  const parties = offline
    ? { replayStart: async () => server.replayStart(), replayVote: async (a) => server.replayVote(a), replayStatus: async () => { if (offline.on) throw new Error('red'); return server.replayStatus(); } }
    : server;
  const log = { views: [], launch: [], room: [] };
  const ctl = createReplayController({
    parties, timers: c.timers, now: c.now,
    onView: (v) => log.views.push(v),
    onLaunch: (id) => log.launch.push(id),
    onRoom: (reason) => log.room.push(reason),
  });
  const last = () => log.views.filter(Boolean).at(-1);
  return { c, server, ctl, log, last };
}

test('todos aceptan a tiempo -> se lanza una sola vez con el torneo del servidor', async () => {
  const { c, ctl, log, last } = setup();
  ctl.start();
  await ctl.begin();
  assert.equal(last().iAccepted, true);
  assert.deepEqual(last().accepted, ['Ana']);
  assert.equal(last().seconds, 10);
  await c.advance(2000);
  assert.equal(last().seconds, 8);
  assert.deepEqual(log.launch, []);
  await c.advance(2500); // Leo acepta a los 3 s: el sondeo lo ve
  assert.deepEqual(log.launch, ['local-torneo']);
  assert.deepEqual(log.room, []);
  await c.advance(10000);
  assert.equal(log.launch.length, 1, 'no se repite');
  ctl.stop();
});

test('nadie más acepta -> a los 10 s del servidor todos a la sala (una sola vez, motivo expired)', async () => {
  const { c, ctl, log } = setup({ others: [{ name: 'Leo' }] });
  ctl.start();
  await ctl.begin();
  await c.advance(9000);
  assert.deepEqual(log.room, []);
  await c.advance(1600);
  assert.deepEqual(log.room, ['expired']);
  assert.deepEqual(log.launch, []);
  await c.advance(20000);
  assert.equal(log.room.length, 1);
  assert.equal(log.views.at(-1), null, 'el panel se retira');
  ctl.stop();
});

test('el otro propone: se ve «X quiere volver a jugar» con la cuenta del servidor y al aceptar se lanza', async () => {
  const { c, server, ctl, log, last } = setup({ others: [{ name: 'Leo', acceptAfterMs: 0 }] });
  server.proposeBy('Leo'); // Leo abre la votación; Ana (yo) aún no ha aceptado
  ctl.start();
  await c.advance(1600);
  assert.equal(last().proposedByMe, false);
  assert.equal(last().proposer, 'Leo');
  assert.equal(last().iAccepted, false);
  await ctl.accept();
  assert.deepEqual(log.launch, ['local-torneo']);
  ctl.stop();
});

test('alguien dice «ahora no» -> sala con motivo rejected', async () => {
  const { c, server, ctl, log } = setup();
  ctl.start();
  await ctl.begin();
  server.others = [{ name: 'Leo', acceptAfterMs: 1000, declines: true }];
  await c.advance(2000);
  assert.deepEqual(log.room, ['rejected']);
});

test('yo digo «ahora no» -> sala', async () => {
  const { ctl, log } = setup();
  ctl.start();
  await ctl.begin();
  await ctl.decline();
  assert.deepEqual(log.room, ['rejected']);
});

test('aceptan todos pero alguien no puede entrar (saldo) -> sala con motivo failed', async () => {
  const { c, ctl, log } = setup({ canLaunch: false });
  ctl.start();
  await ctl.begin();
  await c.advance(4500);
  assert.deepEqual(log.room, ['failed']);
  assert.deepEqual(log.launch, []);
});

test('acepta en el último instante (9,99 s) vale; pasados los 10 s ya no cuenta', async () => {
  const a = setup({ others: [{ name: 'Leo', acceptAfterMs: 9990 }] });
  await a.server.replayStart();
  await a.c.advance(9990);
  const s = await a.server.replayStatus();
  assert.equal(s.status, 'accepted');
  const b = setup({ others: [{ name: 'Leo', acceptAfterMs: 10010 }] });
  await b.server.replayStart();
  await b.c.advance(10010);
  assert.equal((await b.server.replayStatus()).status, 'expired');
  assert.equal((await b.server.replayVote(true)).status, 'expired', 'un voto tardío no abre una votación nueva');
});

test('sin red: la cuenta local llega a 0, no puede preguntar y vuelve a la sala tras el margen', async () => {
  const off = { on: false };
  const { c, ctl, log } = setup({ others: [{ name: 'Leo' }], offline: off });
  ctl.start();
  await ctl.begin();
  off.on = true; // se pierde la red justo después de proponer
  await c.advance(10000 - 100);
  assert.deepEqual(log.room, []);
  await c.advance(REPLAY_GRACE_MS + 1500);
  assert.deepEqual(log.room, ['expired']);
});

test('sin red al principio pero el servidor ya caducó: al volver la red lo ve y va a la sala', async () => {
  const off = { on: false };
  const { c, server, ctl, log } = setup({ others: [{ name: 'Leo' }], offline: off });
  ctl.start();
  await ctl.begin();
  off.on = true;
  await c.advance(5000);
  off.on = false;
  await c.advance(6000);
  assert.deepEqual(log.room, ['expired']);
  assert.equal((await server.replayStatus()).status, 'expired');
});

test('idempotente: pulsar dos veces no abre dos votaciones; una nueva solo cuando la anterior terminó', async () => {
  const { c, server } = setup({ others: [{ name: 'Leo' }] });
  const a = await server.replayStart();
  const b = await server.replayStart();
  assert.equal(a.id, b.id);
  await c.advance(10500);
  const d = await server.replayStart();
  assert.notEqual(d.id, a.id);
  assert.equal(d.status, 'pending');
});

test('una votación nueva tras otra resuelta vuelve a funcionar (ids distintos)', async () => {
  const { c, ctl, log } = setup({ others: [{ name: 'Leo' }] });
  ctl.start();
  await ctl.begin();
  await c.advance(11500);
  assert.deepEqual(log.room, ['expired']);
  await ctl.begin();
  await c.advance(11500);
  assert.deepEqual(log.room, ['expired', 'expired']);
});

test('error del servidor al abrir (no_tier): begin devuelve null y deja el código', async () => {
  const c = clock();
  const parties = { replayStart: async () => { throw Object.assign(new Error('x'), { code: 'no_tier' }); }, replayVote: async () => null, replayStatus: async () => ({ status: 'none' }) };
  const ctl = createReplayController({ parties, timers: c.timers, now: c.now, onView() {}, onLaunch() {}, onRoom() {} });
  assert.equal(await ctl.begin(), null);
  assert.equal(ctl.lastCode, 'no_tier');
});

test('llego tarde: una votación vieja ya caducada no me echa de la pantalla de resultado, pero una aceptada sí abre el torneo', async () => {
  const c = clock();
  const stale = { id: 'v0', status: 'expired', remaining: 0, age: 12, members: [] };
  let cur = stale;
  const parties = { replayStart: async () => cur, replayVote: async () => cur, replayStatus: async () => cur };
  const log = { room: [], launch: [] };
  const ctl = createReplayController({ parties, timers: c.timers, now: c.now, onView() {}, onLaunch: (id) => log.launch.push(id), onRoom: (r) => log.room.push(r) });
  ctl.start();
  await c.advance(4000);
  assert.deepEqual(log.room, [], 'la caducada hace 12 s se ignora');
  cur = { id: 'v1', status: 'accepted', tournament_id: 't9', remaining: 0, age: 6, members: [] };
  await c.advance(2000);
  assert.deepEqual(log.launch, ['t9']);
  // recién rechazada (1 s) y nunca vista abierta: sí cuenta, para que todos acaben en la sala
  cur = { id: 'v2', status: 'rejected', remaining: 0, age: 1, members: [] };
  await c.advance(2000);
  assert.deepEqual(log.room, ['rejected']);
});

test('la mesa cambió tras ver la propuesta: el voto no cuenta, no se lanza y todos a la sala con aviso', async () => {
  const { c, server, ctl, log } = setup({ others: [{ name: 'Leo', acceptAfterMs: 0 }] });
  server.proposeBy('Leo');
  ctl.start();
  await c.advance(1600); // la persona ve la mesa 'local-mesa'
  server.tierId = 'mesa-cara'; // el líder la cambia justo antes de que llegue el voto
  await ctl.accept();
  assert.deepEqual(log.room, ['tier_changed']);
  assert.deepEqual(log.launch, []);
  assert.equal((await server.replayStatus()).i_accepted, false, 'su voto no se contó');
});

test('abrir con una mesa distinta a la de la votación viva -> tier_changed', async () => {
  const { server, ctl, log } = setup({ others: [{ name: 'Leo' }] });
  server.proposeBy('Leo');
  assert.equal(await ctl.begin('mesa-barata'), null);
  assert.equal(ctl.lastCode, 'tier_changed');
  assert.deepEqual(log.room, ['tier_changed']);
});

test('respuesta tardía tras salir (stop): no lanza ni manda a la sala', async () => {
  const c = clock();
  let release;
  const parties = {
    replayStart: () => new Promise((res) => { release = res; }),
    replayVote: async () => null,
    replayStatus: async () => ({ status: 'none' }),
  };
  const log = { room: [], launch: [] };
  const ctl = createReplayController({ parties, timers: c.timers, now: c.now, onView() {}, onLaunch: (i) => log.launch.push(i), onRoom: (r) => log.room.push(r) });
  ctl.start();
  const p = ctl.begin('t');
  ctl.stop(); // sale al Lobby
  release({ id: 'x', status: 'accepted', tournament_id: 't1', remaining: 0, members: [] });
  assert.equal(await p, null);
  assert.deepEqual(log, { room: [], launch: [] });
});

test('una petición colgada no alarga el margen sin red: a 10 s + 2,5 s vuelve a la sala', async () => {
  const c = clock();
  const server = new LocalReplay({ me: 'Ana', others: [{ name: 'Leo' }], now: c.now, seconds: 10 });
  let hang = false;
  const parties = {
    replayStart: (t) => server.replayStart(t),
    replayVote: (a, t) => server.replayVote(a, t),
    replayStatus: () => (hang ? new Promise(() => {}) : server.replayStatus()),
  };
  const log = { room: [] };
  const ctl = createReplayController({ parties, timers: c.timers, now: c.now, onView() {}, onLaunch() {}, onRoom: (r) => log.room.push(r) });
  ctl.start();
  await ctl.begin('local-mesa');
  hang = true;
  await c.advance(10000 + REPLAY_GRACE_MS - 400);
  assert.deepEqual(log.room, []);
  await c.advance(700);
  assert.deepEqual(log.room, ['expired']);
});

test('borde del plazo: acepta en t < 10 s vale; en t = 10 s ya no', async () => {
  const a = setup({ others: [{ name: 'Leo', acceptAfterMs: 9999 }] });
  await a.server.replayStart();
  await a.c.advance(10000);
  assert.equal((await a.server.replayStatus()).status, 'accepted');
  const b = setup({ others: [{ name: 'Leo', acceptAfterMs: 10000 }] });
  await b.server.replayStart();
  await b.c.advance(10000);
  assert.equal((await b.server.replayStatus()).status, 'expired');
});
