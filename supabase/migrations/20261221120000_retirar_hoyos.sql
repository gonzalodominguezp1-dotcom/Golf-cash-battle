-- Se retiran del sorteo los hoyos Turbo (1), El Portal (3), Molinos (4), Looping Neón (6), Doble Looping (7),
-- Tubos Neón (8) y La Selva Esmeralda (18). Sus posiciones quedan vacías (null en COURSE_SLOTS de courses.js): no se
-- renumera nada, así que course_count sigue igual y el historial de partidas no cambia.
--
-- Va a la vez que el despliegue del juego y de la función submit-hole (que además puntúa el desempate, ahora un hoyo
-- en un mapa al azar, en la columna tiebreak de siempre).

insert into public.app_config (key, value) values ('retired_courses', '[1, 3, 4, 6, 7, 8, 18]')
on conflict (key) do update set value = excluded.value;

create or replace function public._new_tournament(p_tier text, p_rematch uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_tier public.tiers;
  v_courses int[];
  v_t uuid;
  v_start timestamptz := now() + make_interval(secs => coalesce((public._cfg('live_fill_seconds'))::int, 15));
begin
  select * into v_tier from public.tiers where id = p_tier;
  select array_agg(c order by c) into v_courses
    from (select c from generate_series(0, (public._cfg('course_count'))::int - 1) c
          where not coalesce(public._cfg('retired_courses'), '[]'::jsonb) @> to_jsonb(c)
          order by random() limit (public._cfg('holes_per_match'))::int) s;
  insert into public.tournaments (tier_id, entry_fee, courses, seats, closes_at, starts_at, rematch_of)
    values (v_tier.id, v_tier.entry_fee, v_courses, (public._cfg('players_per_match'))::int, v_start, v_start, p_rematch)
    returning id into v_t;
  return v_t;
end $$;

revoke all on function public._new_tournament(text, uuid) from public, anon, authenticated;

-- Las partidas que sigan abiertas con un hoyo retirado ya no se pueden jugar: se anulan y se devuelve la entrada.
do $$
declare t record; e record;
begin
  for t in
    select q.id, q.entry_fee, r.name from public.tournaments q join public.tiers r on r.id = q.tier_id
    where q.status = 'open' and q.courses && array[1, 3, 4, 6, 7, 8, 18]
    for update of q
  loop
    for e in select * from public.tournament_entries where tournament_id = t.id and left_at is null loop
      if t.entry_fee > 0 then
        perform public._apply_tx(e.user_id, 'refund', t.entry_fee, 'Devolución ' || t.name || ': se ha retirado un hoyo', null);
      end if;
      update public.tournament_entries set position = 1, finished_at = coalesce(finished_at, now()) where id = e.id;
    end loop;
    update public.tournaments set status = 'cancelled', settled_at = now() where id = t.id;
  end loop;
end $$;
