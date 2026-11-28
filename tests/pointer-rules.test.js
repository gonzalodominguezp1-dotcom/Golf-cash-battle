import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { shouldRequestPointerLock, pointerTypeOf, hasFinePointer, touchDownAction } from '../src/game/pointerRules.js';

// Tarea 6: en móvil, tras un aviso de Chrome, los controles dejaban de responder.

test('pointer lock solo con ratón de verdad y puntero fino', () => {
  assert.equal(shouldRequestPointerLock({ pointerType: 'mouse', finePointer: true }), true);
  assert.equal(shouldRequestPointerLock({ pointerType: 'touch', finePointer: true }), false);
  assert.equal(shouldRequestPointerLock({ pointerType: 'pen', finePointer: true }), false);
  assert.equal(shouldRequestPointerLock({ pointerType: 'mouse', finePointer: false }), false);
  assert.equal(shouldRequestPointerLock({ pointerType: '', finePointer: true }), false);
  assert.equal(shouldRequestPointerLock({ pointerType: undefined, finePointer: true }), false);
  // iOS Safari: sin API de pointer lock no se pide nunca
  assert.equal(shouldRequestPointerLock({ pointerType: 'mouse', finePointer: true, supported: false }), false);
});

test('el tipo de puntero del click cae al del último pointerdown si el evento no lo trae', () => {
  assert.equal(pointerTypeOf('touch', 'mouse'), 'touch');
  assert.equal(pointerTypeOf('', 'touch'), 'touch'); // click sintético tras un toque
  assert.equal(pointerTypeOf(undefined, 'mouse'), 'mouse'); // MouseEvent sin pointerType
  assert.equal(pointerTypeOf(undefined, null), '');
});

test('puntero fino: protegido sin matchMedia y válido en portátil táctil con ratón', () => {
  const win = (hits) => ({ matchMedia: (q) => ({ matches: hits.includes(q) }) });
  assert.equal(hasFinePointer(win(['(pointer: fine)'])), true);
  assert.equal(hasFinePointer(win(['(any-pointer: fine)'])), true); // táctil primario + ratón conectado
  assert.equal(hasFinePointer(win([])), false); // móvil
  assert.equal(hasFinePointer({}), false);
  assert.equal(hasFinePointer(undefined), false);
  assert.equal(hasFinePointer({ matchMedia: () => { throw new Error('x'); } }), false);
});

test('toque nuevo con un drag viejo sin captura: se descarta el viejo', () => {
  assert.equal(touchDownAction({ drag: null, pointerId: 1, dragHasCapture: false }), 'start');
  // otro dedo con el primero aún capturado: segundo dedo real, se deja (lo usará el pellizco)
  assert.equal(touchDownAction({ drag: { id: 1 }, pointerId: 2, dragHasCapture: true }), 'ignore');
  // el dedo del drag ya no tiene captura: el drag está colgado
  assert.equal(touchDownAction({ drag: { id: 1 }, pointerId: 2, dragHasCapture: false }), 'replace');
  // mismo id que vuelve a bajar: el contacto anterior ya terminó
  assert.equal(touchDownAction({ drag: { id: 1 }, pointerId: 1, dragHasCapture: true }), 'replace');
});

// Simulación de la secuencia del fallo: dedo abajo → aviso de Chrome (sin pointerup, se pierde la
// captura) → toque nuevo. Con la regla vieja se ignora para siempre; con la nueva arranca.
function simulate(decide) {
  const captured = new Set();
  let drag = null;
  const down = (id) => {
    const action = decide({ drag, pointerId: id, dragHasCapture: drag ? captured.has(drag.id) : false });
    if (action === 'ignore') return false;
    if (drag) captured.delete(drag.id);
    captured.add(id);
    drag = { id };
    return true;
  };
  const up = (id) => {
    captured.delete(id);
    if (drag?.id === id) drag = null;
  };
  assert.equal(down(7), true);
  captured.delete(7); // el aviso quita el foco: no llega pointerup ni pointercancel
  const first = down(8);
  up(8);
  return [first, down(9)];
}

test('reproduce el bloqueo con la lógica vieja y pasa con la nueva', () => {
  const legacy = ({ drag }) => (drag ? 'ignore' : 'start');
  assert.deepEqual(simulate(legacy), [false, false], 'la regla vieja deja los toques muertos');
  assert.deepEqual(simulate(touchDownAction), [true, true]);
});

test('GolfGame: usa las reglas y resetea la entrada en todos los avisos del navegador', () => {
  const src = readFileSync(new URL('../src/game/GolfGame.js', import.meta.url), 'utf8');
  assert.match(src, /from '\.\/pointerRules\.js'/);
  assert.match(src, /shouldRequestPointerLock\(/);
  assert.match(src, /touchDownAction\(/);
  assert.doesNotMatch(src, /\} else \{\s*if \(this\.drag\) return;/, 'ya no hay return ciego en táctil');
  for (const ev of ['visibilitychange', 'pagehide', 'lostpointercapture', 'blur']) {
    assert.match(src, new RegExp(`addEventListener\\('${ev}'`), `escucha ${ev}`);
    assert.match(src, new RegExp(`removeEventListener\\('${ev}'`), `quita ${ev}`);
  }
  const reset = src.slice(src.indexOf('  #resetInput('), src.indexOf('  #resetInput(') + 1200);
  for (const s of ['this.drag = null', 'this.orbiting = false', 'releasePointerCapture', 'this.#cancelAim()']) {
    assert.ok(reset.includes(s), `#resetInput hace ${s}`);
  }
  const paused = src.slice(src.indexOf('  setPaused(on) {'), src.indexOf('  requestPointerLock('));
  assert.match(paused, /this\.#resetInput\(/);
});
