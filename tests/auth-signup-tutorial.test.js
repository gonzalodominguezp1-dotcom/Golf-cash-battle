// R7: el cableado alta -> marca -> entrada (AuthService y authScreen), con db falsa.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AuthService } from '../src/account/AuthService.js';
import { SIGNUP_KEY, JUST_VERIFIED_KEY } from '../src/account/verifiedChannel.js';

const memStorage = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
};
async function withBrowser(fn) {
  const prev = { s: globalThis.sessionStorage, l: globalThis.localStorage, loc: globalThis.location };
  globalThis.location = { origin: 'http://localhost', pathname: '/', search: '', hash: '' };
  globalThis.sessionStorage = memStorage();
  globalThis.localStorage = memStorage();
  try { await fn(globalThis.sessionStorage); } finally { globalThis.sessionStorage = prev.s; globalThis.localStorage = prev.l; globalThis.location = prev.loc; }
}
const db = ({ signUp, signIn, session = null } = {}) => ({
  auth: {
    getSession: async () => ({ data: { session } }),
    signUp: async () => signUp,
    signInWithPassword: async () => signIn,
  },
});
const newUser = { id: 'uB', email: 'b@x.com', identities: [{ id: 1 }] };

test('signUp nuevo recuerda el alta (email normalizado)', () => withBrowser(async (ss) => {
  const a = new AuthService(db({ signUp: { data: { user: newUser, session: null }, error: null } }));
  assert.equal(await a.signUp(' B@X.com ', 'pw'), 'confirm');
  assert.equal(ss.getItem(SIGNUP_KEY), 'b@x.com');
}));

test('signUp con email ya registrado (identities vacío o email_taken) no recuerda nada', () => withBrowser(async (ss) => {
  const dup = new AuthService(db({ signUp: { data: { user: { id: 'x', identities: [] }, session: null }, error: null } }));
  await dup.signUp('b@x.com', 'pw');
  assert.equal(ss.getItem(SIGNUP_KEY), null);
  const taken = new AuthService(db({ signUp: { data: { user: null, session: null }, error: { code: 'user_already_exists', message: 'x' } } }));
  await taken.signUp('b@x.com', 'pw');
  assert.equal(ss.getItem(SIGNUP_KEY), null);
}));

test('signIn con el email del alta (confirmado en el móvil) adopta: marca la cuenta como recién verificada', () => withBrowser(async (ss) => {
  ss.setItem(SIGNUP_KEY, 'b@x.com');
  const a = new AuthService(db({ signIn: { data: { user: newUser }, error: null } }));
  await a.signIn('B@x.com', 'pw');
  assert.equal(ss.getItem(JUST_VERIFIED_KEY), 'uB');
  assert.equal(ss.getItem(SIGNUP_KEY), null);
}));

test('signIn con otro email no adopta y descarta el alta pendiente', () => withBrowser(async (ss) => {
  ss.setItem(SIGNUP_KEY, 'b@x.com');
  const a = new AuthService(db({ signIn: { data: { user: { id: 'uOld', email: 'viejo@x.com' } }, error: null } }));
  await a.signIn('viejo@x.com', 'pw');
  assert.equal(ss.getItem(JUST_VERIFIED_KEY), null);
  assert.equal(ss.getItem(SIGNUP_KEY), null);
}));

test('authScreen: done(user) llama a adoptSignup y las tres entradas le pasan el usuario', () => {
  const src = readFileSync(new URL('../src/ui/authScreen.js', import.meta.url), 'utf8');
  const start = src.indexOf('const done = (user) =>');
  assert.ok(start > 0);
  assert.match(src.slice(start, start + 400), /adoptSignup\(user\)/);
  assert.match(src, /done\(session\.user\)/);
  assert.match(src, /done\(s\.user\)/);
  assert.match(src, /'signed_in'\) return done\(/);
});
