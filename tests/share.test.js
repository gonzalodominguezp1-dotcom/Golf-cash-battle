import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shareMessage, shareResult, shareUrl } from '../src/ui/share.js';

test('shareMessage: hoyo en uno, final ganado, final con puesto; nada en el resto', () => {
  assert.match(shareMessage({ state: 'hole', hole: { strokes: 1 } }, 'Golfito'), /hoyo en uno en Golfito/);
  assert.equal(shareMessage({ state: 'hole', hole: { strokes: 2 } }), null);
  assert.equal(shareMessage({ state: 'hole', hole: { strokes: 1, dq: true } }), null);
  assert.match(shareMessage({ state: 'final', status: 'settled', me: { position: 1, of: 8, total: 7 } }, 'G'), /ganado.*G con 7 golpes/);
  assert.match(shareMessage({ state: 'final', status: 'settled', me: { position: 3, of: 8, total: 9 } }, 'G'), /3\.º de 8 en G con 9 golpes/);
  assert.equal(shareMessage({ state: 'final', status: 'cancelled', me: { position: 1 } }), null);
  assert.equal(shareMessage({ state: 'waiting' }), null);
});

test('shareUrl: portada sin hash ni parámetros', () => {
  assert.equal(shareUrl({ origin: 'https://x.app', pathname: '/', hash: '#carrera', search: '?fps=1' }), 'https://x.app/');
  assert.equal(shareUrl({ origin: 'null' }), '');
});

test('shareResult: hoja nativa, cancelación y copia al portapapeles', async () => {
  const sent = [];
  assert.equal(await shareResult('hola', { url: 'u', nav: { share: async (d) => sent.push(d) } }), 'shared');
  assert.equal(sent[0].text, 'hola');
  const abort = Object.assign(new Error('x'), { name: 'AbortError' });
  assert.equal(await shareResult('hola', { url: 'u', nav: { share: async () => { throw abort; } } }), 'cancelled');
  let copied = '';
  assert.equal(await shareResult('hola', { url: 'u', nav: { clipboard: { writeText: async (s) => { copied = s; } } } }), 'copied');
  assert.equal(copied, 'hola u');
  assert.equal(await shareResult('hola', { url: 'u', nav: {} }), 'failed');
  assert.equal(await shareResult(null, { nav: {} }), 'failed');
});
