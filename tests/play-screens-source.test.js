import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { t } from '../src/screens/texts/index.js';
import '../src/screens/texts/results.js';
import '../src/screens/texts/pause.js';

// main.js no se puede importar en tests (toca el DOM): se comprueba el código fuente.
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const main = read('../src/main.js');

function body(name) {
  const start = main.search(new RegExp(`^(export )?(async )?function ${name}\\(`, 'm'));
  assert.ok(start >= 0, `no se encuentra ${name}`);
  const rest = main.slice(start + 1);
  const end = rest.search(/^\}/m);
  return rest.slice(0, end);
}

test('main.js ya no tiene las pantallas de resultado antiguas ni el confirm() nativo', () => {
  for (const gone of ['showEndOverlay', 'showTiebreakResult', 'showRoundWait', 'showHoleResult', 'showFreePlayHoleResult', 'holeHeader', 'statsGrid', 'standingsTable', 'prestigeNote', 'paintLive', 'leaveToLobby', 'screen results', 'confirm(', 'in-game-settings']) {
    assert.ok(!main.includes(gone), `main.js todavía contiene ${gone}`);
  }
  assert.doesNotMatch(main, /lobbyButton/);
});

test('hay un único punto que pinta el resultado y lo usan práctica, en vivo y Modo Libre', () => {
  assert.equal(main.split('function showResultScreen(').length - 1, 1);
  assert.equal(main.split('mountResultScreen(').length - 1, 1, 'solo showResultScreen monta la pantalla');
  for (const fn of ['showResults', 'showLiveResults', 'playHole', 'freePlayResult', 'showWaiting']) {
    assert.ok(body(fn).includes('showResultScreen('), `${fn} debe pintar con showResultScreen`);
  }
  // el aviso de empate sale del mismo componente en práctica y en vivo
  assert.ok(body('afterLastHole').includes('tiebreakNotice('));
  assert.ok(body('liveTiebreak').includes('tiebreakNotice('));
  // ningún otro sitio arma el HTML de un resultado
  assert.doesNotMatch(main, /class="(?:card )?(?:end-card|tiebreak-card|freeplay-result|standings)/);
});

test('el último hoyo va directo al final (sin «Ver resultado») y el desempate llega al final con distancias', () => {
  assert.match(body('playHole'), /last \? afterLastHole\(match\)/);
  assert.ok(!main.includes('Ver resultado'));
  assert.match(body('playTiebreak'), /showResults\(match, distances\)/);
  assert.match(body('simulateTiebreak'), /showResults\(match, distances\)/);
});

test('la pausa y el resultado se sueltan con el juego: releasePlay y keepPlay cierran el resultado', () => {
  assert.match(body('releasePlay'), /closeResultScreen\(\)/);
  assert.match(body('keepPlay'), /closeResultScreen\(\)/);
});

test('«atrás» con un resultado abierto es su salida; en vivo pregunta con la tarjeta de pausa, no con confirm()', () => {
  const back = body('backGuard');
  assert.ok(back.indexOf('resultView?.isOpen') < back.indexOf('gameGuard'));
  assert.match(back, /openQuitConfirm\(/);
});

test('invariantes de la tarea 2 y de F3 siguen en main.js', () => {
  assert.match(main, /openTutorial: \(\) => openTutorialNow\(\)/);
  for (const fn of ['launchLive', 'beginLive', 'liveAfterRound']) {
    assert.match(body(fn), /tutorialView\?\.closeTutorial\(\)/, `${fn} cierra el tutorial`);
  }
  assert.match(body('liveTiebreak'), /skin: p\.skin/, 'el rival del desempate en vivo conserva su skin (tarea 5)');
});

test('todos los textos que usan las reglas y los componentes existen (t() lanza en Node si falta uno)', () => {
  for (const [file, ns] of [['../src/ui/resultRules.js', 'results'], ['../src/ui/resultScreen.js', 'results'], ['../src/ui/pauseRules.js', 'pause'], ['../src/ui/pauseMenu.js', 'pause']]) {
    const keys = new Set([...read(file).matchAll(new RegExp(`'(${ns}\\.\\w+)'`, 'g'))].map((m) => m[1]));
    assert.ok(keys.size > 0, `${file} no usa textos`);
    for (const key of keys) assert.doesNotThrow(() => t(key, {}), `falta el texto ${key}`);
  }
});
