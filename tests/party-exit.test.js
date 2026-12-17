import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { closePartyOnEntry, createExitCloser } from '../src/match/partyExit.js';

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
