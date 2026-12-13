import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as rules from '../src/screens/tutorialRules.js';

const { deviceFromPointer, otherDevice, shouldOffer, claimOutcome, canShowNow, tutorialKey, firstPaint } = rules;

test('el tutorial por pasos viejo ya no existe: lo sustituye el guiado (guidedTourRules.js)', () => {
  for (const k of ['STEP_IDS', 'startTour', 'nextStep', 'prevStep', 'toggleDevice', 'tourView']) assert.equal(rules[k], undefined, k);
});

test('dispositivo: puntero grueso = móvil, si no ordenador', () => {
  assert.equal(deviceFromPointer(true), 'mobile');
  assert.equal(deviceFromPointer(false), 'desktop');
  assert.equal(deviceFromPointer(undefined), 'desktop');
  assert.equal(otherDevice('mobile'), 'desktop');
  assert.equal(otherDevice('desktop'), 'mobile');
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
  assert.equal(canShowNow({ ...ok, searching: true }), false); // en la sala buscando rivales
  assert.equal(canShowNow({}), false);
});

test('teclas: Esc salta y Tab gira dentro del diálogo, con el foco dentro o fuera', () => {
  const base = { phase: 'tour', count: 3 };
  assert.deepEqual(tutorialKey({ ...base, key: 'Escape', focus: 1 }), { action: 'skip' });
  assert.deepEqual(tutorialKey({ ...base, key: 'Escape', focus: -1 }), { action: 'skip' });
  assert.deepEqual(tutorialKey({ ...base, key: 'Tab', focus: 0 }), { action: 'focus', index: 1 });
  assert.deepEqual(tutorialKey({ ...base, key: 'Tab', focus: 2 }), { action: 'focus', index: 0 });
  assert.deepEqual(tutorialKey({ ...base, key: 'Tab', shiftKey: true, focus: 0 }), { action: 'focus', index: 2 });
  // clic en el fondo o en el texto: el foco está en body; Tab vuelve al primero, Shift+Tab al último
  assert.deepEqual(tutorialKey({ ...base, key: 'Tab', focus: -1 }), { action: 'focus', index: 0 });
  assert.deepEqual(tutorialKey({ ...base, key: 'Tab', shiftKey: true, focus: -1 }), { action: 'focus', index: 2 });
  assert.deepEqual(tutorialKey({ ...base, key: 'Tab', count: 0, focus: -1 }), { action: 'none' });
});

test('teclas: un atajo global con el foco fuera devuelve el foco a la tarjeta; dentro no hace nada', () => {
  assert.deepEqual(tutorialKey({ phase: 'welcome', key: '1', focus: -1, count: 2 }), { action: 'refocus' });
  assert.deepEqual(tutorialKey({ phase: 'tour', key: 'Enter', focus: -1, count: 3 }), { action: 'refocus' });
  assert.deepEqual(tutorialKey({ phase: 'tour', key: '1', focus: 0, count: 3 }), { action: 'none' });
});

test('teclas: flechas solo en el tour y sin salirse de los límites', () => {
  assert.deepEqual(tutorialKey({ phase: 'tour', key: 'ArrowRight', focus: 0, count: 3 }), { action: 'next' });
  assert.deepEqual(tutorialKey({ phase: 'tour', key: 'ArrowLeft', focus: 0, count: 3 }), { action: 'prev' });
  assert.deepEqual(tutorialKey({ phase: 'tour', key: 'ArrowRight', focus: 0, count: 3, last: true }), { action: 'none' });
  assert.deepEqual(tutorialKey({ phase: 'tour', key: 'ArrowLeft', focus: 0, count: 3, first: true }), { action: 'none' });
  assert.deepEqual(tutorialKey({ phase: 'welcome', key: 'ArrowRight', focus: 0, count: 2 }), { action: 'none' });
});

test('primera pintura: si lanza, cierra el diálogo (libera #app) y vuelve a lanzar', () => {
  const closed = [];
  const boom = new Error('pintura');
  assert.throws(() => firstPaint(() => { throw boom; }, (r) => closed.push(r)), (e) => e === boom);
  assert.deepEqual(closed, ['skip']);
  const ok = [];
  firstPaint(() => ok.push('pintado'), (r) => closed.push(r));
  assert.deepEqual(ok, ['pintado']);
  assert.deepEqual(closed, ['skip']); // sin fallo no cierra
});
