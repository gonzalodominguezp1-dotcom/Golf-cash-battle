import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  beginTouch,
  blockPageGestures,
  hasFinePointer,
  releaseTouches,
  resetInput,
  shouldRequestPointerLock,
  pinchMove,
  STALE_TOUCH_MS,
  touchDownAction,
  touchGone,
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
  // otro dedo con el primero aún capturado: segundo dedo real, empieza el pellizco (tarea 7)
  assert.equal(touchDownAction({ drag: { id: 1 }, pointerId: 2, dragHasCapture: true }), 'pinch');
  // el dedo del drag ya no tiene captura: el drag está colgado
  assert.equal(touchDownAction({ drag: { id: 1 }, pointerId: 2, dragHasCapture: false }), 'replace');
  // mismo id que vuelve a bajar: el contacto anterior ya terminó
  assert.equal(touchDownAction({ drag: { id: 1 }, pointerId: 1, dragHasCapture: true }), 'replace');
});

test('toque nuevo con un pellizco: tercer dedo se ignora, pellizco colgado se descarta', () => {
  const pinch = { a: 1, b: 2 };
  assert.equal(touchDownAction({ pinch, pointerId: 3, pinchHasCapture: true }), 'ignore');
  assert.equal(touchDownAction({ pinch, pointerId: 3, pinchHasCapture: false }), 'replace');
  assert.equal(touchDownAction({ pinch, pointerId: 2, pinchHasCapture: true }), 'replace');
});

// Simulación de la secuencia del fallo: dedo abajo → aviso de Chrome (sin pointerup, se pierde la
// captura) → toque nuevo. Con la regla vieja se ignora para siempre; con la nueva arranca.
function simulate(decide) {
  const captured = new Set();
  let drag = null;
  const down = (id) => {
    const action = decide({ drag, pointerId: id, dragHasCapture: drag ? captured.has(drag.id) : false });
    if (action !== 'start' && action !== 'replace') return false; // segundo dedo: no arranca drag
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

// Lo mismo que hace GolfGame con uno o dos dedos, con las mismas funciones.
function touchGame(el = fakeCanvas()) {
  const touches = new Map();
  const g = { drag: null, pinch: null, zoom: 1, orbiting: false, orbitYaw: 0, mouseTurns: 0, charging: false, power: 0, paused: false, overview: false, shots: 0, aimCancels: 0 };
  const cancelAim = () => { g.drag = null; g.charging = false; g.power = 0; g.aimCancels++; };
  const reset = () => resetInput(g, touches, el, cancelAim);
  return {
    g, el, touches, reset,
    down(id, shoot = true, x = 0, y = 0, now) {
      const opts = { reset, cancelAim, zoom: g.zoom };
      if (now !== undefined) opts.now = now;
      const r = beginTouch(g, touches, el, id, { x, y }, opts);
      if (r === 'start') g.drag = { id, shoot: g.overview ? false : shoot };
      return r;
    },
    move(id, power, x = 0, y = 0, now) {
      const z = pinchMove(g, touches, id, { x, y }, g.overview, now);
      if (z != null) g.zoom = z;
      if (g.drag?.id === id && g.drag.shoot) g.power = power;
    },
    up(id) {
      const d = touchUp(g, touches, id, g.paused || g.overview);
      if (d) { g.shots++; g.power = 0; }
    },
  };
}

test('#resetInput: suelta capturas, quita drag, pellizco, dedos y órbita, y cancela la carga', () => {
  const t = touchGame();
  t.down(1);
  t.move(1, 0.6);
  t.touches.set(5, { x: 0, y: 0 }); // un dedo sin drag
  t.g.pinch = { a: 1, b: 5, startDist: 10, startZoom: 1 };
  t.g.orbiting = true;
  t.g.orbitYaw = 0.3;
  t.g.mouseTurns = 2;
  t.g.charging = true;
  t.reset();
  assert.equal(t.g.drag, null);
  assert.equal(t.g.pinch, null, 'también limpia el pellizco');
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
  assert.equal(t.down(8), 'start');
  assert.equal(t.g.aimCancels, 1, 'reseteo completo del drag colgado');
  assert.deepEqual([...t.touches.keys()], [8]);
  t.up(8);
  assert.equal(t.g.shots, 1, 'el toque nuevo tira');
  assert.equal(t.touches.size, 0);
});

test('un dedo que se fue sin pointerup no se queda en los dedos', () => {
  const t = touchGame();
  t.down(1);
  assert.equal(t.down(2), 'pinch', 'segundo dedo con el primero vivo');
  assert.deepEqual([...t.touches.keys()].sort(), [1, 2]);
  t.up(1);
  t.el.captured.delete(2); // el 2 se va sin pointerup: el navegador le quita la captura
  assert.equal(t.down(3), 'start');
  assert.deepEqual([...t.touches.keys()], [3]);
});

test('sin drag, un dedo vivo sigue contando: los restos sin captura se olvidan antes de vaciar', () => {
  const t = touchGame();
  t.down(1, false, 0, 0);
  t.down(2, false, 100, 0); // pellizco
  t.up(1); // fin del pellizco: el 2 sigue apoyado
  assert.equal(t.g.pinch, null);
  assert.equal(t.g.drag, null);
  t.touches.set(9, { x: 0, y: 0 }); // resto sin pointerup ni captura
  assert.equal(t.down(4, false, 0, 0), 'pinch', 'el 2 vivo y el 4 vuelven a pellizcar');
  assert.ok(!t.touches.has(9), 'el resto se olvida');
  assert.deepEqual([...t.touches.keys()].sort(), [2, 4]);
});

test('segundo dedo mientras se carga el tiro: cancela la carga sin tirar y pasa a pellizco', () => {
  const t = touchGame();
  t.down(1, true, 100, 100);
  t.move(1, 0.7, 100, 200);
  assert.equal(t.g.power, 0.7);
  assert.equal(t.down(2, false, 300, 200), 'pinch');
  assert.equal(t.g.aimCancels, 1);
  assert.equal(t.g.power, 0);
  assert.equal(t.g.drag, null);
  assert.equal(t.g.pinch.startDist, 200);
  t.up(1);
  t.up(2);
  assert.equal(t.g.shots, 0, 'soltar los dedos del pellizco no tira');
});

test('pellizco: el zoom sigue la distancia entre dedos y soltar uno no da salto', () => {
  const t = touchGame();
  t.down(1, false, 0, 0);
  t.down(2, false, 100, 0);
  t.move(2, 0, 125, 0); // separa: acerca
  assert.equal(t.g.zoom, 0.8);
  t.move(1, 0, 25, 0); // los dos se mueven: vuelve a 100 px
  assert.equal(t.g.zoom, 1);
  t.move(1, 0, -100, 0); // 225 px: tope de juego
  assert.equal(t.g.zoom, 0.65);
  t.up(1);
  const before = t.g.zoom;
  t.move(2, 0, 500, 0); // el dedo que queda no hace nada
  assert.equal(t.g.zoom, before);
  assert.equal(t.g.drag, null);
  t.up(2);
  assert.equal(t.g.shots, 0);
  assert.equal(t.touches.size, 0);
});

test('pellizco en la vista del mapa: límites de la vista', () => {
  const t = touchGame();
  t.g.overview = true;
  t.down(1, false, 0, 0);
  t.down(2, false, 100, 0);
  t.move(2, 0, 10, 0);
  assert.equal(t.g.zoom, 1.9);
});

test('tercer dedo durante el pellizco se ignora; un pellizco colgado no bloquea', () => {
  const t = touchGame();
  t.down(1, false, 0, 0);
  t.down(2, false, 100, 0);
  assert.equal(t.down(3), 'ignore');
  t.el.captured.delete(1); // aviso del navegador durante el pellizco
  assert.equal(t.down(5), 'start', 'el toque siguiente no se ignora');
  assert.equal(t.g.pinch, null);
  assert.deepEqual([...t.touches.keys()], [5]);
});

test('touchGone: perder un dedo del gesto avisa para limpiar', () => {
  const t = touchGame();
  t.down(1, false, 0, 0);
  t.down(2, false, 100, 0);
  assert.equal(touchGone(t.g, t.touches, 7), false);
  assert.equal(touchGone(t.g, t.touches, 2), true);
  assert.equal(t.g.pinch, null, 'el pellizco acaba');
  assert.ok(!t.touches.has(2));
  t.reset();
  t.down(8);
  assert.equal(touchGone(t.g, t.touches, 8), true, 'el del drag también');
});

test('vista completa: arrastrar, soltar, salir y volver a tocar funciona', () => {
  const t = touchGame();
  t.g.overview = true;
  assert.equal(t.down(1), 'start');
  t.up(1);
  assert.equal(t.g.drag, null, 'el pointerup en la vista no deja el drag colgado');
  assert.equal(t.g.shots, 0, 'en la vista no se tira');
  t.g.overview = false;
  // el canvas pesimista sigue con la captura del 1: con el drag colgado, el 2 se ignoraría
  assert.ok(t.el.captured.has(1));
  assert.equal(t.down(2), 'start', 'el toque nuevo funciona');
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
  assert.equal(t.down(2), 'start');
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
  const begin = method('#beginTouch(e)');
  assert.match(begin, /beginTouch\(this, this\.#touches, this\.renderer\.domElement, e\.pointerId, \{ x: e\.clientX, y: e\.clientY \}, \{/);
  assert.match(begin, /reset: \(\) => this\.#resetInput\(\)/);
  assert.match(begin, /cancelAim: \(\) => this\.#cancelAim\(\)/);
  assert.match(src, /#touches = new Map\(\);/, 'posición por dedo para el pellizco');
});

test('GolfGame: cancelar y perder la captura limpian el pellizco con touchGone', () => {
  assert.match(handler('#onPointerCancel'), /if \(touchGone\(this, this\.#touches, e\.pointerId\)\) this\.#cancelAim\(\);/);
  assert.match(handler('#onLostCapture'), /if \(touchGone\(this, this\.#touches, e\.pointerId\)\) this\.#resetInput\(\);/);
});

test('GolfGame: el pellizco mueve el zoom y un dedo fuera de la bola ya no hace zoom', () => {
  const move = handler('#onPointerMove');
  assert.match(move, /pinchMove\(this, this\.#touches, e\.pointerId, \{ x: e\.clientX, y: e\.clientY \}, this\.overview\)/);
  const cam = move.slice(move.indexOf('if (!d.shoot) {'), move.indexOf('const canShoot'));
  assert.ok(cam.length > 0);
  assert.doesNotMatch(cam, /zoomLevel|zoomTarget/, 'arrastre vertical de un dedo sin zoom');
});

test('GolfGame: el tiro táctil pasa por la zona muerta, la potencia mínima y el cancelar', () => {
  const move = handler('#onPointerMove');
  assert.match(move, /touchAimPhase\(/);
  // fuera de la fase de apuntar la fuerza es 0 (aimPower), nunca la cruda
  assert.match(move, /this\.power = aimPower\(\{ phase, raw \}\);/);
  assert.doesNotMatch(move, /this\.power = raw\b/);
  const up = handler('#onPointerUp');
  assert.match(up, /touchReleaseShoots\(\{ phase: d\.phase, power \}\)/);
  // soltar el dedo limpia con #cancelAim (también .aim-cancel), sin repetir su cuerpo
  assert.match(up, /const power = this\.power;\s*this\.#cancelAim\(\);/);
});

test('GolfGame: la rueda solo hace zoom (nada de fuerza)', () => {
  const wheel = handler('#onWheel');
  assert.match(wheel, /wheelZoom\(/);
  assert.doesNotMatch(wheel, /this\.power|wheelPower|setCharge/);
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
  assert.match(down, /if \(this\.#beginTouch\(e\) !== 'start'\) return;/);
  assert.match(down, /e\.pointerType !== 'mouse' && this\.#beginTouch\(e\) === 'start'/, 'vista completa');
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

// ---- Captura que falla (tarea 7): sin captura, todo dedo sin pointerup ni pointercancel cuenta como vivo ----
const throwingCanvas = () => ({
  hasPointerCapture: () => false,
  setPointerCapture: () => { throw new Error('InvalidStateError'); },
  releasePointerCapture: () => {},
});

test('captura que lanza: dos dedos siguen siendo pellizco y soltar libera el dedo', () => {
  const t = touchGame(throwingCanvas());
  assert.equal(t.down(1, false, 0, 0), 'start');
  assert.equal(t.down(2, false, 100, 0), 'pinch');
  t.move(2, 0, 125, 0);
  assert.equal(t.g.zoom, 0.8, 'el pellizco hace zoom');
  t.up(1);
  t.up(2);
  assert.equal(t.touches.size, 0);
  assert.equal(t.down(3, false, 0, 0), 'start', 'tras soltar, un dedo nuevo no es pellizco');
});

test('sin hasPointerCapture: dos dedos son pellizco; un dedo cancelado no lo bloquea', () => {
  const t = touchGame({ setPointerCapture: () => {}, releasePointerCapture: () => {} });
  assert.equal(t.down(1, false, 0, 0), 'start');
  assert.equal(t.down(2, false, 100, 0), 'pinch');
  assert.equal(t.down(3), 'ignore', 'tercer dedo con el pellizco vivo');
  touchGone(t.g, t.touches, 1); // pointercancel de los dos (gesto del sistema)
  touchGone(t.g, t.touches, 2);
  assert.equal(t.down(4, false, 0, 0), 'start', 'el pellizco perdido no deja muerto el toque');
  assert.equal(t.down(5, false, 50, 0), 'pinch', 'y otro dedo con el 4 vivo vuelve a pellizcar');
});

// ---- Dedo fantasma sin captura (tarea 7, ronda 2): se fue sin pointerup ni pointercancel ----
test('dedo fantasma sin captura: pasado STALE_TOUCH_MS, el dedo nuevo empieza un drag y tira', () => {
  const t = touchGame(throwingCanvas());
  assert.equal(t.down(1, true, 0, 0, 0), 'start');
  t.move(1, 0.5, 0, 40, 100); // el aviso de Chrome se come su pointerup y su pointercancel
  t.g.power = 0;
  assert.equal(t.down(3, true, 0, 0, 100 + STALE_TOUCH_MS + 1), 'start', 'el fantasma no pellizca con el dedo nuevo');
  assert.deepEqual([...t.touches.keys()], [3], 'el fantasma se olvida');
  assert.equal(t.g.drag?.id, 3);
  t.move(3, 0.6, 0, 60, 100 + STALE_TOUCH_MS + 50);
  t.up(3);
  assert.equal(t.g.shots, 1, 'el dedo nuevo tira');
});

test('dedo fantasma: con el pellizco acabado, el dedo C empieza un drag normal', () => {
  const t = touchGame(throwingCanvas());
  t.down(1, true, 0, 0, 0); // A: se queda fantasma
  assert.equal(t.down(2, false, 100, 0, 10), 'pinch', 'B con A aún reciente');
  t.up(2); // acaba el pellizco
  assert.equal(t.down(4, true, 0, 0, 2000), 'start', 'C no pellizca con el fantasma');
  assert.deepEqual([...t.touches.keys()], [4]);
  t.move(4, 0.4, 0, 50, 2010);
  t.up(4);
  assert.equal(t.g.shots, 1);
});

test('pellizco real sin captura: dos dedos que se mueven siguen vivos y hacen zoom', () => {
  const t = touchGame(throwingCanvas());
  t.down(1, false, 0, 0, 0);
  assert.equal(t.down(2, false, 100, 0, 300), 'pinch');
  t.move(2, 0, 125, 0, 700);
  assert.equal(t.g.zoom, 0.8);
  t.move(1, 0, 25, 0, 1100);
  assert.equal(t.g.zoom, 1);
  assert.equal(t.down(3, false, 0, 0, 1200), 'ignore', 'los dos se han movido hace poco: tercer dedo ignorado');
  assert.ok(t.g.pinch, 'el pellizco sigue');
});

test('dedo sin captura reciente sigue vivo: segundo dedo antes de STALE_TOUCH_MS es pellizco', () => {
  const t = touchGame(throwingCanvas());
  t.down(1, false, 0, 0, 0);
  assert.equal(t.down(2, false, 100, 0, STALE_TOUCH_MS), 'pinch', 'justo en el límite sigue vivo');
});

test('dedo con captura real: no caduca por tiempo', () => {
  const t = touchGame();
  t.down(1, false, 0, 0, 0);
  assert.equal(t.down(2, false, 100, 0, 10_000), 'pinch');
});

// ---- Gestos de iOS (gesturestart/gesturechange) sobre el canvas, no sobre document ----
function fakeTarget() {
  const on = new Map();
  return {
    on,
    addEventListener: (type, fn, opts) => { on.set(type, { fn, opts }); },
    removeEventListener: (type, fn) => { if (on.get(type)?.fn === fn) on.delete(type); },
  };
}

test('blockPageGestures: evita el zoom de página en iOS y unbind quita los dos gestos', () => {
  const el = fakeTarget();
  const unbind = blockPageGestures(el);
  assert.deepEqual([...el.on.keys()].sort(), ['gesturechange', 'gesturestart']);
  for (const { fn, opts } of el.on.values()) {
    assert.equal(opts?.passive, false, 'no pasivo: si no, preventDefault no vale');
    let prevented = false;
    fn({ preventDefault: () => { prevented = true; } });
    assert.ok(prevented);
  }
  unbind();
  assert.equal(el.on.has('gesturestart'), false, 'quita gesturestart');
  assert.equal(el.on.has('gesturechange'), false, 'quita gesturechange');
  assert.doesNotThrow(() => blockPageGestures(null)(), 'sin canvas no lanza');
});

test('GolfGame: los gestos de iOS van al canvas y se quitan en detach() y al soltar la entrada', () => {
  assert.doesNotMatch(src, /document\.(add|remove)EventListener\('gesture/, 'nada de gestos en document');
  assert.match(method('#bindInput()'), /this\.#unblockGestures = blockPageGestures\(el\);/);
  for (const m of ['detach()', '#unbindInput()']) {
    assert.match(method(m), /this\.#unblockGestures\?\.\(\);\s*this\.#unblockGestures = null;/, `${m} los quita`);
  }
  assert.match(method('attach(container)'), /if \(this\.#inputBound && !this\.#unblockGestures\) this\.#unblockGestures = blockPageGestures\(this\.renderer\.domElement\);/, 'attach los vuelve a poner');
});
