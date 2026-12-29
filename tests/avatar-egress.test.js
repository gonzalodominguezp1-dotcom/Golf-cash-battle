// Las fotos de perfil pesan cientos de KB: ninguna respuesta del servidor puede llevarlas enteras
// (agotaron el tráfico del plan). Mira la última definición de cada función en las migraciones.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

// my_profile: la foto propia, una vez por carga de la cuenta
const ALLOWED = new Set(['my_profile']);

// nombre con o sin esquema y comillas; cuerpo entre $…$ o entre comillas simples
const CREATE = /create\s+(?:or\s+replace\s+)?function\s+(?:"?public"?\.)?"?(\w+)"?\s*\(([^)]*(?:\([^)]*\))?[^)]*)\)([\s\S]*?)\bas\s+(?:(\$\w*\$)([\s\S]*?)\4|'((?:[^']|'')*)')/gi;
const DROP = /drop\s+function\s+(?:if\s+exists\s+)?(?:"?public"?\.)?"?(\w+)"?\s*(?:\(([^)]*)\))?/gi;

/** Firma sin nombres de parámetro ni valores por defecto: distingue las sobrecargas. */
const signature = (args) => args.split(',').map((a) => a.replace(/\bdefault\b.*|=.*/i, '').trim().split(/\s+/).pop()).join(',').toLowerCase();

function latestFunctions(sources) {
  const out = new Map();
  for (const sql of sources) {
    const changes = [
      ...[...sql.matchAll(CREATE)].map((m) => ({ at: m.index, key: `${m[1]}(${signature(m[2])})`, name: m[1], head: m[3], body: m[5] ?? m[6] })),
      ...[...sql.matchAll(DROP)].map((m) => ({ at: m.index, name: m[1], args: m[2], drop: true })),
    ].sort((a, b) => a.at - b.at);
    for (const c of changes) {
      if (!c.drop) out.set(c.key, c);
      else for (const [key, f] of out) if (f.name === c.name && (c.args === undefined || key === `${c.name}(${signature(c.args)})`)) out.delete(key);
    }
  }
  return out;
}

const RAW = [
  /'avatar'\s*,[\s(]*(?:\w+\.)*avatar\b/i, // 'avatar', p.avatar
  /\b(?:to_jsonb?|row_to_json)\s*\(\s*(?:p|pr|profiles)(?:\.\*)?\s*\)/i, // la fila entera de profiles
];
const isRaw = (f) => RAW.some((re) => re.test(f.body)) || /returns\s+table\s*\([^)]*\bavatar\b/i.test(f.head);
const leaks = (sources) => [...latestFunctions(sources).values()].filter((f) => !ALLOWED.has(f.name) && isRaw(f)).map((f) => f.name);

const migrations = () => readdirSync('supabase/migrations').filter((f) => f.endsWith('.sql')).sort()
  .map((f) => readFileSync(`supabase/migrations/${f}`, 'utf8'));

test('ninguna función manda la foto entera: usar public._avatar_ref', () => {
  const functions = [...latestFunctions(migrations()).values()];
  assert.ok(functions.length > 40, 'no se están leyendo las funciones');
  assert.deepEqual(leaks(migrations()), []);
  assert.ok(isRaw(functions.find((f) => f.name === 'my_profile')), 'el detector ya no reconoce una foto en crudo');
});

test('el vigilante caza las formas de colar la foto y no bloquea lo correcto', () => {
  const fn = (name, body, head = 'returns jsonb language sql') => `create or replace function ${name}() ${head} as $$ ${body} $$;`;
  for (const sql of [
    fn('public.a', "select jsonb_build_object('avatar', p.avatar)"),
    fn('b', "select jsonb_build_object('avatar', (p.avatar))"),
    fn('"public"."c"', 'select to_jsonb(p) from public.profiles p'),
    fn('public.d', 'select p.avatar from public.profiles p', 'returns table(avatar text) language sql'),
    "create function public.e() returns jsonb language sql as 'select 1';" + fn('public.f', "select jsonb_build_object('avatar', p.avatar)"),
  ]) assert.equal(leaks([sql]).length, 1, sql);
  assert.deepEqual(leaks([fn('public.g', "select jsonb_build_object('avatar', public._avatar_ref(p.avatar))")]), []);
  assert.deepEqual(leaks([fn('public.h', "select jsonb_build_object('avatar', p.avatar)"), 'drop function if exists public.h();']), []);
});
