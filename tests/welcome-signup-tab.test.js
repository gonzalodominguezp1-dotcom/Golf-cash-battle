// R7: «creé una cuenta y no me salió el tutorial». La pestaña que hace el alta no es la que canjea el enlace del
// correo (otra pestaña guarda la marca en SU sessionStorage): al entrar sola, la cuenta nueva no traía marca.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWelcome } from '../src/ui/welcomeFlow.js';
import * as vc from '../src/account/verifiedChannel.js';

const memStorage = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
};
const ready = { routeId: 'hub', inMatch: false, splashVisible: false, blocked: false };
const flush = () => new Promise((r) => setImmediate(r));

function withBrowser(fn) {
  const prev = { s: globalThis.sessionStorage, l: globalThis.localStorage };
  globalThis.sessionStorage = memStorage();
  globalThis.localStorage = memStorage();
  return Promise.resolve(fn()).finally(() => { globalThis.sessionStorage = prev.s; globalThis.localStorage = prev.l; });
}

// arranca la app tal y como hace main.js para el usuario `user`
async function boot(user, claimed) {
  let tick = null;
  const opened = [];
  const w = createWelcome({
    uid: user.id, justVerified: () => vc.peekJustVerified(user.id), consumeJustVerified: vc.takeJustVerified,
    storage: globalThis.localStorage, session: globalThis.sessionStorage,
    claim: async () => { if (claimed.has(user.id)) return false; claimed.add(user.id); return true; },
    load: async () => ({}), getState: () => ready, open: (v) => opened.push(v),
    every: (f) => { tick = f; return () => { tick = null; }; }, onError: () => {},
  });
  w.start();
  tick?.(); await flush(); await flush();
  return opened.length;
}

test('R7: cuenta A, cerrar sesión, alta de B en la misma pestaña y B entra desde esa pestaña: B ve el tutorial', () => withBrowser(async () => {
  const claimed = new Set();
  const A = { id: 'uA', email: 'a@x.com' };
  const B = { id: 'uB', email: 'b@x.com' };
  vc.announceVerified(A.id); // A verificó el enlace en esta pestaña
  assert.equal(await boot(A, claimed), 1);
  // cerrar sesión (recarga, la pestaña conserva sessionStorage) y alta de B con otro correo
  vc.rememberSignup('B@X.com');
  // el enlace se canjea en OTRA pestaña (otro sessionStorage); esta entra sola con la sesión de B
  vc.adoptSignup(B);
  assert.equal(await boot(B, claimed), 1);
}));

test('R7: alta sin confirmación de email (signed_in): también se ofrece', () => withBrowser(async () => {
  vc.rememberSignup('b@x.com');
  vc.adoptSignup({ id: 'uB', email: 'b@x.com' });
  assert.equal(await boot({ id: 'uB' }, new Set()), 1);
}));

test('R7: perfil limpio (nunca hubo marcas): alta + entrada ofrece el tutorial', () => withBrowser(async () => {
  assert.equal(globalThis.sessionStorage.m.size + globalThis.localStorage.m.size, 0);
  vc.rememberSignup('n@x.com');
  vc.adoptSignup({ id: 'uN', email: 'n@x.com' });
  assert.equal(await boot({ id: 'uN' }, new Set()), 1);
}));

test('no se repite: quien ya lo vio (servidor) no lo ve aunque repita el flujo', () => withBrowser(async () => {
  const claimed = new Set(['uB']);
  vc.rememberSignup('b@x.com');
  vc.adoptSignup({ id: 'uB', email: 'b@x.com' });
  assert.equal(await boot({ id: 'uB' }, claimed), 0);
  // y con la marca local ya puesta tampoco se ofrece en otra pestaña
  vc.rememberSignup('b@x.com');
  vc.adoptSignup({ id: 'uB', email: 'b@x.com' });
  assert.equal(await boot({ id: 'uB' }, new Set()), 0);
}));

test('el alta pendiente solo vale para ese correo y se descarta al entrar con contraseña', () => withBrowser(async () => {
  vc.rememberSignup('b@x.com');
  assert.equal(vc.adoptSignup({ id: 'uOld', email: 'viejo@x.com' }), false); // otra cuenta: nada
  assert.equal(await boot({ id: 'uOld' }, new Set()), 0);
  vc.rememberSignup('b@x.com');
  vc.forgetSignup(); // signIn
  assert.equal(vc.adoptSignup({ id: 'uB', email: 'b@x.com' }), false);
}));
