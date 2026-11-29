// Salidas pedidas mientras el router atiende un popstate, con un historial como el del navegador: los saltos se
// encolan, hay una página ajena antes de la app y un salto fuera de rango no se recorta (no hace nada).
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { createRouter } from '../src/screens/router.js';
import { createGoHome, guardPlayNavigation } from '../src/screens/playLifecycle.js';

const routes = [
  { id: 'hub', hash: '#/', restorable: true },
  { id: 'friends', hash: '#/amigos', parent: 'hub', restorable: true },
  { id: 'skins', hash: '#/skins', parent: 'hub', restorable: true },
  { id: 'matchmaking', hash: '#/emparejar', parent: 'hub', restorable: false },
];

function asyncWin() {
  const listeners = [];
  const entries = [{ external: true }, { state: null, hash: '' }];
  const queue = [];
  let idx = 1;
  let running = false;
  const win = {
    left: false, // se salió a la página ajena
    lose: null, // 'salto': el siguiente salto no ocurre · 'aviso': ocurre sin popstate
    location: { get hash() { return entries[idx].hash; } },
    history: {
      get state() { return entries[idx].state; },
      pushState(state, _t, hash) { entries.splice(idx + 1); entries.push({ state, hash }); idx++; },
      replaceState(state, _t, hash) { entries[idx] = { state, hash }; },
      go(n) {
        queue.push(n);
        if (!running) { running = true; setImmediate(step); }
      },
      back() { this.go(-1); },
    },
    addEventListener(type, fn) { if (type === 'popstate') listeners.push(fn); },
    removeEventListener() {},
    typeHash(hash) { entries.splice(idx + 1); entries.push({ state: null, hash }); idx++; for (const l of listeners) l({ state: null }); },
    /** Espera a que no quede ningún salto en la cola. */
    async settle() { do await new Promise((r) => setImmediate(r)); while (running); },
    get entries() { return entries.slice(1).map((e) => e.state?.gcb); },
    get at() { return idx - 1; },
  };
  function step() {
    const to = idx + queue.shift();
    const lose = win.lose;
    if (lose) win.lose = null;
    if (!win.left && lose !== 'salto' && to >= 0 && to < entries.length && to !== idx) {
      if (entries[to].external) win.left = true;
      else {
        idx = to;
        if (lose !== 'aviso') for (const l of [...listeners]) l({ state: entries[idx].state });
      }
    }
    if (queue.length) setImmediate(step);
    else running = false;
  }
  return win;
}

async function scene(stack, fn) {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const win = asyncWin();
    const router = createRouter({ routes, root: 'hub', win });
    router.start();
    for (const id of stack) router.push(id);
    const ids = () => router.stack.map((s) => s.id);
    await fn({ win, router, ids, tick: (ms) => mock.timers.tick(ms) });
    assert.equal(win.left, false, 'nunca sale de la app');
    // y sigue sano: «atrás» desde aquí tampoco saca de la app
    router.setBackGuard(null);
    for (let i = 0; i < 5; i++) { win.history.back(); await win.settle(); }
    assert.equal(win.left, false, 'los «atrás» siguientes tampoco salen');
    assert.deepEqual([ids(), win.history.state.gcb], [['hub'], 0]);
  } finally {
    mock.timers.reset();
  }
}

/** Guarda de «atrás» que sale de la pantalla una vez, como el «atrás» sobre un resultado. */
const exitOnce = (router, exit) => {
  let done = false;
  router.setBackGuard(() => {
    if (done) return false;
    done = true;
    exit();
    return true;
  });
};

for (const stack of [[], ['matchmaking'], ['friends', 'matchmaking']]) {
  for (const steps of new Set([1, stack.length + 1])) {
    test(`«atrás» (${steps}) que vuelve a la raíz con ${stack.length} pantallas apiladas: no sale de la app`, () => scene(stack, async ({ win, router, ids }) => {
      exitOnce(router, () => router.reset('hub'));
      win.history.go(-steps);
      await win.settle();
      assert.deepEqual(ids(), ['hub']);
      assert.deepEqual([win.entries, win.at, win.location.hash], [[-1, 0], 1, '#/']);
    }));
  }
}

for (const [name, go, want] of [
  ['push', (r) => r.push('friends'), ['hub', 'matchmaking', 'friends']],
  ['replace', (r) => r.replace('friends'), ['hub', 'friends']],
]) {
  test(`«atrás» que navega con ${name}: el historial queda igual que la pila`, () => scene(['matchmaking'], async ({ win, router, ids }) => {
    exitOnce(router, () => go(router));
    win.history.back();
    await win.settle();
    assert.deepEqual(ids(), want);
    assert.deepEqual(win.entries, [-1, ...want.keys()]);
    assert.deepEqual([win.at, win.location.hash], [want.length, '#/amigos']);
  }));
}

test('la salida real («atrás» sobre el final): suelta la partida al momento y navega una sola vez', () => scene(['matchmaking'], async ({ win, router, ids }) => {
  const log = [];
  let playing = true;
  guardPlayNavigation({ router, roundOpen: () => false, active: () => playing, ask: () => log.push('ask'), leave: () => log.push('leave') });
  router.subscribe((ev) => log.push(`${ev.action}:${ev.top.id}`));
  const goHome = createGoHome({
    leaveFinale: () => {}, stopLive: () => log.push('stopLive'), releasePlay: () => { playing = false; }, go: () => router.reset('hub'),
  });
  exitOnce(router, goHome);
  win.history.back();
  await win.settle();
  assert.deepEqual(log, ['stopLive', 'reset:hub']);
  assert.deepEqual(ids(), ['hub']);
}));

test('una pantalla que vuelve a la raíz al recibir el «pop» tampoco sale de la app', () => scene(['friends', 'skins', 'matchmaking'], async ({ win, router, ids }) => {
  const off = router.subscribe((ev) => {
    if (ev.action !== 'pop') return;
    off();
    router.reset('hub');
  });
  win.history.back();
  await win.settle();
  assert.deepEqual(ids(), ['hub']);
  assert.deepEqual([win.entries, win.at], [[-1, 0], 1]);
}));

for (const lose of ['salto', 'aviso']) {
  test(`si la corrección no llega (se pierde el ${lose}), la salida se hace igual al cumplirse el plazo`, () => scene(['friends', 'matchmaking'], async ({ win, router, ids, tick }) => {
    exitOnce(router, () => { router.reset('hub'); win.lose = lose; });
    win.history.back();
    await win.settle();
    assert.deepEqual(ids(), ['hub', 'friends', 'matchmaking'], 'aún espera');
    tick(1000);
    assert.deepEqual(ids(), ['hub']);
    await win.settle();
    assert.equal(win.location.hash, '#/');
    assert.equal(win.history.state.gcb, 0);
  }));
}

test('si la corrección se pierde sin nada pendiente, el historial vuelve a cuadrar con la pila', () => scene(['matchmaking'], async ({ win, router, ids, tick }) => {
  router.setBackGuard(() => { win.lose = 'salto'; return true; });
  win.history.back();
  await win.settle();
  tick(1000);
  assert.deepEqual([ids(), win.history.state.gcb, win.location.hash], [['hub', 'matchmaking'], 1, '#/emparejar']);
}));

test('el plazo no actúa si la corrección ya llegó', () => scene(['matchmaking'], async ({ win, router, tick }) => {
  router.setBackGuard(() => true);
  win.history.back();
  await win.settle();
  const before = [win.entries, win.at];
  tick(5000);
  assert.deepEqual([win.entries, win.at], before);
}));

test('dos «atrás» seguidos con la pregunta abierta conservan la pila y preguntan una vez', () => scene(['friends', 'matchmaking'], async ({ win, router, ids }) => {
  let asked = 0;
  router.setBackGuard(() => { asked++; return true; });
  win.history.back();
  win.history.back();
  await win.settle();
  assert.equal(asked, 1, 'el segundo llega mientras se corrige el primero');
  assert.deepEqual([ids(), win.entries, win.at], [['hub', 'friends', 'matchmaking'], [-1, 0, 1, 2], 3]);
}));

test('Adelante y volver a la raíz a la vez no sacan de la app', () => scene(['friends'], async ({ win, router, ids }) => {
  router.back();
  await win.settle();
  win.history.go(1);
  await new Promise((r) => setImmediate(r)); // ya se corrige el «Adelante», pero el salto sigue en la cola
  router.reset('hub');
  await win.settle();
  assert.deepEqual([ids(), win.entries, win.at], [['hub'], [-1, 0], 1]);
}));

test('pedir dos veces volver a la raíz solo salta una vez', () => scene(['friends', 'matchmaking'], async ({ win, router, ids }) => {
  router.reset('hub');
  router.reset('hub');
  await win.settle();
  assert.deepEqual([ids(), win.entries, win.at], [['hub'], [-1, 0], 1]);
}));

test('hash escrito a mano y confirmado antes de deshacerlo: se aplica cuando el historial ya está corregido', () => scene(['matchmaking'], async ({ win, router, ids }) => {
  let held = null;
  router.setNavGuard((proceed) => { if (held) return false; held = proceed; return true; });
  win.typeHash('#/amigos');
  assert.deepEqual(ids(), ['hub', 'matchmaking']);
  held();
  assert.deepEqual(ids(), ['hub', 'matchmaking'], 'aún no: el salto que la deshace sigue en la cola');
  await win.settle();
  assert.deepEqual([ids(), win.location.hash, win.history.state.gcb], [['hub', 'friends'], '#/amigos', 1]);
}));

test('con el host ocupado, push no pregunta ni se queda pendiente', () => {
  const win = asyncWin();
  const router = createRouter({ routes, root: 'hub', win, isBusy: () => true });
  router.start();
  let asked = 0;
  router.setNavGuard(() => { asked++; return true; });
  assert.equal(router.push('friends'), false);
  assert.equal(asked, 0);
});
