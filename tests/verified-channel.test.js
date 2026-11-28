import { test } from 'node:test';
import assert from 'node:assert/strict';
import { announceVerified, peekJustVerified, takeJustVerified, JUST_VERIFIED_KEY } from '../src/account/verifiedChannel.js';

const memStorage = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
};

function withStorage(fn) {
  const prev = { s: globalThis.sessionStorage, l: globalThis.localStorage };
  globalThis.sessionStorage = memStorage();
  globalThis.localStorage = memStorage();
  try { return fn(globalThis.sessionStorage); } finally {
    globalThis.sessionStorage = prev.s;
    globalThis.localStorage = prev.l;
  }
}

test('marca «recién verificada»: atada a la cuenta que canjeó el enlace', () => withStorage((ss) => {
  announceVerified('u1');
  assert.equal(ss.getItem(JUST_VERIFIED_KEY), 'u1');
  assert.equal(peekJustVerified('u1'), true);
  assert.equal(peekJustVerified('u2'), false); // otra cuenta en la misma pestaña tras cerrar sesión
  assert.equal(peekJustVerified(''), false);
  assert.equal(takeJustVerified(), true);
  assert.equal(peekJustVerified('u1'), false);
}));

test('marca vieja sin cuenta (\'1\') o anuncio sin uid: no vale', () => withStorage((ss) => {
  ss.setItem(JUST_VERIFIED_KEY, '1');
  assert.equal(peekJustVerified('u1'), false);
  assert.equal(peekJustVerified('1'), false);
  ss.removeItem(JUST_VERIFIED_KEY);
  announceVerified();
  assert.equal(ss.getItem(JUST_VERIFIED_KEY), null);
  assert.equal(peekJustVerified('u1'), false);
}));
