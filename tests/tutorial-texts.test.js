import { test } from 'node:test';
import assert from 'node:assert/strict';
import { t } from '../src/screens/texts/index.js';
import '../src/screens/texts/tutorial.js';
import { STEP_IDS } from '../src/screens/tutorialRules.js';

test('textos: cada paso tiene título y los de controles existen para los dos dispositivos', () => {
  for (const id of STEP_IDS) {
    if (id === 'controls') continue;
    assert.ok(t(`tutorial.${id}Title`));
  }
  for (const k of ['controlsTitleMobile', 'controlsTitleDesktop', 'mobileShot', 'mobileCamera', 'mobilePinch',
    'desktopShot', 'desktopCamera', 'desktopKeys', 'showMobile', 'showDesktop', 'tablesNote', 'finishFreeplay', 'replay']) {
    assert.ok(t(`tutorial.${k}`), k);
  }
});

test('textos: pellizco para el zoom en móvil y la rueda solo hace zoom en ordenador (tarea 7)', () => {
  assert.match(t('tutorial.mobilePinch'), /Pellizca con dos dedos/);
  assert.match(t('tutorial.desktopCamera'), /Rueda: acercar o alejar/);
  assert.doesNotMatch(t('tutorial.desktopCamera'), /fuerza|Ajustes/);
});

test('textos: créditos sin valor real, cuenta atrás con segundos y progreso con variables', () => {
  assert.match(t('tutorial.tablesNote'), /sin valor real|no tienen valor real/);
  assert.match(t('tutorial.timerText', { s: 30 }), /30 s/);
  assert.equal(t('tutorial.progress', { current: 2, total: 7 }), 'Paso 2 de 7');
  assert.match(t('tutorial.welcomeName', { name: 'Ana' }), /Ana/);
});

test('textos: reparto por puestos con comisión, y el empate se decide con un tiro de desempate', () => {
  const txt = t('tutorial.tablesText', { pct: 10, bonus: 30 });
  assert.match(txt, /30 %/);
  assert.match(txt, /3\.º recupera/);
  assert.match(txt, /10 %/);
  assert.match(txt, /comisión/);
  assert.match(txt, /entradas de los jugadores forman el bote/);
  assert.match(txt, /empate, se juega un tiro de desempate/);
  assert.doesNotMatch(txt, /se reparte/); // settle solo reparte si el desempate sigue empatado
  assert.doesNotMatch(txt, /todas juntas/);
  assert.doesNotMatch(txt, /se lo lleva el ganador/);
  assert.doesNotMatch(t('tutorial.welcomeTitle'), /Bienvenido/);
});

test('textos: sin claves que no usa la vista', () => {
  assert.throws(() => t('tutorial.close'), /Texto inexistente/);
  assert.throws(() => t('tutorial.dialogLabel'), /Texto inexistente/);
});

test('textos: sin el final alternativo de Mesas (Mapas nunca se bloquea)', () => {
  assert.throws(() => t('tutorial.finishTables'), /Texto inexistente/);
  assert.throws(() => t('tutorial.finishTextTables'), /Texto inexistente/);
});
