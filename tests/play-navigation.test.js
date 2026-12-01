// Navegar con una partida a la vista: pregunta si la ronda en vivo sigue abierta y, si no, la cierra sin preguntar.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRouter } from '../src/screens/router.js';
import { guardPlayNavigation } from '../src/screens/playLifecycle.js';

const routes = [
  { id: 'hub', hash: '#/', restorable: true },
  { id: 'friends', hash: '#/amigos', parent: 'hub', restorable: true },
  { id: 'matchmaking', hash: '#/emparejar', parent: 'hub', restorable: false },
];

/** Ventana falsa: historial lineal; popstate síncrono. */
function fakeWin() {
  const listeners = [];
  const entries = [{ state: null, hash: '' }];
  let idx = 0;
  const fire = () => { for (const l of [...listeners]) l({ state: entries[idx].state }); };
  return {
    location: { get hash() { return entries[idx].hash; } },
    history: {
      get state() { return entries[idx].state; },
      pushState(state, _t, hash) { entries.splice(idx + 1); entries.push({ state, hash }); idx++; },
      replaceState(state, _t, hash) { entries[idx] = { state, hash }; },
      go(n) { const to = Math.max(0, Math.min(entries.length - 1, idx + n)); if (to !== idx) { idx = to; fire(); } },
      back() { this.go(-1); },
    },
    addEventListener(type, fn) { if (type === 'popstate') listeners.push(fn); },
    removeEventListener() {},
    typeHash(hash) { entries.splice(idx + 1); entries.push({ state: null, hash }); idx++; fire(); },
  };
}

function setup({ open = false, active = true } = {}) {
  const log = [];
  const win = fakeWin();
  const router = createRouter({ routes, root: 'hub', win });
  router.start();
  router.push('matchmaking');
  const s = { open, active, confirm: null };
  const nav = guardPlayNavigation({
    router,
    roundOpen: () => s.open,
    active: () => s.active,
    ask: (onQuit) => { s.confirm = () => { s.confirm = null; onQuit(); }; },
    leave: () => { log.push('leave'); s.open = false; s.active = false; },
  });
  router.subscribe((ev) => log.push(`nav:${ev.top.id}`));
  return { s, log, router, win, nav };
}

const moves = {
  push: (x) => x.router.push('friends'),
  replace: (x) => x.router.replace('friends'),
  reset: (x) => x.router.reset('hub'),
  'hash escrito a mano': (x) => x.win.typeHash('#/amigos'),
};

for (const [name, move] of Object.entries(moves)) {
  const target = name === 'reset' ? 'hub' : 'friends';

  test(`ronda abierta (${name}): pregunta y no se mueve; al confirmar sale primero y luego navega`, () => {
    const x = setup({ open: true });
    move(x);
    assert.equal(x.router.top.id, 'matchmaking');
    assert.equal(x.win.location.hash, '#/emparejar');
    assert.deepEqual(x.log, [], 'ni sale de la partida ni avisa a las pantallas');
    x.s.confirm();
    assert.deepEqual(x.log, ['leave', `nav:${target}`]);
    assert.equal(x.router.top.id, target);
    assert.equal(x.win.location.hash, target === 'hub' ? '#/' : '#/amigos');
  });

  test(`sin ronda abierta (${name}): cierra lo de la partida sin preguntar, una sola vez`, () => {
    const x = setup();
    move(x);
    assert.equal(x.s.confirm, null);
    assert.equal(x.log.filter((l) => l === 'leave').length, 1);
    assert.equal(x.router.top.id, target);
  });
}

test('si cancela se queda donde estaba y se le vuelve a preguntar la próxima vez', () => {
  const x = setup({ open: true });
  x.router.push('friends');
  x.s.confirm = null; // cancela
  assert.equal(x.router.top.id, 'matchmaking');
  x.router.push('friends');
  assert.equal(typeof x.s.confirm, 'function');
  assert.deepEqual(x.log, []);
});

test('«atrás» también cierra lo de la partida cuando su guarda lo deja pasar', () => {
  const x = setup();
  x.router.back();
  assert.deepEqual(x.log, ['leave', 'nav:hub']);
});

test('sin partida a la vista, navegar no toca nada', () => {
  const x = setup({ active: false });
  x.router.push('friends');
  assert.deepEqual(x.log, ['nav:friends']);
});

test('repintar la pantalla en la que ya estás (el router no avisa) sigue las mismas reglas', () => {
  const free = setup();
  free.nav.refresh(() => free.log.push('repinta'));
  assert.deepEqual(free.log, ['leave', 'repinta']);
  const open = setup({ open: true });
  open.nav.refresh(() => open.log.push('repinta'));
  assert.deepEqual(open.log, []);
  open.s.confirm();
  assert.deepEqual(open.log, ['leave', 'repinta']);
});
