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
    'desktopShot', 'desktopCamera', 'desktopKeys', 'showMobile', 'showDesktop', 'tablesNote', 'finishFreeplay', 'finishTables', 'replay']) {
    assert.ok(t(`tutorial.${k}`), k);
  }
});

test('textos: créditos sin valor real, cuenta atrás con segundos y progreso con variables', () => {
  assert.match(t('tutorial.tablesNote'), /sin valor real|no tienen valor real/);
  assert.match(t('tutorial.timerText', { s: 30 }), /30 s/);
  assert.equal(t('tutorial.progress', { current: 2, total: 7 }), 'Paso 2 de 7');
  assert.match(t('tutorial.welcomeName', { name: 'Ana' }), /Ana/);
});
