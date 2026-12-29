import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { createPhotoCache, withPhotos } from '../src/backend/photoCache.js';

const A = `photo:${'a'.repeat(32)}`;
const B = `photo:${'b'.repeat(32)}`;
const photos = { [A]: 'data:image/png;base64,AAA', [B]: 'data:image/png;base64,BBB' };

test('cambia las etiquetas por fotos y descarga cada una una sola vez', async () => {
  const asked = [];
  const fill = createPhotoCache(async (refs) => (asked.push(refs), photos));
  const first = await fill({ players: [{ avatar: A }, { avatar: A }, { avatar: 'icon:fox' }, { avatar: null }] });
  assert.deepEqual(first.players.map((p) => p.avatar), [photos[A], photos[A], 'icon:fox', null]);
  const [x, y] = await Promise.all([fill([{ avatar: A }, { avatar: B }]), fill({ party: { m: [{ avatar: B }] } })]);
  assert.equal(x[1].avatar, photos[B]);
  assert.equal(y.party.m[0].avatar, photos[B]);
  assert.deepEqual(asked, [[A], [B]]);
});

test('si la descarga falla no rompe la respuesta y reintenta luego', async () => {
  let fail = true;
  const fill = createPhotoCache(async () => {
    if (fail) throw new Error('red');
    return photos;
  });
  assert.equal((await fill({ avatar: A })).avatar, null);
  fail = false;
  assert.equal((await fill({ avatar: A })).avatar, photos[A]);
});

test('el cliente real de Supabase sale envuelto en rpc y en functions.invoke', async () => {
  const fetch = async (url) => new Response(
    JSON.stringify(String(url).includes('avatar_images') ? photos : { avatar: A }),
    { headers: { 'content-type': 'application/json' } },
  );
  const db = withPhotos(createClient('http://localhost:1', 'clave', { global: { fetch } }));
  assert.equal((await db.rpc('my_friends')).data.avatar, photos[A]);
  assert.equal((await db.functions.invoke('submit-hole', { body: {} })).data.avatar, photos[A]);
});

test('las respuestas en bucle mandan etiqueta, no la foto', () => {
  const sql = readFileSync('supabase/migrations/20261229190000_fotos_por_etiqueta.sql', 'utf8');
  assert.equal(sql.match(/'avatar', public\._avatar_ref\(/g).length, 6);
  assert.doesNotMatch(sql, /'avatar', \w+\.avatar\b/);
  assert.match(sql, /grant execute on function public\.avatar_images\(text\[\]\) to authenticated/);
});

test('más de 50 fotos se piden en tandas y llegan todas', async () => {
  const sizes = [];
  const fill = createPhotoCache(async (refs) => (sizes.push(refs.length), Object.fromEntries(refs.map((r) => [r, `foto ${r}`]))));
  const list = Array.from({ length: 120 }, (_, i) => ({ avatar: `photo:${i.toString(16).padStart(32, '0')}` }));
  await fill(list);
  assert.deepEqual(sizes, [50, 50, 20]);
  assert.ok(list.every((p) => p.avatar.startsWith('foto ')));
});

test('una descarga colgada no bloquea la respuesta', async () => {
  let hang = true;
  const fill = createPhotoCache(() => (hang ? new Promise(() => {}) : Promise.resolve(photos)), 20);
  assert.equal((await fill({ avatar: A })).avatar, null);
  hang = false;
  assert.equal((await fill({ avatar: A })).avatar, photos[A]);
});
