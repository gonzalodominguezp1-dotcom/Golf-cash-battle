import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPartyWatch, PARTY_POLL_MS } from '../src/match/partyWatch.js';

function fakeTimers() {
  let id = 0;
  const live = new Map();
  return {
    setTimeout: (fn, ms) => { live.set(++id, { fn, ms }); return id; },
    clearTimeout: (i) => { live.delete(i); },
    live: () => live.size,
    next: () => [...live.entries()][0],
    async fire() {
      const [i, t] = this.next();
      live.delete(i);
      await t.fn();
      await flush();
    },
  };
}
const flush = () => new Promise((r) => setImmediate(r));
const mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };

function setup(over = {}) {
  const timers = fakeTimers();
  const calls = [];
  let state = { party: null, invites: [] };
  const parties = {
    mine: async () => state,
    invite: async (n) => { calls.push(['invite', n]); return state; },
    ready: async (v) => { calls.push(['ready', v]); return state; },
    setTier: async (id) => { calls.push(['setTier', id]); return state; },
    leave: async () => { calls.push(['leave']); return state; },
    respond: async () => state,
  };
  const tournaments = { get: async (id) => ({ id, status: 'open', me: { finished: false } }) };
  const w = createPartyWatch({ parties, tournaments, tiers: [{ id: 't1' }], timers, storage: mem(), ...over });
  return { w, timers, calls, set: (s) => { state = s; } };
}

test('start sondea cada PARTY_POLL_MS y stop deja 0 timers', async () => {
  const { w, timers } = setup();
  w.start();
  await flush();
  assert.equal(PARTY_POLL_MS, 3000);
  assert.equal(timers.next()[1].ms, 3000);
  w.stop();
  assert.equal(timers.live(), 0);
});

test('stop con consulta en vuelo no reprograma', async () => {
  const { w, timers } = setup();
  w.start();
  w.stop();
  await flush();
  assert.equal(timers.live(), 0);
});

test('notifica a los suscriptores solo cuando el estado cambia', async () => {
  const { w, timers, set } = setup();
  const seen = [];
  w.subscribe((s) => seen.push(s));
  w.start();
  await flush();
  await timers.fire();
  assert.equal(seen.length, 1);
  set({ party: { leader: true, members: [], invited: [] }, invites: [] });
  await timers.fire();
  assert.equal(seen.length, 2);
  assert.equal(w.state.party.leader, true);
});

test('un torneo nuevo del grupo llama a onNewMatch una sola vez', async () => {
  const { w, timers, set } = setup();
  const got = [];
  w.onNewMatch((m) => got.push(m.id));
  w.start();
  await flush();
  set({ party: { tournament_id: 'x1', members: [], invited: [] }, invites: [] });
  await timers.fire();
  await timers.fire();
  assert.deepEqual(got, ['x1']);
});

test('pickTier: el líder fija la mesa y se pone listo; el miembro solo confirma la del líder', async () => {
  const { w, calls, set } = setup();
  set({ party: { leader: true, tier_id: null, members: [], invited: [] }, invites: [] });
  w.start();
  await flush();
  await w.pickTier({ id: 't1' });
  assert.deepEqual(calls, [['setTier', 't1'], ['ready', true]]);
  calls.length = 0;
  set({ party: { leader: false, tier_id: 't1', members: [], invited: [] }, invites: [] });
  await w.apply(async () => (await w.state, { party: { leader: false, tier_id: 't1', members: [], invited: [] }, invites: [] }));
  await w.pickTier({ id: 't1' });
  assert.deepEqual(calls, [['ready', true]]);
  w.stop();
});

test('apply convierte el error en mensaje y lo pasa a los suscriptores', async () => {
  const { w } = setup();
  const metas = [];
  w.subscribe((s, meta) => metas.push(meta));
  await w.apply(async () => { throw Object.assign(new Error(), { code: 'party_full' }); });
  assert.equal(metas.at(-1).msg, 'El grupo está completo.');
  await w.apply(async () => ({ party: null, invites: [] }), 'Hecho.');
  assert.equal(metas.at(-1).msg, 'Hecho.');
});

test('con el almacenamiento bloqueado no lanza al construir ni al usar', async () => {
  const bad = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  const { w, timers } = setup({ storage: bad });
  w.start();
  await flush();
  assert.equal(timers.live(), 1);
  w.stop();
});

test('storage por defecto que lanza al acceder no rompe createPartyWatch', async () => {
  const saved = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('blocked'); } });
  try {
    const { w, timers } = setup({ storage: undefined });
    w.start();
    await flush();
    assert.equal(timers.live(), 1);
    w.stop();
  } finally {
    if (saved) Object.defineProperty(globalThis, 'localStorage', saved); else delete globalThis.localStorage;
  }
});

test('un torneo nuevo sin suscriptores no se marca como visto; al suscribirse se abre', async () => {
  const { w, timers, set } = setup();
  set({ party: { tournament_id: 'x9', members: [], invited: [] }, invites: [] });
  w.start();
  await flush();
  await timers.fire();
  const got = [];
  w.onNewMatch((m) => got.push(m.id));
  await timers.fire();
  assert.deepEqual(got, ['x9']);
});

test('start; stop; start sin esperar deja un solo timer y start repetido no duplica el sondeo (cuenta 2 usuarios)', async () => {
  const { w, timers } = setup();
  w.start(); w.stop(); w.start(); w.start();
  await flush();
  assert.equal(timers.live(), 1);
  w.stop(); // quedan 1 de 2
  assert.equal(timers.live(), 1);
  w.stop();
  assert.equal(timers.live(), 0);
});

test('mine() que rechaza no rompe el sondeo', async () => {
  const { w, timers } = setup({ parties: { mine: async () => { throw new Error('x'); } } });
  w.start();
  await flush();
  assert.equal(timers.live(), 1);
  w.stop();
});

test('tournaments.get que lanza no abre nada ni rompe el sondeo', async () => {
  const { w, timers, set } = setup({ tournaments: { get: async () => { throw new Error('x'); } } });
  const got = [];
  w.onNewMatch((m) => got.push(m));
  set({ party: { tournament_id: 'z', members: [], invited: [] }, invites: [] });
  w.start();
  await flush();
  assert.deepEqual(got, []);
  assert.equal(timers.live(), 1);
  w.stop();
});

test('stop mientras tournaments.get está en vuelo no dispara onNewMatch', async () => {
  let release;
  const gate = new Promise((r) => { release = r; });
  const { w, set } = setup({ tournaments: { get: async (id) => { await gate; return { id, status: 'open', me: { finished: false } }; } } });
  const got = [];
  w.onNewMatch((m) => got.push(m));
  set({ party: { tournament_id: 'q', members: [], invited: [] }, invites: [] });
  w.start();
  await flush();
  w.stop();
  release();
  await flush();
  assert.deepEqual(got, []);
});

test('si abrir el torneo falla una vez (get o aviso), no queda marcado como visto y el siguiente intento lo abre', async () => {
  for (const failing of ['get', 'open']) {
    let calls = 0;
    const opened = [];
    const { w, timers, set } = setup({
      tournaments: { get: async (id) => { calls += 1; if (failing === 'get' && calls === 1) throw new Error('red'); return { id, status: 'open', me: { finished: false } }; } },
    });
    set({ party: { tournament_id: 't1' }, invites: [] });
    let first = true;
    w.onNewMatch(async (m) => { if (failing === 'open' && first) { first = false; throw new Error('saldo'); } opened.push(m.id); });
    w.start();
    await flush();
    assert.deepEqual(opened, [], `${failing}: el primer intento falla`);
    await timers.fire();
    assert.deepEqual(opened, ['t1'], `${failing}: el segundo lo abre`);
    w.stop();
  }
});

test('si el aviso lanza pero la partida ya se abrió, no se reabre (no se abandona el torneo pagado)', async () => {
  const opened = [];
  let live = null;
  const { w, timers, set } = setup({ isOpen: (id) => live === id });
  set({ party: { tournament_id: 't1' }, invites: [] });
  w.onNewMatch(async (m) => { opened.push(m.id); live = m.id; throw new Error('fallo dentro de beginLive'); });
  w.start();
  await flush();
  await timers.fire();
  await timers.fire();
  assert.deepEqual(opened, ['t1'], 'enterLive se llama una sola vez');
  w.stop();
});

test('contador de usuarios: stop solo para al llegar a 0 (Mesas <-> Amigos monta la nueva antes de destruir la vieja)', async () => {
  const { w, timers } = setup();
  w.start(); // pantalla vieja
  w.start(); // pantalla nueva, montada antes de destruir la vieja
  await flush();
  assert.equal(w.users(), 2);
  w.stop(); // se destruye la vieja
  assert.equal(w.users(), 1);
  assert.equal(timers.live(), 1); // el sondeo sigue vivo
  w.stop();
  assert.equal(w.users(), 0);
  assert.equal(timers.live(), 0);
});

test('stop de más no baja de 0 ni rompe un start posterior', async () => {
  const { w, timers } = setup();
  w.stop();
  w.stop();
  assert.equal(w.users(), 0);
  w.start();
  await flush();
  assert.equal(timers.live(), 1);
  w.stop();
  assert.equal(timers.live(), 0);
});

test('stop({ force: true }) lo para del todo aunque haya varios usuarios', async () => {
  const { w, timers } = setup();
  w.start(); w.start(); w.start();
  await flush();
  w.stop({ force: true });
  assert.equal(w.users(), 0);
  assert.equal(timers.live(), 0);
  w.start(); // vuelve a arrancar limpio
  await flush();
  assert.equal(w.users(), 1);
  assert.equal(timers.live(), 1);
  w.stop();
});

test('Mesas -> Sala: el stop forzado de leavePlay no deja que el destroy de la pantalla vieja pare el sondeo de la nueva', async () => {
  const { w, timers, set } = setup();
  const got = [];
  w.onNewMatch((m) => got.push(m.id));
  const releaseOld = w.start(); // Mesas montada
  await flush();
  w.stop({ force: true }); // la Sala llama a ctx.leavePlay() al montarse (releasePlay)
  const releaseNew = w.start(); // el panel de la Sala
  releaseOld(); // el host destruye Mesas después de montar la Sala
  await flush();
  assert.equal(w.users(), 1);
  assert.equal(timers.live(), 1); // el sondeo sigue vivo con la Sala a la vista
  set({ party: { tournament_id: 'x9', members: [], invited: [] }, invites: [] });
  await timers.fire();
  assert.deepEqual(got, ['x9']);
  releaseNew();
  assert.equal(timers.live(), 0);
});

test('un release se puede llamar dos veces sin restar de más', async () => {
  const { w } = setup();
  const a = w.start();
  w.start();
  a(); a();
  assert.equal(w.users(), 1);
});

test('apply con el sondeo muerto abre igualmente el torneo que devuelve «Listo»', async () => {
  const { w, set } = setup();
  const got = [];
  w.onNewMatch((m) => got.push(m.id));
  set({ party: { tournament_id: 'r1', members: [], invited: [] }, invites: [] });
  await w.apply(async () => ({ party: { tournament_id: 'r1', members: [], invited: [] }, invites: [] }));
  assert.deepEqual(got, ['r1']);
});

test('si la primera lectura del torneo llega sin «me», se reintenta en el siguiente sondeo', async () => {
  let n = 0;
  const { w, timers, set } = setup({ tournaments: { get: async (id) => ({ id, status: 'open', me: ++n === 1 ? null : { finished: false } }) } });
  const got = [];
  w.onNewMatch((m) => got.push(m.id));
  w.start();
  await flush();
  set({ party: { tournament_id: 'p1', members: [], invited: [] }, invites: [] });
  await timers.fire();
  await timers.fire();
  assert.deepEqual(got, ['p1']);
});

test('sin «me» se sigue reintentando hasta 45 s: si aparece a los 20 s se abre; pasado el plazo se da por visto', async () => {
  let clock = 0;
  let meAt = 20000;
  const { w, timers, set } = setup({ now: () => clock, tournaments: { get: async (id) => ({ id, status: 'open', me: clock >= meAt ? { finished: false } : null }) } });
  const got = [];
  w.onNewMatch((m) => got.push(m.id));
  w.start();
  await flush();
  set({ party: { tournament_id: 'q1', members: [], invited: [] }, invites: [] });
  for (clock = 0; clock < 20000; clock += 3000) await timers.fire();
  assert.deepEqual(got, []);
  clock = 21000;
  await timers.fire();
  assert.deepEqual(got, ['q1']);
  // otro torneo que nunca trae «me»: tras 45 s deja de reintentarse
  meAt = Infinity;
  set({ party: { tournament_id: 'q2', members: [], invited: [] }, invites: [] });
  let reads = 0;
  const base = clock;
  for (; clock < base + 60000; clock += 3000) { await timers.fire(); reads++; }
  assert.deepEqual(got, ['q1']);
  assert.ok(reads >= 15);
});

test('plazo de 45 s sin «me»: a los 42 s todavía se abre; si nunca llega, a partir de 45 s se marca visto y se deja de leer', async () => {
  const run = async (meAt) => {
    let clock = 0, reads = 0;
    const storage = mem();
    const { w, timers, set } = setup({ storage, now: () => clock, tournaments: { get: async (id) => { reads++; return { id, status: 'open', me: clock >= meAt ? { finished: false } : null }; } } });
    const got = [];
    w.onNewMatch((m) => got.push(m.id));
    w.start();
    await flush();
    set({ party: { tournament_id: 'z1', members: [], invited: [] }, invites: [] });
    const marks = [];
    for (clock = 0; clock <= 60000; clock += 3000) {
      await timers.fire();
      marks.push([clock, storage.getItem('gcb.party.seen'), reads]);
    }
    return { got, marks };
  };
  const late = await run(42000);
  assert.deepEqual(late.got, ['z1']);
  const never = await run(Infinity);
  assert.deepEqual(never.got, []);
  const firstSeen = never.marks.find(([, s]) => s === 'z1');
  assert.ok(firstSeen, 'se marca visto tras el plazo');
  assert.ok(firstSeen[0] >= 45000 && firstSeen[0] <= 48000);
  const at = never.marks.findIndex(([, s]) => s === 'z1');
  const readsAtMark = never.marks[at][2];
  assert.equal(never.marks.at(-1)[2], readsAtMark); // ya no se vuelve a leer
});
