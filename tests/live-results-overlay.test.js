import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// main.js no se puede importar en tests (toca el DOM): se comprueba el orden en el código fuente.
const src = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');

/** Cuerpo de una función de nivel superior: desde su cabecera hasta la siguiente al margen izquierdo. */
function body(name) {
  const start = src.search(new RegExp(`^(async )?function ${name}\\(`, 'm'));
  assert.ok(start >= 0, `no se encuentra ${name}`);
  const rest = src.slice(start + 1);
  const end = rest.search(/^\}/m);
  return rest.slice(0, end);
}

test('stopLive quita el .overlay abierto: es el que borraría el aviso de empate si se llamara después', () => {
  assert.match(body('stopLive'), /querySelector\('\.overlay'\)\?\.remove\(\)/);
});

test('resultado en vivo: stopLive va ANTES de pintar el resultado final (si no, desaparece y el hoyo queda girando)', () => {
  const live = body('showLiveResults');
  const stop = live.indexOf('stopLive()');
  const paint = live.indexOf('showResultScreen(');
  assert.ok(paint >= 0 && stop >= 0, 'showLiveResults debe llamar a ambos');
  assert.ok(stop < paint, 'stopLive() debe llamarse antes que showResultScreen()');
  // dentro de la rama cerrada (status distinto de open): stopLive() y luego el resultado, sin otro stopLive() después
  const closed = live.slice(live.indexOf("match.status !== 'open'"), live.indexOf('// partida abierta'));
  assert.ok(closed.indexOf('stopLive()') >= 0 && closed.indexOf('stopLive()') < closed.indexOf('showResultScreen('), 'en la rama cerrada, stopLive() primero');
  assert.ok(!closed.slice(closed.indexOf('showResultScreen(')).includes('stopLive()'), 'stopLive() tras el resultado lo borraría');
});

test('la espera en vivo no llama a stopLive: la partida sigue abierta y el resultado se actualiza en el sitio', () => {
  const live = body('showLiveResults');
  const open = live.slice(live.indexOf('// partida abierta'));
  assert.doesNotMatch(open, /stopLive\(\)/);
  assert.match(open, /showWaiting\(/);
});

test('la ResultScreen no es un .overlay: stopLive y los .overlay remove no la borran', () => {
  const js = readFileSync(new URL('../src/ui/resultScreen.js', import.meta.url), 'utf8');
  assert.doesNotMatch(js.slice(0, js.indexOf('export function tiebreakNotice')), /class="[^"]*\boverlay\b/);
});
