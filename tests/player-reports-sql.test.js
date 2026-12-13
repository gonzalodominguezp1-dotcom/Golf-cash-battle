import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const sql = readFileSync(new URL('../supabase/migrations/20261205120000_player_reports.sql', import.meta.url), 'utf8');
const fn = (name) => {
  const i = sql.indexOf(`function public.${name}`);
  assert.ok(i >= 0, name);
  return sql.slice(i, sql.indexOf('end $$;', i));
};

test('player_reports: RLS activada, sin políticas ni permisos de tabla, un reporte por par y día', () => {
  assert.match(sql, /create table if not exists public\.player_reports/);
  assert.match(sql, /alter table public\.player_reports enable row level security;/);
  assert.match(sql, /revoke all on table public\.player_reports from public, anon, authenticated;/);
  assert.doesNotMatch(sql, /create policy/i);
  assert.match(sql, /unique \(reporter_id, reported_id, created_day\)/);
  assert.match(sql, /char_length\(note\) <= 500/);
  assert.match(sql, /check \(reporter_id <> reported_id\)/);
});

test('public_profile: definer, search_path vacío, exige sesión, not_found y solo campos públicos', () => {
  const body = fn('public_profile(p_username text)');
  assert.match(body, /security definer set search_path = ''/);
  assert.match(body, /auth\.uid\(\)/);
  assert.match(body, /not_authenticated/);
  assert.match(body, /not_found/);
  const out = body.slice(body.indexOf('jsonb_build_object'));
  assert.doesNotMatch(out, /email|wallet|balance|kyc|'id'/i);
  for (const k of ["'name'", "'avatar'", "'level'", "'frame'"]) assert.ok(out.includes(k), k);
});

test('report_player: definer, sesión, no a sí mismo, un reporte al día y cuota anti-spam', () => {
  const body = fn('report_player(p_username text, p_reason text, p_note text default');
  assert.match(body, /security definer set search_path = ''/);
  assert.match(body, /not_authenticated/);
  assert.match(body, /cannot_report_self/);
  assert.match(body, /already_reported/);
  assert.match(body, /_tester_quota\('player_report'/);
  assert.match(body, /bad_reason/);
});

test('player_reports.sql: permisos solo para authenticated y sin drop/truncate', () => {
  assert.match(sql, /revoke all on function public\.public_profile\(text\), public\.report_player\(text, text, text\) from public, anon;/);
  assert.match(sql, /grant execute on function public\.public_profile\(text\), public\.report_player\(text, text, text\) to authenticated;/);
  assert.doesNotMatch(sql, /drop |truncate/i);
});
