-- La Ruleta (31) entra en las partidas de mesa con un máximo de 8 golpes. Se sortean 17 mapas (course_count cuenta
-- posiciones: 32, con las 15 retiradas).
--
-- El hoyo es un número de 0 a 36 que sortea el servidor, uno por partida y hoyo, igual para toda la mesa. Cada jugador
-- elige franja (0: el 0; 1: 1-12; 2: 13-24; 3: 25-36), que decide dónde sale. Como saber el número antes de elegir sería
-- ventaja, solo se revela cuando ya no queda nadie por elegir o se acaba el plazo; desde entonces, a quien no eligió le
-- toca una franja al azar. Así tampoco sirve que una cuenta le cuente el número a otra de la misma mesa.
--
-- Va después de publicar la web y submit-hole: así nadie recibe el hoyo con una versión anterior.

create table if not exists public.roulette_draws (
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  hole int not null,
  number int not null check (number between 0 and 36),
  opened_at timestamptz not null default now(),
  revealed_at timestamptz,
  primary key (tournament_id, hole)
);
create table if not exists public.roulette_picks (
  tournament_id uuid not null,
  hole int not null,
  entry_id uuid not null references public.tournament_entries(id) on delete cascade,
  zone int not null check (zone between 0 and 3),
  auto boolean not null default false,
  primary key (tournament_id, hole, entry_id),
  foreign key (tournament_id, hole) references public.roulette_draws(tournament_id, hole) on delete cascade
);
-- nadie las lee directo (sin políticas): solo con las funciones de abajo
alter table public.roulette_draws enable row level security;
alter table public.roulette_picks enable row level security;
revoke all on public.roulette_draws, public.roulette_picks from public, anon, authenticated;

insert into public.app_config (key, value) values ('roulette_course', '31'), ('roulette_pick_seconds', '20')
on conflict (key) do update set value = excluded.value;

-- Entero uniforme de 0 a n-1 (n <= 256) con azar criptográfico: el primer byte de un uuid v4 es aleatorio, y los
-- valores del final que no caben en un múltiplo de n se descartan (sin sesgo).
create or replace function public._fair_int(p_n int)
returns int language plpgsql volatile set search_path = '' as $$
declare v int;
begin
  loop
    v := get_byte(decode(replace(gen_random_uuid()::text, '-', ''), 'hex'), 0);
    exit when v < (256 / p_n) * p_n;
  end loop;
  return v % p_n;
end $$;
revoke all on function public._fair_int(int) from public, anon, authenticated;

-- La mesa de La Ruleta vista por el jugador. Con p_zone apunta su franja (la primera vale; después no cambia).
-- Devuelve { zone, left, number, zones }: number y zones ({ asiento: franja }) solo cuando ya se ha revelado.
create or replace function public.roulette_table(p_t uuid, p_hole int, p_zone int default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_t public.tournaments;
  v_e public.tournament_entries;
  v_d public.roulette_draws;
  v_n int;
  v_course int;
  v_secs int := coalesce((public._cfg('roulette_pick_seconds'))::int, 20);
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if p_zone is not null and p_zone not between 0 and 3 then raise exception 'bad_request'; end if;
  -- toda la mesa pasa de uno en uno: nadie elige mientras otro revela
  select * into v_t from public.tournaments where id = p_t for update;
  if not found then raise exception 'match_not_found'; end if;
  select * into v_e from public.tournament_entries where tournament_id = p_t and user_id = v_uid and left_at is null;
  if not found then raise exception 'match_not_found'; end if;
  if v_t.status <> 'open' or v_e.finished_at is not null then raise exception 'match_closed'; end if;
  if v_e.started_at is null then raise exception 'not_started'; end if;
  if now() > v_e.deadline + interval '2 minutes' then raise exception 'time_up'; end if;
  -- solo el hoyo que le toca jugar ahora: no se puede mirar el de más adelante
  v_n := array_length(v_t.courses, 1);
  if p_hole is distinct from coalesce(array_length(v_e.scores, 1), 0) then raise exception 'wrong_hole'; end if;
  v_course := case when p_hole < v_n then v_t.courses[p_hole + 1] else public._tiebreak_draw(p_t) end;
  if v_course is distinct from (public._cfg('roulette_course'))::int then raise exception 'wrong_hole'; end if;

  -- preguntar por la mesa cuenta como estar conectado: así nadie revela sin esperarle
  update public.tournament_entries set last_seen = now() where id = v_e.id;

  insert into public.roulette_draws (tournament_id, hole, number) values (p_t, p_hole, public._fair_int(37))
    on conflict (tournament_id, hole) do nothing;
  select * into v_d from public.roulette_draws where tournament_id = p_t and hole = p_hole for update;

  if v_d.revealed_at is null then
    if p_zone is not null and now() < v_d.opened_at + make_interval(secs => v_secs) then
      insert into public.roulette_picks (tournament_id, hole, entry_id, zone) values (p_t, p_hole, v_e.id, p_zone)
        on conflict do nothing;
    end if;
    -- se revela con el plazo vencido o si no falta nadie conectado que vaya a jugar este hoyo (en el desempate, los
    -- empatados en cabeza)
    if now() >= v_d.opened_at + make_interval(secs => v_secs) or not exists (
      select 1 from public.tournament_entries o
      where o.tournament_id = p_t and public._entry_pending(o)
        and coalesce(array_length(o.scores, 1), 0) <= p_hole
        and (p_hole < v_n or o.total = (
          select min(m.total) from public.tournament_entries m where m.tournament_id = p_t and m.left_at is null))
        and not exists (select 1 from public.roulette_picks k
                        where k.tournament_id = p_t and k.hole = p_hole and k.entry_id = o.id)
    ) then
      update public.roulette_draws set revealed_at = now() where tournament_id = p_t and hole = p_hole returning * into v_d;
      -- quien no eligió a tiempo: franja al azar, ya decidida para que todos vean lo mismo
      insert into public.roulette_picks (tournament_id, hole, entry_id, zone, auto)
        select p_t, p_hole, o.id, public._fair_int(4), true from public.tournament_entries o
        where o.tournament_id = p_t and o.left_at is null and o.finished_at is null
          and coalesce(array_length(o.scores, 1), 0) <= p_hole
        on conflict do nothing;
    end if;
  end if;

  return jsonb_build_object(
    'zone', (select k.zone from public.roulette_picks k where k.tournament_id = p_t and k.hole = p_hole and k.entry_id = v_e.id),
    'left', greatest(0, ceil(extract(epoch from v_d.opened_at + make_interval(secs => v_secs) - now())))::int,
    'number', case when v_d.revealed_at is not null then v_d.number end,
    'zones', case when v_d.revealed_at is not null then (
      select jsonb_object_agg(o.seat::text, k.zone) from public.roulette_picks k
      join public.tournament_entries o on o.id = k.entry_id
      where k.tournament_id = p_t and k.hole = p_hole and o.left_at is null) end
  );
end $$;
revoke all on function public.roulette_table(uuid, int, int) from public, anon;
grant execute on function public.roulette_table(uuid, int, int) to authenticated;

-- Con qué repite los golpes submit-hole: { zone, number } de ese jugador, o null si aún no se ha revelado.
create or replace function public._roulette_play(p_t uuid, p_hole int, p_user uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('zone', k.zone, 'number', d.number)
  from public.roulette_draws d
  join public.roulette_picks k on k.tournament_id = d.tournament_id and k.hole = d.hole
  join public.tournament_entries e on e.id = k.entry_id
  where d.tournament_id = p_t and d.hole = p_hole and d.revealed_at is not null
    and e.user_id = p_user and e.left_at is null
$$;
revoke all on function public._roulette_play(uuid, int, uuid) from public, anon, authenticated;
grant execute on function public._roulette_play(uuid, int, uuid) to service_role;

update public.app_config set value = value || '{"31":8}'::jsonb where key = 'course_max_strokes';
update public.app_config set value = '32'::jsonb where key = 'course_count';
