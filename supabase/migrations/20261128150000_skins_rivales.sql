-- Skins de los rivales en partida: cada jugador de `_tournament_json` lleva su skin equipada y su instancia,
-- solo lo que hace falta para pintarla: { id, seed }. Se lee de `profiles.progress` y se valida aquí: la skin
-- tiene que estar desbloqueada (con instancia en `progress.inventory`, ver 20261026120000_skin_inventory.sql);
-- si no, o si no hay nada, `classic`. Nunca email, saldo, KYC, contadores ni nada más.
-- Amplía la versión de 20261125120000_avatares_publicos.sql (avatar y marco siguen igual).
-- `create or replace`: la firma no cambia y los grants se conservan (función interna, sin grants a clientes).

-- 1) Skin pública a partir del progreso guardado.
create or replace function public._public_skin(p_progress jsonb)
returns jsonb language plpgsql immutable security definer set search_path = '' as $$
declare
  v_inv jsonb := case when jsonb_typeof(p_progress -> 'inventory') = 'object' then p_progress -> 'inventory' else '{}'::jsonb end;
  v_id text := case when jsonb_typeof(p_progress -> 'equipped') = 'string' then p_progress ->> 'equipped' end;
  v_seed jsonb;
begin
  if v_id is null or length(v_id) < 1 or length(v_id) > 32 then v_id := 'classic'; end if;
  -- desbloqueada = tiene instancia en el inventario (el cliente la crea al desbloquearla); classic es de serie
  if v_id <> 'classic' and jsonb_typeof(v_inv -> v_id) is distinct from 'object' then v_id := 'classic'; end if;
  v_seed := v_inv -> v_id -> 'seed';
  return jsonb_build_object('id', v_id, 'seed',
    case when jsonb_typeof(v_seed) = 'number'
         then least(999, greatest(0, floor((v_inv -> v_id ->> 'seed')::numeric)))::int
         else 0 end);
end $$;

revoke all on function public._public_skin(jsonb) from public, anon, authenticated;

-- 2) Jugadores de una partida o torneo: lo de antes (avatar y marco incluidos) más la skin.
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
        'avatar', pr.avatar,
        'frame', public._frame_for(pr.frame, public._level_of_xp(coalesce((pr.progress ->> 'xp')::numeric, 0))),
        -- skin equipada pública: { id, seed } validada con el inventario (bots y desconocidas: classic)
        'skin', public._public_skin(pr.progress),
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
