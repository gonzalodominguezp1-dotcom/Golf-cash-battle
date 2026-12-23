-- El mapa del desempate deja de salir de una cuenta pública del id: lo sortea el servidor y lo guarda aquí.
-- Nadie lo lee directo (RLS activado, sin políticas). Solo se revela con tiebreak_course, y solo cuando nadie de la
-- partida sigue jugando sus hoyos normales (o su plazo ha vencido): así no se puede salir a tiempo con un mapa malo.
-- Pool: los índices de course_count sin los retirados, el mismo que MATCH_COURSE_IDS en courses.js.
-- Quién bloquea: solo quien sigue conectado (last_seen reciente, como _entry_pending) y aún tiene hoyos normales a tiempo.
-- Un jugador desconectado no bloquea: el mapa no espera a su plazo. Quien vuelve tarde no recibe el mapa hasta terminar
-- sus hoyos normales (tiebreak_course y submit-hole lo exigen).

create table if not exists public.tiebreak_draws (
  tournament_id uuid primary key references public.tournaments(id) on delete cascade,
  course_index int not null,
  drawn_at timestamptz not null default now()
);
alter table public.tiebreak_draws enable row level security;

-- Sortea (una sola vez por torneo) y devuelve el índice. Falla con not_ready mientras haya alguien jugando.
create or replace function public._tiebreak_draw(p_t uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_c int;
  v_pool int[];
  v_courses int;
begin
  select course_index into v_c from public.tiebreak_draws where tournament_id = p_t;
  if found then return v_c; end if;

  select array_length(courses, 1) into v_courses from public.tournaments where id = p_t;
  if v_courses is null then raise exception 'match_not_found'; end if;
  -- alguien conectado aún jugando sus hoyos normales (y a tiempo, con el mismo margen que _record_timed_hole):
  -- todavía no se sortea ni se revela. Los desconectados no bloquean.
  if exists (
    select 1 from public.tournament_entries e
    where e.tournament_id = p_t and e.left_at is null
      and coalesce(array_length(e.scores, 1), 0) < v_courses
      and e.deadline + interval '2 minutes' > now()
      -- 90 s: el cliente manda latido (tournament_status) cada 4 s en partida en vivo; 90 s solo se pierden con una pestaña congelada
      and e.last_seen > now() - make_interval(secs => 90)
  ) then
    raise exception 'not_ready';
  end if;

  select array_agg(c order by c) into v_pool
  from generate_series(0, (public._cfg('course_count'))::int - 1) c
  where not (coalesce(public._cfg('retired_courses'), '[]'::jsonb) @> to_jsonb(c));

  v_c := v_pool[1 + floor(random() * array_length(v_pool, 1))::int];
  insert into public.tiebreak_draws (tournament_id, course_index) values (p_t, v_c)
    on conflict (tournament_id) do nothing;
  select course_index into v_c from public.tiebreak_draws where tournament_id = p_t;
  return v_c;
end $$;

revoke all on function public._tiebreak_draw(uuid) from public, anon, authenticated;

-- Lo que pide el cliente al empezar el desempate: solo si es jugador de esa partida y sin salir.
create or replace function public.tiebreak_course(p_t uuid)
returns int language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  -- solo quien ya terminó sus hoyos normales recibe el mapa (si vuelve tarde, espera a terminar)
  if not exists (
    select 1 from public.tournament_entries e
    join public.tournaments t on t.id = e.tournament_id
    where e.tournament_id = p_t and e.user_id = auth.uid() and e.left_at is null
      and coalesce(array_length(e.scores, 1), 0) >= array_length(t.courses, 1)
  ) then
    raise exception 'not_ready';
  end if;
  return public._tiebreak_draw(p_t);
end $$;

revoke all on function public.tiebreak_course(uuid) from public, anon;
grant execute on function public.tiebreak_course(uuid) to authenticated;
