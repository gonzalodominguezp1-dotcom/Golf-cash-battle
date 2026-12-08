import { register } from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
register('./helpers/cssStubLoader.mjs', import.meta.url);
const { ringState, ringHtml, WARN_SECONDS } = await import('../src/ui/replayPanel.js');

test('anillo de «Volver a jugar»: estructura con círculo que se vacía y número visible', () => {
  const h = ringHtml();
  assert.match(h, /class="replay-ring"/);
  assert.match(h, /replay-ring-bg/);
  assert.match(h, /replay-ring-fg[^>]*pathLength="1"/);
  assert.match(h, /class="replay-secs"/);
});

test('anillo: se vacía con el tiempo y pasa a aviso en los últimos 3 s', () => {
  assert.deepEqual(ringState({ ms: 10000, total: 10, seconds: 10 }), { offset: 0, warn: false });
  assert.deepEqual(ringState({ ms: 5000, total: 10, seconds: 5 }), { offset: 0.5, warn: false });
  assert.equal(ringState({ ms: 3000, total: 10, seconds: WARN_SECONDS }).warn, true);
  assert.deepEqual(ringState({ ms: -5, total: 10, seconds: 0 }), { offset: 1, warn: true });
});

test('CSS del anillo: aviso por color y pulso del número; con movimiento reducido no anima', () => {
  const css = readFileSync(new URL('../src/ui/replayPanel.css', import.meta.url), 'utf8');
  assert.match(css, /\.replay-ring\.is-warn \.replay-ring-fg/);
  const reduced = css.match(/@media \(prefers-reduced-motion: reduce\)[^\n]*/)?.[0] ?? '';
  assert.match(reduced, /\.replay-ring-fg \{ transition: none/);
  assert.match(reduced, /\.replay-secs \{ animation: none/);
});
