// Las fotos de perfil pesan cientos de KB: ninguna respuesta del servidor puede llevarlas enteras
// (agotaron el tráfico del plan). Mira la última definición de cada función en las migraciones.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

// my_profile: la foto propia, una vez por carga de la cuenta
const ALLOWED = new Set(['my_profile']);

function latestFunctions() {
  const out = new Map();
  for (const file of readdirSync('supabase/migrations').filter((f) => f.endsWith('.sql')).sort()) {
    const sql = readFileSync(`supabase/migrations/${file}`, 'utf8');
    const re = /create (?:or replace )?function public\.(\w+)\s*\([\s\S]*?\bas\s+(\$\w*\$)([\s\S]*?)\2/gi;
    for (const [, name, , body] of sql.matchAll(re)) out.set(name, body);
  }
  return out;
}

const RAW = /'avatar'\s*,\s*(?:\w+\.)?avatar\b/i;

test('ninguna función manda la foto entera: usar public._avatar_ref', () => {
  const functions = latestFunctions();
  assert.ok(functions.size > 40, 'no se están leyendo las funciones');
  const bad = [...functions].filter(([name, body]) => !ALLOWED.has(name) && RAW.test(body)).map(([name]) => name);
  assert.deepEqual(bad, []);
  assert.match(functions.get('my_profile'), RAW, 'el detector ya no reconoce una foto en crudo');
});
