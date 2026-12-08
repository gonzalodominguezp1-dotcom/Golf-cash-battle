-- Respaldo de producción (2026-12-08), antes de aplicar welcome_tutorial, skins_rivales, premios_por_puesto, volver_a_jugar_sala y sala_grupo.
-- Para volver atrás una función: ejecutar su bloque. Las que no salen aquí no existían (se crean nuevas).

-- _level_of_xp(p_xp numeric)
CREATE OR REPLACE FUNCTION public._level_of_xp(p_xp numeric)
 RETURNS integer
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select 1 + floor((sqrt(36100 + 40 * floor(greatest(p_xp, 0))) - 190) / 20)::int
$function$;

-- _party_leave(p_uid uuid)
CREATE OR REPLACE FUNCTION public._party_leave(p_uid uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_p uuid;
  v_next uuid;
begin
  delete from public.party_members where user_id = p_uid returning party_id into v_p;
  if v_p is null then return; end if;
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
end $function$;

-- _settle_tournament(p_t uuid)
CREATE OR REPLACE FUNCTION public._settle_tournament(p_t uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_t public.tournaments;
  v_n int;
  v_holes int;
  v_best int;
  v_best_tb numeric;
  v_winners int;
  v_share numeric;
  v_tier text;
  v_lim int := coalesce((public._cfg('hole_time_limit'))::int, 20) * 120;
  v_first int;
  e record;
begin
  select * into v_t from public.tournaments where id = p_t for update;
  if not found or v_t.status <> 'open' then return false; end if;
  -- la sala aÃºn estÃ¡ llenÃ¡ndose
  if v_t.starts_at is not null and now() < v_t.starts_at then return false; end if;
  -- se cierra cuando no queda nadie que pueda terminar
  if exists (select 1 from public.tournament_entries pe where pe.tournament_id = p_t and public._entry_pending(pe)) then
    return false;
  end if;

  select name into v_tier from public.tiers where id = v_t.tier_id;

  -- quien entrÃ³ pero nunca empezÃ³ a jugar (cerrÃ³ la app en la sala): fuera y se le devuelve
  for e in select * from public.tournament_entries
           where tournament_id = p_t and left_at is null and started_at is null and finished_at is null loop
    update public.tournament_entries set left_at = now(), seat = -1 - seat where id = e.id;
    if v_t.entry_fee > 0 then
      perform public._apply_tx(e.user_id, 'refund', v_t.entry_fee, 'DevoluciÃ³n ' || v_tier || ': no llegaste a jugar', null);
    end if;
  end loop;

  select count(*) into v_n from public.tournament_entries where tournament_id = p_t and left_at is null;
  v_holes := array_length(v_t.courses, 1);

  -- contador: en cada hoyo, quien emboca mÃ¡s de hole_time_limit segundos
  -- despuÃ©s del mÃ¡s rÃ¡pido queda descalificado y se apunta el mÃ¡ximo
  for h in 0 .. v_holes - 1 loop
    select min(th.sunk_tick) into v_first
      from public.tournament_holes th join public.tournament_entries x on x.id = th.entry_id
      where x.tournament_id = p_t and x.left_at is null and th.hole = h;
    if v_first is null then continue; end if;
    update public.tournament_holes th set strokes = public._course_max(v_t.courses[h + 1]), dq = true
      from public.tournament_entries x
      where x.id = th.entry_id and x.tournament_id = p_t and x.left_at is null
        and th.hole = h and not th.dq and th.sunk_tick > v_first + v_lim;
    update public.tournament_entries x set scores[h + 1] = public._course_max(v_t.courses[h + 1])
      from public.tournament_holes th
      where th.entry_id = x.id and th.hole = h and th.dq and x.tournament_id = p_t and x.left_at is null;
  end loop;
  update public.tournament_entries
    set total = (select coalesce(sum(s), 0) from unnest(scores) s)
    where tournament_id = p_t and left_at is null;

  -- quien no terminÃ³ (se quedÃ³ sin tiempo o se desconectÃ³) se lleva el mÃ¡ximo en lo que le falte
  update public.tournament_entries
    set scores = scores || public._max_tail(v_t.courses, coalesce(array_length(scores, 1), 0)),
        total = total + (select coalesce(sum(s), 0) from unnest(public._max_tail(v_t.courses, coalesce(array_length(scores, 1), 0))) s),
        finished_at = now()
    where tournament_id = p_t and left_at is null and finished_at is null;

  if v_n < 2 then
    -- nadie real contra quien jugar (solo bots o nadie): se devuelve la entrada
    for e in select * from public.tournament_entries where tournament_id = p_t and left_at is null loop
      if v_t.entry_fee > 0 then
        perform public._apply_tx(e.user_id, 'refund', v_t.entry_fee, 'DevoluciÃ³n ' || v_tier || ': no hubo rivales', null);
      end if;
      update public.tournament_entries set position = 1 where id = e.id;
    end loop;
    update public.tournaments set status = 'cancelled', settled_at = now() where id = p_t;
    return true;
  end if;

  update public.tournaments set
    pot = v_t.entry_fee * v_n,
    commission = round(v_t.entry_fee * v_n * (public._cfg('commission'))::numeric, 2)
    where id = p_t returning * into v_t;
  update public.tournaments set prize = pot - commission where id = p_t returning * into v_t;

  -- menos golpes gana; entre los empatados en cabeza, el desempate mÃ¡s cercano
  select min(total) into v_best from public.tournament_entries where tournament_id = p_t and left_at is null;
  select min(coalesce(tiebreak, 1e6)) into v_best_tb from public.tournament_entries
    where tournament_id = p_t and left_at is null and total = v_best;
  select count(*) into v_winners from public.tournament_entries
    where tournament_id = p_t and left_at is null and total = v_best and coalesce(tiebreak, 1e6) = v_best_tb;
  v_share := round(v_t.prize / v_winners, 2);

  update public.tournament_entries p set
    position = r.pos,
    payout = case when p.total = v_best and coalesce(p.tiebreak, 1e6) = v_best_tb then v_share else 0 end
  from (
    select id, rank() over (order by total, case when total = v_best then coalesce(tiebreak, 1e6) else 0 end) pos
    from public.tournament_entries where tournament_id = p_t and left_at is null
  ) r
  where r.id = p.id;

  for e in select * from public.tournament_entries where tournament_id = p_t and payout > 0 loop
    perform public._apply_tx(e.user_id, 'prize', e.payout, 'Premio ' || v_tier, null);
  end loop;
  update public.tournaments set status = 'settled', settled_at = now() where id = p_t;
  return true;
end $function$;

-- _tournament_json(p_t uuid, p_uid uuid)
CREATE OR REPLACE FUNCTION public._tournament_json(p_t uuid, p_uid uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
        'avatar', pr.avatar,
        'frame', public._frame_for(pr.frame, public._level_of_xp(coalesce((pr.progress ->> 'xp')::numeric, 0))),
        'holes_played', coalesce(array_length(e.scores, 1), 0),
        'started', e.started_at is not null,
        'finished', e.finished_at is not null,
        'online', public._entry_pending(e) or e.finished_at is not null,
        -- de los demÃ¡s solo se ven los hoyos que tÃº ya has jugado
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
$function$;

-- my_party()
CREATE OR REPLACE FUNCTION public.my_party()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_p public.parties;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  select p.* into v_p from public.parties p join public.party_members m on m.party_id = p.id where m.user_id = v_uid;
  return jsonb_build_object(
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
end $function$;

-- party_invite(p_username text)
CREATE OR REPLACE FUNCTION public.party_invite(p_username text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
end $function$;

-- party_respond(p_party uuid, p_accept boolean)
CREATE OR REPLACE FUNCTION public.party_respond(p_party uuid, p_accept boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  perform 1 from public.parties where id = p_party for update;
  delete from public.party_invites where party_id = p_party and user_id = v_uid;
  if not found then raise exception 'invite_not_found'; end if;
  if p_accept then
    if (select count(*) from public.party_members where party_id = p_party) >= (public._cfg('party_size'))::int then
      raise exception 'party_full';
    end if;
    perform public._party_leave(v_uid);
    insert into public.party_members (user_id, party_id) values (v_uid, p_party);
    update public.party_members set ready = false where party_id = p_party;
    update public.parties set last_error = null, updated_at = now() where id = p_party;
  end if;
  return public.my_party();
end $function$;
