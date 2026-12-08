import { test } from 'node:test';
import assert from 'node:assert/strict';
import { t } from '../src/screens/texts/index.js';
import '../src/screens/texts/tutorial.js';
import { UI_STEPS, GAME_STEPS, HUD_KEYS, holeElements } from '../src/screens/guidedTourRules.js';

test('textos: cada paso de la interfaz tiene título y explicación', () => {
  for (const { id } of UI_STEPS) {
    assert.ok(t(`tutorial.ui.${id}.t`), id);
    assert.ok(t(`tutorial.ui.${id}.d`), id);
  }
});

test('textos: cada paso de juego tiene título; los de gesto existen para móvil y ordenador y son distintos', () => {
  for (const id of GAME_STEPS) assert.ok(t(`tutorial.game.${id}.t`), id);
  for (const id of ['look', 'zoom', 'overview', 'aim', 'power', 'shoot']) {
    const m = t(`tutorial.game.${id}.mobile`);
    const d = t(`tutorial.game.${id}.desktop`);
    assert.ok(m && d, id);
    assert.notEqual(m, d, id);
  }
  assert.match(t('tutorial.game.look.desktop'), /clic derecho/);
  assert.match(t('tutorial.game.look.mobile'), /lejos de la bola/);
  assert.match(t('tutorial.game.zoom.mobile'), /Pellizca con dos dedos/);
  assert.match(t('tutorial.game.zoom.desktop'), /rueda/);
  assert.match(t('tutorial.game.overview.desktop'), /Espacio/);
});

test('textos: cada botón del HUD, cada elemento y cada aviso tienen texto', () => {
  for (const k of HUD_KEYS) assert.ok(t(`tutorial.hud.${k}`), k);
  const kinds = ['ramp', 'boost', 'windmill', 'loop', 'portal', 'water', 'lava', 'sand'];
  for (const k of [...kinds, 'none']) assert.ok(t(`tutorial.el.${k}`), k);
  // todos los tipos que detectan las reglas tienen texto
  const all = holeElements({
    ramps: [{ x: 0, z: 0 }], boosts: [{ x: 0, z: 0 }], windmills: [{ x: 0, z: 0 }], loops: [{ x: 0, z: 0 }],
    portals: [{ a: [0, 0] }], sand: [{ x: 0, z: 0 }], lava: [{ poly: [[0, 0], [1, 0], [1, 1]] }, { poly: [[0, 0], [1, 0], [1, 1]], water: true }],
  });
  for (const e of all) assert.ok(t(`tutorial.el.${e.kind}`), e.kind);
  for (const k of ['water', 'lava', 'out', 'fall']) assert.match(t(`tutorial.notice.${k}`), /sigue/i, k);
  assert.match(t('tutorial.el.none'), /agua/);
  assert.match(t('tutorial.el.none'), /sale del campo/);
});

test('textos: saltar pide confirmación y dice que se repite desde Ajustes', () => {
  assert.equal(t('tutorial.skip'), 'Saltar tutorial');
  assert.match(t('tutorial.skipText'), /Ajustes/);
  assert.ok(t('tutorial.skipYes') && t('tutorial.skipNo'));
});

test('textos: créditos sin valor real, Mapas obligatorio y final con dos salidas', () => {
  assert.match(t('tutorial.ui.wallet.d'), /no tienen valor real/i);
  assert.match(t('tutorial.mapsText'), /Elige el mapa que quieras para tu primer hoyo/);
  assert.equal(t('tutorial.finishTitle'), '¡Ya sabes jugar!');
  assert.equal(t('tutorial.keepPracticing'), 'Seguir practicando');
  assert.equal(t('tutorial.goHome'), 'Ir al inicio');
  assert.equal(t('tutorial.progress', { current: 2, total: 7 }), 'Paso 2 de 7');
  assert.equal(t('tutorial.progressShort', { current: 3, total: 12 }), '3/12');
  assert.match(t('tutorial.welcomeName', { name: 'Ana' }), /Ana/);
  assert.match(t('tutorial.lockedNote', { reason: 'requiere cuenta' }), /bloqueado: requiere cuenta/);
  assert.doesNotMatch(t('tutorial.welcomeTitle'), /Bienvenido/);
});

test('textos: Mesas habla de bote y premios por puesto sin importes concretos (la economía cambia aparte)', () => {
  const txt = t('tutorial.ui.tables.d');
  assert.match(txt, /bote/);
  assert.match(txt, /Práctica/);
  assert.match(txt, /Esmeralda/);
  assert.doesNotMatch(txt, /\d/); // ni porcentajes ni cantidades
  assert.doesNotMatch(t('tutorial.ui.play.d'), /\d+ ?(€|%|monedas|créditos)/);
});

test('textos: «Ver tutorial» de Ajustes sigue; sin las claves del tutorial por pasos viejo', () => {
  assert.equal(t('tutorial.replay'), 'Ver tutorial');
  assert.ok(t('tutorial.replayHint'));
  for (const k of ['close', 'dialogLabel', 'finishTables', 'finishTextTables', 'controlsTitleMobile', 'timerText', 'tablesText', 'finishFreeplay']) {
    assert.throws(() => t(`tutorial.${k}`), /Texto inexistente/, k);
  }
});
