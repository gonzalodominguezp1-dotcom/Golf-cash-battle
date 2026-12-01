// Capas de la partida (src/ui/playLayers.js): pausa, confirmación de salida y resultado, con los componentes de verdad.
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { installMiniDom } from './helpers/miniDom.js';

register('./helpers/cssStubLoader.mjs', import.meta.url);
const dom = installMiniDom({ matchMedia: () => ({ matches: false }) });
const { createHoleEnd, createPlayLayers } = await import('../src/ui/playLayers.js');
const { overlayKey } = await import('../src/ui/keys.js');
const { SettingsStore } = await import('../src/settings/settings.js');

const TIER = { id: 'silver', name: 'Plata', entryFee: 5 };
const row = (id, position, total, over = {}) => ({ id, name: id, color: '#fff', me: id === 'me', position, total, avatar: null, frame: null, ...over });

function finalModel(log) {
  return {
    state: 'final', mode: 'live', tier: TIER, card: [{ strokes: 3, par: 3 }], status: 'settled',
    me: { position: 2, of: 2, payout: 0, total: 3 }, winnerTotal: 2, ranking: [row('b', 1, 2), row('me', 2, 3)],
    tiebreak: null, lastHole: null, money: null, gained: null, prestige: null, streak: 0, pendingRewards: 0,
    actions: { onAgain: () => { log.push('again'); }, onExit: () => { log.push('exit'); } },
  };
}
const waiting = (log, round = 'open') => ({
  state: 'waiting', mode: 'live', tier: TIER, card: [{ strokes: 3, par: 3 }], pending: [row('b', '–', 0)], clock: null, provisional: null,
  round, exitWarning: round === 'open' ? 'Renuncias al desempate' : null,
  actions: { onExit: () => { log.push('exit'); } },
});
const hole = (log, exitWarning) => ({
  state: 'hole', mode: 'practice', tier: TIER, card: [{ strokes: 3, par: 3 }, null], standings: null, exitWarning,
  hole: { index: 0, holes: 2, par: 3, strokes: 3, dq: false, distance: null },
  actions: { nextNumber: null, onNext() {}, onExit: () => { log.push('exit'); } },
});

/** Monta las capas sobre un juego falso; al acabar no queda nada abierto. */
async function scene(fn, { withGame = true } = {}) {
  mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  const log = [];
  const before = dom.win.listenerCount('keydown');
  const root = dom.doc.createElement('div');
  dom.body.append(root);
  const s = { game: null };
  if (withGame) {
    s.game = {
      disposed: false, paused: false, idle: false, locked: false,
      setPaused(on) { this.paused = on; },
      setIdle(on) { this.idle = on; },
      exitPointerLock() { log.push('exitLock'); },
      requestPointerLock() { log.push('lock'); },
    };
  }
  const layers = createPlayLayers({
    root,
    getGame: () => s.game,
    paintHost: () => { log.push('host'); root.innerHTML = '<main class="rs-host"></main>'; },
  });
  const openPause = () => layers.openPause(root, {
    mode: 'practice', tier: TIER, title: {}, chips: {}, quit: {}, clock: null, canFullscreen: false, isOverview: false,
    settingsStore: new SettingsStore({ getItem: () => null, setItem() {}, removeItem() {} }),
    actions: { onResume: () => { log.push('resume'); s.game.setPaused(false); s.game.requestPointerLock(); }, onQuit: () => { log.push('quit'); } },
  });
  const ask = (over = {}) => layers.askQuit({ text: 'Sal', tier: TIER, onQuit: () => { log.push('quit'); }, ...over });
  try {
    await fn({ s, layers, log, root, openPause, ask, tick: (ms) => mock.timers.tick(ms) });
    layers.closeAll();
    mock.timers.tick(1000);
    assert.equal(dom.win.listenerCount('keydown'), before, 'no quedan escuchas de teclado');
  } finally {
    layers.closeAll();
    root.remove();
    dom.doc.activeElement = dom.body;
    mock.timers.reset();
  }
}

// ---------- una sola capa a la vez ----------

for (const [name, open, isOpen] of [
  ['la pausa', (x) => x.openPause(), (x) => x.layers.pauseOpen],
  ['la confirmación de salida', (x) => x.ask(), (x) => x.layers.confirmOpen],
]) {
  test(`al mostrar un resultado se cierra en silencio ${name}`, () => scene(async (x) => {
    open(x);
    x.log.length = 0;
    assert.equal(isOpen(x), true);
    x.layers.showResult(finalModel(x.log));
    assert.equal(isOpen(x), false);
    assert.equal(x.s.game.paused, false);
    assert.deepEqual(x.log, [], 'ni onResume ni captura del puntero');
    x.tick(2000);
    dom.doc.pressKey('Enter', { target: dom.body }); // Q1: Enter fuera de un control no paga la revancha
    assert.deepEqual(x.log, [], 'Enter sobre el cuerpo no hace nada');
    dom.doc.querySelector('.rs-again').click();
    assert.deepEqual(x.log, ['again'], 'la revancha la pulsa el propio botón');
    dom.doc.pressKey('Escape', { target: dom.body });
    assert.deepEqual(x.log, ['again']);
  }));

  test(`al actualizar el resultado (espera → final) se cierra en silencio ${name}`, () => scene(async (x) => {
    x.layers.showResult(waiting(x.log));
    open(x);
    x.log.length = 0;
    x.layers.showResult(finalModel(x.log));
    assert.equal(isOpen(x), false);
    assert.equal(x.s.game.paused, false);
    assert.deepEqual(x.log, []);
  }));
}

test('la confirmación cierra la pausa: Esc solo lo procesa la confirmación', () => scene(async (x) => {
  x.openPause();
  x.s.game.setPaused(true);
  x.ask();
  assert.equal(x.layers.pauseOpen, false);
  assert.equal(x.s.game.paused, false);
  x.log.length = 0;
  dom.doc.pressKey('Escape');
  assert.equal(x.layers.confirmOpen, false);
  assert.deepEqual(x.log, []);
}));

test('con un resultado o una confirmación a la vista no se abre la pausa', () => scene(async (x) => {
  x.layers.showResult(finalModel(x.log));
  x.openPause();
  assert.equal(x.layers.pauseOpen, false);
  x.layers.closeResult();
  x.ask();
  x.openPause();
  assert.equal(x.layers.pauseOpen, false);
}));

// ---------- avisos (.overlay) ----------

const NOTICE = '<div class="overlay"><div class="card"><button class="primary retry">Reintentar</button><button class="ghost cancel">Salir</button></div></div>';
function notice(x, log = x.log) {
  const box = dom.doc.createElement('div');
  box.innerHTML = NOTICE;
  const el = box.firstElementChild;
  el.querySelector('.primary').addEventListener('click', () => { el.remove(); log.push('retry'); });
  el.querySelector('.cancel').addEventListener('click', () => { el.remove(); log.push('cancel'); });
  return el;
}

/** Como main.js y GolfGame: los dos escuchan en window, primero el atajo global y después el juego, que abre la pausa con Esc. */
function withKeys(x, fn) {
  const global = (e) => { overlayKey(e); };
  const game = (e) => { if (e.code === 'Escape' && x.layers.canPause) { x.s.game.setPaused(true); x.openPause(); } };
  dom.win.addEventListener('keydown', global);
  dom.win.addEventListener('keydown', game);
  try { fn(); } finally {
    dom.win.removeEventListener('keydown', global);
    dom.win.removeEventListener('keydown', game);
  }
}

test('con un aviso a la vista no se abre la pausa; al quitarlo, sí', () => scene(async (x) => {
  const el = notice(x);
  x.layers.showNotice(el);
  assert.equal(x.layers.canPause, false);
  x.openPause();
  assert.equal(x.layers.pauseOpen, false);
  el.remove();
  assert.equal(x.layers.canPause, true);
  x.openPause();
  assert.equal(x.layers.pauseOpen, true);
}));

for (const [code, done] of [['Enter', 'retry'], ['Escape', 'cancel']]) {
  test(`${code} con un aviso es suyo (${done}) y no abre la pausa, tampoco si esa misma tecla lo cierra`, () => scene(async (x) => {
    withKeys(x, () => {
      x.layers.showNotice(notice(x));
      dom.doc.pressKey(code, { target: dom.body });
      assert.deepEqual(x.log, [done]);
      assert.equal(x.layers.pauseOpen, false);
      assert.equal(x.s.game.paused, false);
    });
  }));
}

test('Esc nunca pulsa «Reintentar»: sin una opción segura no hace nada, y la tecla tampoco llega al juego', () => scene(async (x) => {
  withKeys(x, () => {
    const el = notice(x);
    el.querySelector('.cancel').remove();
    x.layers.showNotice(el);
    const ev = dom.doc.pressKey('Escape', { target: dom.body });
    assert.deepEqual(x.log, []);
    assert.equal(el.isConnected, true);
    assert.equal(ev.stoppedNow, true);
  });
}));

test('Esc sigue cerrando los avisos de un solo botón que no reintenta («Volver al lobby»)', () => scene(async (x) => {
  withKeys(x, () => {
    const el = notice(x);
    el.querySelector('.retry').remove();
    el.querySelector('.cancel').classList.remove('cancel');
    el.querySelector('.ghost').addEventListener('click', () => x.log.push('lobby'));
    x.layers.showNotice(el);
    dom.doc.pressKey('Escape', { target: dom.body });
    assert.ok(x.log.includes('lobby'));
  });
}));

test('un aviso que llega con la pausa abierta la cierra en silencio y se queda con Enter', () => scene(async (x) => {
  withKeys(x, () => {
    x.openPause();
    x.s.game.setPaused(true);
    x.log.length = 0;
    x.layers.showNotice(notice(x));
    assert.equal(x.layers.pauseOpen, false);
    assert.equal(x.s.game.paused, false);
    dom.doc.pressKey('Enter', { target: dom.body });
    assert.deepEqual(x.log, ['retry']);
  });
}));

test('sin aviso, el atajo de los avisos no toca la tecla', () => {
  const ev = dom.doc.dispatchKey('keydown', { code: 'Escape', target: dom.body });
  assert.equal(overlayKey(ev), false);
  assert.equal(ev.defaultPrevented, false);
});

// ---------- salir ----------

test('espera con la ronda abierta: «Salir» y «atrás» preguntan; el refresco de cada segundo no borra la pregunta', () => scene(async (x) => {
  x.layers.showResult(waiting(x.log));
  x.tick(2000);
  x.layers.resultEl.querySelector('.rs-exit').click();
  await new Promise((r) => setImmediate(r));
  const asked = dom.doc.querySelector('[role="alertdialog"]');
  assert.match(asked.textContent, /Renuncias al desempate/);
  assert.equal(dom.doc.activeElement, asked.querySelector('.pause-keep'), 'el foco no va a «Salir»');
  x.layers.showResult(waiting(x.log));
  x.layers.back(); // ya está preguntando
  assert.equal(dom.doc.querySelectorAll('[role="alertdialog"]').length, 1);
  assert.equal(x.layers.confirmOpen, true);
  dom.doc.pressKey('Enter'); // «Seguir jugando»
  assert.equal(x.layers.resultOpen, true, 'se queda en la espera');
  assert.deepEqual(x.log.filter((l) => l === 'exit'), []);
  x.tick(200);
  x.layers.back();
  dom.doc.querySelector('.pause-out').click();
  assert.deepEqual(x.log.filter((l) => l === 'exit'), ['exit']);
}));

test('si la ronda deja de estar abierta, la pregunta se cierra y salir ya no pregunta', () => scene(async (x) => {
  x.layers.showResult(waiting(x.log));
  x.layers.back();
  assert.equal(x.layers.confirmOpen, true);
  x.layers.showResult(waiting(x.log, 'done'));
  assert.equal(x.layers.confirmOpen, false);
  x.layers.back();
  assert.equal(x.layers.confirmOpen, false);
  assert.ok(x.log.includes('exit'));
}));

for (const to of ['closing', 'done']) {
  test(`open → ${to} con el foco en «Seguir jugando»: ningún Enter suelto sale después`, () => scene(async (x) => {
    x.layers.showResult(waiting(x.log));
    x.tick(2000);
    x.layers.back();
    assert.equal(dom.doc.activeElement.classList.contains('pause-keep'), true);
    x.layers.showResult(waiting(x.log, to));
    assert.equal(x.layers.confirmOpen, false);
    assert.equal(dom.doc.activeElement === x.layers.resultEl, true, 'el foco está en la pantalla');
    for (const ms of [0, 899, 2, 2000]) {
      x.tick(ms);
      dom.doc.pressKey('Enter');
      dom.doc.pressKey('Enter', { target: dom.body });
    }
    assert.deepEqual(x.log.filter((l) => l === 'exit'), []);
  }));
}

test('«atrás» en un hoyo pregunta con su aviso; sin aviso (Modo Libre) y en el final sale directamente', () => scene(async (x) => {
  x.layers.showResult(hole(x.log, 'La partida de práctica se pierde.'));
  x.layers.back();
  assert.match(dom.doc.querySelector('[role="alertdialog"]').textContent, /se pierde/);
  assert.ok(!x.log.includes('exit'));
  dom.doc.querySelector('.pause-out').click();
  assert.ok(x.log.includes('exit'));
  for (const model of [hole(x.log, null), finalModel(x.log)]) {
    x.log.length = 0;
    x.layers.closeResult();
    x.layers.showResult(model);
    x.layers.back();
    assert.equal(x.layers.confirmOpen, false);
    assert.ok(x.log.includes('exit'));
  }
}));

test('«atrás» no hace nada mientras hay una acción en marcha (revancha, recompensas)', () => scene(async (x) => {
  const model = finalModel(x.log);
  let end;
  model.actions.onAgain = () => new Promise((r) => { end = r; });
  x.layers.showResult(model);
  x.tick(2000);
  x.layers.resultEl.querySelector('.rs-again').click();
  x.layers.back();
  assert.ok(!x.log.includes('exit'));
  end();
}));

// ---------- juego de detrás y nodos desconectados ----------

test('el juego de detrás se para al mostrar el resultado y vuelve a dibujar al cerrarlo', () => scene(async (x) => {
  x.layers.showResult(finalModel(x.log));
  assert.equal(x.s.game.idle, true);
  x.layers.closeResult();
  assert.equal(x.s.game.idle, false);
  assert.ok(!x.log.includes('host'));
}));

test('si #app se repinta con el resultado abierto, el siguiente se monta de nuevo y se ve', () => scene(async (x) => {
  x.layers.showResult(waiting(x.log));
  const old = x.layers.resultEl;
  x.root.innerHTML = '';
  assert.equal(x.layers.resultOpen, false);
  assert.equal(x.s.game.idle, false);
  x.layers.showResult(finalModel(x.log));
  assert.notEqual(x.layers.resultEl, old);
  assert.equal(x.layers.resultEl.isConnected, true);
}));

test('sin juego detrás: se pinta el anfitrión una vez al pasar de la espera al final, con el fondo plano', () => scene(async (x) => {
  x.layers.showResult(waiting(x.log));
  x.layers.showResult(finalModel(x.log));
  assert.deepEqual(x.log.filter((l) => l === 'host'), ['host']);
  for (const sel of ['.rs-veil', '.rs-foil', '.rs-bg']) assert.equal(x.layers.resultEl.querySelector(sel) === null, true, sel);
}, { withGame: false }));

// ---------- fin del hoyo ----------

test('el hoyo acaba una sola vez y cierra la pausa sin reanudar ni capturar el puntero', () => scene(async (x) => {
  const done = [];
  const finish = createHoleEnd({ layers: x.layers, getGame: () => x.s.game, isCurrent: () => true, onDone: (g, strokes) => done.push([g, strokes]) });
  x.openPause();
  x.s.game.setPaused(true);
  x.log.length = 0;
  finish(4);
  finish(5);
  assert.equal(x.layers.pauseOpen, false);
  assert.equal(x.s.game.paused, false);
  assert.equal(x.s.game.locked, true);
  assert.deepEqual(done, [[x.s.game, 4]]);
  assert.deepEqual(x.log, ['exitLock']);
}));

/** Pantallas de hoyo como las de main.js: cada una con su juego y su `finish`; `s.game` y `stage` son los de ahora. */
function holeScreens(x) {
  const done = [];
  let stage = null;
  return {
    done,
    open(name, game) {
      const mine = {};
      stage = mine;
      x.s.game = game;
      return createHoleEnd({
        layers: x.layers,
        getGame: () => game,
        isCurrent: (g) => stage === mine && x.s.game === g,
        onDone: (g, strokes) => done.push([name, g, strokes]),
      });
    },
  };
}

test('el final tardío de un hoyo no toca el siguiente: ni con otro juego ni con el mismo objeto reutilizado (F3)', () => scene(async (x) => {
  const first = x.s.game;
  const other = { ...first };
  for (const next of [other, first]) {
    const screens = holeScreens(x);
    const oldEnd = screens.open('viejo', first);
    const newEnd = screens.open('nuevo', next);
    next.locked = false;
    x.openPause();
    oldEnd(3);
    assert.equal(next.locked, false, 'el hoyo nuevo sigue jugable');
    assert.equal(x.layers.pauseOpen, true, 'y su pausa, abierta');
    assert.deepEqual(screens.done, []);
    newEnd(5);
    assert.equal(screens.done.length, 1);
    assert.deepEqual([screens.done[0][0], screens.done[0][1] === next, screens.done[0][2]], ['nuevo', true, 5]);
    assert.equal(next.locked, true);
  }
}));

test('un final que llega tarde no gasta el del hoyo, y un juego liberado o sin crear no acaba nada', () => scene(async (x) => {
  const done = [];
  let game = null;
  let here = true;
  const finish = createHoleEnd({ layers: x.layers, getGame: () => game, isCurrent: () => here, onDone: (g, n) => done.push(n) });
  finish(1);
  game = { ...x.s.game, disposed: true };
  finish(2);
  game.disposed = false;
  here = false;
  finish(3);
  assert.deepEqual(done, []);
  here = true;
  finish(4);
  assert.deepEqual(done, [4]);
}));

test('en vivo, el hoyo terminado se envía aunque haya una pausa o una pregunta de salida a la vista', () => scene(async (x) => {
  for (const open of [x.openPause, x.ask]) {
    const screens = holeScreens(x);
    const end = screens.open('vivo', x.s.game);
    open();
    end(4);
    assert.equal(screens.done.length, 1);
    x.layers.closeAll();
  }
}));
