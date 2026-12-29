import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { installMiniDom, Node_ } from './helpers/miniDom.js';
import { installCanvasStub } from './helpers/canvasStub.js';
import { skinById } from '../src/progress/skins.js';

// Botones de «Probar efectos» del visor de skins, con un renderer que no dibuja.
register('./helpers/cssStubLoader.mjs', import.meta.url);
register('./helpers/fakeWebglLoader.mjs', import.meta.url);

let calm = false;
installMiniDom({ matchMedia: () => ({ matches: calm, addEventListener() {} }) });
installCanvasStub();
const ctx2d = new Proxy({}, { get: (o, k) => o[k] ?? (String(k).endsWith('ImageData') ? (a, b, w, h) => ({ data: new Uint8ClampedArray((w ?? a) * (h ?? b) * 4), width: w ?? a, height: h ?? b }) : String(k).startsWith('create') ? () => ({ addColorStop() {} }) : () => {}), set: (o, k, v) => { o[k] = v; return true; } });
Node_.prototype.getContext = () => ctx2d;
Node_.prototype.replaceChildren = function (...n) { this.innerHTML = ''; this.append(...n); };
for (const [k, v] of Object.entries({ clientWidth: 360, clientHeight: 700, offsetHeight: 96, offsetTop: 588 })) Object.defineProperty(Node_.prototype, k, { get: () => v });
document.createElementNS ??= (_, tag) => document.createElement(tag);
globalThis.window ??= globalThis;
globalThis.ResizeObserver = class { observe() {} disconnect() {} };
globalThis.IntersectionObserver = class { observe() {} disconnect() {} };
let queue = [], now = 0;
globalThis.requestAnimationFrame = (fn) => queue.push(fn);
globalThis.cancelAnimationFrame = () => { queue = []; };
Object.defineProperty(globalThis, 'performance', { value: { now: () => now }, configurable: true });
const frames = (n) => { for (let i = 0; i < n; i++) { now += 1000 / 60; const q = queue; queue = []; for (const fn of q) fn(now); } };

const { createSkinInspector } = await import('../src/ui/skinInspector.js');

function open(id) {
  const box = document.createElement('div');
  document.body.appendChild(box);
  const api = createSkinInspector(box, { skin: skinById(id), mode: 'fullscreen' });
  const btn = (name) => box.querySelectorAll('button').find((b) => b.textContent === name);
  return { box, api, btn, gl: globalThis.lastRenderer };
}

test('visor: un botón por momento, a todo el hueco; «Todos» reparte los cuatro; el que está puesto se anuncia', () => {
  const { box, api, btn, gl } = open('midas_touch');
  const pick = box.querySelector('.sk-fx-pick');
  assert.equal(pick.hidden, true);
  btn('Probar efectos').click();
  assert.equal(pick.hidden, false);
  assert.equal(pick.getAttribute('role'), 'group');
  assert.ok(btn('Repetir') && btn('Detener efectos'));
  const pressed = () => pick.querySelectorAll('button').filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent);
  assert.deepEqual(pressed(), ['Avance']);
  for (const [name, n] of [['Avance', 1], ['Golpe', 1], ['Choque', 1], ['Hoyo', 1], ['Todos', 4]]) {
    btn(name).click();
    frames(150);
    assert.deepEqual(pressed(), [name]);
    assert.equal(gl.views.length, n, name);
    assert.equal(box.querySelectorAll('.sk-fx-cell').filter((c) => !c.hidden).length, n);
    for (const { view: [x, y, w, h], camera } of gl.views) {
      assert.ok(x >= 0 && y >= 112 && x + w <= 360 && y + h <= 700 - 96, `${name}: no pisa el nombre ni los botones`);
      assert.ok(camera.position.toArray().every(Number.isFinite));
    }
  }
  assert.ok(box.querySelectorAll('.sk-fx-cap').some((c) => c.textContent === 'Avance · rastro'));
  btn('Hoyo').click();
  api.setSkin(skinById('crimson_dragon'));
  frames(10);
  assert.deepEqual(pressed(), ['Hoyo'], 'al cambiar de bola sigue en el mismo momento');
  btn('Detener efectos').click();
  assert.equal(pick.hidden, true);
  frames(5);
  api.destroy();
  assert.equal(gl.disposed, true);
});

test('visor: con «reducir movimiento» cada momento se ve una vez y «Repetir» lo vuelve a poner', () => {
  calm = true;
  const { api, btn } = open('crimson_dragon');
  api.playFx(true, 'choque');
  frames(60);
  assert.equal(api.stats().running, true);
  frames(400);
  assert.equal(api.stats().running, false, 'parado: no gasta');
  btn('Repetir').click();
  frames(2);
  assert.equal(api.stats().running, true);
  api.destroy();
  calm = false;
});
