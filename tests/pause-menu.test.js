import test from 'node:test';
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

test('openQuitConfirm: confirmar, cancelar y Esc', () => {
  const root = dom.doc.createElement('main');
  dom.body.append(root);
  const log = { quit: 0, cancel: 0 };
  const before = dom.win.listenerCount('keydown');
  const c = openQuitConfirm(root, { text: 'Sal', onQuit: () => log.quit++, onCancel: () => log.cancel++ });
  assert.equal(dom.win.listenerCount('keydown'), before + 1);
  key('Escape');
  assert.equal(log.cancel, 1);
  assert.equal(dom.win.listenerCount('keydown'), before);
  const d = openQuitConfirm(root, { text: 'Sal', onQuit: () => log.quit++, onCancel: () => log.cancel++ });
  d.el.querySelector('.pause-out').click();
  assert.equal(log.quit, 1);
  assert.equal(log.cancel, 1);
  void c;
  root.remove();
});

test('CSS de la pausa: solo transform/opacity, sin backdrop-filter, con reduced-motion y doc-hidden', () => {
  const css = readFileSync(new URL('../src/ui/pauseMenu.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  assertAnimationRules(css);
});
