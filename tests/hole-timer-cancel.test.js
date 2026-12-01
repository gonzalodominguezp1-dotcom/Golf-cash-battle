// Aviso aplazado de fin de hoyo: no puede sobrevivir al hoyo que lo puso.
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHoleTimer } from '../src/game/holeTimer.js';

function clocked(fn) {
  mock.timers.enable({ apis: ['setTimeout'] });
  try { fn((ms) => mock.timers.tick(ms)); } finally { mock.timers.reset(); }
}

test('avisa una vez al cumplirse el plazo', () => clocked((tick) => {
  let n = 0;
  createHoleTimer().start(() => { n++; }, 2200);
  tick(2199);
  assert.equal(n, 0);
  tick(1);
  tick(5000);
  assert.equal(n, 1);
}));

test('cancelado (hoyo nuevo o juego liberado) no avisa, y vale para el hoyo siguiente', () => clocked((tick) => {
  const log = [];
  const timer = createHoleTimer();
  timer.start(() => log.push('viejo'), 2200);
  tick(1000);
  timer.cancel();
  timer.cancel();
  timer.start(() => log.push('nuevo'), 2200);
  tick(2199);
  assert.deepEqual(log, []);
  tick(1);
  assert.deepEqual(log, ['nuevo']);
}));

// GolfGame necesita WebGL y no se instancia en Node: aquí solo se comprueba que usa el temporizador
test('GolfGame: load, restart y dispose cancelan el aviso, y no queda otro setTimeout de juego', () => {
  const src = readFileSync(new URL('../src/game/GolfGame.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  for (const head of ['  load(course,', '  restart() {', '  dispose() {']) {
    const start = src.indexOf(`\n${head}`);
    const body = src.slice(start, src.indexOf('\n  }\n', start));
    assert.ok(start > 0 && body.includes('this.#sunkTimer.cancel()'), `${head.trim()} cancela`);
  }
  assert.ok(src.includes('this.#sunkTimer.start(() => this.onSunk?.(this.strokes), 2200)'));
  const timeouts = src.split('\n').filter((l) => l.includes('setTimeout('));
  assert.equal(timeouts.length, 1, 'solo el de whenIdle (tareas de carga)');
  assert.ok(timeouts[0].startsWith('const whenIdle ='));
});
