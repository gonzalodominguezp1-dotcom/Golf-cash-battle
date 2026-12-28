import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { installMiniDom } from './helpers/miniDom.js';
import { assertAnimationRules } from './helpers/cssRules.js';

register('./helpers/cssStubLoader.mjs', import.meta.url);
const { body, doc, event } = installMiniDom();
const { showMapLoading, FADE_MS } = await import('../src/ui/mapLoading.js');
const css = readFileSync(new URL('../src/ui/mapLoading.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

function open(t, opts = {}) {
  mock.timers.reset();
  mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  t.after(() => { mock.timers.reset(); body.innerHTML = ''; doc.activeElement = body; });
  const calls = [];
  const view = showMapLoading({ name: 'Mapa <b>1</b>', src: '/courses/x.webp', onBack: () => calls.push('back'), onRetry: () => calls.push('retry'), ...opts });
  const q = (s) => view.el.querySelector(s);
  return { view, calls, q, status: () => q('.ml-status').textContent, now: () => q('.ml-bar').getAttribute('aria-valuenow') };
}

test('se monta en body como diálogo, con nombre escapado, foto y foco en «Volver»', (t) => {
  const { view, q, calls } = open(t);
  assert.equal(view.el.parentNode, body);
  assert.equal(view.el.getAttribute('role'), 'dialog');
  assert.equal(view.el.getAttribute('aria-modal'), 'true');
  assert.ok(!view.el.classList.contains('overlay'));
  assert.equal(view.el.getAttribute('aria-label'), 'Cargando Mapa <b>1</b>');
  assert.equal(q('.ml-name').textContent, 'Mapa <b>1</b>');
  assert.equal(q('img').getAttribute('src'), '/courses/x.webp');
  assert.equal(doc.activeElement, q('.ml-back'));
  q('.ml-back').click();
  assert.deepEqual(calls, ['back']);
  assert.ok(view.el.isConnected, 'la cierra quien llama');
});

test('sin foto, o si falla, queda el hueco con el dibujo', (t) => {
  const { q } = open(t);
  q('img').dispatchEvent(event('error'));
  assert.equal(q('img'), null);
  assert.ok(q('.ml-photo svg'));
  assert.equal(open(t, { src: '' }).q('img'), null);
});

test('cada paso tiene su texto; los desconocidos no cambian nada', (t) => {
  const { view, q, status } = open(t);
  const seen = ['engine', 'field', 'ball', 'effects', 'textures', 'shaders', 'enter'].map((id) => { view.setStep(id); return status(); });
  assert.equal(new Set(seen).size, 7);
  assert.match(seen[5], /shaders/);
  view.setStep('nada');
  view.setStep('fail_engine');
  assert.equal(status(), seen[6]);
  view.setStep('textures', { done: 3, total: 12 });
  assert.equal(q('.ml-label').textContent, 'Texturas');
  assert.equal(q('.ml-count').textContent, ' 3 de 12');
  assert.equal(status(), 'Texturas 3 de 12');
  assert.equal(q('.ml-label').getAttribute('aria-live'), 'polite');
  assert.equal(q('.ml-count').getAttribute('aria-hidden'), 'true');
  view.setStep('shaders');
  assert.equal(q('.ml-count').textContent, '');
});

test('la barra se acota, no retrocede y no avanza con el tiempo', (t) => {
  const { view, q, now } = open(t);
  assert.equal(now(), '0');
  view.setProgress(0.426);
  assert.equal(now(), '43');
  assert.equal(q('.ml-fill').style.transform, 'scaleX(0.426)');
  for (const p of [0.2, -1, NaN, undefined]) view.setProgress(p);
  mock.timers.tick(60000);
  assert.equal(now(), '43');
  view.setProgress(7);
  assert.equal(now(), '100');
  assert.equal(q('.ml-fill').style.transform, 'scaleX(1)');
});

test('fallo: mensaje, sin barra, «Reintentar»; restart() vuelve a cero', (t) => {
  const { view, q, calls, status, now } = open(t);
  view.setProgress(0.5);
  view.setStep('textures', { done: 1, total: 2 });
  view.fail('engine');
  assert.match(status(), /No se pudo descargar.*Reintentar/);
  assert.ok(q('.ml-bar').hidden && !q('.ml-retry').hidden && !q('.ml-back').hidden);
  assert.ok(view.el.classList.contains('is-failed'));
  view.fail('otro');
  view.setStep('field'); // llega tarde
  assert.match(status(), /No se pudo/);
  q('.ml-retry').focus();
  q('.ml-retry').click();
  assert.deepEqual(calls, ['retry']);
  view.restart();
  assert.ok(!q('.ml-bar').hidden && q('.ml-retry').hidden && !view.el.classList.contains('is-failed'));
  assert.equal(now(), '0');
  assert.equal(doc.activeElement, q('.ml-back'));
  view.setProgress(0.1);
  assert.equal(now(), '10');
});

test('el tabulador no sale del diálogo y las demás teclas pasan', (t) => {
  const { view, q } = open(t);
  assert.ok(doc.dispatchKey('keydown', { key: 'Tab' }).defaultPrevented);
  assert.equal(doc.activeElement, q('.ml-back'));
  view.fail('engine');
  doc.dispatchKey('keydown', { key: 'Tab' });
  assert.equal(doc.activeElement, q('.ml-retry'));
  doc.dispatchKey('keydown', { key: 'Tab', shiftKey: true });
  assert.equal(doc.activeElement, q('.ml-back'));
  assert.ok(!doc.dispatchKey('keydown', { key: 'Escape' }).defaultPrevented);
  assert.ok(!doc.dispatchKey('keydown', { key: 'Enter' }).defaultPrevented);
  assert.ok(doc.dispatchKey('keydown', { key: 'Enter', repeat: true }).defaultPrevented);
});

test('close(): se funde, devuelve el foco y se quita; repetir no hace nada', (t) => {
  const from = doc.createElement('button');
  body.append(from);
  from.focus();
  const { view, q, calls, status, now } = open(t);
  view.setProgress(0.3);
  const text = status();
  view.close();
  assert.equal(doc.activeElement, from);
  assert.ok(view.el.classList.contains('is-closing') && view.el.isConnected);
  view.setProgress(1); view.setStep('enter'); view.fail('engine'); view.restart(); view.close();
  q('.ml-back').click();
  assert.deepEqual([now(), status(), calls], ['30', text, []]);
  assert.equal([view.el, q('img'), q('.ml-back'), q('.ml-retry')].reduce((n, e) => n + e.listenerCount(), 0), 0);
  assert.ok(FADE_MS <= 300);
  mock.timers.tick(FADE_MS);
  assert.ok(!view.el.isConnected);
});

test('close({ instant }): sin espera, también a mitad del fundido, y sin foco si el origen ya no está', (t) => {
  const from = doc.createElement('button');
  body.append(from);
  from.focus();
  const { view } = open(t);
  from.remove();
  view.close();
  assert.notEqual(doc.activeElement, from);
  view.close({ instant: true });
  assert.ok(!view.el.isConnected);
  const b = open(t).view;
  b.close({ instant: true });
  assert.ok(!b.el.isConnected);
});

test('CSS: solo transform y opacity, movimiento reducido, fundido igual que el temporizador', () => {
  assertAnimationRules(css);
  const ms = Number(css.match(/transition: opacity ([\d.]+)s/)[1]) * 1000;
  assert.equal(ms, FADE_MS);
  assert.ok(Number(css.match(/transition: transform ([\d.]+)s/)[1]) <= 0.25);
  assert.match(css, /\.is-closing \{[^}]*pointer-events: none/);
  assert.match(css, /reduce\) \{\s*\.ml-ball \{ animation: none/);
});
