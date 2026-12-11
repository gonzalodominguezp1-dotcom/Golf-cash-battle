-- Perfil público de otro jugador y reportes de jugadores (menú de la tarjeta de la Sala).
-- public_profile(p_username): solo campos públicos (nombre, avatar, marco, nivel). Nunca email, id, monedero ni KYC.
-- report_player(p_username, p_reason, p_note): guarda un reporte; un reporte por par y día, y tope diario por persona.

create table if not exists public.player_reports (
  id bigint generated always as identity primary key,
  reporter_id uuid not null references auth.users(id) on delete cascade,
  reported_id uuid not null references auth.users(id) on delete cascade,
  reason text not null check (reason in ('harassment', 'cheating', 'inappropriate_name', 'other')),
  note text not null default '' check (char_length(note) <= 500),
  created_at timestamptz not null default now(),
  created_day date not null default current_date,
  check (reporter_id <> reported_id),
  -- anti-spam: un reporte por par reporter/reported y día
  unique (reporter_id, reported_id, created_day)
);
create index if not exists player_reports_reported_idx on public.player_reports (reported_id, created_at desc);

-- RLS activada y sin políticas: los usuarios normales no leen ni escriben la tabla; solo las funciones definer de abajo.
alter table public.player_reports enable row level security;
revoke all on table public.player_reports from public, anon, authenticated;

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
    'avatar', v_row.avatar,
    'level', v_level,
    'frame', public._frame_for(v_row.frame, v_level)
  );
end $$;

create or replace function public.report_player(p_username text, p_reason text, p_note text default '')
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_other uuid;
  v_note text := btrim(coalesce(p_note, ''));
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if p_reason is null or p_reason not in ('harassment', 'cheating', 'inappropriate_name', 'other') then raise exception 'bad_reason'; end if;
  if char_length(v_note) > 500 then raise exception 'note_too_long'; end if;
  if p_username is null or p_username !~ '^[A-Za-z0-9_]{3,16}$' then raise exception 'not_found'; end if;
  select id into v_other from public.profiles where lower(username) = lower(p_username);
  if v_other is null then raise exception 'not_found'; end if;
  if v_other = v_uid then raise exception 'cannot_report_self'; end if;
  if exists (select 1 from public.player_reports
              where reporter_id = v_uid and reported_id = v_other and created_day = current_date) then
    raise exception 'already_reported';
  end if;
  if not public._tester_quota('player_report', 10) then raise exception 'too_many_reports'; end if;
  insert into public.player_reports (reporter_id, reported_id, reason, note)
    values (v_uid, v_other, p_reason, v_note);
end $$;

revoke all on function public.public_profile(text), public.report_player(text, text, text) from public, anon;
grant execute on function public.public_profile(text), public.report_player(text, text, text) to authenticated;
