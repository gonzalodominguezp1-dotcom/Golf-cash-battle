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
  assert.equal(main.split('layers.showResult(').length - 1, 1, 'solo showResultScreen pinta');
  for (const gone of ['mountResultScreen', 'openPauseMenu', 'openQuitConfirm']) assert.ok(!main.includes(gone), `${gone} solo se usa en playLayers.js`);
  assert.match(main, /showFinal: \(live, gained\) => showResultScreen\(liveFinalModel\(live, gained\)\)/);
  for (const fn of ['showResults', 'playHole', 'freePlayResult', 'showWaiting']) {
    assert.ok(body(fn).includes('showResultScreen('), `${fn} debe pintar con showResultScreen`);
  }
  // el aviso de empate sale del mismo componente en práctica y en vivo
  assert.ok(body('afterLastHole').includes('tiebreakNotice('));
  assert.ok(body('liveTiebreak').includes('tiebreakNotice('));
  // ningún otro sitio arma el HTML de un resultado
  assert.doesNotMatch(main, /class="(?:card )?(?:end-card|tiebreak-card|freeplay-result|standings)/);
});

test('el último hoyo va directo al final (sin «Ver resultado») y el desempate llega al final con distancias', () => {
  assert.match(body('playHole'), /onLast: \(\) => afterLastHole\(match\)/);
  assert.ok(!main.includes('Ver resultado'));
  assert.match(body('playTiebreak'), /showResults\(match, distances\)/);
  assert.match(body('simulateTiebreak'), /showResults\(match, distances\)/);
});

test('la pausa y el resultado se sueltan con el juego: releasePlay y keepPlay cierran el resultado', () => {
  assert.match(body('releasePlay'), /layers\.closeAll\(\)/);
  assert.match(body('keepPlay'), /layers\.closeAll\(\)/);
});

test('dinero y XP pasan por los cierres de una sola vez (matchClose.js)', () => {
  assert.doesNotMatch(main, /\.service\.finish\(/, 'solo settleLocalMatch cierra y paga');
  assert.equal(main.split('progress.recordMatch(').length - 1, 1, 'un solo sitio suma, como función de registro');
  assert.doesNotMatch(main, /[^.\w]recordMatch\(/, 'main.js no la llama: se la pasa a matchClose.js');
  assert.match(body('showResults'), /finishLocalMatch\(\{[\s\S]*isCurrent: stillHere\(\),\s*record: recordMatch,[\s\S]*fail: \(retry\) => retryMsg\([^\n]*, retry, \{[^\n]*onCancel: \(\) => goHome\(\)/);
  assert.match(main, /recordOnce\(\{[^}]*record: recordMatch,/);
  assert.match(body('playHole'), /recordLocalHole\(\{[\s\S]*isCurrent: stillHere\(\)[\s\S]*recordMatch,/);
});

test('el final del desempate local y el del hoyo por tiempo usan playScope; el desempate se cierra antes de su espera', () => {
  const tie = body('playTiebreak');
  assert.ok(tie.indexOf('settleLocalMatch(match, distances, recordMatch)') >= 0 && tie.indexOf('settleLocalMatch(') < tie.indexOf('playScope.timeout('), 'se cierra antes de la espera de 1400 ms');
  assert.doesNotMatch(tie, /setTimeout\(/);
  assert.doesNotMatch(body('playScreen'), /setTimeout\(\(\) => finish/);
});

test('el final de cada hoyo está ligado a su juego y a su pantalla', () => {
  const play = body('playScreen');
  assert.match(play, /const here = stillHere\(\);/);
  assert.match(play, /createHoleEnd\(\{\s*layers,\s*getGame: \(\) => holeGame,\s*isCurrent: \(g\) => here\(\) && game === g,/);
  assert.match(play, /holeGame = game = prepared \?\? kept \?\? new GolfGame\(/);
});

test('los avisos no conviven con la pausa: se enseñan con showNotice, y Enter y Esc son suyos', () => {
  assert.doesNotMatch(main, /app\.append\(overlay\)/);
  assert.match(main, /window\.addEventListener\('keydown', \(e\) => \{\s*if \(overlayKey\(e\)\) return;/);
  const open = body('playScreen').split('function openSettingsMenu() {')[1];
  assert.match(open, /^\s*if \(layers\.pauseOpen\) return layers\.resumePause\(\);\s*if \(!layers\.canPause\) return;\s*game\.setPaused/);
});

test('«Reintentar» lleva su clase en el aviso: Esc no lo pulsa (ver overlayKey)', () => {
  assert.match(body('retryMsg'), /class="primary retry">.{0,40}Reintentar</);
  assert.equal(main.split('Reintentar</button>').length - 1, 1, 'ningún otro aviso con «Reintentar»');
});

test('la navegación pasa por la guarda de la partida, también al repintar la misma pantalla', () => {
  const routing = body('startRouting');
  assert.match(routing, /guardPlayNavigation\(\{ router, \.\.\.playSession, ask: askLiveQuit \}\)/);
  assert.match(routing, /refresh: \(\) => playNav\.refresh\(\(\) => screenHost\.refresh\(\)\)/);
});

test('la pausa, «atrás» y la espera en vivo salen de los mismos datos', () => {
  assert.equal(main.split('place: () => livePlace(live)').length - 1, 2, 'hoyo y desempate en vivo');
  assert.match(body('playHole'), /place: \(\) => holePlace\(\{ index, holes: match\.holes, sent: !!match\.myHoles\[index\] \}\)/);
  assert.match(main, /const liveQuitText = [^\n]*livePlace\(/);
  assert.match(body('waitingModel'), /\.\.\.waitingExit\(live, liveQuitText\)/);
  assert.match(body('practiceHoleModel'), /exitWarning: quitWarning\(/);
  assert.doesNotMatch(body('freePlayResult'), /exitWarning/);
});

test('la revancha no cierra el resultado antes de empezar: si falla, los botones siguen ahí', () => {
  assert.match(body('localFinalModel'), /onAgain: \(\) => \{ gameplayStop\(\); return midgameAd\(\)\.then\(\(\) => startMatch\(match\.tier\)\); \}/); // portal: anuncio entre partidas antes
  assert.match(body('liveFinalModel'), /onAgain: \(\) => replayAgain\(tier, match\.id\)/);
});

test('«Ver desempate» quita el aviso antes de enseñar el final (si no, lo taparía)', () => {
  const after = body('afterLastHole');
  assert.ok(after.indexOf('overlay.remove()') >= 0 && after.indexOf('overlay.remove()') < after.indexOf('simulateTiebreak('));
});

test('«atrás» con un resultado abierto es su salida; en vivo pregunta con la tarjeta de pausa, no con confirm()', () => {
  const back = body('backGuard');
  assert.ok(back.indexOf('layers.confirmOpen') < back.indexOf('layers.resultOpen'));
  assert.ok(back.indexOf('layers.resultOpen') < back.indexOf('gameGuard'));
  assert.match(back, /askLiveQuit\(/);
});

test('la sesión de partida y el cierre en vivo salen de sus módulos, y main.js no repite sus decisiones', () => {
  assert.match(main, /const playSession = createPlaySession\(\{\s*getStage: \(\) => playStage,\s*getGame: \(\) => game,\s*getLive: \(\) => currentLive,\s*leaveFinale: \(\) => leaveFinale\(\),\s*stopLive: \(\) => stopLive\(\),\s*releasePlay: \(\) => releasePlay\(\),\s*\}\)/);
  assert.match(body('backGuard'), /playSession\.roundOpen\(\)[\s\S]*playSession\.leave\(\)/);
  assert.match(body('enterLive'), /if \(live\.stopped\) return;\s*liveClose\.beat\(live\);/);
  assert.match(body('liveAfterRound'), /live\.onStatus = \(\) => liveClose\.decide\(live\);\s*liveClose\.decide\(live\);/);
  assert.match(body('liveTiebreak'), /liveClose\.tiebreakSent\(live, /);
  for (const fn of ['enterLive', 'submitOnline', 'finishLiveHole']) assert.match(body(fn), /liveClose\.showResults\(/);
  assert.equal(main.split('tournaments.finish(').length - 1, 1, 'solo liveClose cierra la ronda');
  assert.equal(main.split(/live\.finished = true/).length - 1, 1, 'fuera de liveClose solo lo marca stopLive, al abandonar');
  assert.match(body('stopLive'), /if \(!live\.finished\) \{\s*live\.finished = true;/);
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
  // «Otra mesa» y «siguiente objetivo» se quitaron (pantallas-resultado-v2): el código ya no pide sus textos
  const code = read('../src/ui/resultRules.js') + read('../src/ui/resultScreen.js');
  for (const gone of ['results.tables', 'results.nextTitle']) assert.ok(!code.includes(`'${gone}'`), `${gone} sigue en uso`);
});
