-- Skins de los rivales en partida: cada jugador de `_tournament_json` lleva su skin equipada y su instancia,
-- solo lo que hace falta para pintarla: { id, seed }. Se lee de `profiles.progress` y se valida aquí:
--  * Colección `ranking` (rank_*): solo si el jugador tiene el premio en `public.ranking_awards` (lo concede el
--    servidor al cerrar el periodo; el cliente no puede escribirlo).
--  * Colección `prestigio` (prestigio_*): solo si el nivel de la XP guardada en el servidor
--    (`public._level_of_xp`, la misma curva que el cliente) llega al que pide la skin.
--  * El resto (huevo_mio incluido): que tenga instancia en `progress.inventory` (20261026120000_skin_inventory.sql).
--  * Si no se cumple, o no hay nada: `classic`. Un id rank_*/prestigio_* que no está en la lista: `classic`.
-- Lo que NO se valida (el cliente manda la XP y el inventario en `save_progress`):
--  * El primer guardado de `save_progress` no tiene tope de XP: una cuenta nueva puede publicar
--    `prestigio_platino` de una vez.
--  * El inventario admite hasta 64 claves nuevas por guardado sin validar el desbloqueo, así que `huevo_mio`
--    u otras skins que no son de estatus se pueden lucir sin ganarlas.
--  * Ranking sí queda cerrado.
-- Lectura de `ranking_awards`: depende de que el dueño de `_tournament_json` (postgres) pueda hacer SELECT sobre
-- ella (security definer; `_public_skin` no es security definer y lee con ese rol).
-- Nunca email, saldo, KYC, contadores ni nada más.
-- Amplía la versión de 20261125120000_avatares_publicos.sql (avatar y marco siguen igual).
-- `create or replace`: la firma de _tournament_json no cambia y se conservan los grants (función interna).

-- 0) Nivel de una XP, acotado: el cast a int de una XP enorme (p. ej. 1e20, que `save_progress` acepta en el
--    primer guardado) lanzaba «integer out of range» y tumbaba `_tournament_json` de toda la mesa (y la línea
--    `frame`, que ya existía). Misma firma, tipo, volatilidad, search_path y grants que 20261103120000_xp_curve.sql;
--    misma curva, solo se acota la entrada. Para XP normales el resultado es idéntico.
create or replace function public._level_of_xp(p_xp numeric)
returns int language sql immutable set search_path = '' as $$
  select 1 + floor((sqrt(36100 + 40 * floor(least(greatest(coalesce(p_xp, 0), 0), 1e12))) - 190) / 20)::int
$$;

revoke all on function public._level_of_xp(numeric) from public, anon, authenticated;

-- 1) Skin pública a partir del progreso guardado y de los premios del jugador (p_uid; null: bot, solo classic).
--    Sin security definer: solo la llama _tournament_json (security definer), así que ya lee como su dueño.
--    Si alguien la llamara con otro rol, RLS de ranking_awards la deja sin premios: classic (falla cerrada).
drop function if exists public._public_skin(jsonb);
create or replace function public._public_skin(p_progress jsonb, p_uid uuid)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  v_inv jsonb := case when jsonb_typeof(p_progress -> 'inventory') = 'object' then p_progress -> 'inventory' else '{}'::jsonb end;
  v_id text := case when jsonb_typeof(p_progress -> 'equipped') = 'string' then p_progress ->> 'equipped' end;
  -- XP con cast seguro: si no es un número, 0 (nunca lanza)
  v_xp numeric := case when jsonb_typeof(p_progress -> 'xp') = 'number' then (p_progress ->> 'xp')::numeric else 0 end;
  -- premio de ranking que pide cada skin de la colección ranking (src/progress/skins.js, retos rank*)
  v_award text;
  -- nivel que pide cada skin de la colección prestigio (retos prestige*)
  v_level int;
  v_seed jsonb;
begin
  if p_uid is null or v_id is null or length(v_id) < 1 or length(v_id) > 32 then v_id := 'classic'; end if;
  v_award := case v_id
    when 'rank_semanal' then 'weekly_top10'
    when 'rank_semanal_oro' then 'weekly_first'
    when 'rank_mensual' then 'monthly_top10'
    when 'rank_mensual_oro' then 'monthly_first'
    when 'rank_historico' then 'hist_top100'
  end;
  v_level := case v_id
    when 'prestigio_bronce' then 25
    when 'prestigio_plata' then 50
    when 'prestigio_oro' then 75
    when 'prestigio_platino' then 100
  end;
  if v_award is not null then
    -- ranking: el premio lo da el servidor
    if not exists (select 1 from public.ranking_awards a where a.user_id = p_uid and a.kind = v_award) then
      v_id := 'classic';
    end if;
  elsif v_level is not null then
    -- prestigio: el nivel de la XP guardada
    if public._level_of_xp(v_xp) < v_level then v_id := 'classic'; end if;
  elsif v_id like 'rank\_%' or v_id like 'prestigio\_%' then
    -- de esas colecciones pero sin regla aquí: no se publica
    v_id := 'classic';
  elsif v_id <> 'classic' and jsonb_typeof(v_inv -> v_id) is distinct from 'object' then
    -- el resto: desbloqueada = tiene instancia en el inventario (el cliente la crea al desbloquearla)
    v_id := 'classic';
  end if;
  v_seed := v_inv -> v_id -> 'seed';
  return jsonb_build_object('id', v_id, 'seed',
    case when jsonb_typeof(v_seed) = 'number'
         then least(999, greatest(0, floor((v_inv -> v_id ->> 'seed')::numeric)))::int
         else 0 end);
end $$;

revoke all on function public._public_skin(jsonb, uuid) from public, anon, authenticated;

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
