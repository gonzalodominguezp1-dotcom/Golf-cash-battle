// Tutorial guiado (src/ui/guidedTour.js): comportamiento con un DOM falso mínimo (sin dependencias nuevas).
// Cubre lo que pidió la revisión: Lobby bloqueado en Mapas, #app.inert liberado al cerrar y en errores, panel
// oculto con la pausa abierta, salir de la partida -> Mapas al momento, y Enter en la pausa no avanza.
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { installMiniDom, Node_ } from './helpers/miniDom.js';

register('./helpers/cssStubLoader.mjs', import.meta.url);
// movimiento reducido: el tutorial va «tranquilo» (quita su capa al momento)
const dom = installMiniDom({ matchMedia: (q) => ({ matches: q.includes('reduce') }) });

// lo que el DOM falso no trae: medidas, estilos calculados y fotogramas a mano
Node_.prototype.getClientRects = function getClientRects() { return [{}]; };
globalThis.getComputedStyle = () => ({ visibility: 'visible', display: 'block' });
let frames = new Map();
let nextId = 1;
const intervals = new Map(); // setInterval a mano: se dispara con runIntervals()
const runIntervals = () => { for (const fn of [...intervals.values()]) fn(); };
const raf = (fn) => { const id = nextId++; frames.set(id, fn); return id; };
const caf = (id) => { frames.delete(id); };
const flush = (n = 1) => {
  for (let i = 0; i < n; i++) {
    const list = [...frames.values()];
    frames = new Map();
    for (const fn of list) fn(0);
  }
};
Object.assign(globalThis, { requestAnimationFrame: raf, cancelAnimationFrame: caf });
const fakeInterval = (fn) => { const id = nextId++; intervals.set(id, fn); return id; };
const fakeClear = (id) => { intervals.delete(id); };
Object.assign(globalThis, { setInterval: fakeInterval, clearInterval: fakeClear });
Object.assign(dom.win, {
  innerWidth: 375, innerHeight: 812, requestAnimationFrame: raf, cancelAnimationFrame: caf,
  setInterval: fakeInterval, clearInterval: fakeClear,
});

const { createGuidedTour } = await import('../src/ui/guidedTour.js');
const { progressKey } = await import('../src/screens/guidedTourRules.js');

const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; };
const tick = () => new Promise((r) => setTimeout(r, 0));
const saved = (storage) => JSON.parse(storage.getItem(progressKey('u1')) ?? 'null');

function setup({ phase = 'maps', game = null, route = 'maps', goHub } = {}) {
  dom.body.innerHTML = '';
  const app = dom.doc.createElement('div');
  app.setAttribute('id', 'app');
  app.innerHTML = `
    <main class="hub"><button data-hub="play">Jugar</button></main>
    <section class="freeplay-select">
      <button data-lobby>Lobby</button>
      <div class="maps-grid">
        <div class="map-card"><button data-play="0">Hoyo 1</button></div>
        <div class="map-card"><button data-play="tiebreak">Desempate</button></div>
      </div>
    </section>`;
  dom.body.append(app);
  const storage = memory();
  const env = {
    app,
    route,
    calls: { hub: 0, maps: 0, home: 0 },
    routeId: () => env.route,
    goHub: goHub ?? (() => { env.calls.hub++; }),
    goMaps: () => { env.calls.maps++; },
    goHome: () => { env.calls.home++; },
  };
  const initial = phase === 'maps' ? { phase: 'maps', ui: null, game: null, acc: {} } : phase === 'ui'
    ? { phase: 'ui', ui: 'play', game: null, acc: {} } : { phase: 'game', ui: null, game, acc: {} };
  return { app, storage, env, open: (extra = {}) => createGuidedTour({ uid: 'u1', storage, env, initial, ...extra }) };
}

function fakeGame() {
  return {
    intro: 1, ball: { x: 0, z: 0, vx: 0, vz: 0 }, sunk: false, paused: false, overview: false, orbiting: false,
    orbitYaw: 0, overviewYaw: 0, yaw: 0, drag: null, charging: false, zoomLevel: 1, locked: false, exitPointerLock() {},
  };
}

/** Empieza la partida del tutorial desde Mapas (como playFreePlay + playScreen). */
function startPlay(ctx, tour, course = {}) {
  const hooks = tour.playHooks(0);
  assert.ok(hooks, 'en Mapas el tutorial da enganches');
  const view = dom.doc.createElement('main');
  view.className = 'play-screen';
  view.innerHTML = '<div class="hud"></div>';
  ctx.app.append(view);
  const game = fakeGame();
  hooks.started({ view, course, getGame: () => game, restart: () => {} });
  return { view, game, hooks };
}
const panelEl = () => dom.body.querySelector('.gt-panel');

test('Mapas: el Lobby queda bloqueado, el desempate oculto y las teclas no navegan; al cerrar se libera', () => {
  const ctx = setup();
  const tour = ctx.open();
  flush();
  const lobby = ctx.app.querySelector('[data-lobby]');
  assert.equal(lobby.inert, true);
  assert.equal(lobby.getAttribute('aria-disabled'), 'true');
  assert.ok(lobby.classList.contains('gt-blocked'));
  assert.ok(ctx.app.querySelector('[data-play="tiebreak"]').closest('.map-card').classList.contains('gt-gone'));
  assert.equal(tour.blocksNav(), true);
  assert.equal(tour.playHooks('tiebreak'), null, 'el desempate no empieza la Parte 2');
  // los atajos globales (escuchan en window) no reciben la tecla
  let shortcuts = 0;
  const onWin = () => { shortcuts++; };
  dom.win.addEventListener('keydown', onWin);
  dom.doc.dispatchKey('keydown', { key: '1', code: 'Digit1' });
  dom.doc.dispatchKey('keydown', { key: 'Escape', code: 'Escape' });
  dom.win.removeEventListener('keydown', onWin);
  assert.equal(shortcuts, 0);
  tour.close('skip');
  assert.equal(lobby.inert, false);
  assert.equal(lobby.hasAttribute('aria-disabled'), false);
  assert.equal(lobby.classList.contains('gt-blocked'), false);
  assert.equal(tour.blocksNav(), false);
});

test('Parte 1: #app queda inert mientras dura y se libera al cerrar (suspender o saltar)', () => {
  for (const result of ['suspend', 'skip']) {
    const ctx = setup({ phase: 'ui', route: 'hub' });
    ctx.app.inert = false;
    const tour = ctx.open();
    assert.equal(ctx.app.inert, true, result);
    tour.close(result);
    assert.equal(ctx.app.inert, false, result);
    assert.equal(dom.body.classList.contains('sk-noscroll'), false);
  }
});

test('Parte 1: si la primera pintura falla, #app no queda inert y el error llega a quien abrió', () => {
  const ctx = setup({ phase: 'ui', route: 'settings', goHub: () => { throw new Error('sin router'); } });
  ctx.app.inert = false;
  assert.throws(() => ctx.open(), /sin router/);
  assert.equal(ctx.app.inert, false);
  // no deja oyentes de teclado: una tecla después no hace nada raro
  const ev = dom.doc.dispatchKey('keydown', { key: 'Enter', code: 'Enter' });
  assert.equal(ev.defaultPrevented, false);
});

test('Parte 2: con el menú de pausa abierto el panel se oculta; al reanudar vuelve', () => {
  const ctx = setup();
  const tour = ctx.open();
  const { game } = startPlay(ctx, tour);
  flush();
  assert.equal(tour.phase(), 'game');
  assert.equal(panelEl().hidden, false);
  game.paused = true;
  flush();
  assert.equal(panelEl().hidden, true, 'oculto con la pausa');
  flush(3);
  assert.equal(panelEl().hidden, true);
  game.paused = false;
  flush();
  assert.equal(panelEl().hidden, false, 'vuelve al reanudar');
  tour.close('skip');
});

test('Parte 2: en el paso de los botones del HUD, la pausa quita también el bocadillo y el foco', () => {
  const ctx = setup({ phase: 'game', game: 'hud' });
  const tour = ctx.open();
  const { view, game } = startPlay(ctx, tour);
  view.innerHTML = '<div class="hud"><button class="restart-btn">R</button></div>';
  game.paused = false;
  flush();
  assert.ok(dom.body.querySelector('.gt-bubble'), 'bocadillo del HUD');
  game.paused = true;
  flush();
  assert.equal(dom.body.querySelector('.gt-bubble'), null);
  game.paused = false;
  flush();
  assert.ok(dom.body.querySelector('.gt-bubble'), 'vuelve al reanudar');
  tour.close('skip');
});

test('salir de la partida al inicio (pausa -> salir): bloquea la navegación al momento y vuelve a Mapas', async () => {
  const ctx = setup();
  const tour = ctx.open();
  startPlay(ctx, tour);
  flush();
  assert.equal(tour.blocksNav(), false, 'en partida la navegación es libre');
  ctx.env.route = 'hub';
  tour.onRoute('hub');
  assert.equal(tour.phase(), 'maps', 'sin esperar a ningún fotograma');
  assert.equal(tour.blocksNav(), true, 'el hub no queda libre');
  assert.equal(panelEl().hidden, true);
  assert.deepEqual([saved(ctx.storage).phase, saved(ctx.storage).game], ['maps', 'look'], 'guarda el paso: se retoma desde Mapas');
  await tick();
  assert.equal(ctx.env.calls.maps, 1, 'navega a Mapas (fuera del aviso del router)');
  // hasta que Mapas está a la vista, el hub que queda debajo no se pulsa
  assert.equal(ctx.app.inert, true, 'el hub no se pulsa en el camino a Mapas');
  ctx.env.route = 'maps';
  tour.onRoute('maps');
  assert.equal(ctx.app.inert, false, 'en Mapas se libera');
  tour.close('skip');
});

test('otra ruta que no es salir al inicio (el grupo entra en una sala): el tutorial se suspende, no arrastra a Mapas', async () => {
  const ctx = setup();
  const tour = ctx.open();
  startPlay(ctx, tour);
  flush();
  ctx.env.route = 'matchmaking';
  tour.onRoute('matchmaking');
  await tick();
  assert.equal(ctx.env.calls.maps, 0, 'no saca al jugador de la sala');
  assert.equal(tour.blocksNav(), false);
  assert.equal(ctx.app.inert, false);
  assert.equal(saved(ctx.storage).game, 'look', 'el progreso queda para retomarlo en el hub');
  assert.equal(await tour.promise, 'suspend');
});

for (const phase of ['ui', 'maps']) {
  test(`fase ${phase}: llega 'room' (el grupo entra en la sala) -> se suspende, #app sin inert, sin panel`, async () => {
    const ctx = setup({ phase, route: phase === 'ui' ? 'hub' : 'maps' });
    const tour = ctx.open();
    flush();
    assert.equal(ctx.app.inert, phase === 'ui', 'antes de llegar la sala');
    ctx.env.route = 'room';
    tour.onRoute('room');
    assert.equal(ctx.app.inert, false);
    assert.equal(tour.blocksNav(), false);
    assert.equal(await tour.promise, 'suspend');
    await tick(); // la capa del tutorial se quita en un setTimeout(0) (movimiento reducido)
    assert.equal(dom.body.querySelector('.gt-bubble'), null, 'sin bocadillo');
    assert.equal(saved(ctx.storage).phase, phase, 'el progreso queda para retomarlo en el hub');
  });
}

test("fases ui y maps: las rutas que el propio tutorial espera ('hub', 'maps') no lo suspenden", () => {
  const ui = setup({ phase: 'ui', route: 'hub' });
  const t1 = ui.open();
  t1.onRoute('hub');
  assert.equal(ui.app.inert, true);
  assert.equal(t1.phase(), 'ui');
  t1.close('skip');
  const mp = setup({ phase: 'maps', route: 'maps' });
  const t2 = mp.open();
  flush();
  t2.onRoute('hub'); // camino de Mapas tras salir de la partida
  t2.onRoute('maps');
  assert.equal(t2.phase(), 'maps');
  assert.equal(mp.app.inert, false);
  assert.equal(t2.blocksNav(), true);
  t2.close('skip');
});

test('salir con «Mapas» del HUD: la pantalla se va y en el siguiente fotograma ya está en Mapas', async () => {
  const ctx = setup();
  const tour = ctx.open();
  const { view } = startPlay(ctx, tour);
  flush();
  view.remove();
  flush();
  assert.equal(tour.phase(), 'maps');
  assert.equal(tour.blocksNav(), true);
  await tick();
  tour.close('skip');
});

test('reiniciar el hoyo no es salir: espera a la pantalla nueva y sigue en partida', () => {
  const ctx = setup();
  const tour = ctx.open();
  const first = startPlay(ctx, tour);
  flush();
  const again = tour.playHooks(0); // reiniciar: playFreePlay vuelve a pedir los enganches
  assert.ok(again);
  first.view.remove(); // la pantalla vieja se va antes de que cargue el motor
  flush(3);
  assert.equal(tour.phase(), 'game');
  const view = dom.doc.createElement('main');
  view.innerHTML = '<div class="hud"></div>';
  ctx.app.append(view);
  again.started({ view, course: {}, getGame: fakeGame, restart: () => {} });
  flush();
  assert.equal(tour.phase(), 'game');
  assert.equal(panelEl().hidden, false);
  tour.close('skip');
});

test('paso del elemento: Enter con la pausa abierta o dentro de sus ajustes no pulsa «Entendido»', () => {
  const ctx = setup({ phase: 'game', game: 'element' });
  const tour = ctx.open();
  const course = { sand: [{ x: 3, z: 3, w: 2, d: 2 }] };
  const { game, view } = startPlay(ctx, tour, course);
  flush();
  assert.ok(panelEl().querySelector('[data-gp="action"]'), 'el panel ofrece «Entendido»');
  // 1) juego en pausa
  game.paused = true;
  flush();
  let ev = dom.doc.dispatchKey('keydown', { key: 'Enter', code: 'Enter' });
  assert.equal(ev.defaultPrevented, false);
  assert.equal(saved(ctx.storage)?.game ?? 'element', 'element');
  // 2) tecla dentro de los ajustes de la pausa (la pausa ya cerrada en el juego, el menú aún en pantalla)
  game.paused = false;
  flush();
  const pause = dom.doc.createElement('div');
  pause.className = 'pause';
  pause.innerHTML = '<div class="sp"><input class="sp-field"></div>';
  view.append(pause);
  ev = dom.doc.dispatchKey('keydown', { key: 'Enter', code: 'Enter', target: pause.querySelector('.sp-field') });
  assert.equal(ev.defaultPrevented, false);
  assert.equal(saved(ctx.storage)?.game ?? 'element', 'element');
  // 3) sin pausa, Enter sí pulsa «Entendido» y pasa al último paso
  pause.remove();
  ev = dom.doc.dispatchKey('keydown', { key: 'Enter', code: 'Enter' });
  assert.equal(ev.defaultPrevented, true);
  assert.equal(saved(ctx.storage).game, 'sink');
  tour.close('skip');
});

test('«Continuar»: a los 15 s sin cumplir «Mirar alrededor» aparece, se anuncia y Enter pasa al siguiente paso', () => {
  const ctx = setup({ phase: 'game', game: 'look' });
  const clock = { t: 1000 };
  const tour = ctx.open({ now: () => clock.t });
  startPlay(ctx, tour);
  flush();
  const actions = () => panelEl().querySelector('[data-gp="actions"]');
  const button = () => panelEl().querySelector('[data-gp="action"]');
  const notice = () => panelEl().querySelector('[data-gp="notice"]');
  assert.equal(actions().hidden, true, 'sin botón al empezar el paso');
  clock.t += 14999;
  flush();
  assert.equal(actions().hidden, true, 'aún no: faltan milisegundos');
  clock.t += 1;
  flush();
  assert.equal(actions().hidden, false, 'a los 15 s aparece');
  assert.equal(button().textContent, 'Continuar');
  assert.equal(button().tagName.toLowerCase(), 'button');
  assert.equal(notice().getAttribute('role'), 'status');
  assert.equal(notice().hidden, false, 'se anuncia por la región viva');
  assert.match(notice().textContent, /Continuar/);
  const ev = dom.doc.dispatchKey('keydown', { key: 'Enter', code: 'Enter' });
  assert.equal(ev.defaultPrevented, true);
  assert.equal(saved(ctx.storage).game, 'zoom', 'lo da por hecho y pasa al zoom');
  flush();
  assert.equal(actions().hidden, true, 'el paso nuevo vuelve a empezar su plazo');
  clock.t += 15000;
  flush();
  assert.equal(actions().hidden, false, 'zoom tampoco se hace con teclado: también lo ofrece');
  button().click();
  assert.equal(saved(ctx.storage).game, 'overview');
  tour.close('skip');
});

test('«Continuar» nunca sale en Tira ni en Emboca, aunque pase el tiempo', () => {
  for (const step of ['shoot', 'sink']) {
    const ctx = setup({ phase: 'game', game: step });
    const clock = { t: 1000 };
    const tour = ctx.open({ now: () => clock.t });
    startPlay(ctx, tour);
    flush();
    clock.t += 60000;
    flush(2);
    assert.equal(panelEl().querySelector('[data-gp="actions"]').hidden, true, step);
    const ev = dom.doc.dispatchKey('keydown', { key: 'Enter', code: 'Enter' });
    assert.equal(ev.defaultPrevented, false, step);
    tour.close('skip');
  }
});

test('«Continuar»: tras una pausa larga el reloj vuelve a cero al reanudar', () => {
  const ctx = setup({ phase: 'game', game: 'look' });
  const clock = { t: 1000 };
  const tour = ctx.open({ now: () => clock.t });
  const { game } = startPlay(ctx, tour);
  flush();
  const actions = () => panelEl().querySelector('[data-gp="actions"]');
  clock.t += 5000;
  game.paused = true;
  flush();
  clock.t += 20000; // pausa de más de 15 s
  flush();
  game.paused = false;
  flush();
  assert.equal(panelEl().hidden, false, 'el panel vuelve');
  assert.equal(actions().hidden, true, 'al reanudar no sale «Continuar» de golpe');
  clock.t += 14999;
  flush();
  assert.equal(actions().hidden, true, 'faltan milisegundos');
  clock.t += 1;
  flush();
  assert.equal(actions().hidden, false, 'sale 15 s después de reanudar');
  // si ya se mostraba antes de pausar, sigue visible al reanudar
  game.paused = true;
  flush();
  clock.t += 20000;
  game.paused = false;
  flush();
  assert.equal(actions().hidden, false, 'ya se había ofrecido: no se esconde');
  tour.close('skip');
});

test('Mapas: si no llega en WAIT_MS, se suspende y #app deja de estar inert', () => {
  const ctx = setup({ phase: 'maps', route: 'hub' });
  ctx.app.inert = false;
  const real = Date.now;
  let t = 5000;
  Date.now = () => t;
  try {
    const tour = ctx.open();
    flush();
    assert.equal(ctx.app.inert, true, 'inert mientras Mapas no llega');
    t += 14000;
    runIntervals();
    assert.equal(ctx.app.inert, true, 'aún dentro del plazo');
    t += 2000; // pasa WAIT_MS (15 s)
    runIntervals();
    assert.equal(ctx.app.inert, false, 'plazo vencido: libera el inert');
    assert.equal(tour.phase(), 'maps');
    assert.ok(saved(ctx.storage), 'se suspende guardando el progreso');
  } finally { Date.now = real; }
});
