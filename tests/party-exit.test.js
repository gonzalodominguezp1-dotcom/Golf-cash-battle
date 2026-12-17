import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PARTY_CLOSE_WAIT_MS, closeOnPageHide, closePartyOnEntry, createExitCloser, keepAccessToken } from '../src/match/partyExit.js';

const sql = readFileSync(new URL('../supabase/migrations/20261217120000_party_close.sql', import.meta.url), 'utf8');

test('party_close: el líder deshace la sala y un miembro solo sale', () => {
  assert.match(sql, /security definer set search_path = ''/);
  assert.match(sql, /for update of p/);
  assert.match(sql, /if v_p\.leader = v_uid then\s+delete from public\.parties where id = v_p\.id;\s+else\s+perform public\._party_leave\(v_uid\);/);
  assert.match(sql, /revoke all on function public\.party_close\(\) from public, anon;/);
  assert.match(sql, /grant execute on function public\.party_close\(\) to authenticated;/);
});

test('al entrar se cierra la sala anterior', async () => {
  const calls = [];
  await closePartyOnEntry({ close: async () => calls.push('close'), leave: async () => calls.push('leave') });
  assert.deepEqual(calls, ['close']);
});

test('al entrar, si party_close falla se sale de la sala y nunca se lanza', async () => {
  const calls = [];
  await closePartyOnEntry({ close: async () => { throw new Error('PGRST202'); }, leave: async () => { calls.push('leave'); throw new Error('red'); } });
  assert.deepEqual(calls, ['leave']);
});

test('al entrar, un servidor colgado no retiene el arranque', async () => {
  await closePartyOnEntry({ close: () => new Promise(() => { }), leave: async () => { } }, 10);
});

test('al cerrar la pestaña: petición keepalive con la sesión; sin sesión, nada', () => {
  const sent = [];
  let jwt = null;
  const close = createExitCloser({ url: 'https://x', key: 'k', token: () => jwt, fetchImpl: (...a) => sent.push(a) });
  close();
  assert.equal(sent.length, 0);
  jwt = 't';
  close();
  const [url, init] = sent[0];
  assert.equal(url, 'https://x/rest/v1/rpc/party_close');
  assert.equal(init.method, 'POST');
  assert.equal(init.keepalive, true);
  assert.equal(init.headers.Authorization, 'Bearer t');
  assert.equal(init.headers.apikey, 'k');
});

test('al entrar, la espera máxima es de 4 s', () => assert.equal(PARTY_CLOSE_WAIT_MS, 4000));

test('pagehide cierra la sala, salvo si la página queda guardada para volver con «Atrás»', () => {
  let handler;
  let closed = 0;
  closeOnPageHide({ addEventListener: (type, fn) => { assert.equal(type, 'pagehide'); handler = fn; } }, () => closed++);
  handler({ persisted: true });
  assert.equal(closed, 0);
  handler({ persisted: false });
  assert.equal(closed, 1);
});

test('el token se renueva con la sesión y se conserva al cerrar sesión', () => {
  let notify;
  const token = keepAccessToken({ onAuthStateChange: (fn) => { notify = fn; } }, 'a');
  notify('TOKEN_REFRESHED', { access_token: 'b' });
  assert.equal(token(), 'b');
  notify('SIGNED_OUT', null);
  assert.equal(token(), 'b');
});

test('el arranque cierra la sala antes de sondear el grupo y conecta el cierre de pestaña', () => {
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  const close = main.indexOf('await closePartyOnEntry(b.parties);');
  assert.ok(close > 0);
  assert.ok(main.indexOf('closeOnPageHide(window, () => b.closePartyOnExit?.());') > close);
  assert.ok(main.indexOf('startNotices(b);', close) > close);
  assert.ok(main.indexOf('startPartyWatch(b);', close) > close);
  assert.equal(main.slice(0, close).includes('    startPartyWatch(b);'), false);
});

test('party_close no toca torneos', () => {
  const code = sql.replace(/--.*$/gm, '');
  assert.doesNotMatch(code, /tournament/i);
});

test('el cierre de pestaña usa el token que se renueva, no el del arranque', () => {
  const src = readFileSync(new URL('../src/backend/supabase.js', import.meta.url), 'utf8');
  assert.ok(src.includes('const accessToken = keepAccessToken(db.auth, session.access_token);'));
  assert.ok(src.includes('createExitCloser({ url: SUPABASE_URL, key: SUPABASE_KEY, token: accessToken })'));
});
