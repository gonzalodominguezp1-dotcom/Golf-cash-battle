import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  STEP_IDS, deviceFromPointer, otherDevice, startTour, nextStep, prevStep, toggleDevice, tourView,
  shouldOffer, claimOutcome, canShowNow, finishTarget,
} from '../src/screens/tutorialRules.js';

test('pasos: orden fijo, un solo paso de controles', () => {
  assert.deepEqual(STEP_IDS, ['intro', 'controls', 'timer', 'tables', 'skins', 'friends', 'finish']);
});

test('dispositivo: puntero grueso = móvil, si no ordenador', () => {
  assert.equal(deviceFromPointer(true), 'mobile');
  assert.equal(deviceFromPointer(false), 'desktop');
  assert.equal(deviceFromPointer(undefined), 'desktop');
  assert.equal(otherDevice('mobile'), 'desktop');
  assert.equal(otherDevice('desktop'), 'mobile');
});

test('tour: empieza en el primer paso con el dispositivo que se usa', () => {
  const s = startTour('mobile');
  const v = tourView(s);
  assert.equal(v.id, 'intro');
  assert.equal(v.device, 'mobile');
  assert.equal(v.first, true);
  assert.equal(v.last, false);
  assert.deepEqual([v.current, v.total], [1, STEP_IDS.length]);
  assert.equal(v.pct, Math.round(100 / STEP_IDS.length));
});

test('tour: dispositivo desconocido cae a ordenador', () => {
  assert.equal(tourView(startTour('tablet')).device, 'desktop');
});

test('tour: siguiente y atrás no se salen de los límites', () => {
  let s = startTour('desktop');
  s = prevStep(s);
  assert.equal(tourView(s).current, 1);
  for (let i = 0; i < 20; i++) s = nextStep(s);
  const v = tourView(s);
  assert.equal(v.id, 'finish');
  assert.equal(v.last, true);
  assert.equal(v.pct, 100);
  s = prevStep(s);
  assert.equal(tourView(s).id, 'friends');
});

test('tour: las funciones no mutan el estado', () => {
  const s = startTour('desktop');
  const n = nextStep(s);
  assert.equal(tourView(s).current, 1);
  assert.equal(tourView(n).current, 2);
});

test('controles: ver el otro dispositivo y volver; se recuerda al avanzar', () => {
  let s = nextStep(startTour('mobile'));
  assert.equal(tourView(s).id, 'controls');
  assert.equal(tourView(s).device, 'mobile');
  assert.equal(tourView(s).native, true);
  s = toggleDevice(s);
  assert.equal(tourView(s).device, 'desktop');
  assert.equal(tourView(s).native, false);
  s = prevStep(nextStep(s));
  assert.equal(tourView(s).device, 'desktop');
  s = toggleDevice(s);
  assert.equal(tourView(s).device, 'mobile');
  assert.equal(tourView(s).native, true);
});

test('cuándo se ofrece: solo recién verificado y sin marca local', () => {
  assert.equal(shouldOffer({ justVerified: true, seenLocally: false }), true);
  assert.equal(shouldOffer({ justVerified: true, seenLocally: true }), false);
  assert.equal(shouldOffer({ justVerified: false, seenLocally: false }), false); // cuenta antigua o recarga
  assert.equal(shouldOffer({}), false);
});

test('respuesta del servidor: true sale, false no; error sale (cuenta recién verificada)', () => {
  assert.equal(claimOutcome({ ok: true, value: true }), 'show');
  assert.equal(claimOutcome({ ok: true, value: false }), 'skip'); // ya lo vio en otro dispositivo
  assert.equal(claimOutcome({ ok: true, value: null }), 'skip');
  assert.equal(claimOutcome({ ok: false }), 'show'); // RPC sin desplegar o red: se marca en local
});

test('momento: solo en el hub, sin partida, sin splash y sin otra ventana encima', () => {
  const ok = { routeId: 'hub', inMatch: false, splashVisible: false, blocked: false };
  assert.equal(canShowNow(ok), true);
  assert.equal(canShowNow({ ...ok, routeId: 'tables' }), false);
  assert.equal(canShowNow({ ...ok, inMatch: true }), false);
  assert.equal(canShowNow({ ...ok, splashVisible: true }), false);
  assert.equal(canShowNow({ ...ok, blocked: true }), false);
  assert.equal(canShowNow({}), false);
});

test('cierre: a Modo Libre si está abierto, si no a Mesas', () => {
  assert.equal(finishTarget({ freeplayLocked: false }), 'freeplay');
  assert.equal(finishTarget({ freeplayLocked: true }), 'lobby');
  assert.equal(finishTarget(), 'freeplay');
});
