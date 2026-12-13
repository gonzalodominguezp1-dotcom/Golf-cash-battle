-- Premios por puesto (R6): el 3.º recupera su entrada menos comisión, el 2.º gana un 30 % más
-- menos comisión y el 1.º se lleva el resto del bote neto. Con menos de 4 jugadores, todo al 1.º.
-- Los empatados se reparten a partes iguales los premios de los puestos que ocupan; los céntimos
-- sobrantes se los queda la plataforma. Solo cambia el bloque de reparto de `_settle_tournament`
-- (copia de la última definición, 20261105120000_temple_online.sql); el resto es idéntico.
-- Nota: `_cfg('commission')` debe coincidir con PLATFORM_COMMISSION de src/config.js.

create or replace function public._settle_tournament(p_t uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_t public.tournaments;
  v_n int;
  v_holes int;
  v_best int;
  v_best_tb numeric;
  v_ec bigint;      -- entrada en céntimos
  v_pot_c bigint;   -- bote en céntimos
  v_net_c bigint;   -- bote menos comisión, en céntimos
  v_p1 bigint;      -- premio del 1.º, 2.º y 3.º en céntimos
  v_p2 bigint;
  v_p3 bigint;
  v_comm numeric := (public._cfg('commission'))::numeric;
  v_paid numeric;
  v_tier text;
  v_lim int := coalesce((public._cfg('hole_time_limit'))::int, 20) * 120;
  v_first int;
  e record;
begin
  select * into v_t from public.tournaments where id = p_t for update;
  if not found or v_t.status <> 'open' then return false; end if;
  -- la sala aún está llenándose
  if v_t.starts_at is not null and now() < v_t.starts_at then return false; end if;
  -- se cierra cuando no queda nadie que pueda terminar
  if exists (select 1 from public.tournament_entries pe where pe.tournament_id = p_t and public._entry_pending(pe)) then
    return false;
  end if;

  select name into v_tier from public.tiers where id = v_t.tier_id;

  -- quien entró pero nunca empezó a jugar (cerró la app en la sala): fuera y se le devuelve
  for e in select * from public.tournament_entries
           where tournament_id = p_t and left_at is null and started_at is null and finished_at is null loop
    update public.tournament_entries set left_at = now(), seat = -1 - seat where id = e.id;
    if v_t.entry_fee > 0 then
      perform public._apply_tx(e.user_id, 'refund', v_t.entry_fee, 'Devolución ' || v_tier || ': no llegaste a jugar', null);
    end if;
  end loop;

  select count(*) into v_n from public.tournament_entries where tournament_id = p_t and left_at is null;
  v_holes := array_length(v_t.courses, 1);

  -- contador: en cada hoyo, quien emboca más de hole_time_limit segundos
  -- después del más rápido queda descalificado y se apunta el máximo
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

  -- quien no terminó (se quedó sin tiempo o se desconectó) se lleva el máximo en lo que le falte
  update public.tournament_entries
    set scores = scores || public._max_tail(v_t.courses, coalesce(array_length(scores, 1), 0)),
        total = total + (select coalesce(sum(s), 0) from unnest(public._max_tail(v_t.courses, coalesce(array_length(scores, 1), 0))) s),
        finished_at = now()
    where tournament_id = p_t and left_at is null and finished_at is null;

  if v_n < 2 then
    -- nadie real contra quien jugar (solo bots o nadie): se devuelve la entrada
    for e in select * from public.tournament_entries where tournament_id = p_t and left_at is null loop
      if v_t.entry_fee > 0 then
        perform public._apply_tx(e.user_id, 'refund', v_t.entry_fee, 'Devolución ' || v_tier || ': no hubo rivales', null);
      end if;
      update public.tournament_entries set position = 1 where id = e.id;
    end loop;
    update public.tournaments set status = 'cancelled', settled_at = now() where id = p_t;
    return true;
  end if;

  -- reparto por puestos (R6), en céntimos enteros. Mismas reglas que settleCents en src/config.js:
  -- `_cfg('commission')` debe valer lo mismo que PLATFORM_COMMISSION; 0.3 y 4 son
  -- SECOND_PLACE_BONUS y MIN_PLAYERS_FOR_PLACES.
  -- v_n cuenta solo entradas reales que pagaron (left_at is null); los bots no tienen entrada.
  v_ec := round(v_t.entry_fee * 100);
  v_pot_c := v_ec * v_n;
  v_net_c := v_pot_c - round(v_pot_c * v_comm);
  if v_n >= 4 then
    v_p3 := v_ec - round(v_ec * v_comm);
    v_p2 := v_ec + round(v_ec * 0.3) - round(v_ec * v_comm);
    v_p1 := v_net_c - v_p2 - v_p3;
  else
    -- con menos de 4 el reparto por puestos rompe el orden: todo el bote neto al 1.º
    v_p1 := v_net_c;
    v_p2 := 0;
    v_p3 := 0;
  end if;
  update public.tournaments set pot = v_t.entry_fee * v_n where id = p_t returning * into v_t;

  -- menos golpes gana; entre los empatados en cabeza, el desempate más cercano
  select min(total) into v_best from public.tournament_entries where tournament_id = p_t and left_at is null;
  select min(coalesce(tiebreak, 1e6)) into v_best_tb from public.tournament_entries
    where tournament_id = p_t and left_at is null and total = v_best;

  -- un grupo empatado en los puestos k..k+m-1 se reparte a partes iguales la suma de los premios
  -- de esos puestos (los puestos mayores de 3 valen 0); el céntimo que no se puede dividir se queda la plataforma
  update public.tournament_entries p set
    position = r.pos,
    payout = floor(
      (select coalesce(sum(case s when 1 then v_p1 when 2 then v_p2 when 3 then v_p3 else 0 end), 0)
         from generate_series(r.pos, r.pos + r.m - 1) s)::numeric / r.m
    ) / 100
  from (
    select q.id, q.pos, (count(*) over (partition by q.pos))::bigint m
    from (
      select id, rank() over (order by total, case when total = v_best then coalesce(tiebreak, 1e6) else 0 end) pos
      from public.tournament_entries where tournament_id = p_t and left_at is null
    ) q
  ) r
  where r.id = p.id;

  -- prize = lo pagado a los jugadores; commission = lo que se queda la plataforma (incluidos los céntimos sobrantes)
  select coalesce(sum(payout), 0) into v_paid from public.tournament_entries where tournament_id = p_t and left_at is null;
  update public.tournaments set prize = v_paid, commission = pot - v_paid where id = p_t returning * into v_t;

  for e in select * from public.tournament_entries where tournament_id = p_t and payout > 0 loop
    perform public._apply_tx(e.user_id, 'prize', e.payout, 'Premio ' || v_tier, null);
  end loop;
  update public.tournaments set status = 'settled', settled_at = now() where id = p_t;
  return true;
end $$;

revoke all on function public._settle_tournament(uuid) from public, anon, authenticated;
