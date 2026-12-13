import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  REPLAY_GRACE_MS, SOLO_REPLAY_MODE, inRoom, nextStep, remainingMs, replayPhase, replayRoute, roomReason, secondsLeft, whoAccepted,
} from '../src/match/replayRules.js';

const pending = (over = {}) => ({ id: 'r1', status: 'pending', remaining: 10, members: [{ name: 'Ana', accepted: true }, { name: 'Leo', accepted: false }], ...over });

test('sala = grupo con al menos dos; sin sala el flujo sigue directo (constante SOLO_REPLAY_MODE)', () => {
  assert.equal(inRoom(null), false);
  assert.equal(inRoom({ party: { members: [{}] } }), false);
  assert.equal(inRoom({ party: { members: [{}, {}] } }), true);
  assert.equal(SOLO_REPLAY_MODE, 'direct');
  assert.equal(replayRoute({ party: null }), 'direct');
  assert.equal(replayRoute({ party: { members: [{}, {}], tier_id: 'bronce' } }, 'bronce'), 'vote');
  assert.equal(replayRoute({ party: { members: [{}, {}], tier_id: 'oro' } }, 'bronce'), 'direct', 'otra mesa que la del grupo: el servidor cobraría otra entrada');
});

test('fases: pending, accepted y todo lo demás vuelve a la sala', () => {
  assert.equal(replayPhase(pending()), 'pending');
  assert.equal(replayPhase({ status: 'accepted' }), 'accepted');
  for (const s of ['expired', 'rejected', 'failed']) assert.equal(replayPhase({ status: s }), 'toRoom');
  assert.equal(replayPhase({ status: 'none' }), 'none');
  assert.equal(replayPhase(null), 'none');
  assert.equal(roomReason({ status: 'rejected' }), 'rejected');
  assert.equal(roomReason({ status: 'failed' }), 'failed');
  assert.equal(roomReason({ status: 'expired' }), 'expired');
});

test('cuenta atrás: parte de `remaining` del servidor y solo resta el tiempo local desde que llegó', () => {
  const s = pending({ remaining: 7.5 });
  assert.equal(remainingMs(s, 1000, 1000), 7500);
  assert.equal(remainingMs(s, 1000, 3000), 5500);
  assert.equal(remainingMs(s, 1000, 99999), 0);
  assert.equal(remainingMs({ status: 'expired', remaining: 0 }, 0, 0), 0);
  assert.equal(remainingMs(pending({ remaining: 'x' }), 0, 0), 0);
  assert.equal(secondsLeft(9001), 10);
  assert.equal(secondsLeft(1), 1);
  assert.equal(secondsLeft(0), 0);
});

test('quién ha aceptado', () => {
  const w = whoAccepted(pending());
  assert.deepEqual(w.accepted.map((m) => m.name), ['Ana']);
  assert.deepEqual(w.waiting.map((m) => m.name), ['Leo']);
  assert.equal(w.total, 2);
});

test('siguiente paso: lanzar, volver a la sala, preguntar al servidor o esperar', () => {
  assert.equal(nextStep({ status: 'accepted', tournament_id: 't1' }, 0), 'launch');
  assert.equal(nextStep({ status: 'accepted', tournament_id: null }, 0), 'ask');
  for (const s of ['expired', 'rejected', 'failed']) assert.equal(nextStep({ status: s }, 0), 'room');
  assert.equal(nextStep(pending(), 5000), 'wait');
  // la cuenta local llegó a 0: pregunta ya al servidor; sin respuesta pasado el margen, vuelve a la sala por su cuenta
  assert.equal(nextStep(pending(), 0, null), 'ask');
  assert.equal(nextStep(pending(), 0, REPLAY_GRACE_MS - 1), 'ask');
  assert.equal(nextStep(pending(), 0, REPLAY_GRACE_MS), 'room');
  assert.equal(nextStep({ status: 'none' }, 0), 'wait');
});

test('SQL: el plazo y la caducidad los decide el servidor, con el reloj real y con permisos cerrados', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261204130000_volver_a_jugar_sala.sql', import.meta.url), 'utf8');
  assert.match(sql, /expires_at[\s\S]*clock_timestamp\(\)[\s\S]*party_replay_seconds/);
  assert.match(sql, /expires_at <= v_now/); // caducada se evalúa en el servidor en cada llamada
  assert.equal((sql.match(/security definer set search_path = ''/g) ?? []).length, 5); // las 5 funciones
  assert.match(sql, /auth\.uid\(\)/);
  assert.match(sql, /alter table public\.party_replays enable row level security/);
  assert.match(sql, /alter table public\.party_replay_votes enable row level security/);
  assert.match(sql, /revoke all on function public\.party_replay_start\(text\), public\.party_replay_vote\(boolean, text\), public\.party_replay_status\(\)\s+from public, anon/);
  assert.match(sql, /grant execute on function[\s\S]*to authenticated/);
  assert.match(sql, /create unique index if not exists party_replays_one_pending_idx[\s\S]*where status = 'pending'/);
  assert.match(sql, /primary key \(replay_id, user_id\)/);
  assert.match(sql, /for update of p/); // mismo bloqueo del grupo que party_ready
  assert.match(sql, /drop function if exists public\.party_replay_start\(\);[\s\S]*drop function if exists public\.party_replay_vote\(boolean\);[\s\S]*create or replace function public\.party_replay_start\(p_tier text\)/);
  // aceptar = aceptar pagar la mesa vista: si no coincide, no cuenta
  assert.match(sql, /party_replay_start\(p_tier text\)/);
  assert.match(sql, /party_replay_vote\(p_accept boolean, p_tier text/);
  assert.equal((sql.match(/raise exception 'tier_changed'/g) ?? []).length, 3);
  // el estado evalúa (bloquea el grupo y cierra/lanza) cuando la votación sigue abierta
  assert.match(sql, /if v_r\.status = 'pending' then\s+perform 1 from public\.parties where id = v_party for update;\s+perform public\._party_replay_settle/);
});
