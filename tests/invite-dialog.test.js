import { register } from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';
import { installMiniDom } from './helpers/miniDom.js';

register('./helpers/cssStubLoader.mjs', import.meta.url);
const dom = installMiniDom({ matchMedia: () => ({ matches: false }) });
const { createScope } = await import('../src/screens/lifecycle.js');
const { openInviteDialog } = await import('../src/screens/inviteDialog.js');

const fire = (el, type, init = {}) => { const e = dom.event(type, init); el.dispatchEvent(e); return e; };
const settle = () => new Promise((r) => setImmediate(r));
const PARTY = () => ({ id: 'p', leader: true, size: 4, invited: [], members: [{ name: 'yo', me: true }] });
const FR = () => [{ name: 'Ana', level: 3, online: true }, { name: 'Bo', level: 1, online: false }, { name: 'Cy', level: 2, online: true }];

function open(over = {}) {
  const scope = createScope({ win: dom.win ?? globalThis.window, doc: dom.doc });
  const opener = dom.doc.createElement('button');
  dom.body.append(opener);
  opener.focus();
  const calls = { invite: [], load: 0 };
  let party = PARTY();
  const h = openInviteDialog({
    scope, doc: dom.doc, returnTo: opener,
    loadFriends: async () => { calls.load++; return over.friends ?? FR(); },
    getParty: () => party,
    invite: async (n) => { calls.invite.push(n); party = { ...party, invited: [...party.invited, n] }; },
    icon: () => '',
    ...over.extra,
  });
  return { h, opener, calls, scope, setParty: (p) => { party = p; } };
}
const dlg = () => dom.doc.querySelector('[role="dialog"]');

test('invitar: es un diálogo modal accesible, pide la lista al abrir y muestra solo amigos conectados', async () => {
  const { h, calls } = open();
  assert.equal(dlg().getAttribute('aria-modal'), 'true');
  assert.ok(dlg().getAttribute('aria-labelledby'));
  assert.match(dlg().innerHTML, /Cargando/); // estado de carga mientras llega la lista
  await settle();
  assert.equal(calls.load, 1);
  assert.match(dlg().innerHTML, /data-invite="Ana"/);
  assert.match(dlg().innerHTML, /data-invite="Cy"/);
  assert.doesNotMatch(dlg().innerHTML, /Bo/); // el desconectado no aparece
  h.close();
});

test('invitar: sin amigos conectados -> «Ningún amigo conectado»', async () => {
  const { h } = open({ friends: [{ name: 'Bo', online: false }] });
  await settle();
  assert.match(dlg().innerHTML, /Ningún amigo conectado/);
  assert.doesNotMatch(dlg().innerHTML, /data-invite=/);
  h.close();
});

test('invitar: si falla la carga hay error con reintento que vuelve a pedir', async () => {
  let n = 0;
  const { h } = open({ extra: { loadFriends: async () => { if (n++ === 0) throw new Error('net'); return FR(); } } });
  await settle();
  assert.match(dlg().innerHTML, /data-invite-retry/);
  fire(dlg().querySelector('[data-invite-retry]'), 'click');
  await settle();
  assert.match(dlg().innerHTML, /data-invite="Ana"/);
  h.close();
});

test('invitar: pulsar Invitar llama a la invitación, quita al amigo de la lista y deja el diálogo abierto si quedan plazas', async () => {
  const { h, calls } = open();
  await settle();
  fire(dlg().querySelector('[data-invite="Ana"]'), 'click');
  await settle();
  assert.deepEqual(calls.invite, ['Ana']);
  assert.doesNotMatch(dlg().innerHTML, /data-invite="Ana"/);
  assert.match(dlg().innerHTML, /data-invite="Cy"/);
  h.close();
});

test('invitar: sin plazas libres tras invitar, el diálogo se cierra', async () => {
  const { h, setParty } = open();
  await settle();
  setParty({ ...PARTY(), invited: ['X', 'Y'] }); // al invitar a Ana ya no quedará ninguna
  fire(dlg().querySelector('[data-invite="Ana"]'), 'click');
  await settle();
  assert.equal(dlg(), null);
  assert.equal(h.closed, true);
});

test('invitar: Esc y clic fuera cierran y devuelven el foco al «+»; un clic dentro no cierra', async () => {
  let r = open(); await settle();
  fire(r.h.el, 'keydown', { key: 'Escape' });
  assert.equal(dlg(), null);
  assert.equal(dom.doc.activeElement, r.opener);
  r = open(); await settle();
  fire(dlg(), 'click'); // dentro: no cierra
  assert.ok(dlg());
  fire(r.h.el, 'click'); // el fondo
  assert.equal(dlg(), null);
  assert.equal(dom.doc.activeElement, r.opener);
});

test('invitar: el foco queda atrapado (Tab del último al primero y Mayús+Tab al revés)', async () => {
  const { h } = open(); await settle();
  const buttons = dlg().querySelectorAll('button');
  const first = buttons[0], last = buttons[buttons.length - 1];
  assert.ok(buttons.length >= 3); // cerrar + 2 invitar
  last.focus();
  fire(h.el, 'keydown', { key: 'Tab' });
  assert.equal(dom.doc.activeElement, first);
  first.focus();
  fire(h.el, 'keydown', { key: 'Tab', shiftKey: true });
  assert.equal(dom.doc.activeElement, last);
  h.close();
});

test('invitar: solo se puede abrir uno a la vez', async () => {
  const a = open(); const b = open(); await settle();
  assert.equal(dom.doc.querySelectorAll('[role="dialog"]').length, 1);
  assert.equal(a.h.closed, true);
  b.h.close();
});
