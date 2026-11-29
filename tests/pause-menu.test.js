import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { installMiniDom } from './helpers/miniDom.js';
import { assertAnimationRules } from './helpers/cssRules.js';

// pauseMenu.js importa su .css: el hook lo sustituye antes de cargar el módulo
register('./helpers/cssStubLoader.mjs', import.meta.url);
const dom = installMiniDom({ matchMedia: (q) => ({ matches: q.includes('min-width: 900px') }) });
const { openPauseMenu, openQuitConfirm } = await import('../src/ui/pauseMenu.js');
const { SettingsStore } = await import('../src/settings/settings.js');

const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; };
const key = (code, init = {}) => dom.doc.dispatchKey('keydown', { code, ...init });

function make(over = {}) {
  const log = { resume: 0, quit: 0, overview: 0, restart: 0, map: 0, destroyed: 0, mounted: 0, clock: 12 };
  const store = new SettingsStore(memory());
  const root = dom.doc.createElement('main');
  dom.body.append(root);
  const menu = openPauseMenu(root, {
    mode: 'live',
    tier: { id: 'silver', name: 'Plata', entryFee: 5 },
    title: { holeIndex: 1, holes: 3, tiebreak: false, courseNumber: 2 },
    chips: { par: 3, strokes: 2, courseName: 'Dunas' },
    quit: { entryFee: 5, holesLeft: 2, tiebreak: false },
    clock: () => log.clock,
    canFullscreen: true,
    isOverview: false,
    settingsStore: store,
    mountSettings: (host) => { log.mounted++; log.host = host; return { destroy: () => { log.destroyed++; } }; },
    actions: {
      onResume: () => { log.resume++; },
      onOverview: () => { log.overview++; },
      onRestart: () => { log.restart++; },
      onMap: () => { log.map++; },
      onQuit: () => { log.quit++; },
    },
    ...over,
  });
  return { menu, log, store, root };
}

test('abre con título, chips, foco en «Seguir jugando» y el panel de ajustes montado', () => {
  const { menu, log, root } = make();
  assert.equal(menu.isOpen, true);
  assert.match(menu.el.querySelector('#pause-title').textContent, /Hoyo 2 de 3/);
  assert.match(menu.el.querySelector('.pause-context').textContent, /Par 3/);
  assert.equal(dom.doc.activeElement, menu.el.querySelector('.pause-resume'));
  assert.equal(log.mounted, 1);
  assert.ok(menu.el.classList.contains('tier--silver'));
  assert.equal(menu.el.getAttribute('role'), 'dialog');
  assert.ok(!menu.el.classList.contains('overlay'), 'la pausa no es un .overlay');
  menu.close({ silent: true });
  root.remove();
});

test('close() llama a destroy() del panel, suelta el intervalo y la tecla, y avisa al reanudar', () => {
  const { menu, log, root } = make();
  const before = dom.win.listenerCount('keydown');
  assert.ok(before >= 1);
  menu.close();
  assert.equal(menu.isOpen, false);
  assert.equal(log.destroyed, 1);
  assert.equal(log.resume, 1);
  assert.equal(dom.win.listenerCount('keydown'), before - 1);
  menu.close(); // idempotente
  assert.equal(log.destroyed, 1);
  assert.equal(log.resume, 1);
  root.remove();
});

test('close({ silent }) no reanuda (el hoyo terminó) pero sí limpia', () => {
  const { menu, log, root } = make();
  menu.close({ silent: true });
  assert.equal(log.resume, 0);
  assert.equal(log.destroyed, 1);
  root.remove();
});

test('Esc captura la tecla (stopPropagation) y cierra; con confirmación abierta solo la cancela', () => {
  const { menu, log, root } = make();
  menu.el.querySelector('.pause-quit').click();
  assert.ok(menu.el.querySelector('.pause-foot').classList.contains('is-confirm'));
  const ev1 = key('Escape');
  assert.equal(ev1.stopped, true);
  assert.equal(menu.isOpen, true, 'Esc cancela la confirmación sin cerrar la pausa');
  assert.ok(!menu.el.querySelector('.pause-foot').classList.contains('is-confirm'));
  assert.ok(menu.el.querySelector('.pause-quit'));
  const ev2 = key('Escape');
  assert.equal(ev2.stopped, true);
  assert.equal(menu.isOpen, false);
  assert.equal(log.resume, 1);
  root.remove();
});

test('Enter fuera de los botones y de los ajustes reanuda; dentro de .sp no se toca', () => {
  const { menu, root } = make();
  const sp = dom.doc.createElement('div');
  sp.setAttribute('class', 'sp');
  const input = dom.doc.createElement('input');
  sp.append(input);
  menu.el.querySelector('.pause-sp-host').append(sp);
  const inside = dom.doc.dispatchKey('keydown', { code: 'Enter', target: input });
  assert.equal(inside.stopped, undefined);
  assert.equal(menu.isOpen, true);
  dom.doc.activeElement = dom.body;
  const ev = dom.doc.dispatchKey('keydown', { code: 'Enter', target: dom.body });
  assert.equal(ev.stopped, true);
  assert.equal(menu.isOpen, false);
  root.remove();
});

test('salir pide confirmación con el texto del modo y «Salir» llama a onQuit sin onResume', () => {
  const { menu, log, root } = make();
  menu.el.querySelector('.pause-quit').click();
  const warn = menu.el.querySelector('.pause-warn').textContent;
  assert.match(warn, /abandonas/);
  assert.match(warn, /5/);
  assert.equal(dom.doc.activeElement, menu.el.querySelector('.pause-keep'));
  menu.el.querySelector('.pause-out').click();
  assert.equal(log.quit, 1);
  assert.equal(log.resume, 0);
  assert.equal(menu.isOpen, false);
  root.remove();
});

test('«Seguir jugando» dentro de la confirmación reanuda', () => {
  const { menu, log, root } = make();
  menu.el.querySelector('.pause-quit').click();
  menu.el.querySelector('.pause-keep').click();
  assert.equal(log.resume, 1);
  root.remove();
});

test('sonido: alterna el ajuste y el botón refleja el estado; close suelta settings.subscribe', () => {
  const { menu, store, root } = make();
  const btn = menu.el.querySelector('[data-q="sound"]');
  assert.equal(btn.getAttribute('aria-pressed'), 'false');
  btn.click();
  assert.equal(store.peek().sound.muted, true);
  assert.equal(btn.getAttribute('aria-pressed'), 'true');
  assert.match(btn.textContent, /Silenciado/);
  const subs = store.listeners.size;
  assert.equal(subs, 1);
  menu.close();
  assert.equal(store.listeners.size, 0);
  root.remove();
});

test('pantalla completa: no se pinta si el navegador no la admite; vista del campo llama y cierra', () => {
  const a = make({ canFullscreen: false });
  assert.equal(a.menu.el.querySelector('[data-q="fullscreen"]'), null);
  a.menu.close({ silent: true });
  const { menu, log, root } = make();
  assert.ok(menu.el.querySelector('[data-q="fullscreen"]'));
  menu.el.querySelector('[data-q="overview"]').click();
  assert.equal(log.overview, 1);
  assert.equal(menu.isOpen, false);
  root.remove();
});

test('aviso del reloj: sale con segundos y se oculta sin límite', () => {
  const { menu, root } = make();
  const clock = menu.el.querySelector('.pause-clock');
  assert.equal(clock.hidden, false);
  assert.match(clock.textContent, /12 s/);
  menu.close({ silent: true });
  const b = make({ clock: () => null });
  assert.equal(b.menu.el.querySelector('.pause-clock').hidden, true);
  b.menu.close({ silent: true });
  root.remove();
});

test('Modo Libre: reiniciar y cambiar de mapa; en práctica no salen', () => {
  const free = make({ mode: 'free', tier: null, quit: { entryFee: 0, holesLeft: 0, tiebreak: false } });
  assert.ok(free.menu.el.classList.contains('tier--practice'));
  free.menu.el.querySelector('[data-q="restart"]').click();
  assert.equal(free.log.restart, 1);
  assert.equal(free.log.resume, 1);
  const free2 = make({ mode: 'free', tier: null, quit: { entryFee: 0 } });
  free2.menu.el.querySelector('[data-q="map"]').click();
  assert.equal(free2.log.map, 1);
  assert.equal(free2.log.resume, 0);
  const practice = make({ mode: 'practice', tier: { id: 'practice', name: 'Práctica', entryFee: 0 }, quit: { entryFee: 0 } });
  assert.equal(practice.menu.el.querySelector('[data-q="restart"]'), null);
  assert.equal(practice.menu.el.querySelector('[data-q="map"]'), null);
  practice.menu.close({ silent: true });
});

test('el reloj deja de consultarse al cerrar', () => {
  mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  try {
    for (const silent of [true, false]) {
      let calls = 0;
      const { menu, root } = make({ clock: () => { calls++; return 9; } });
      mock.timers.tick(1000);
      assert.equal(calls, 3, 'al abrir y cada 500 ms');
      menu.close({ silent });
      mock.timers.tick(5000);
      assert.equal(calls, 3);
      root.remove();
    }
  } finally { mock.timers.reset(); }
});

test('pantalla completa: el texto no cambia, aria-pressed sí, y close suelta fullscreenchange', () => {
  const before = dom.doc.listenerCount('fullscreenchange');
  const { menu, root } = make();
  const btn = menu.el.querySelector('[data-q="fullscreen"]');
  assert.equal(btn.getAttribute('aria-pressed'), 'false');
  dom.doc.fullscreenElement = dom.body;
  dom.body.dispatchEvent({ type: 'fullscreenchange' });
  dom.doc.fullscreenElement = null;
  assert.equal(btn.getAttribute('aria-pressed'), 'true');
  assert.equal(btn.textContent.trim(), 'Pantalla completa');
  assert.equal(dom.doc.listenerCount('fullscreenchange'), before + 1);
  menu.close({ silent: true });
  assert.equal(dom.doc.listenerCount('fullscreenchange'), before);
  root.remove();
});

test('el reloj de la pausa no está en una región anunciada', () => {
  const { menu, root } = make();
  for (let n = menu.el.querySelector('.pause-clock'); n; n = n.parentNode) assert.equal(n.getAttribute?.('aria-live') ?? null, null);
  menu.close({ silent: true });
  root.remove();
});

test('durante el cierre (160 ms) los clics no hacen nada', () => {
  mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  try {
    const { menu, log, store, root } = make({ mode: 'free', tier: null });
    menu.close();
    assert.equal(menu.el.isConnected, true, 'sigue a la vista mientras se anima');
    const muted = store.peek().sound.muted;
    for (const b of menu.el.querySelectorAll('button')) b.click();
    menu.el.querySelector('.pause-scrim').click();
    assert.equal(menu.el.querySelector('.pause-out'), null, 'no abre la confirmación');
    assert.equal(store.peek().sound.muted, muted);
    assert.deepEqual([log.resume, log.quit, log.overview, log.restart, log.map], [1, 0, 0, 0, 0]);
    mock.timers.tick(160);
    assert.equal(menu.el.isConnected, false);
    root.remove();
  } finally { mock.timers.reset(); }
});

/** Abre la capa, cuenta las teclas que llegan a un listener como el de GolfGame (window, burbuja) y la cierra. */
function keysReachingGame(fn) {
  const got = [];
  const onGameKey = (e) => got.push(e.code);
  dom.win.addEventListener('keydown', onGameKey);
  try { fn(); } finally { dom.win.removeEventListener('keydown', onGameKey); }
  return got;
}

test('Espacio nunca llega al juego con la pausa o la confirmación abiertas; en un botón lo sigue pulsando', () => {
  const root = dom.doc.createElement('main');
  dom.body.append(root);
  const got = keysReachingGame(() => {
    const { menu, log, root: menuRoot } = make();
    const input = dom.doc.createElement('input');
    const sp = dom.doc.createElement('div');
    sp.setAttribute('class', 'sp');
    sp.append(input);
    menu.el.querySelector('.pause-sp-host').append(sp);
    assert.equal(dom.doc.pressKey('Space', { target: input }).defaultPrevented, false, 'el interruptor de ajustes sigue funcionando');
    assert.equal(dom.doc.pressKey('Space', { target: dom.body }).defaultPrevented, true);
    assert.equal(dom.doc.dispatchKey('keydown', { code: 'Space', target: dom.win }).stoppedNow, true);
    menu.el.querySelector('.pause-resume').focus();
    assert.equal(dom.doc.pressKey('Space').defaultPrevented, false);
    assert.equal(log.resume, 1);
    menuRoot.remove();

    const c = openQuitConfirm(root, { text: 'Sal' });
    assert.equal(dom.doc.pressKey('Space', { target: dom.body }).defaultPrevented, true);
    assert.equal(c.isOpen, true);
    dom.doc.pressKey('Space'); // el foco está en «Seguir jugando»
    assert.equal(c.isOpen, false);
  });
  assert.deepEqual(got, []);
  root.remove();
});

test('un Enter mantenido no confirma ni cierra la pausa ni la confirmación de salida', () => {
  const root = dom.doc.createElement('main');
  dom.body.append(root);
  const { menu, log, root: menuRoot } = make();
  dom.doc.pressKey('Enter', { repeat: true });
  dom.doc.pressKey('Enter', { repeat: true, target: dom.body });
  assert.equal(menu.isOpen, true);
  menu.el.querySelector('.pause-quit').click();
  dom.doc.pressKey('Enter', { repeat: true });
  assert.equal(menu.isOpen, true);
  assert.equal(log.resume + log.quit, 0);
  menu.close({ silent: true });
  menuRoot.remove();
  const c = openQuitConfirm(root, { text: 'Sal' });
  dom.doc.pressKey('Enter', { repeat: true });
  assert.equal(c.isOpen, true);
  c.close({ silent: true });
  assert.equal(c.el.isConnected, false, 'en silencio se quita sin animación');
  root.remove();
});

test('openQuitConfirm: confirmar, cancelar y Esc; el foco inicial no va a «Salir»', () => {
  const root = dom.doc.createElement('main');
  dom.body.append(root);
  const log = { quit: 0 };
  const before = dom.win.listenerCount('keydown');
  const c = openQuitConfirm(root, { text: 'Sal', onQuit: () => log.quit++ });
  assert.equal(dom.doc.activeElement, c.el.querySelector('.pause-keep'));
  assert.equal(dom.win.listenerCount('keydown'), before + 1);
  key('Escape');
  assert.equal(c.isOpen, false);
  assert.equal(dom.win.listenerCount('keydown'), before);
  c.el.querySelector('.pause-out').click(); // durante el cierre ya no cuenta
  assert.equal(log.quit, 0);
  const d = openQuitConfirm(root, { text: 'Sal', onQuit: () => log.quit++ });
  d.el.querySelector('.pause-out').click();
  assert.equal(log.quit, 1);
  root.remove();
});

test('CSS de la pausa: solo transform/opacity, sin backdrop-filter, con reduced-motion y doc-hidden', () => {
  const css = readFileSync(new URL('../src/ui/pauseMenu.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  assertAnimationRules(css);
});
