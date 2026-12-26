-- Se retiran del sorteo Zigzag (0), Bloques (2), La Herradura (5), Molinos de Noche (9), Las Tuberías (10),
-- El Molino del Prado (12), El Abismo (13) y Cyberpunk2078 (14). Sus posiciones quedan vacías (null en COURSE_SLOTS
-- de courses.js): no se renumera nada, así que course_count sigue igual y el historial no cambia.
-- La lista es la completa (incluye los siete retirados en 20261221120000). _new_tournament y _tiebreak_draw ya la leen.
--
-- Va a la vez que el despliegue del juego y de la función submit-hole.

insert into public.app_config (key, value) values ('retired_courses', '[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 13, 14, 18]')
on conflict (key) do update set value = excluded.value;

-- Las partidas que sigan abiertas con un hoyo retirado ya no se pueden jugar: se anulan y se devuelve la entrada.
do $$
declare t record; e record;
begin
  for t in
    select q.id, q.entry_fee, r.name from public.tournaments q join public.tiers r on r.id = q.tier_id
    where q.status = 'open' and (q.courses && array[0, 2, 5, 9, 10, 12, 13, 14]
      -- o con el desempate ya sorteado en uno de ellos
      or exists (select 1 from public.tiebreak_draws d where d.tournament_id = q.id and d.course_index = any (array[0, 2, 5, 9, 10, 12, 13, 14])))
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
