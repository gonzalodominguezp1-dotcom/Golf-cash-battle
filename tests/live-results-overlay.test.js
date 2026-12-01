import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// El orden (registrar, stopLive y pintar) y la espera sin stopLive se prueban con comportamiento en live-close.test.js.
// main.js no se puede importar en tests (toca el DOM): aquí solo se comprueba lo que hace peligroso ese orden.
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('stopLive quita el .overlay abierto: es el que borraría un aviso si se llamara después de pintar', () => {
  const main = read('../src/main.js');
  const stop = main.slice(main.indexOf('function stopLive('), main.indexOf('const liveNow'));
  assert.match(stop, /querySelector\('\.overlay'\)\?\.remove\(\)/);
});

test('el cierre en vivo usa el stopLive de main.js y pinta con el único punto que pinta resultados', () => {
  const main = read('../src/main.js');
  const deps = main.slice(main.indexOf('createLiveClose({'), main.indexOf('// ---------- espera y resultado en vivo'));
  assert.match(deps, /stopLive: \(\) => stopLive\(\),/);
  assert.match(deps, /showFinal: \(live, gained\) => showResultScreen\(/);
  assert.match(deps, /showWaiting,/);
});

test('la ResultScreen no es un .overlay: stopLive y los .overlay remove no la borran', () => {
  const js = read('../src/ui/resultScreen.js');
  assert.doesNotMatch(js.slice(0, js.indexOf('export function tiebreakNotice')), /class="[^"]*\boverlay\b/);
});
