-- Las fotos de perfil viajaban enteras en respuestas que se piden en bucle y agotaban el
-- tráfico del plan. Ahora viaja «photo:<md5>» y el juego pide cada foto una vez (avatar_images).
-- Publicar DESPUÉS del juego que sabe resolver la etiqueta.

create index if not exists profiles_avatar_md5 on public.profiles (md5(avatar)) where avatar like 'data:%';

create or replace function public._avatar_ref(p_avatar text)
returns text language sql immutable set search_path = '' as $$
  select case when p_avatar like 'data:%' then 'photo:' || md5(p_avatar) else p_avatar end
$$;
revoke all on function public._avatar_ref(text) from public, anon, authenticated;

create or replace function public.avatar_images(p_refs text[])
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  return coalesce((
    select jsonb_object_agg('photo:' || md5(p.avatar), p.avatar)
    from public.profiles p
    where p.avatar like 'data:%'
      and md5(p.avatar) in (select substr(r, 7) from unnest(p_refs[1:50]) r)
  ), '{}'::jsonb);
end $$;
revoke all on function public.avatar_images(text[]) from public, anon;
grant execute on function public.avatar_images(text[]) to authenticated;

-- copia de 20261128150000_skins_rivales.sql, con la etiqueta en vez de la foto
create or replace function public._tournament_json(p_t uuid, p_uid uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', t.id, 'tier_id', t.tier_id, 'status', t.status, 'courses', to_jsonb(t.courses),
    'entry_fee', t.entry_fee, 'seats', t.seats, 'closes_at', t.closes_at,
    'starts_at', t.starts_at, 'server_now', now(),
    'pot', t.pot, 'commission', t.commission, 'prize', t.prize,
    'rematch_of', t.rematch_of,
    'time_limit', coalesce((public._cfg('hole_time_limit'))::int, 20),
    'first_ticks', (
      select coalesce(jsonb_agg((
        select min(th.sunk_tick) from public.tournament_holes th
        join public.tournament_entries x on x.id = th.entry_id
        where x.tournament_id = t.id and x.left_at is null and th.hole = h
      ) order by h), '[]'::jsonb)
      from generate_series(0, array_length(t.courses, 1) - 1) h
    ),
    'players', (
      select jsonb_agg(jsonb_build_object(
        'id', e.id, 'seat', e.seat, 'name', e.name, 'color', e.color,
        'is_me', e.user_id = p_uid,
        'avatar', public._avatar_ref(pr.avatar),
        'frame', public._frame_for(pr.frame, public._level_of_xp(coalesce((pr.progress ->> 'xp')::numeric, 0))),
        -- skin equipada pública: { id, seed } validada con premios, nivel o inventario (bots y desconocidas: classic)
        'skin', public._public_skin(pr.progress, pr.id),
        'holes_played', coalesce(array_length(e.scores, 1), 0),
        'started', e.started_at is not null,
        'finished', e.finished_at is not null,
        'online', public._entry_pending(e) or e.finished_at is not null,
        -- de los demás solo se ven los hoyos que tú ya has jugado
        'scores', case when v.reveal or e.user_id = p_uid then to_jsonb(e.scores)
                       else to_jsonb(e.scores[1:v.played]) end,
        'total', case when v.reveal or e.user_id = p_uid then e.total
                      else (select coalesce(sum(s), 0) from unnest(e.scores[1:v.played]) s) end,
        'tiebreak', case when v.reveal or e.user_id = p_uid then e.tiebreak end,
        'position', e.position, 'payout', e.payout
      ) order by e.seat)
      from public.tournament_entries e
      left join public.profiles pr on pr.id = e.user_id
      where e.tournament_id = t.id and e.left_at is null
    )
  )
  from public.tournaments t
  cross join lateral (
    select t.status <> 'open' or coalesce(m.finished_at is not null, false) as reveal,
           coalesce(array_length(m.scores, 1), 0) as played
    from (select 1) one
    left join public.tournament_entries m on m.tournament_id = t.id and m.user_id = p_uid
  ) v
  where t.id = p_t
$$;

-- copia de 20261204140000_sala_grupo.sql, con la etiqueta en vez de la foto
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
                 'avatar', public._avatar_ref(pr.avatar),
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
                 'avatar', public._avatar_ref(pr.avatar),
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

-- copia de 20261204140000_sala_grupo.sql, con la etiqueta en vez de la foto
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
             'avatar', public._avatar_ref(f.avatar),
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

-- copia de 20261116120000_presence_online_friends.sql, con la etiqueta en vez de la foto
create or replace function public.my_friends()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  return jsonb_build_object(
    'friends', coalesce((
      select jsonb_agg(jsonb_build_object(
               'name', p.username,
               'avatar', public._avatar_ref(p.avatar),
               'level', public._level_of_xp(coalesce((p.progress ->> 'xp')::numeric, 0)),
               'frame', public._frame_for(p.frame, public._level_of_xp(coalesce((p.progress ->> 'xp')::numeric, 0))),
               'online', coalesce(p.last_seen > now() - interval '90 seconds', false)
             ) order by lower(p.username))
      from public.friendships f
      join public.profiles p on p.id = case when f.requester = v_uid then f.addressee else f.requester end
      where f.status = 'accepted' and v_uid in (f.requester, f.addressee) and p.username is not null
    ), '[]'::jsonb),
    'incoming', coalesce((
      select jsonb_agg(jsonb_build_object('name', p.username) order by f.created_at)
      from public.friendships f join public.profiles p on p.id = f.requester
      where f.addressee = v_uid and f.status = 'pending' and p.username is not null
    ), '[]'::jsonb),
    'outgoing', coalesce((
      select jsonb_agg(jsonb_build_object('name', p.username) order by f.created_at)
      from public.friendships f join public.profiles p on p.id = f.addressee
      where f.requester = v_uid and f.status = 'pending' and p.username is not null
    ), '[]'::jsonb)
  );
end $$;

-- copia de 20261205120000_player_reports.sql, con la etiqueta en vez de la foto
create or replace function public.public_profile(p_username text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_row record;
  v_level int;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if p_username is null or p_username !~ '^[A-Za-z0-9_]{3,16}$' then raise exception 'not_found'; end if;
  select p.username, p.avatar, p.frame, p.progress into v_row
    from public.profiles p where lower(p.username) = lower(p_username) and p.username is not null;
  if not found then raise exception 'not_found'; end if;
  v_level := public._level_of_xp(coalesce((v_row.progress ->> 'xp')::numeric, 0));
  return jsonb_build_object(
    'name', v_row.username,
    'avatar', public._avatar_ref(v_row.avatar),
    'level', v_level,
    'frame', public._frame_for(v_row.frame, v_level)
  );
end $$;
