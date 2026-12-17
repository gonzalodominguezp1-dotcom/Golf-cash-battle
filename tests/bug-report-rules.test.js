import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  LOG_MAX, channelOf, clip, errorPayload, fingerprint, isNoise, isTester, logLine, pushRing, reportPayload, reportProblem, scrub, testerParam,
} from '../src/ui/bugReportRules.js';

test('channelOf: producción, vista previa de Vercel y local', () => {
  assert.equal(channelOf('production'), 'prod');
  assert.equal(channelOf('preview'), 'beta');
  assert.equal(channelOf(undefined), 'dev');
});

test('isTester: fuera de producción siempre; en producción solo con la marca del dispositivo', () => {
  assert.equal(isTester({ channel: 'beta', flag: false }), true);
  assert.equal(isTester({ channel: 'dev', flag: false }), true);
  assert.equal(isTester({ channel: 'prod', flag: false }), false);
  assert.equal(isTester({ channel: 'prod', flag: true }), true);
});

test('testerParam lee ?tester=1 y ?tester=0', () => {
  assert.equal(testerParam('?tester=1'), true);
  assert.equal(testerParam('?a=2&tester=0'), false);
  assert.equal(testerParam(''), null);
  assert.equal(testerParam('?tester=si'), null);
});

test('scrub quita emails, tokens y claves', () => {
  const s = scrub('fallo de ana.perez+x@gmail.com con ?code=abc123&x=1 y eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N sb_secret_abcdef');
  assert.doesNotMatch(s, /ana\.perez|abc123|eyJhbGci|sb_secret_abcdef/);
  assert.match(s, /<email>/);
  assert.match(s, /\?code=<oculto>&x=1/);
});

test('fingerprint agrupa el mismo error aunque cambien números, ids, líneas o el hash del fichero', () => {
  const a = fingerprint('No se encontró el hoyo 4', 'Error\n    at load (https://golf.app/assets/GolfGame-AbCd1234.js:10:20)');
  const b = fingerprint('No se encontró el hoyo 11', 'Error\n    at load (https://golf.app/assets/GolfGame-ZyXw9876.js:99:7)');
  const c = fingerprint('Otra cosa', 'Error\n    at load (https://golf.app/assets/GolfGame-AbCd1234.js:10:20)');
  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.match(a, /^[0-9a-f]{8}$/);
});

test('isNoise descarta errores ajenos', () => {
  assert.equal(isNoise('Script error.'), true);
  assert.equal(isNoise('ResizeObserver loop limit exceeded'), true);
  assert.equal(isNoise('x', 'chrome-extension://abc/inject.js'), true);
  assert.equal(isNoise('TypeError: x is undefined'), false);
});

test('pushRing no pasa del tope y saca las más antiguas', () => {
  const ring = [];
  for (let i = 0; i < LOG_MAX + 5; i++) pushRing(ring, i);
  assert.equal(ring.length, LOG_MAX);
  assert.equal(ring[0], 5);
});

test('logLine junta argumentos, recorta y limpia', () => {
  const l = logLine('error', ['fallo', new Error('boom'), { a: 1 }, 'x'.repeat(1000)], 7);
  assert.equal(l.t, 7);
  assert.equal(l.level, 'error');
  assert.match(l.text, /^fallo Error: boom \{"a":1\} x+/);
  assert.ok(l.text.length <= 400);
  const circ = {}; circ.self = circ;
  assert.doesNotThrow(() => logLine('warn', [circ]));
});

test('errorPayload: campos recortados, huella y canal válido', () => {
  const p = errorPayload({ message: 'm'.repeat(900), stack: 's', build: 'b'.repeat(60), channel: 'raro' });
  assert.equal(p.message.length, 500);
  assert.equal(p.build.length, 40);
  assert.equal(p.channel, 'dev');
  assert.match(p.fingerprint, /^[0-9a-f]{8}$/);
});

test('reportPayload: tipo conocido, textos limpios y registro limitado', () => {
  const p = reportPayload({ kind: 'nope', text: '  la bola de yo@x.com atraviesa  ', build: 'abc', channel: 'beta', log: Array(200).fill({ t: 1 }) });
  assert.equal(p.kind, 'otro');
  assert.equal(p.text, 'la bola de <email> atraviesa');
  assert.equal(p.channel, 'beta');
  assert.equal(p.log.length, LOG_MAX);
  assert.equal(p.game, null);
});

test('reportProblem pide una descripción mínima', () => {
  assert.ok(reportProblem({ text: ' ab ' }));
  assert.equal(reportProblem({ text: 'no va el tiro' }), null);
});

test('clip respeta el tope con «…»', () => {
  assert.equal(clip('abcdef', 4), 'abc…');
  assert.equal(clip(null, 4), '');
});
