import { register } from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';
register('./helpers/cssStubLoader.mjs', import.meta.url);
const { fakeEnv } = await import('./helpers/fakeEnv.js');
const { createScope } = await import('../src/screens/lifecycle.js');
const { mount, profileHtml } = await import('../src/screens/player.js');

const settle = () => new Promise((r) => setImmediate(r));
// Nodo falso: reconoce [data-x] sobre su HTML; el cuerpo de la pantalla es un nodo hijo con su propio HTML.
function box(env, parent = null) {
  let html = '';
  const stubs = new Map();
  let body = null;
  const node = {
    dataset: {},
    get innerHTML() { return html; },
    set innerHTML(v) { html = v; stubs.clear(); },
    querySelector(sel) {
      const m = sel.match(/^\[(data-[\w-]+)\]$/);
      if (!m || !html.includes(m[1])) return null;
      if (m[1] === 'data-player-body') return (body ??= box(env, node));
      if (!stubs.has(m[1])) stubs.set(m[1], env.el('button'));
      return stubs.get(m[1]);
    },
  };
  return node;
}
function setup(over = {}) {
  const env = fakeEnv();
  const root = box(env);
  const calls = { back: 0, reads: [] };
  const ctx = {
    router: { back: () => { calls.back++; return 'popped'; }, reset() {} },
    scope: createScope({ win: env.win, doc: env.doc, timers: env.timers }),
    backend: { account: { publicProfile: async (n) => { calls.reads.push(n); return { name: n, level: 7, frame: null, avatar: null }; } } },
    icon: () => '',
    ...over,
  };
  return { env, root, ctx, calls };
}

test('player: pide el perfil por el nombre de la ruta y muestra nombre y nivel, con Volver', async () => {
  const { root, ctx, calls } = setup();
  await mount(root, ctx, { name: 'Ana' }); await settle();
  assert.deepEqual(calls.reads, ['Ana']);
  assert.match(root.querySelector('[data-player-body]').innerHTML, /data-player-name="1">Ana</);
  assert.match(root.querySelector('[data-player-body]').innerHTML, /Nivel 7/);
  assert.match(root.querySelector('[data-player-body]').innerHTML, /data-player-back/);
});

test('player: no enseña email, id ni datos de cuenta aunque el servidor los mande de más', () => {
  const html = profileHtml({ name: 'Ana', level: 3, email: 'a@b.c', id: 'uuid-1', wallet: 99, kyc: 'ok' });
  assert.doesNotMatch(html, /a@b\.c|uuid-1|99|kyc/i);
});

test('player: todo dato del jugador pasa por esc()', () => {
  const html = profileHtml({ name: '<img src=x onerror=alert(1)>', level: 1 });
  assert.doesNotMatch(html, /<img src=x/);
  assert.match(html, /&#60;img/);
});

test('player: si falla la RPC hay error con Reintentar, y reintentar vuelve a pedir; not_found tiene su texto', async () => {
  const { root, ctx, calls } = setup();
  let fail = true;
  ctx.backend.account.publicProfile = async (n) => { calls.reads.push(n); if (fail) { const e = new Error('x'); e.code = 'boom'; throw e; } return { name: n, level: 2 }; };
  await mount(root, ctx, { name: 'Ana' }); await settle();
  const body = root.querySelector('[data-player-body]');
  assert.match(body.innerHTML, /No se pudo cargar el perfil/);
  assert.match(body.innerHTML, /data-retry/);
  fail = false;
  body.querySelector('[data-retry]').emit('click'); await settle();
  assert.equal(calls.reads.length, 2);
  assert.match(body.innerHTML, /Ana/);
  const nf = setup();
  nf.ctx.backend.account.publicProfile = async () => { const e = new Error('not_found'); e.code = 'not_found'; throw e; };
  await mount(nf.root, nf.ctx, { name: 'Zed' }); await settle();
  assert.match(nf.root.querySelector('[data-player-body]').innerHTML, /no existe/);
});

test('player: sin conexión al servidor avisa en vez de colgarse', async () => {
  const { root, ctx } = setup({ backend: {} });
  await mount(root, ctx, { name: 'Ana' }); await settle();
  assert.match(root.querySelector('[data-player-body]').innerHTML, /necesita conexión/);
});

test('player: destroy suelta todo y una respuesta tardía no pinta', async () => {
  const { env, root, ctx } = setup();
  let release;
  ctx.backend.account.publicProfile = () => new Promise((r) => { release = r; });
  const before = env.liveListeners();
  const screen = await mount(root, ctx, { name: 'Ana' });
  screen.destroy();
  release({ name: 'Ana', level: 1 }); await settle();
  assert.doesNotMatch(root.querySelector('[data-player-body]')?.innerHTML ?? '', /data-player-name/);
  assert.equal(env.liveListeners(), before);
  assert.equal(env.liveTimers(), 0);
});
