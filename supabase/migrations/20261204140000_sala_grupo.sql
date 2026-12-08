-- Sala en grupo (R5): buscar sala entre AMIGOS CONECTADOS, unirse, y el líder puede EXPULSAR (veto de 10 min).
-- Aditiva salvo cuatro funciones que se redefinen copiando su última definición y añadiendo una cosa cada una:
--   _party_leave (borra los votos de «volver a jugar» pendientes del que sale), my_party (campo `kicked` y, solo al líder,
--   el id de cada miembro), party_respond y party_invite (respetan el veto). Tabla nueva: party_kicks (RLS activado, sin políticas).
-- Alcance: solo amigos conectados (spec amigos-mesas-grupo-conectados). Salas públicas de desconocidos: no incluido.
-- Una sala es visible y accesible si AL MENOS UN miembro es amigo mío y está conectado (latido de 90 s), igual que
-- party_invite deja invitar a cualquier miembro.

insert into public.app_config (key, value) values ('party_kick_minutes', '10') on conflict (key) do nothing;

-- Veto temporal: quien fue expulsado de una sala no puede volver a ella hasta banned_until.
create table if not exists public.party_kicks (
  party_id uuid not null references public.parties(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  kicked_by uuid not null references auth.users(id) on delete cascade,
  kicked_at timestamptz not null default now(),
  banned_until timestamptz not null,
  primary key (party_id, user_id)
);
create index if not exists party_kicks_user_idx on public.party_kicks (user_id, kicked_at desc);
-- sin políticas: solo se toca desde las funciones de abajo
alter table public.party_kicks enable row level security;
revoke all on table public.party_kicks from public, anon, authenticated;

create or replace function public.party_find_rooms()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_size int := (public._cfg('party_size'))::int;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'party', r.id,
             'friend', f.username,
             'avatar', f.avatar,
             'frame', public._frame_for(f.frame, public._level_of_xp(coalesce((f.progress ->> 'xp')::numeric, 0))),
             'tier_id', r.tier_id,
             'size', v_size,
             'free', v_size - r.n_members - r.n_invites,
             'members', r.names,
             'others', r.n_others
           ) order by r.created_at desc)
    from (
      select p.id, p.tier_id, p.created_at,
             (select count(*) from public.party_members m where m.party_id = p.id)::int as n_members,
             (select count(*) from public.party_invites i where i.party_id = p.id)::int as n_invites,
             -- privacidad: solo se nombran los miembros que son amigos de quien busca; el resto va como número
             coalesce((select jsonb_agg(coalesce(pr.username, 'Jugador') order by m.joined_at, m.user_id)
                from public.party_members m join public.profiles pr on pr.id = m.user_id
               where m.party_id = p.id and public._are_friends(v_uid, m.user_id)), '[]'::jsonb) as names,
             (select count(*) from public.party_members m
               where m.party_id = p.id and not public._are_friends(v_uid, m.user_id))::int as n_others
        from public.parties p
       where not exists (select 1 from public.party_members me where me.party_id = p.id and me.user_id = v_uid)
         and not exists (select 1 from public.party_kicks k where k.party_id = p.id and k.user_id = v_uid and k.banned_until > now())
    ) r
    cross join lateral (
      select pr.username, pr.avatar, pr.frame, pr.progress
        from public.party_members m join public.profiles pr on pr.id = m.user_id
       where m.party_id = r.id and m.user_id <> v_uid and pr.username is not null
         and public._are_friends(v_uid, m.user_id)
         and pr.last_seen > now() - interval '90 seconds'
       order by m.joined_at, m.user_id
       limit 1
    ) f
    where v_size - r.n_members - r.n_invites > 0
  ), '[]'::jsonb);
end $$;

-- Entra en la sala de un amigo conectado. Mismas reglas que aceptar una invitación (sale de mi grupo actual, todos
-- vuelven a confirmar «Listo»), pero comprobando amistad + conexión + plazas con el grupo bloqueado.
create or replace function public.party_join_friend(p_party uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  perform 1 from public.parties where id = p_party for update;
  if not found then raise exception 'room_not_available'; end if;
  if exists (select 1 from public.party_members where user_id = v_uid and party_id = p_party) then
    raise exception 'already_in_party';
  end if;
  if exists (select 1 from public.party_kicks where party_id = p_party and user_id = v_uid and banned_until > now()) then
    raise exception 'kicked';
  end if;
  if not exists (
    select 1 from public.party_members m join public.profiles pr on pr.id = m.user_id
     where m.party_id = p_party and m.user_id <> v_uid
       and public._are_friends(v_uid, m.user_id)
       and pr.last_seen > now() - interval '90 seconds'
  ) then raise exception 'room_not_available'; end if;
  -- si tenía invitación a esta sala se consume (su plaza pasa a ser la mía)
  delete from public.party_invites where party_id = p_party and user_id = v_uid;
  if (select count(*) from public.party_members where party_id = p_party)
     + (select count(*) from public.party_invites where party_id = p_party) >= (public._cfg('party_size'))::int then
    raise exception 'party_full'; -- la excepción deshace también el borrado de la invitación
  end if;
  perform public._party_leave(v_uid);
  insert into public.party_members (user_id, party_id) values (v_uid, p_party);
  update public.party_members set ready = false where party_id = p_party;
  update public.parties set last_error = null, updated_at = now() where id = p_party;
  return public.my_party();
end $$;

-- ---- redefiniciones (última definición copiada + lo marcado) ----

-- Saca a p_uid de su grupo. Si era el líder, pasa a serlo quien lleva más
-- tiempo; si no queda nadie, el grupo desaparece.
create or replace function public._party_leave(p_uid uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_p uuid;
  v_next uuid;
begin
  delete from public.party_members where user_id = p_uid returning party_id into v_p;
  if v_p is null then return; end if;
  -- sus votos de «volver a jugar» en votaciones abiertas de esa sala no deben quedar contando
  delete from public.party_replay_votes
   where user_id = p_uid
     and replay_id in (select id from public.party_replays where party_id = v_p and status = 'pending');
  select user_id into v_next from public.party_members where party_id = v_p order by joined_at, user_id limit 1;
  if v_next is null then
    delete from public.parties where id = v_p;
  else
    update public.parties set leader = case when leader = p_uid then v_next else leader end,
                              updated_at = now()
      where id = v_p;
    -- el grupo ha cambiado: hay que volver a confirmar
    update public.party_members set ready = false where party_id = v_p;
  end if;
end $$;

-- 2) Grupo: marco de cada miembro, e invitados con avatar y marco (`invited` sigue siendo la lista de nombres).
create or replace function public.my_party()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_p public.parties;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  select p.* into v_p from public.parties p join public.party_members m on m.party_id = p.id where m.user_id = v_uid;
  return jsonb_build_object(
    'kicked', (select jsonb_build_object('by', coalesce(kp.username, 'El líder'), 'at', k.kicked_at, 'until', k.banned_until)
               from public.party_kicks k left join public.profiles kp on kp.id = k.kicked_by
               where k.user_id = v_uid and k.kicked_at > now() - interval '2 minutes' and k.banned_until > now()
               order by k.kicked_at desc limit 1),
    'party', case when v_p.id is null then null else jsonb_build_object(
      'id', v_p.id,
      'leader', v_p.leader = v_uid,
      'tier_id', v_p.tier_id,
      'tournament_id', v_p.tournament_id,
      'last_error', v_p.last_error,
      'size', (public._cfg('party_size'))::int,
      'members', (
        select jsonb_agg(jsonb_build_object(
                 'name', coalesce(pr.username, 'Jugador'),
                 'user', case when v_p.leader = v_uid then m.user_id end,
                 'avatar', pr.avatar,
                 'frame', public._frame_for(pr.frame, public._level_of_xp(coalesce((pr.progress ->> 'xp')::numeric, 0))),
                 'me', m.user_id = v_uid,
                 'leader', m.user_id = v_p.leader,
                 'ready', m.ready
               ) order by m.joined_at, m.user_id)
        from public.party_members m join public.profiles pr on pr.id = m.user_id
        where m.party_id = v_p.id
      ),
      'invited', coalesce((
        select jsonb_agg(pr.username order by i.created_at)
        from public.party_invites i join public.profiles pr on pr.id = i.user_id
        where i.party_id = v_p.id
      ), '[]'::jsonb),
      'invited_players', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'name', pr.username,
                 'avatar', pr.avatar,
                 'frame', public._frame_for(pr.frame, public._level_of_xp(coalesce((pr.progress ->> 'xp')::numeric, 0)))
               ) order by i.created_at)
        from public.party_invites i join public.profiles pr on pr.id = i.user_id
        where i.party_id = v_p.id
      ), '[]'::jsonb)
    ) end,
    'invites', coalesce((
      select jsonb_agg(jsonb_build_object('party', i.party_id, 'from', pr.username) order by i.created_at desc)
      from public.party_invites i join public.profiles pr on pr.id = i.invited_by
      where i.user_id = v_uid and (v_p.id is null or i.party_id <> v_p.id)
    ), '[]'::jsonb)
  );
end $$;

-- Invita a un amigo (por nombre de usuario). Si aún no tienes grupo, se crea
-- contigo de líder.
create or replace function public.party_invite(p_username text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_other uuid;
  v_p uuid;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  select id into v_other from public.profiles where lower(username) = lower(coalesce(p_username, ''));
  if v_other is null then raise exception 'user_not_found'; end if;
  if v_other = v_uid then raise exception 'cannot_invite_self'; end if;
  if not public._are_friends(v_uid, v_other) then raise exception 'not_friends'; end if;

  select party_id into v_p from public.party_members where user_id = v_uid;
  if v_p is null then
    insert into public.parties (leader) values (v_uid) returning id into v_p;
    insert into public.party_members (user_id, party_id) values (v_uid, v_p);
  end if;
  perform 1 from public.parties where id = v_p for update;
  if exists (select 1 from public.party_kicks where party_id = v_p and user_id = v_other and banned_until > now()) then
    raise exception 'kicked_user';
  end if;
  if exists (select 1 from public.party_members where user_id = v_other and party_id = v_p) then
    raise exception 'already_in_party';
  end if;
  if (select count(*) from public.party_members where party_id = v_p)
     + (select count(*) from public.party_invites where party_id = v_p) >= (public._cfg('party_size'))::int then
    raise exception 'party_full';
  end if;
  insert into public.party_invites (party_id, user_id, invited_by) values (v_p, v_other, v_uid)
    on conflict (party_id, user_id) do nothing;
  return public.my_party();
end $$;

-- Acepta o rechaza una invitación. Aceptar te saca del grupo en el que estuvieras.
create or replace function public.party_respond(p_party uuid, p_accept boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  perform 1 from public.parties where id = p_party for update;
  delete from public.party_invites where party_id = p_party and user_id = v_uid;
  if not found then raise exception 'invite_not_found'; end if;
  if p_accept then
    if exists (select 1 from public.party_kicks where party_id = p_party and user_id = v_uid and banned_until > now()) then
      raise exception 'kicked';
    end if;
    if (select count(*) from public.party_members where party_id = p_party) >= (public._cfg('party_size'))::int then
      raise exception 'party_full';
    end if;
    perform public._party_leave(v_uid);
    insert into public.party_members (user_id, party_id) values (v_uid, p_party);
    update public.party_members set ready = false where party_id = p_party;
    update public.parties set last_error = null, updated_at = now() where id = p_party;
  end if;
  return public.my_party();
end $$;

-- El líder expulsa a un miembro. Mismo orden de bloqueo que party_ready (primero la fila de parties). El expulsado sale
-- por _party_leave (borra sus votos de «volver a jugar» pendientes y quita el «Listo» a los demás), pierde sus invitaciones
-- a esta sala y no puede volver (ni con party_join_friend ni aceptando una invitación) hasta pasados party_kick_minutes.
create or replace function public.party_kick(p_user uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_p public.parties;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  select p.* into v_p from public.parties p join public.party_members m on m.party_id = p.id where m.user_id = v_uid for update of p;
  if v_p.id is null then raise exception 'no_party'; end if;
  if v_p.leader <> v_uid then raise exception 'not_leader'; end if;
  if p_user is null or p_user = v_uid then raise exception 'cannot_kick_self'; end if;
  if not exists (select 1 from public.party_members where user_id = p_user and party_id = v_p.id) then
    raise exception 'not_in_party';
  end if;
  perform public._party_leave(p_user);
  delete from public.party_invites where party_id = v_p.id and user_id = p_user;
  insert into public.party_kicks (party_id, user_id, kicked_by, kicked_at, banned_until)
    values (v_p.id, p_user, v_uid, now(), now() + make_interval(mins => (public._cfg('party_kick_minutes'))::int))
    on conflict (party_id, user_id) do update
      set kicked_by = excluded.kicked_by, kicked_at = excluded.kicked_at, banned_until = excluded.banned_until;
  -- limpieza de vetos ya vencidos de esta sala
  delete from public.party_kicks where party_id = v_p.id and banned_until <= now();
  return public.my_party();
end $$;

revoke all on function public.party_find_rooms(), public.party_join_friend(uuid), public.party_kick(uuid) from public, anon;
grant execute on function public.party_find_rooms(), public.party_join_friend(uuid), public.party_kick(uuid) to authenticated;
