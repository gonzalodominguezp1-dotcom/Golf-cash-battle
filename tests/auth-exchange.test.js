import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AuthService } from '../src/account/AuthService.js';

const fakeDb = (result) => ({ auth: { exchangeCodeForSession: async () => result } });

test('exchangeCode: éxito devuelve el uid de la sesión', async () => {
  const auth = new AuthService(fakeDb({ data: { session: { user: { id: 'u1' } } }, error: null }));
  assert.deepEqual(await auth.exchangeCode('abc'), { ok: true, uid: 'u1' });
});

test('exchangeCode: con error devuelve el código y no trae uid', async () => {
  const auth = new AuthService(fakeDb({ data: { session: null }, error: { code: 'flow_state_not_found', message: 'x' } }));
  const res = await auth.exchangeCode('abc');
  assert.equal(res.ok, false);
  assert.equal(res.code, 'confirm_elsewhere');
  assert.equal('uid' in res, false);
});

test('connectSupabase pasa res.uid a announceVerified', () => {
  const src = readFileSync(new URL('../src/backend/supabase.js', import.meta.url), 'utf8');
  const start = src.indexOf('await auth.exchangeCode(ret.code)');
  assert.ok(start > 0);
  const block = src.slice(start, src.indexOf('} else linkError = res.code;', start));
  assert.match(block, /announceVerified\(res\.uid\)/);
});
