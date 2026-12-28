import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GOVERNOR, PerfGovernor } from '../src/game/render/perfGovernor.js';

// Reloj falso: `run(ms, dt)` pinta fotogramas de `dt` milisegundos durante `ms`.
function setup() {
  const log = [];
  const fx = { setLevel: (l) => log.push(l) };
  const g = new PerfGovernor({ getSkinFx: () => fx });
  let t = 0;
  const run = (ms, dt) => {
    for (let a = 0; a < ms; a += dt) g.tick((t += dt));
    return log.at(-1);
  };
  run(100, 16.67);
  return { g, run, top: log.at(-1) };
}

test('gobernador: los tirones de la carga no bajan los efectos', () => {
  const { run, top } = setup();
  assert.equal(run(GOVERNOR.WARMUP_MS - 200, 40), top);
});

test('gobernador: un rato lento baja los efectos y a 60 Hz se recuperan', () => {
  const { run, top } = setup();
  run(GOVERNOR.WARMUP_MS, 16.67);
  assert.notEqual(run(2800, 33), top);
  assert.equal(run(GOVERNOR.UP_MS + 3000, 16.67), top);
});

test('gobernador: si vuelve a caer, cada vez espera más para subir', () => {
  const { run, top } = setup();
  run(GOVERNOR.WARMUP_MS, 16.67);
  run(2800, 33);
  run(GOVERNOR.UP_MS + 3000, 16.67);
  run(2800, 33);
  assert.notEqual(run(GOVERNOR.UP_MS + 3000, 16.67), top);
  assert.equal(run(GOVERNOR.UP_MS, 16.67), top);
});
