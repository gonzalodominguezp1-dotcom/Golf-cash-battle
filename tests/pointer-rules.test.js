import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  beginTouch,
  hasFinePointer,
  releaseTouches,
  resetInput,
  shouldRequestPointerLock,
  touchDownAction,
  touchUp,
} from '../src/game/pointerRules.js';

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

// ---- Estado táctil con un canvas falso ----
// El canvas falso es pesimista: una captura solo se va con releasePointerCapture (como si el
// navegador no la soltara sola tras un pointerup perdido). Así un drag que se queda colgado bloquea.
function fakeCanvas() {
  const captured = new Set();
  return {
    captured,
    hasPointerCapture: (id) => captured.has(id),
    setPointerCapture: (id) => { captured.add(id); },
    releasePointerCapture: (id) => { captured.delete(id); },
  };
}

// Lo mismo que hace GolfGame con un dedo, con las mismas funciones.
function touchGame() {
  const el = fakeCanvas();
  const touches = new Set();
  const g = { drag: null, orbiting: false, orbitYaw: 0, mouseTurns: 0, charging: false, power: 0, paused: false, overview: false, shots: 0, aimCancels: 0 };
  const cancelAim = () => { g.drag = null; g.charging = false; g.power = 0; g.aimCancels++; };
  const reset = () => resetInput(g, touches, el, cancelAim);
  return {
    g, el, touches, reset,
    down(id, shoot = true) {
      if (!beginTouch(g, touches, el, id, reset)) return false;
      g.drag = { id, shoot: g.overview ? false : shoot };
      return true;
    },
    move(id, power) { if (g.drag?.id === id && g.drag.shoot) g.power = power; },
    up(id) {
      const d = touchUp(g, touches, id, g.paused || g.overview);
      if (d) { g.shots++; g.power = 0; }
    },
  };
}

test('#resetInput: suelta capturas, quita drag, dedos y órbita, y cancela la carga', () => {
  const t = touchGame();
  t.down(1);
  t.move(1, 0.6);
  t.touches.add(5); // un dedo ignorado
  t.g.orbiting = true;
  t.g.orbitYaw = 0.3;
  t.g.mouseTurns = 2;
  t.g.charging = true;
  t.reset();
  assert.equal(t.g.drag, null);
  assert.equal(t.touches.size, 0);
  assert.equal(t.el.captured.size, 0);
  assert.equal(t.g.orbiting, false);
  assert.equal(t.g.orbitYaw, 0);
  assert.equal(t.g.mouseTurns, 0);
  assert.equal(t.g.aimCancels, 1, 'cancela la carga');
  assert.equal(t.g.power, 0);
  assert.equal(t.g.charging, false);
});

test('salir del pointer lock solo limpia lo táctil: la carga y la órbita del ratón siguen', () => {
  const t = touchGame();
  t.down(1);
  t.g.charging = true; // carga con clic izquierdo en curso
  t.g.power = 0.4;
  t.g.orbiting = true;
  t.g.orbitYaw = 0.2;
  releaseTouches(t.g, t.touches, t.el);
  assert.equal(t.g.drag, null);
  assert.equal(t.touches.size, 0);
  assert.equal(t.el.captured.size, 0);
  assert.equal(t.g.charging, true);
  assert.equal(t.g.power, 0.4);
  assert.equal(t.g.orbiting, true);
  assert.equal(t.g.orbitYaw, 0.2);
  assert.equal(t.g.aimCancels, 0);
});

test('dedo colgado tras un aviso: el toque nuevo resetea antes de entrar y no duplica el dedo', () => {
  const t = touchGame();
  t.down(7);
  t.el.captured.delete(7); // el aviso se come el pointerup y la captura
  assert.equal(t.down(8), true);
  assert.equal(t.g.aimCancels, 1, 'reseteo completo del drag colgado');
  assert.deepEqual([...t.touches], [8]);
  t.up(8);
  assert.equal(t.g.shots, 1, 'el toque nuevo tira');
  assert.equal(t.touches.size, 0);
});

test('un dedo ignorado sin pointerup no se queda en los dedos', () => {
  const t = touchGame();
  t.down(1);
  assert.equal(t.down(2), false, 'segundo dedo con el primero vivo');
  assert.deepEqual([...t.touches].sort(), [1, 2]);
  t.up(1); // el 2 se va sin pointerup
  assert.equal(t.down(3), true);
  assert.deepEqual([...t.touches], [3]);
});

test('vista completa: arrastrar, soltar, salir y volver a tocar funciona', () => {
  const t = touchGame();
  t.g.overview = true;
  assert.equal(t.down(1), true);
  t.up(1);
  assert.equal(t.g.drag, null, 'el pointerup en la vista no deja el drag colgado');
  assert.equal(t.g.shots, 0, 'en la vista no se tira');
  t.g.overview = false;
  // el canvas pesimista sigue con la captura del 1: con el drag colgado, el 2 se ignoraría
  assert.ok(t.el.captured.has(1));
  assert.equal(t.down(2), true, 'el toque nuevo funciona');
  t.move(2, 0.5);
  t.up(2);
  assert.equal(t.g.shots, 1);
});

test('pausa: el pointerup del dedo no tira pero lo suelta', () => {
  const t = touchGame();
  t.down(1);
  t.g.paused = true;
  t.up(1);
  assert.equal(t.g.drag, null);
  assert.equal(t.g.shots, 0);
  t.g.paused = false;
  assert.equal(t.down(2), true);
});

// ---- Cableado en GolfGame (no se instancia en Node: necesita WebGL) ----
const src = readFileSync(new URL('../src/game/GolfGame.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
/** Cuerpo exacto de un método o handler: desde `head` hasta su cierre con la misma sangría. */
function body(head, close) {
  const i = src.indexOf(head);
  assert.ok(i >= 0, `no está ${head}`);
  const j = src.indexOf(close, i);
  assert.ok(j > i, `sin cierre ${head}`);
  return src.slice(i, j + close.length);
}
const method = (name) => body(`\n  ${name} {`, '\n  }\n');
const handler = (name) => body(`\n    this.${name} = (e) => {`, '\n    };\n');

test('GolfGame: #resetInput y #resetTouch usan las reglas', () => {
  const reset = method('#resetInput()');
  assert.match(reset, /resetInput\(this, this\.#touches, this\.renderer\?\.domElement, \(\) => this\.#cancelAim\(\)\)/);
  assert.match(method('#resetTouch()'), /releaseTouches\(this, this\.#touches, this\.renderer\?\.domElement\)/);
  assert.match(method('#beginTouch(e)'), /beginTouch\(this, this\.#touches, this\.renderer\.domElement, e\.pointerId, \(\) => this\.#resetInput\(\)\)/);
  assert.match(src, /#touches = new Set\(\);/);
});

test('GolfGame: salir del pointer lock solo limpia lo táctil; pausa y avisos, todo', () => {
  const lock = body('\n    this.#onPointerLockChange = () => {', '\n    };\n');
  assert.match(lock, /if \(wasLocked && !isLocked\) this\.#resetTouch\(\);/);
  assert.doesNotMatch(lock, /#resetInput/);
  assert.match(method('setPaused(on)'), /if \(this\.paused\) this\.#resetInput\(\);/);
  assert.match(src, /this\.#onBlur = \(\) => this\.#resetInput\(\);/);
  assert.match(src, /this\.#onPageHide = \(\) => this\.#resetInput\(\);/);
  assert.match(src, /this\.#onVisibility = \(\) => \{ if \(document\.hidden\) this\.#resetInput\(\); \};/);
  for (const ev of ['visibilitychange', 'pagehide', 'lostpointercapture', 'blur']) {
    assert.match(src, new RegExp(`addEventListener\\('${ev}'`), `escucha ${ev}`);
    assert.match(src, new RegExp(`removeEventListener\\('${ev}'`), `quita ${ev}`);
  }
});

test('GolfGame: toques y pointerup pasan por las reglas', () => {
  const down = handler('#onPointerDown');
  assert.doesNotMatch(down, /if \(this\.drag\)\s*return/, 'sin return ciego en táctil');
  assert.match(down, /if \(!this\.#beginTouch\(e\)\) return;/);
  assert.match(down, /e\.pointerType !== 'mouse' && this\.#beginTouch\(e\)/, 'vista completa');
  const up = handler('#onPointerUp');
  const blocked = up.slice(up.indexOf('if (this.paused || this.overview) {'), up.indexOf('if (isMouse) {'));
  assert.match(blocked, /if \(!isMouse\) touchUp\(this, this\.#touches, e\.pointerId, true\);/, 'en pausa o vista el dedo se suelta');
  assert.match(blocked, /return;/);
  assert.match(up.slice(up.indexOf('} else {')), /const d = touchUp\(this, this\.#touches, e\.pointerId, false\);\s*if \(!d\) return;/);
});

test('GolfGame: pointer lock pide el tipo del evento o el del último pointerdown', () => {
  const lock = method('requestPointerLock(pointerType)');
  assert.match(lock, /pointerType: pointerType \|\| this\.#lastPointerType \|\| ''/);
  assert.match(lock, /shouldRequestPointerLock\(/);
});
