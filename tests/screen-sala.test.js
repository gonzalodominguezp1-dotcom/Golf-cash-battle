import { register } from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';
register('./helpers/cssStubLoader.mjs', import.meta.url);
const { fakeEnv } = await import('./helpers/fakeEnv.js');
const { createScope } = await import('../src/screens/lifecycle.js');
const { mount } = await import('../src/screens/sala.js');
const { createRoutes } = await import('../src/screens/routes.js');
const { GO_ROUTES } = await import('../src/screens/navigate.js');
const { preselectedRaceTrack, preselectRaceTrack } = await import('../src/game/race/raceTracks.js');

const BOXES = new Set(['data-sala-body', 'data-sala-party', 'data-sala-race', 'data-sala-tables', 'data-sala-rooms']);
function fakeNode(env, parent = null) {
  const stubs = new Map(), kids = new Map();
  let html = '';
  const camel = (a) => a.replace(/^data-/, '').replace(/-(\w)/g, (_, c) => c.toUpperCase());
  const stub = (attr, val) => {
    const k = `${attr}=${val}`;
    if (!stubs.has(k)) { const e = env.el('button'); e.dataset = { [camel(attr)]: val }; e.value = ''; e.focus = () => { env.doc.activeElement = e; }; stubs.set(k, e); }
    return stubs.get(k);
  };
  const node = {
    isConnected: true,
    dataset: {},
    get innerHTML() { return html; },
    set innerHTML(v) { html = v; stubs.clear(); kids.clear(); },
    contains: (e) => [...stubs.values()].includes(e),
    hay: () => html || parent?.hay() || '',
    querySelectorAll(sel) {
      const attr = sel.match(/^\[(data-[\w-]+)\]$/)?.[1];
      if (!attr) return [];
      return [...node.hay().matchAll(new RegExp(`${attr}="([^"]*)"`, 'g'))].map((m) => stub(attr, m[1]));
    },
    querySelector(sel) {
      const m = sel.match(/^\[(data-[\w-]+)(?:="([^"]+)")?\]$/);
      if (!m) return null;
      const has = m[2] === undefined ? node.hay().includes(m[1]) : node.hay().includes(`${m[1]}="${m[2]}"`);
      if (!has) return null;
      if (BOXES.has(m[1])) { if (!kids.has(m[1])) kids.set(m[1], fakeNode(env, node)); return kids.get(m[1]); }
      return m[2] === undefined ? node.querySelectorAll(`[${m[1]}]`)[0] : stub(m[1], m[2]); // sin valor: el mismo nodo que da querySelectorAll
    },
  };
  return node;
}

const settle = () => new Promise((r) => setImmediate(r));
const FRIENDS = () => ({
  friends: [{ name: 'Ana', level: 3, frame: null, avatar: null, online: true }, { name: 'Bo', level: 1, frame: null, avatar: null, online: false }],
  incoming: [{ name: 'Cy' }], outgoing: [],
});
const ROOMS = () => [{ party: 'room-1', friend: 'Ana', free: 2, size: 4, tier_id: null, members: ['Ana', 'Zed'] }];
const SOLO = { party: null, invites: [] };
const IN_ROOM = () => ({
  party: { id: 'p1', leader: true, size: 4, tier_id: null, invited: [], members: [{ name: 'yo', me: true, leader: true, ready: false }, { name: 'Ana', ready: false }] },
  invites: [],
});

function makeCtx(env, over = {}) {
  const calls = { push: [], back: 0, join: [], invite: [], setTier: [], pick: [], remove: [], add: [], start: 0, stop: 0, leave: 0, find: 0, dialogs: [] };
  const state = { rooms: ROOMS(), findFails: false, dialogs: [], friends: FRIENDS() };
  const account = {
    profile: { username: 'yo' },
    friends: async () => state.friends,
    addFriend: async (n) => { calls.add.push(n); return 'pending'; },
    removeFriend: async (n) => { calls.remove.push(n); },
  };
  const subs = new Set();
  const partyWatch = {
    state: SOLO,
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
    start() { calls.start++; return () => { calls.stop++; }; },
    stop() { calls.stop++; },
    pickTier(tier) { calls.pick.push(tier.id); return Promise.resolve(); },
    async apply(job, ok = '') {
      this.state = await job();
      for (const fn of [...subs]) fn(this.state, { msg: ok });
    },
  };
  const parties = {
    mine: async () => partyWatch.state,
    invite: async (n) => { calls.invite.push(n); return IN_ROOM(); },
    respond: async () => SOLO,
    leave: async () => { calls.leave++; return SOLO; },
    ready: async () => partyWatch.state,
    setTier: async (id) => { calls.setTier.push(id); return partyWatch.state; },
    findRooms: async () => { calls.find++; if (state.findFails) throw new Error('rpc'); return state.rooms; },
    joinFriend: async (id) => { calls.join.push(id); return IN_ROOM(); },
    replayStatus: async () => ({ status: 'none' }),
    replayVote: async () => ({ status: 'none' }),
    replayStart: async () => ({ status: 'none' }),
  };
  const ctx = {
    router: { push: (id) => { calls.push.push(id); }, back: () => { calls.back++; return 'popped'; }, top: { id: 'room' } },
    scope: createScope({ win: env.win, doc: env.doc, timers: env.timers }),
    backend: { mode: 'remote', account, parties },
    partyWatch,
    timers: env.timers,
    icon: (n) => `<svg data-icon="${n}"></svg>`,
    openInviteDialog: (o) => { calls.dialogs.push(o); return { close() {} }; },
    reasonDialog: (o) => { state.dialogs.push(o); return { close() {} }; },
    ...over,
  };
  return { ctx, calls, state, partyWatch, subs, account };
}

const body = (root) => root.querySelector('[data-sala-body]');

test('sala: ruta propia #/sala, destino de goRoom y registrada en el navegador', () => {
  const r = createRoutes({ modules: {} }).find((x) => x.id === 'room');
  assert.equal(r.hash, '#/sala');
  assert.equal(r.parent, 'hub');
  assert.deepEqual(GO_ROUTES.room, ['room']);
});

test('sala: monta tu sala y buscar sala de amigos, sin sección de Amigos, con volver y sin título duplicado', async () => {
  const env = fakeEnv(); const root = fakeNode(env);
  const { ctx, calls, subs } = makeCtx(env);
  await mount(root, ctx); await settle();
  assert.match(root.innerHTML, /data-prev/); // Atrás vuelve a donde estabas (hub o Mesas)
  assert.match(root.innerHTML, /Buscar sala/);
  assert.match(root.querySelector('[data-sala-rooms]').innerHTML, /Sala de Ana/);
  assert.match(root.querySelector('[data-sala-rooms]').innerHTML, /data-sala-join="room-1"/);
  assert.doesNotMatch(root.innerHTML, /data-sala-friends|data-sala-remove|data-sala-form/); // sin sección de Amigos
  assert.ok(calls.find >= 1);
  assert.ok(subs.size >= 1);
});

test('sala: el «+» solo aparece con plazas libres y abre el diálogo de invitar (lista de conectados, invitar por RPC)', async () => {
  const env = fakeEnv(); const root = fakeNode(env);
  const { ctx, calls, partyWatch, state } = makeCtx(env);
  partyWatch.state = IN_ROOM();
  await mount(root, ctx); await settle();
  const party = root.querySelector('[data-sala-party]');
  assert.match(party.innerHTML, /data-party-add="1"/);
  assert.doesNotMatch(party.innerHTML, /data-invite=/); // la lista de amigos ya no está en la sala
  party.querySelector('[data-party-add]').emit('click'); await settle();
  assert.equal(calls.dialogs.length, 1);
  const d = calls.dialogs[0];
  assert.equal(typeof d.returnTo.focus, 'function');
  assert.deepEqual((await d.loadFriends()).map((f) => f.name), state.friends.friends.map((f) => f.name)); // la lista se pide al abrir
  await d.invite('Ana'); await settle();
  assert.deepEqual(calls.invite, ['Ana']);
});

test('sala: sala llena (miembros + invitados = plazas) o sin sala: no hay «+»', async () => {
  const env = fakeEnv(); const root = fakeNode(env);
  const { ctx, partyWatch } = makeCtx(env);
  const full = IN_ROOM(); full.party.invited = ['X', 'Y'];
  partyWatch.state = full;
  await mount(root, ctx); await settle();
  assert.doesNotMatch(root.querySelector('[data-sala-party]').innerHTML, /data-party-add/);
  await partyWatch.apply(async () => SOLO); await settle();
  assert.doesNotMatch(root.querySelector('[data-sala-party]').innerHTML, /data-party-add/);
});
test('sala: unirse a la sala de un amigo conectado usa party_join_friend', async () => {
  const env = fakeEnv(); const root = fakeNode(env);
  const { ctx, calls } = makeCtx(env);
  await mount(root, ctx); await settle();
  root.querySelector('[data-sala-rooms]').querySelector('[data-sala-join="room-1"]').emit('click'); await settle();
  assert.deepEqual(calls.join, ['room-1']);
});

test('sala: si ya estoy en una sala con gente, unirse a otra pide confirmación antes', async () => {
  const env = fakeEnv(); const root = fakeNode(env);
  const { ctx, calls, state, partyWatch } = makeCtx(env);
  partyWatch.state = IN_ROOM();
  await mount(root, ctx); await settle();
  root.querySelector('[data-sala-rooms]').querySelector('[data-sala-join="room-1"]').emit('click'); await settle();
  assert.deepEqual(calls.join, []);
  assert.equal(state.dialogs.length, 1);
  await state.dialogs[0].actions[0].onClick(); await settle();
  assert.deepEqual(calls.join, ['room-1']);
});

test('sala: si falla la búsqueda (RPC sin migrar) se avisa sin romper el resto de la pantalla', async () => {
  const env = fakeEnv(); const root = fakeNode(env);
  const { ctx, state } = makeCtx(env);
  state.findFails = true;
  await mount(root, ctx); await settle();
  assert.match(root.querySelector('[data-sala-rooms]').innerHTML, /No se pudieron buscar salas/);
  assert.match(root.querySelector('[data-sala-party]').innerHTML, /party-card/); // lo demás sigue pintado
});

test('sala: el líder elige mesa; sola la fija, con gente queda lista (pickTier)', async () => {
  const env = fakeEnv(); const root = fakeNode(env);
  const { ctx, calls, partyWatch } = makeCtx(env);
  partyWatch.state = { party: { ...IN_ROOM().party, members: [{ name: 'yo', me: true, leader: true }] }, invites: [] };
  await mount(root, ctx); await settle();
  const tiers = () => root.querySelector('[data-sala-tables]');
  const first = /data-sala-tier="([^"]+)"/.exec(tiers().innerHTML)[1];
  tiers().querySelector(`[data-sala-tier="${first}"]`).emit('click'); await settle();
  assert.deepEqual(calls.setTier, [first]);
  partyWatch.state = IN_ROOM();
  await partyWatch.apply(async () => IN_ROOM());
  tiers().querySelector(`[data-sala-tier="${first}"]`).emit('click'); await settle();
  assert.deepEqual(calls.pick, [first]);
});

test('sala: un miembro (no líder) ve la mesa pero no puede elegirla', async () => {
  const env = fakeEnv(); const root = fakeNode(env);
  const { ctx, partyWatch } = makeCtx(env);
  partyWatch.state = { party: { ...IN_ROOM().party, leader: false, tier_id: 'bronze' }, invites: [] };
  await mount(root, ctx); await settle();
  assert.doesNotMatch(root.querySelector('[data-sala-tables]').innerHTML, /data-sala-tier=/);
  assert.match(root.querySelector('[data-sala-tables]').innerHTML, /La mesa la elige el líder/);
});

test('sala: con sala de 2 o más sondea «Volver a jugar» y al salir lo para todo', async () => {
  const env = fakeEnv(); const root = fakeNode(env);
  const { ctx, calls, partyWatch } = makeCtx(env);
  let polled = 0;
  ctx.backend.parties.replayStatus = async () => { polled++; return { status: 'none' }; };
  partyWatch.state = IN_ROOM();
  const screen = await mount(root, ctx); await settle();
  assert.ok(polled >= 1);
  const before = polled;
  screen.destroy();
  env.timers.advance(20000); await settle();
  assert.equal(polled, before); // sin sondeos vivos tras destruir
  assert.ok(calls.stop >= 1);
});

test('sala: sin reenganche periódico del sondeo: start una vez (panel) y stop una vez al destruir', async () => {
  const env = fakeEnv(); const root = fakeNode(env);
  const { ctx, calls } = makeCtx(env);
  const screen = await mount(root, ctx); await settle();
  assert.equal(calls.start, 1);
  env.timers.advance(10000);
  assert.equal(calls.start, 1); // ya no hay setInterval que llame a watch.start()
  const stops = calls.stop;
  screen.destroy();
  assert.equal(calls.start, 1); // ni al destruir (da igual a qué pantalla se vaya)
  assert.equal(calls.stop, stops + 1);
});

test('sala: la tarjeta de otro jugador no lleva botón «Expulsar» (solo el menú de la tarjeta)', async () => {
  const env = fakeEnv(); const root = fakeNode(env);
  const { ctx, calls, state, partyWatch } = makeCtx(env);
  const kicks = [];
  ctx.backend.parties.kick = async (id) => { kicks.push(id); return SOLO; };
  partyWatch.state = IN_ROOM();
  partyWatch.state.party.members[1].user = 'u-ana';
  await mount(root, ctx); await settle();
  const box = root.querySelector('[data-sala-party]');
  assert.doesNotMatch(box.innerHTML, /data-party-kick/);
  assert.deepEqual(kicks, []);
  assert.equal(state.dialogs.length, 0);
});

test('sala: un miembro que no es líder no ve «Expulsar»', async () => {
  const env = fakeEnv(); const root = fakeNode(env);
  const { ctx, partyWatch } = makeCtx(env);
  partyWatch.state = IN_ROOM();
  partyWatch.state.party.leader = false;
  await mount(root, ctx); await settle();
  assert.doesNotMatch(root.querySelector('[data-sala-party]').innerHTML, /data-party-kick/);
});

test('sala: el expulsado ve el aviso una sola vez (estado kicked de my_party)', async () => {
  const env = fakeEnv(); const root = fakeNode(env);
  const { ctx, partyWatch, subs } = makeCtx(env);
  partyWatch.state = { party: null, invites: [], kicked: { by: 'Lia', at: 'k-1' } };
  const screen = await mount(root, ctx); await settle();
  assert.match(root.querySelector('[data-sala-notice]').textContent, /Lia te ha expulsado/);
  root.querySelector('[data-sala-notice]').textContent = '';
  for (const fn of [...subs]) fn(partyWatch.state, { msg: '' });
  assert.equal(root.querySelector('[data-sala-notice]').textContent, ''); // mismo instante: no se repite
  screen.destroy();
});

test('sala: una votación ya resuelta al llegar no repite el aviso; una vista abierta sí avisa', async () => {
  const env = fakeEnv(); const root = fakeNode(env);
  const { ctx, partyWatch } = makeCtx(env);
  partyWatch.state = IN_ROOM();
  ctx.backend.parties.replayStatus = async () => ({ id: 'r1', status: 'rejected', age: 1, remaining: 0, duration: 10, members: [], tier_id: 't', proposed_by: 'Ana' });
  await mount(root, ctx); await settle();
  assert.equal(root.querySelector('[data-sala-notice]').textContent, '');
});

test('sala: sin cuenta con nombre de usuario muestra el bloqueo y no sondea nada', async () => {
  const env = fakeEnv(); const root = fakeNode(env);
  const { ctx, calls } = makeCtx(env);
  ctx.backend.account.profile = { username: null };
  await mount(root, ctx); await settle();
  assert.match(root.innerHTML, /data-sala-locked/);
  assert.equal(calls.find, 0);
  assert.equal(calls.start, 0);
});

// ---------- correcciones de revisión: repintado sin pérdidas, error de carga, listeners, privacidad ----------
test('sala: repintar salas y mesa no pierde el foco del teclado (igual: no se toca; distinto: se devuelve)', async () => {
  const env = fakeEnv(); const root = fakeNode(env);
  const { ctx, state, partyWatch } = makeCtx(env);
  await mount(root, ctx); await settle();
  const rooms = () => root.querySelector('[data-sala-rooms]');
  const join = rooms().querySelector('[data-sala-join="room-1"]');
  env.doc.activeElement = join;
  env.timers.advance(10000); await settle();
  assert.equal(rooms().querySelector('[data-sala-join="room-1"]'), join); // mismo nodo: ni se reconstruyó
  assert.equal(env.doc.activeElement, join);
  state.rooms = [{ ...ROOMS()[0], free: 1 }];
  env.timers.advance(10000); await settle();
  const fresh = rooms().querySelector('[data-sala-join="room-1"]');
  assert.notEqual(fresh, join);
  assert.equal(env.doc.activeElement, fresh); // foco devuelto al botón equivalente
  // la mesa: un emit con el mismo estado no reconstruye los botones
  partyWatch.state = { party: { ...IN_ROOM().party, members: [{ name: 'yo', me: true, leader: true }] }, invites: [] };
  await partyWatch.apply(async () => partyWatch.state); await settle();
  const tiersBox = () => root.querySelector('[data-sala-tables]');
  const tierId = /data-sala-tier="([^"]+)"/.exec(tiersBox().innerHTML)[1];
  const tier = tiersBox().querySelector(`[data-sala-tier="${tierId}"]`);
  env.doc.activeElement = tier;
  await partyWatch.apply(async () => partyWatch.state); await settle();
  assert.equal(env.doc.activeElement, tier);
});

test('sala: los listeners no se acumulan con los repintados', async () => {
  const env = fakeEnv(); const root = fakeNode(env);
  const { ctx, state } = makeCtx(env);
  await mount(root, ctx); await settle();
  const cycle = async (i) => {
    state.rooms = [{ ...ROOMS()[0], free: 1 + (i % 2) }];
    env.timers.advance(30000); await settle();
  };
  await cycle(1);
  const base = env.liveListeners();
  for (let i = 2; i < 8; i++) await cycle(i);
  assert.equal(env.liveListeners(), base);
});

test('sala: Buscar sala pinta solo los amigos por nombre y «+N jugadores» para el resto (sin «+0»)', async () => {
  const env = fakeEnv(); const root = fakeNode(env);
  const { ctx, state } = makeCtx(env);
  state.rooms = [
    { party: 'a', friend: 'Ana', free: 1, size: 4, members: ['Ana', 'Bea'], others: 2 },
    { party: 'b', friend: 'Cy', free: 2, size: 4, members: ['Cy'], others: 1 },
    { party: 'c', friend: 'Di', free: 2, size: 4, members: ['Di'], others: 0 },
  ];
  await mount(root, ctx); await settle();
  const html = root.querySelector('[data-sala-rooms]').innerHTML;
  assert.match(html, /Con Ana, Bea \+2 jugadores/);
  assert.match(html, /Con Cy \+1 jugador</);
  assert.match(html, /Con Di</);
  assert.doesNotMatch(html, /\+0/);
});

test('sala: diseño de sala, entrada escalonada y corona del líder; un miembro nuevo entra con destello', async () => {
  const env = fakeEnv(); const root = fakeNode(env);
  const { ctx, partyWatch } = makeCtx(env);
  partyWatch.state = IN_ROOM();
  await mount(root, ctx); await settle();
  const box = root.querySelector('[data-sala-party]').innerHTML;
  assert.match(box, /sala-stage/);
  assert.match(box, /party-seats/);
  assert.match(box, /party-member [^"]*is-leader[^"]* is-enter/);
  assert.match(box, /class="party-crown" aria-hidden="true"/);
  assert.doesNotMatch(box, /is-new/); // los que ya estaban al abrir no llevan destello
  // llega Cy: solo él entra con destello
  await partyWatch.apply(async () => { const s = IN_ROOM(); s.party.members.push({ name: 'Cy', ready: false }); return s; });
  const after = root.querySelector('[data-sala-party]').innerHTML;
  assert.equal((after.match(/is-new/g) ?? []).length, 1);
  assert.match(after, /is-new"[^>]*animation-delay/);
});

test('sala: todos listos enciende el halo; con movimiento reducido no hay clases de animación', async () => {
  const env = fakeEnv(); const root = fakeNode(env);
  const { ctx, partyWatch } = makeCtx(env, { reducedMotion: () => true });
  const ready = IN_ROOM(); ready.party.members.forEach((m) => { m.ready = true; });
  partyWatch.state = ready;
  await mount(root, ctx); await settle();
  assert.match(root.innerHTML, /class="screen sala is-calm"/);
  const box = root.querySelector('[data-sala-party]').innerHTML;
  assert.match(box, /party-seats is-go/);
  assert.match(box, /sala-stage is-calm/);
  assert.doesNotMatch(box, /is-enter|is-new|animation-delay/);
});

test('sala: sin movimiento reducido el halo solo sale si todos están listos', async () => {
  const env = fakeEnv(); const root = fakeNode(env);
  const { ctx, partyWatch } = makeCtx(env);
  partyWatch.state = IN_ROOM();
  await mount(root, ctx); await settle();
  const box = root.querySelector('[data-sala-party]').innerHTML;
  assert.doesNotMatch(box, /is-go/);
  assert.doesNotMatch(root.innerHTML, /sala is-calm/);
});

test('sala: cada mesa del selector y la elegida llevan los tokens de degradado de su tier (.tier--<id>, como Mesas)', async () => {
  const env = fakeEnv(); const root = fakeNode(env);
  const { ctx, partyWatch } = makeCtx(env);
  const p = IN_ROOM(); p.party.tier_id = 'gold';
  partyWatch.state = p;
  await mount(root, ctx); await settle();
  const html = root.querySelector('[data-sala-tables]').innerHTML;
  for (const id of ['bronze', 'silver', 'gold', 'diamond', 'emerald']) assert.match(html, new RegExp(`sala-tier tier--${id}`));
  assert.match(html, /sala-chosen tier--gold/);
});

test('sala: quien se pone «Listo» rebota (is-cheer) una vez; el que ya estaba listo al abrir no', async () => {
  const env = fakeEnv(); const root = fakeNode(env);
  const { ctx, partyWatch } = makeCtx(env);
  const start = IN_ROOM(); start.party.members[1].ready = true; // Ana ya estaba lista al abrir
  partyWatch.state = start;
  await mount(root, ctx); await settle();
  const box = () => root.querySelector('[data-sala-party]').innerHTML;
  assert.doesNotMatch(box(), /is-cheer/);
  await partyWatch.apply(async () => { const s = IN_ROOM(); s.party.members[1].ready = true; s.party.members[0].ready = true; return s; });
  assert.equal((box().match(/is-cheer/g) ?? []).length, 1); // solo yo, que acabo de pasar a listo
  assert.match(box(), /party-member ready[^"]*is-cheer"[^>]*animation-delay:-?\d+ms/);
});

test('sala: al completarse todos listos hay celebración (sala-burst) y el asiento «+» sigue; con movimiento reducido no', async () => {
  for (const calm of [false, true]) {
    const env = fakeEnv(); const root = fakeNode(env);
    const { ctx, partyWatch } = makeCtx(env, { reducedMotion: () => calm });
    partyWatch.state = IN_ROOM();
    await mount(root, ctx); await settle();
    const box = () => root.querySelector('[data-sala-party]').innerHTML;
    assert.doesNotMatch(box(), /sala-burst/);
    await partyWatch.apply(async () => { const s = IN_ROOM(); s.party.members.forEach((m) => { m.ready = true; }); return s; });
    assert.match(box(), /party-seats is-go/);
    assert.equal(/sala-burst/.test(box()), !calm);
  }
});

test('sala: el escenario lleva los tokens de degradado de la mesa elegida', async () => {
  const env = fakeEnv(); const root = fakeNode(env);
  const { ctx, partyWatch } = makeCtx(env);
  const p = IN_ROOM(); p.party.tier_id = 'diamond';
  partyWatch.state = p;
  await mount(root, ctx); await settle();
  assert.match(root.querySelector('[data-sala-party]').innerHTML, /party-card sala-stage tier--diamond/);
});

test('sala: si la invitación llena la sala y el «+» desaparece, el foco vuelve a un elemento estable (Listo o Buscar), no al body', async () => {
  for (const tier of [null, 'gold']) {
    const env = fakeEnv(); const root = fakeNode(env);
    const { ctx, calls, partyWatch } = makeCtx(env);
    const p = IN_ROOM(); p.party.tier_id = tier;
    partyWatch.state = p;
    await mount(root, ctx); await settle();
    root.querySelector('[data-sala-party]').querySelector('[data-party-add]').emit('click'); await settle();
    env.doc.activeElement = null;
    await partyWatch.apply(async () => { const s = IN_ROOM(); s.party.tier_id = tier; s.party.invited = ['X', 'Y']; return s; });
    assert.doesNotMatch(root.querySelector('[data-sala-party]').innerHTML, /data-party-add/);
    calls.dialogs[0].returnTo.focus();
    const a = env.doc.activeElement;
    assert.ok(a, 'el foco no cae en body');
    assert.ok(a.dataset.partyReady || a.dataset.salaRefresh, 'foco en Listo o en Buscar');
  }
});

test('sala: sala.css anula las animaciones de la Sala y del diálogo de invitar con prefers-reduced-motion', async () => {
  const { readFileSync } = await import('node:fs');
  const css = readFileSync(new URL('../src/screens/sala.css', import.meta.url), 'utf8');
  const blocks = [...css.matchAll(/@media \(prefers-reduced-motion: reduce\)\s*\{([\s\S]*?\n\})/g)].map((m) => m[1]).join('\n');
  assert.ok(blocks, 'hay bloque de movimiento reducido');
  assert.match(blocks, /\.sala \*[^{]*\{[^}]*animation: none !important/);
  assert.match(blocks, /\.invite-overlay[^{]*\.invite-card[^{]*\{[^}]*animation: none !important/);
});

test('sala: al cambiar de sala (otro id) o salir, no se arrastra el «Listo» anterior: no hay is-cheer en falso', async () => {
  for (const via of ['otra sala', 'sin sala']) {
    const env = fakeEnv(); const root = fakeNode(env);
    const { ctx, partyWatch } = makeCtx(env);
    partyWatch.state = IN_ROOM(); // Ana no está lista
    await mount(root, ctx); await settle();
    const box = () => root.querySelector('[data-sala-party]').innerHTML;
    if (via === 'sin sala') { await partyWatch.apply(async () => SOLO); await settle(); }
    await partyWatch.apply(async () => { const s = IN_ROOM(); s.party.id = via === 'otra sala' ? 'p2' : 'p1'; s.party.members[1].ready = true; return s; });
    assert.doesNotMatch(box(), /is-cheer/, via);
  }
});

// ---------- menú de la tarjeta de otro jugador ----------
test('sala: ruta del perfil ajeno #/jugador/:name con la sala como padre', () => {
  const r = createRoutes({ modules: {} }).find((x) => x.id === 'player');
  assert.equal(r.hash, '#/jugador/:name');
  assert.equal(r.parent, 'room');
});

test('sala: la tarjeta de otro jugador abre el menú; la mía y los invitados no', async () => {
  const env = fakeEnv(); const root = fakeNode(env);
  const { ctx, partyWatch } = makeCtx(env);
  const menus = [];
  ctx.openMemberMenu = (o) => { menus.push(o); return { close() { o.closed = true; } }; };
  partyWatch.state = IN_ROOM();
  partyWatch.state.party.members[1].user = 'u-ana';
  partyWatch.state.party.invited = ['Cy'];
  await mount(root, ctx); await settle();
  const box = root.querySelector('[data-sala-party]');
  assert.match(box.innerHTML, /data-party-open="Ana"/);
  assert.doesNotMatch(box.innerHTML, /data-party-open="yo"/);
  assert.doesNotMatch(box.innerHTML, /data-party-open="Cy"/);
  assert.doesNotMatch(box.innerHTML, /party-member invited[^>]*has-menu/);
  box.querySelector('[data-party-open="Ana"]').emit('click'); await settle();
  assert.equal(menus.length, 1);
  assert.equal(menus[0].name, 'Ana');
  assert.deepEqual(menus[0].actions, ['kick', 'profile', 'report']); // líder: también expulsa
  assert.equal(typeof menus[0].returnTo.focus, 'function');
});

test('sala: un miembro que no es líder no tiene «Expulsar» en el menú', async () => {
  const env = fakeEnv(); const root = fakeNode(env);
  const { ctx, partyWatch } = makeCtx(env);
  const menus = [];
  ctx.openMemberMenu = (o) => { menus.push(o); return { close() {} }; };
  partyWatch.state = IN_ROOM();
  partyWatch.state.party.leader = false;
  await mount(root, ctx); await settle();
  root.querySelector('[data-sala-party]').querySelector('[data-party-open="Ana"]').emit('click'); await settle();
  assert.deepEqual(menus[0].actions, ['profile', 'report']);
});

test('sala: del menú, «Expulsar» reutiliza el diálogo de confirmación y party_kick; «Ver perfil» navega; «Reportar» abre el diálogo', async () => {
  const env = fakeEnv(); const root = fakeNode(env);
  const { ctx, state, partyWatch } = makeCtx(env);
  const menus = [], reports = [], sent = [], kicks = [], pushed = [];
  ctx.router.push = (id, params) => { pushed.push([id, params]); };
  ctx.openMemberMenu = (o) => { menus.push(o); return { close() {} }; };
  ctx.openReportDialog = (o) => { reports.push(o); return { close() {} }; };
  ctx.backend.account.reportPlayer = async (n, r, note) => { sent.push([n, r, note]); };
  ctx.backend.parties.kick = async (id) => { kicks.push(id); return SOLO; };
  partyWatch.state = IN_ROOM();
  partyWatch.state.party.members[1].user = 'u-ana';
  await mount(root, ctx); await settle();
  const open = () => root.querySelector('[data-sala-party]').querySelector('[data-party-open="Ana"]').emit('click');
  open(); menus.at(-1).onAction('kick'); await settle();
  assert.deepEqual(kicks, []); // antes pide confirmación
  assert.equal(state.dialogs.length, 1);
  state.dialogs[0].actions[0].onClick(); await settle();
  assert.deepEqual(kicks, ['u-ana']);
  partyWatch.state = IN_ROOM();
  await partyWatch.apply(async () => IN_ROOM()); await settle();
  open(); menus.at(-1).onAction('profile'); await settle();
  assert.deepEqual(pushed, [['player', { name: 'Ana' }]]);
  open(); menus.at(-1).onAction('report'); await settle();
  assert.equal(reports.length, 1);
  assert.equal(reports[0].name, 'Ana');
  await reports[0].send('cheating', 'bot'); await settle();
  assert.deepEqual(sent, [['Ana', 'cheating', 'bot']]);
});

test('sala: el menú se cierra al irse el jugador de la sala o al destruir la pantalla', async () => {
  const env = fakeEnv(); const root = fakeNode(env);
  const { ctx, partyWatch } = makeCtx(env);
  const closed = [];
  ctx.openMemberMenu = (o) => ({ close(opts) { closed.push(opts); } });
  partyWatch.state = IN_ROOM();
  const screen = await mount(root, ctx); await settle();
  root.querySelector('[data-sala-party]').querySelector('[data-party-open="Ana"]').emit('click'); await settle();
  await partyWatch.apply(async () => SOLO); await settle(); // la sala cambia: el menú abierto ya no vale
  assert.equal(closed.length, 1);
  assert.deepEqual(closed[0], { restoreFocus: false });
  await partyWatch.apply(async () => IN_ROOM()); await settle();
  root.querySelector('[data-sala-party]').querySelector('[data-party-open="Ana"]').emit('click'); await settle();
  screen.destroy();
  assert.equal(closed.length, 2);
});

// ---------- carrera en sala: ventana para elegir mapa ----------
function fakeDb() {
  const channels = [], sent = [];
  return {
    channels, sent,
    channel() {
      const on = {};
      const ch = {
        on(_, { event }, fn) { on[event] = fn; return ch; },
        subscribe() { return ch; },
        send: async (m) => { sent.push(m); },
        fire: (event, payload) => on[event]?.({ payload }),
      };
      channels.push(ch);
      return ch;
    },
    removeChannel: async () => {},
  };
}

async function raceRoomSala(over = {}) {
  const env = fakeEnv(); const root = fakeNode(env);
  const db = fakeDb();
  const dialogs = [], races = [];
  const base = makeCtx(env, {
    openRaceTrackDialog: (o) => { const h = { opts: o, closed: false, close() { h.closed = true; } }; dialogs.push(h); return h; },
    actions: { playRaceRoom: (o) => races.push(o) },
    ...over,
  });
  base.ctx.backend.db = db;
  base.partyWatch.state = IN_ROOM();
  const screen = await mount(root, base.ctx); await settle();
  const go = () => root.querySelector('[data-sala-race]').querySelector('[data-sala-race-go]').emit('click');
  return { ...base, env, root, db, dialogs, races, screen, go, starts: () => db.sent.filter((m) => m.event === 'start') };
}

test('sala: «Empezar carrera» abre la ventana y no empieza nada hasta elegir', async () => {
  const s = await raceRoomSala();
  s.go();
  assert.equal(s.dialogs.length, 1);
  assert.equal(s.races.length, 0);
  assert.equal(s.starts().length, 0);
});

test('sala: elegir un mapa lo manda a la sala y arranca la carrera con ese circuito', async () => {
  for (const id of ['montmelo', 'nurburgring-corto', 'angel-burgueno']) {
    const s = await raceRoomSala();
    s.go();
    s.dialogs[0].opts.onPick(id);
    assert.equal(s.starts().length, 1);
    assert.equal(s.starts()[0].payload.track, id);
    assert.deepEqual(s.starts()[0].payload.order, ['yo', 'Ana']);
    assert.equal(s.races.length, 1);
    assert.equal(s.races[0].track, id);
    assert.equal(s.races[0].seed, s.starts()[0].payload.seed);
  }
});

test('sala: si otro empieza con la ventana abierta, se cierra y corro su circuito; sin track (versión vieja) el Burgueño', async () => {
  for (const [sent, got] of [['nurburgring-corto', 'nurburgring-corto'], [undefined, 'angel-burgueno'], ['<otro>', 'angel-burgueno']]) {
    const s = await raceRoomSala();
    s.go();
    s.db.channels.at(-1).fire('start', { seed: 7, order: ['Ana', 'yo'], name: 'Ana', track: sent });
    assert.equal(s.dialogs[0].closed, true);
    assert.equal(s.races.length, 1);
    assert.equal(s.races[0].track, got);
    s.dialogs[0].opts.onPick('nurburgring-corto'); // un toque que llega tarde no empieza otra
    assert.equal(s.races.length, 1);
    assert.equal(s.starts().length, 0);
  }
});

test('sala: la ventana se cierra sola si quedan menos de 2, si se sale de la sala, si cambia o si se desmonta', async () => {
  const alone = () => { const x = IN_ROOM(); x.party.members.pop(); return x; };
  const other = () => { const x = IN_ROOM(); x.party.id = 'p2'; return x; };
  for (const next of [alone, () => SOLO, other]) {
    const s = await raceRoomSala();
    s.go();
    await s.partyWatch.apply(async () => next());
    assert.equal(s.dialogs[0].closed, true);
    assert.equal(s.races.length, 0);
  }
  const s = await raceRoomSala();
  s.go();
  s.screen.destroy();
  assert.equal(s.dialogs[0].closed, true);
  s.dialogs[0].opts.onPick('nurburgring-corto');
  assert.equal(s.races.length, 0);
});

test('sala: la ventana trae marcado el circuito con el que se llegó o el de la última carrera', async () => {
  preselectRaceTrack('nurburgring-corto');
  const s = await raceRoomSala();
  s.go();
  assert.equal(s.dialogs[0].opts.selected, 'nurburgring-corto');
  s.dialogs[0].opts.onPick('angel-burgueno');
  assert.equal(preselectedRaceTrack(), 'angel-burgueno');
});

test('sala: la ventana de mapa (real) es un diálogo accesible: orden, foco, elegir, cancelar y Escape', async () => {
  const { openRaceTrackDialog } = await import('../src/screens/raceTrackDialog.js');
  const { installMiniDom } = await import('./helpers/miniDom.js');
  const dom = installMiniDom({ matchMedia: () => ({ matches: false }) });
  const scope = createScope({ win: dom.win ?? globalThis.window, doc: dom.doc });
  const opener = dom.doc.createElement('button');
  dom.body.append(opener);
  const picks = [];
  const open = (selected) => openRaceTrackDialog({ scope, doc: dom.doc, selected, returnTo: opener, onPick: (id) => picks.push(id) });
  const fire = (el, type, init = {}) => el.dispatchEvent(dom.event(type, init));
  const card = () => dom.doc.querySelector('[role="dialog"]');
  const tracks = () => [...card().querySelectorAll('[data-race-track]')];

  let h = open(null);
  assert.equal(card().getAttribute('aria-modal'), 'true');
  assert.ok(card().getAttribute('aria-labelledby'));
  assert.deepEqual(tracks().map((b) => b.dataset.raceTrack), ['montmelo', 'nurburgring-corto', 'angel-burgueno']);
  assert.match(card().innerHTML, /carrera-montmelo\.webp[\s\S]*Circuito de Montmeló[\s\S]*11 turbos[\s\S]*carrera-nurburgring\.webp[\s\S]*Nürburgring corto[\s\S]*9 turbos/);
  assert.equal(dom.doc.activeElement, tracks()[0]);
  fire(tracks()[0], 'keydown', { key: 'Escape' });
  assert.equal(h.closed, true);
  assert.equal(card(), null);
  assert.equal(dom.doc.activeElement, opener);
  assert.deepEqual(picks, []);

  h = open('angel-burgueno');
  assert.equal(dom.doc.activeElement, tracks()[2]);
  fire(card().querySelector('[data-race-cancel]'), 'click');
  assert.equal(h.closed, true);
  assert.deepEqual(picks, []);

  h = open(null);
  const second = tracks()[2];
  fire(second, 'click');
  fire(second, 'click');
  assert.equal(h.closed, true);
  assert.deepEqual(picks, ['angel-burgueno']);

  h = open(null);
  scope.dispose(); // la pantalla se desmonta
  assert.equal(h.closed, true);
  assert.equal(card(), null);
});
