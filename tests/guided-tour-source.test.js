import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// main.js y las vistas del tutorial tocan el DOM y cargan CSS: se comprueba el código fuente de los enganches.
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const main = read('../src/main.js');
const tour = read('../src/ui/guidedTour.js');
const entry = read('../src/ui/tutorial.js');
const panel = read('../src/ui/guidedPlay.js');
const css = read('../src/ui/tutorial.css');

/** Función anidada (dos espacios de sangría) dentro de createGuidedTour. */
function inner(src, name) {
  const start = src.indexOf(`  function ${name}(`);
  assert.ok(start >= 0, `no se encuentra ${name}`);
  return src.slice(start, src.indexOf('\n  }\n', start));
}

function body(src, name) {
  const start = src.search(new RegExp(`^(export )?(async )?function ${name}\\(`, 'm'));
  assert.ok(start >= 0, `no se encuentra ${name}`);
  const rest = src.slice(start + 1);
  return rest.slice(0, rest.search(/^\}/m));
}

test('Modo Libre: elegir un hoyo pide los enganches del tutorial y los pasa a la partida', () => {
  const fp = body(main, 'playFreePlay');
  assert.match(fp, /const tutorial = tutorialView\?\.playHooks\(courseIndex\) \?\? null;/);
  assert.match(fp, /timeLimit: null,\s*tutorial,/, 'sin cuenta atrás mientras dura (Modo Libre)');
  assert.match(fp, /onRestartHole: \(\) => playFreePlay\(courseIndex\)/, 'reiniciar vuelve a pedir los enganches');
  const ps = body(main, 'playScreen');
  assert.match(ps, /tutorial = null, tiebreak = false \}\)/);
  assert.match(ps, /const gameHandlers = tutorial \? tutorial\.wrap\(handlers\) : handlers;/);
  assert.match(ps, /new GolfGame\(stageEl, gameHandlers\)/);
  assert.match(ps, /game\.setHandlers\(gameHandlers\)/);
  assert.doesNotMatch(ps, /new GolfGame\(stageEl, handlers\)/);
  assert.match(ps, /tutorial\?\.started\(\{ view, course, getGame: \(\) => holeGame, restart: restartHole \}\)/);
  assert.match(ps, /onTimeUp: \(\) => \{\s*if \(freePlay\) return;/, 'en Modo Libre nada descalifica');
});

test('atrás, atajos y Lobby: el tutorial bloquea la navegación en el hub y en Mapas', () => {
  assert.match(body(main, 'backGuard'), /^\(\) \{\n\s*if \(tutorialView\?\.blocksNav\(\)\) return true;|if \(tutorialView\?\.blocksNav\(\)\) return true;/);
  assert.match(tour, /document\.addEventListener\('keydown', onKey, true\)/, 'teclas en captura, antes que los atajos de window');
  assert.match(tour, /e\.stopPropagation\(\); \/\/ los atajos globales/);
  assert.match(tour, /btn\.inert = true;/, 'el Lobby de Mapas no se puede pulsar');
});

test('retomar: al llegar al hub (ruta) y al arrancar; solo con progreso guardado y el hub libre', () => {
  assert.match(main, /router\.subscribe\(\(\) => \{[\s\S]*?tutorialView\?\.onRoute\(id\);[\s\S]*?welcome\?\.start\(\);\s*resumeTutorialSoon\(\);/);
  assert.match(main, /welcome\?\.start\(\);\s*resumeTutorialSoon\(\);/);
  const r = body(main, 'resumeTutorialSoon');
  assert.match(r, /hasTutorialProgress\(\)/);
  assert.match(r, /canShowNow\(tutorialState\(\)\)/);
  assert.match(r, /m\.resumeTutorial\(tutorialOpts\(false\)\)/);
  assert.match(body(main, 'hasTutorialProgress'), /progressKey\(tutorialUid\(\)\)/);
  assert.match(entry, /const state = restore\(raw\);/);
});

test('partida en vivo: el tutorial se suspende (conserva el progreso) como antes se cerraba', () => {
  for (const fn of ['launchLive', 'beginLive', 'playLiveHole', 'liveAfterRound']) assert.match(body(main, fn), /tutorialView\?\.closeTutorial\(\)/, fn);
  assert.match(entry, /export const closeTutorial = \(\) => tour\?\.close\('suspend'\);/);
  assert.match(inner(tour, 'close').replace(/\n/g, ' '), /if \(result === 'suspend'\) save\(\);\s*else \{\s*state = skipTour\(state\);/);
});

test('#app inert en la Parte 1 y en el camino a Mapas; libre en Mapas y en partida; se restaura al cerrar', () => {
  assert.match(tour, /if \(state\.phase === 'ui'\) \{\s*setInert\(true\);/);
  assert.match(tour, /const there = env\.routeId\(\) === 'maps';\s*setInert\(!there\);/);
  assert.match(inner(tour, 'close'), /setInert\(false\);/);
  assert.match(tour, /if \(app\) app\.inert = on \? true : appWasInert;/);
});

test('final: el resultado del hoyo espera a «Seguir practicando»; «Ir al inicio» vuelve al hub', () => {
  assert.match(tour, /play\.held = original;/);
  assert.match(tour, /onKeep: \(\) => \{ tap\(\); finishClose\(\); held\?\.\(\); \}/);
  assert.match(tour, /onHome: \(\) => \{ tap\(\); finishClose\(\); env\.goHome\(\); \}/);
});

test('accesibilidad: aria-live del paso, movimiento reducido sin animaciones, botones de 44 px', () => {
  assert.match(panel, /aria-live="polite"/);
  assert.match(tour, /aria-live="polite"/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /\.tut-calm, \.tut-calm \*, \.tut-calm \*::before, \.tut-calm \*::after \{ animation: none !important; transition: none !important; \}/);
  assert.match(css, /\.gt-btn \{[^}]*min-height: 44px;[^}]*min-width: 44px;/);
  assert.match(css, /\.tut-link \{[^}]*min-height: 44px;/);
  // animaciones de 1 s como mucho salvo los bucles decorativos lentos (latido, gesto, brillo)
  for (const m of css.matchAll(/animation: ([a-z-]+) ([\d.]+)s/g)) {
    const loopOk = /ping|gg-|shine|pulse|fall/.test(m[1]);
    assert.ok(loopOk || Number(m[2]) <= 1, `${m[1]} dura ${m[2]} s`);
  }
});
