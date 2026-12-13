import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const sql = readFileSync(new URL('../supabase/migrations/20261204140000_sala_grupo.sql', import.meta.url), 'utf8');
// busca los trozos literales en orden (sin regex: el SQL lleva puntos y paréntesis)
const inOrder = (text, parts) => { let at = 0; for (const p of parts) { const i = text.indexOf(p, at); if (i < 0) return false; at = i + p.length; } return true; };
const fn = (name) => {
  const i = sql.indexOf(`function public.${name}`);
  assert.ok(i >= 0, name);
  return sql.slice(i, sql.indexOf('end $$;', i));
};

test('sala_grupo.sql: ambas funciones son SECURITY DEFINER con search_path vacío y exigen sesión', () => {
  for (const name of ['party_find_rooms()', 'party_join_friend(p_party uuid)']) {
    const body = fn(name);
    assert.match(body, /security definer set search_path = ''/);
    assert.match(body, /auth\.uid\(\)/);
    assert.match(body, /not_authenticated/);
  }
});

test('sala_grupo.sql: solo amigos conectados (amistad + latido de 90 s) en la búsqueda y en el unirse', () => {
  for (const name of ['party_find_rooms()', 'party_join_friend(p_party uuid)']) {
    const body = fn(name);
    assert.match(body, /_are_friends\(v_uid/);
    assert.match(body, /last_seen > now\(\) - interval '90 seconds'/);
  }
});

test('sala_grupo.sql: unirse bloquea el grupo, comprueba plazas y no deja entrar dos veces', () => {
  const body = fn('party_join_friend(p_party uuid)');
  assert.match(body, /for update/);
  assert.match(body, /party_full/);
  assert.match(body, /already_in_party/);
  assert.match(body, /room_not_available/);
  assert.ok(body.indexOf('for update') < body.indexOf('party_full'));
});

test('sala_grupo.sql: permisos de las tres RPC nuevas solo para authenticated', () => {
  assert.ok(inOrder(sql, ["revoke all on function public.party_find_rooms(), public.party_join_friend(uuid), public.party_kick(uuid) from public, anon;"]), "revoke all on function public.party_find_rooms(), ");
  assert.ok(inOrder(sql, ["grant execute on function public.party_find_rooms(), public.party_join_friend(uuid), public.party_kick(uuid) to authenticated;"]), "grant execute on function public.party_find_rooms(");
  assert.doesNotMatch(sql, /drop |truncate/i);
});

test('sala_grupo.sql: party_kicks con RLS activado, sin políticas y sin permisos de tabla', () => {
  assert.ok(inOrder(sql, ["create table if not exists public.party_kicks"]), "create table if not exists public.party_kicks");
  assert.ok(inOrder(sql, ["alter table public.party_kicks enable row level security;"]), "alter table public.party_kicks enable row level se");
  assert.ok(inOrder(sql, ["revoke all on table public.party_kicks from public, anon, authenticated;"]), "revoke all on table public.party_kicks from public");
  assert.doesNotMatch(sql, /create policy/i);
});

test('party_kick: definer, search_path vacío, líder, y bloquea la fila de parties antes de tocar nada (como party_ready)', () => {
  const body = fn('party_kick(p_user uuid)');
  assert.ok(inOrder(body, ["security definer set search_path = ''"]), "security definer set search_path = ''");
  assert.ok(inOrder(body, ["v_p.leader <> v_uid then raise exception 'not_leader'"]), "v_p.leader <> v_uid then raise exception 'not_lead");
  assert.ok(inOrder(body, ["for update of p"]), "for update of p");
  assert.ok(body.indexOf('for update of p') < body.indexOf('_party_leave'));
  assert.ok(body.indexOf('for update of p') < body.indexOf('insert into public.party_kicks'));
  assert.ok(inOrder(body, ["cannot_kick_self"]), "cannot_kick_self");
  assert.ok(inOrder(body, ["not_in_party"]), "not_in_party");
  assert.ok(inOrder(body, ["delete from public.party_invites"]), "delete from public.party_invites");
  assert.ok(inOrder(body, ["party_kick_minutes"]), "party_kick_minutes");
});

test('el veto vale en las cuatro puertas: unirse, aceptar invitación, invitar y buscar', () => {
  assert.ok(inOrder(fn('party_join_friend(p_party uuid)'), ["party_kicks where party_id = p_party and user_id = v_uid and banned_until > now()","'kicked'"]), "party_kicks where party_id = p_party and user_id =");
  assert.ok(inOrder(fn('party_respond(p_party uuid, p_accept boolean)'), ["party_kicks where party_id = p_party and user_id = v_uid and banned_until > now()","'kicked'"]), "party_kicks where party_id = p_party and user_id =");
  assert.ok(inOrder(fn('party_invite(p_username text)'), ["party_kicks where party_id = v_p and user_id = v_other","'kicked_user'"]), "party_kicks where party_id = v_p and user_id = v_o");
  assert.ok(inOrder(fn('party_find_rooms()'), ["party_kicks k where k.party_id = p.id and k.user_id = v_uid"]), "party_kicks k where k.party_id = p.id and k.user_i");
});

test('_party_leave redefinida: conserva la lógica original y borra los votos pendientes de «volver a jugar» del que sale', () => {
  const body = fn('_party_leave(p_uid uuid)');
  assert.ok(inOrder(body, ["delete from public.party_replay_votes"]), "delete from public.party_replay_votes");
  assert.ok(inOrder(body, ["status = 'pending'"]), "status = 'pending'");
  assert.ok(inOrder(body, ["delete from public.party_members where user_id = p_uid returning party_id into v_p;"]), "delete from public.party_members where user_id = p");
  assert.ok(inOrder(body, ["update public.party_members set ready = false where party_id = v_p;"]), "update public.party_members set ready = false wher");
  assert.ok(inOrder(body, ["leader = case when leader = p_uid then v_next else leader end"]), "leader = case when leader = p_uid then v_next else");
  assert.ok(body.indexOf('delete from public.party_members') < body.indexOf('party_replay_votes'));
});

test('my_party redefinida: conserva lo anterior, añade kicked y el id de miembro solo al líder', () => {
  const body = fn('my_party()');
  assert.ok(inOrder(body, ["'kicked'"]), "'kicked'");
  assert.ok(inOrder(body, ["'user', case when v_p.leader = v_uid then m.user_id end"]), "'user', case when v_p.leader = v_uid then m.user_i");
  assert.ok(inOrder(body, ["'invited_players'"]), "'invited_players'");
  assert.ok(inOrder(body, ["'frame', public._frame_for"]), "'frame', public._frame_for");
});

test('party_find_rooms: «members» solo con amigos del que busca y «others» cuenta al resto (privacidad)', () => {
  const body = fn('party_find_rooms()');
  assert.ok(inOrder(body, ["'members', r.names", "'others', r.n_others"]), 'members y others en la respuesta');
  assert.ok(inOrder(body, ['public._are_friends(v_uid, m.user_id)', 'as names']), 'names filtra por amistad');
  assert.ok(inOrder(body, ['not public._are_friends(v_uid, m.user_id)', 'as n_others']), 'others cuenta a los no amigos');
  assert.match(body, /security definer set search_path = ''/);
  assert.match(body, /not_authenticated/);
});
