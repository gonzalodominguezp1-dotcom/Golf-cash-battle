import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OVERVIEW_ZOOM,
  PLAY_ZOOM,
  TOUCH_CANCEL_PX,
  TOUCH_DEADZONE_PX,
  TOUCH_MIN_POWER,
  WHEEL_PINCH_MAX_PX,
  WHEEL_PINCH_ZOOM_PER_PX,
  WHEEL_ZOOM_PER_PX,
  approachZoom,
  aimPower,
  dragPower,
  clampZoom,
  pinchZoom,
  touchAimPhase,
  touchReleaseShoots,
  wheelZoom,
} from '../src/game/gestureRules.js';

// Tarea 7: pellizco en móvil, rueda = zoom en Desktop y menos tiros sin querer.

const near = (got, want, eps = 1e-9) => assert.ok(Math.abs(got - want) < eps, `${got} ≠ ${want}`);

test('límites de zoom: 0.65–1.55 en juego y 0.55–1.9 en la vista del mapa', () => {
  assert.deepEqual(PLAY_ZOOM, { min: 0.65, max: 1.55 });
  assert.deepEqual(OVERVIEW_ZOOM, { min: 0.55, max: 1.9 });
  assert.equal(clampZoom(5, false), 1.55);
  assert.equal(clampZoom(0.1, false), 0.65);
  assert.equal(clampZoom(5, true), 1.9);
  assert.equal(clampZoom(0.1, true), 0.55);
  assert.equal(clampZoom(1.2, false), 1.2);
  assert.equal(clampZoom(NaN, false), 1, 'basura vuelve a 1');
});

test('pellizco: separar los dedos acerca y juntarlos aleja, en proporción a la distancia', () => {
  // zoomLevel multiplica la distancia de la cámara: menor = más cerca
  near(pinchZoom({ startZoom: 1, startDist: 100, dist: 125, overview: false }), 0.8);
  near(pinchZoom({ startZoom: 1, startDist: 100, dist: 80, overview: false }), 1.25);
  assert.equal(pinchZoom({ startZoom: 1.2, startDist: 100, dist: 100, overview: false }), 1.2, 'sin mover, sin salto');
});

test('pellizco: respeta los límites del juego y de la vista del mapa', () => {
  assert.equal(pinchZoom({ startZoom: 1, startDist: 100, dist: 400, overview: false }), 0.65);
  assert.equal(pinchZoom({ startZoom: 1, startDist: 100, dist: 20, overview: false }), 1.55);
  assert.equal(pinchZoom({ startZoom: 1, startDist: 100, dist: 400, overview: true }), 0.55);
  assert.equal(pinchZoom({ startZoom: 1, startDist: 100, dist: 20, overview: true }), 1.9);
});

test('pellizco: dedos encima uno del otro no rompen el zoom', () => {
  assert.equal(pinchZoom({ startZoom: 1.1, startDist: 0, dist: 50, overview: false }), 1.1);
  assert.equal(pinchZoom({ startZoom: 1.1, startDist: 50, dist: 0, overview: false }), 1.1);
});

test('rueda: zoom proporcional a deltaY, abajo aleja y arriba acerca', () => {
  const out = wheelZoom(1, { deltaY: 100, deltaMode: 0 }, false);
  const outSmall = wheelZoom(1, { deltaY: 10, deltaMode: 0 }, false);
  const inn = wheelZoom(1, { deltaY: -100, deltaMode: 0 }, false);
  assert.ok(out > 1 && inn < 1);
  assert.ok(Math.abs(out - 1.083) < 0.01, `una muesca ~ +8 %: ${out}`);
  assert.ok(outSmall > 1 && outSmall - 1 < (out - 1) / 5, 'un trackpad mueve poco');
  assert.equal(wheelZoom(1, { deltaY: 0, deltaMode: 0 }, false), 1);
});

test('rueda: líneas y páginas se pasan a píxeles y un pico grande se recorta', () => {
  assert.equal(wheelZoom(1, { deltaY: 3, deltaMode: 1 }, false), wheelZoom(1, { deltaY: 48, deltaMode: 0 }, false));
  assert.equal(wheelZoom(1, { deltaY: 1, deltaMode: 2 }, false), wheelZoom(1, { deltaY: 5000, deltaMode: 0 }, false));
  assert.ok(wheelZoom(1, { deltaY: 5000, deltaMode: 0 }, false) < 1.15, 'un pico no salta al tope');
});

test('rueda: dentro de los límites de cada vista', () => {
  assert.equal(wheelZoom(1.55, { deltaY: 100, deltaMode: 0 }, false), 1.55);
  assert.equal(wheelZoom(0.55, { deltaY: -100, deltaMode: 0 }, true), 0.55);
  assert.ok(wheelZoom(1.55, { deltaY: 100, deltaMode: 0 }, true) > 1.55, 'en la vista del mapa llega más lejos');
});

test('suavizado: el zoom se acerca al objetivo poco a poco y acaba en él', () => {
  let z = 1;
  const first = approachZoom(z, 1.5, 1 / 60);
  assert.ok(first > 1 && first < 1.5, `un fotograma no llega de golpe: ${first}`);
  for (let i = 0; i < 120; i++) z = approachZoom(z, 1.5, 1 / 60);
  assert.equal(z, 1.5, 'llega exacto');
  assert.equal(approachZoom(1.2, 1.2, 1 / 60), 1.2);
  assert.equal(approachZoom(1, 1.5, 0), 1, 'sin tiempo no se mueve');
});

test('zona muerta: hasta separarse 14 px de la bola no hay tiro armado', () => {
  assert.equal(touchAimPhase({ dist: 0, maxDist: 0 }), 'idle');
  assert.equal(touchAimPhase({ dist: 14, maxDist: 14 }), 'idle');
  assert.equal(touchAimPhase({ dist: 15, maxDist: 15 }), 'aim');
  // un toque que tiembla y vuelve sin pasar la zona muerta sigue sin armar
  assert.equal(touchAimPhase({ dist: 3, maxDist: 12 }), 'idle');
});

test('volver a la bola: cancela solo con el dedo casi encima del inicio y tras haberse alejado', () => {
  // saliendo, entre la zona muerta y el radio de cancelar: se apunta
  assert.equal(touchAimPhase({ dist: 20, maxDist: 20 }), 'aim');
  // se alejó y vuelve a la zona muerta: suelta aquí para cancelar
  assert.equal(touchAimPhase({ dist: 14, maxDist: 90 }), 'cancel');
  assert.equal(touchAimPhase({ dist: 2, maxDist: 90 }), 'cancel');
  // se vuelve a alejar: otra vez apuntando
  assert.equal(touchAimPhase({ dist: 60, maxDist: 90 }), 'aim');
});

test('afinar hacia atrás hasta 20 px de la bola no cancela un putt corto', () => {
  assert.equal(touchAimPhase({ dist: 20, maxDist: 90 }), 'aim');
  assert.equal(touchAimPhase({ dist: 15, maxDist: 40 }), 'aim');
});

/** Recorre un trazo (puntos relativos al toque inicial) y devuelve la fase al final. */
function phaseAfter(points) {
  let maxDist = 0, phase = 'idle';
  for (const [x, y] of points) {
    const dist = Math.hypot(x, y);
    maxDist = Math.max(maxDist, dist);
    phase = touchAimPhase({ dist, maxDist });
  }
  return phase;
}

test('corrección lateral en un putt corto no cancela (traza h=390: baja 20, 25 a un lado, vuelve a 5)', () => {
  assert.equal(phaseAfter([[0, 10], [0, 20], [12, 20], [25, 20], [25, 10], [25, 5]]), 'aim');
  // en cambio, devolver el dedo casi encima del inicio sí cancela
  assert.equal(phaseAfter([[0, 20], [25, 20], [10, 5], [3, 3]]), 'cancel');
});

test('límites exactos: cancela a 14 px y no a 14.01; hace falta pasar de 28 px', () => {
  assert.equal(touchAimPhase({ dist: TOUCH_DEADZONE_PX, maxDist: 90 }), 'cancel');
  assert.equal(touchAimPhase({ dist: 14.01, maxDist: 90 }), 'aim');
  assert.equal(touchAimPhase({ dist: 5, maxDist: TOUCH_CANCEL_PX }), 'aim', 'sin pasar de 28 px no hay cancelar');
  assert.equal(touchAimPhase({ dist: 5, maxDist: 28.01 }), 'cancel');
});

test('soltar: solo tira apuntando y con la potencia mínima táctil', () => {
  assert.equal(touchReleaseShoots({ phase: 'aim', power: 0.5 }), true);
  assert.equal(touchReleaseShoots({ phase: 'aim', power: TOUCH_MIN_POWER }), true);
  assert.equal(touchReleaseShoots({ phase: 'aim', power: 0.06 }), true, 'un putt muy corto sí tira');
  assert.equal(touchReleaseShoots({ phase: 'aim', power: 0.059 }), false, 'más flojo que el mínimo no tira');
  assert.equal(touchReleaseShoots({ phase: 'idle', power: 0.5 }), false, 'toque corto en la bola');
  assert.equal(touchReleaseShoots({ phase: 'cancel', power: 0.9 }), false, 'cancelado volviendo a la bola');
  assert.equal(touchReleaseShoots({ phase: undefined, power: 0.9 }), false);
});

test('ctrl + rueda (pellizco de trackpad): factor propio, más rápido que la rueda', () => {
  near(wheelZoom(1, { deltaY: 10, deltaMode: 0, ctrlKey: true }, false), Math.exp(10 * WHEEL_PINCH_ZOOM_PER_PX));
  near(wheelZoom(1, { deltaY: -10, deltaMode: 0, ctrlKey: true }, false), Math.exp(-10 * WHEEL_PINCH_ZOOM_PER_PX));
  near(wheelZoom(1, { deltaY: 10, deltaMode: 0 }, false), Math.exp(10 * WHEEL_ZOOM_PER_PX)); // sin ctrl, la rueda de siempre
  assert.equal(wheelZoom(1.4, { deltaY: 500, deltaMode: 0, ctrlKey: true }, false), 1.55, 'dentro de los límites');
});

test('ctrl + rueda con un ratón normal: tope propio por evento, una muesca no multiplica el zoom por 2.7', () => {
  const cap = Math.exp(WHEEL_PINCH_MAX_PX * WHEEL_PINCH_ZOOM_PER_PX);
  near(wheelZoom(1, { deltaY: 100, deltaMode: 0, ctrlKey: true }, false), cap); // una muesca de ratón
  near(wheelZoom(1, { deltaY: -100, deltaMode: 0, ctrlKey: true }, false), 1 / cap);
  near(wheelZoom(1, { deltaY: 3, deltaMode: 1, ctrlKey: true }, false), cap); // en líneas también
  assert.ok(cap < 1.4, 'como mucho un 35 % por evento');
  // el trackpad (deltas pequeños) no cambia
  near(wheelZoom(1, { deltaY: WHEEL_PINCH_MAX_PX - 1, deltaMode: 0, ctrlKey: true }, false), Math.exp((WHEEL_PINCH_MAX_PX - 1) * WHEEL_PINCH_ZOOM_PER_PX));
  near(wheelZoom(1, { deltaY: 100, deltaMode: 0 }, false), Math.exp(100 * WHEEL_ZOOM_PER_PX)); // sin ctrl, la rueda de siempre
});

test('fuerza por arrastre: proporcional al desplazamiento vertical sobre el 32 % del alto', () => {
  const h = 800; // 256 px = 100 %
  near(dragPower({ base: 0, dy: 128, factor: 1, h }), 0.5);
  near(dragPower({ base: 0.2, dy: 64, factor: 1, h }), 0.45); // parte de la fuerza que ya había
  near(dragPower({ base: 0, dy: 64, factor: 2, h }), 0.5); // sensibilidad de Ajustes
  assert.equal(dragPower({ base: 0, dy: -20, factor: 1, h }), 0, 'por encima del origen, 0');
  assert.equal(dragPower({ base: 0, dy: 900, factor: 1, h }), 1, 'tope 100 %');
  assert.equal(dragPower({ base: 0, dy: 10, factor: 1, h: 0 }), 0, 'sin alto no hay fuerza');
});

test('potencia según la fase: solo apuntando cuenta; en la zona muerta y al cancelar es 0', () => {
  assert.equal(aimPower({ phase: 'aim', raw: 0.42 }), 0.42);
  assert.equal(aimPower({ phase: 'idle', raw: 0.42 }), 0, 'zona muerta: sin arco ni barra');
  assert.equal(aimPower({ phase: 'cancel', raw: 0.9 }), 0, 'suelta para cancelar: sin arco ni barra');
  assert.equal(aimPower({ phase: undefined, raw: 0.5 }), 0);
});
