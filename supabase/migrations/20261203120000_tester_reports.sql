-- Entorno de testers: reportes de errores desde el juego y errores automáticos del navegador.
--
-- · bug_reports: lo que manda un tester con el botón «Reportar error» (texto, pasos, dispositivo,
--   estado de la partida, últimas líneas de consola). Las capturas van en bug_report_shots.
-- · client_errors: errores sin capturar del navegador, agrupados por huella y build (count suma
--   las repeticiones). Los manda cualquier pestaña, también la pantalla de entrada (sin sesión).
-- · Nadie lee estas tablas directamente (RLS sin políticas): se escribe con submit_bug_report y
--   log_client_error, con cupo diario, y se lee con las funciones admin_* del panel.
-- · No hay DROP ni DELETE: la migración solo añade.

create table public.bug_reports (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  user_id uuid references auth.users(id) on delete set null,
  kind text not null default 'bug' check (kind in ('bug', 'visual', 'control', 'rendimiento', 'idea', 'otro')),
  body text not null check (char_length(body) between 1 and 2000),
  steps text not null default '' check (char_length(steps) <= 2000),
  build text not null default '' check (char_length(build) <= 40),
  channel text not null default 'dev' check (channel in ('prod', 'beta', 'dev')),
  branch text not null default '' check (char_length(branch) <= 80),
  screen text not null default '' check (char_length(screen) <= 80),
  device jsonb not null default '{}'::jsonb check (pg_column_size(device) < 8000),
  game jsonb check (game is null or pg_column_size(game) < 16000),
  log jsonb not null default '[]'::jsonb check (pg_column_size(log) < 80000),
  errors jsonb not null default '[]'::jsonb check (pg_column_size(errors) < 40000),
  status text not null default 'new' check (status in ('new', 'seen', 'fixed', 'wontfix', 'duplicate')),
  admin_note text check (admin_note is null or char_length(admin_note) <= 1000)
);
create index bug_reports_status_idx on public.bug_reports (status, created_at desc);
alter table public.bug_reports enable row level security;

create table public.bug_report_shots (
  id bigint generated always as identity primary key,
  report_id bigint not null references public.bug_reports(id) on delete cascade,
  data text not null check (char_length(data) <= 700000 and data ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$')
);
create index bug_report_shots_report_idx on public.bug_report_shots (report_id);
alter table public.bug_report_shots enable row level security;

create table public.client_errors (
  id bigint generated always as identity primary key,
  fingerprint text not null check (fingerprint ~ '^[0-9a-f]{8}$'),
  build text not null default '' check (char_length(build) <= 40),
  channel text not null default 'dev' check (channel in ('prod', 'beta', 'dev')),
  kind text not null default 'error' check (kind in ('error', 'rejection', 'manual')),
  message text not null check (char_length(message) <= 500),
  stack text not null default '' check (char_length(stack) <= 4000),
  source text not null default '' check (char_length(source) <= 300),
  count int not null default 1,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  last_user uuid references auth.users(id) on delete set null,
  last_context jsonb not null default '{}'::jsonb check (pg_column_size(last_context) < 8000),
  status text not null default 'new' check (status in ('new', 'seen', 'fixed', 'wontfix')),
  unique (fingerprint, build)
);
create index client_errors_last_idx on public.client_errors (status, last_seen desc);
alter table public.client_errors enable row level security;

-- cupo diario por usuario (o por IP sin sesión): frena el spam sin guardar la IP en ninguna otra tabla
create table public.tester_quota (
  key text not null,
  day date not null default current_date,
  what text not null,
  n int not null default 0,
  primary key (key, day, what)
);
alter table public.tester_quota enable row level security;

-- Suma una al cupo de hoy y dice si aún cabe.
create or replace function public._tester_quota(p_what text, p_max int)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_key text;
  v_n int;
begin
  v_key := coalesce(auth.uid()::text,
    'ip:' || md5(coalesce(split_part(current_setting('request.headers', true)::json->>'x-forwarded-for', ',', 1), 'desconocida')));
  insert into public.tester_quota (key, day, what, n) values (v_key, current_date, p_what, 1)
  on conflict (key, day, what) do update set n = public.tester_quota.n + 1
  returning n into v_n;
  return v_n <= p_max;
end $$;

-- Reporte del botón «Reportar error». Hace falta sesión (también vale la de invitado). 30 al día.
create or replace function public.submit_bug_report(p jsonb, p_shots text[] default '{}')
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_id bigint;
  v_shot text;
begin
  if v_uid is null then raise exception 'not_signed_in'; end if;
  if not public._tester_quota('report', 30) then raise exception 'too_many_reports'; end if;
  if coalesce(array_length(p_shots, 1), 0) > 2 then raise exception 'too_many_shots'; end if;
  insert into public.bug_reports (user_id, kind, body, steps, build, channel, branch, screen, device, game, log, errors)
  values (
    v_uid,
    coalesce(nullif(p->>'kind', ''), 'otro'),
    left(coalesce(p->>'text', ''), 2000),
    left(coalesce(p->>'steps', ''), 2000),
    left(coalesce(p->>'build', ''), 40),
    coalesce(nullif(p->>'channel', ''), 'dev'),
    left(coalesce(p->>'branch', ''), 80),
    left(coalesce(p->>'screen', ''), 80),
    case when jsonb_typeof(p->'device') = 'object' then p->'device' else '{}'::jsonb end,
    case when jsonb_typeof(p->'game') = 'object' then p->'game' else null end,
    case when jsonb_typeof(p->'log') = 'array' then p->'log' else '[]'::jsonb end,
    case when jsonb_typeof(p->'errors') = 'array' then p->'errors' else '[]'::jsonb end
  )
  returning id into v_id;
  foreach v_shot in array coalesce(p_shots, '{}') loop
    insert into public.bug_report_shots (report_id, data) values (v_id, v_shot);
  end loop;
  return v_id;
end $$;

-- Error automático del navegador. Sin sesión también (pantalla de entrada). 200 al día por usuario o IP.
-- Si el cupo se acaba no falla: se ignora en silencio (el cliente no reintenta).
create or replace function public.log_client_error(p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public._tester_quota('error', 200) then return; end if;
  insert into public.client_errors (fingerprint, build, channel, kind, message, stack, source, last_user, last_context)
  values (
    p->>'fingerprint',
    left(coalesce(p->>'build', ''), 40),
    coalesce(nullif(p->>'channel', ''), 'dev'),
    coalesce(nullif(p->>'kind', ''), 'error'),
    left(coalesce(p->>'message', ''), 500),
    left(coalesce(p->>'stack', ''), 4000),
    left(coalesce(p->>'source', ''), 300),
    auth.uid(),
    case when jsonb_typeof(p->'context') = 'object' then p->'context' else '{}'::jsonb end
  )
  on conflict (fingerprint, build) do update set
    count = public.client_errors.count + 1,
    last_seen = now(),
    last_user = coalesce(excluded.last_user, public.client_errors.last_user),
    last_context = excluded.last_context,
    -- un error que se dio por arreglado y vuelve a salir en la misma build se reabre
    status = case when public.client_errors.status = 'fixed' then 'new' else public.client_errors.status end;
end $$;

-- ---------- panel de administración ----------

-- Números de la pestaña «Testers».
create or replace function public.admin_tester_summary()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._require_admin();
  return jsonb_build_object(
    'reports_new', (select count(*) from public.bug_reports where status = 'new'),
    'reports_open', (select count(*) from public.bug_reports where status in ('new', 'seen')),
    'reports_7d', (select count(*) from public.bug_reports where created_at > now() - interval '7 days'),
    'errors_new', (select count(*) from public.client_errors where status = 'new'),
    'errors_24h', (select coalesce(sum(count), 0) from public.client_errors where last_seen > now() - interval '24 hours'),
    'testers_7d', (select count(distinct user_id) from public.bug_reports where created_at > now() - interval '7 days')
  );
end $$;

-- Lista de reportes (sin el registro de consola ni las capturas, que van en admin_bug_report).
-- p_status: open (nuevos y vistos) | new | seen | fixed | wontfix | duplicate | all
create or replace function public.admin_bug_reports(p_status text default 'open', p_limit int default 100)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._require_admin();
  return coalesce((
    select jsonb_agg(row_to_json(x) order by x.created_at desc)
    from (
      select r.id, r.created_at, r.updated_at, r.kind, r.body, r.steps, r.build, r.channel, r.branch, r.screen,
             r.status, r.admin_note, r.device, r.game, r.user_id, p.username, u.email,
             jsonb_array_length(r.errors) as error_count,
             (select count(*) from public.bug_report_shots s where s.report_id = r.id) as shots
      from public.bug_reports r
      left join public.profiles p on p.id = r.user_id
      left join auth.users u on u.id = r.user_id
      where p_status = 'all' or r.status = p_status or (p_status = 'open' and r.status in ('new', 'seen'))
      order by r.created_at desc
      limit least(greatest(coalesce(p_limit, 100), 1), 300)
    ) x
  ), '[]'::jsonb);
end $$;

-- Un reporte entero: registro de consola, errores y capturas.
create or replace function public.admin_bug_report(p_id bigint)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._require_admin();
  return (
    select jsonb_build_object(
      'log', r.log,
      'errors', r.errors,
      'shots', coalesce((select jsonb_agg(s.data order by s.id) from public.bug_report_shots s where s.report_id = r.id), '[]'::jsonb)
    )
    from public.bug_reports r where r.id = p_id
  );
end $$;

create or replace function public.admin_set_bug_status(p_id bigint, p_status text, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_admin uuid := public._require_admin();
  v_user uuid;
begin
  if p_status not in ('new', 'seen', 'fixed', 'wontfix', 'duplicate') then raise exception 'bad_status'; end if;
  update public.bug_reports
     set status = p_status, admin_note = coalesce(left(p_note, 1000), admin_note), updated_at = now()
   where id = p_id
  returning user_id into v_user;
  if not found then raise exception 'not_found'; end if;
  insert into public.admin_actions (admin_id, action, target, note)
  values (v_admin, 'bug:' || p_status, v_user, 'Reporte #' || p_id || coalesce(' · ' || left(p_note, 200), ''));
end $$;

-- Errores automáticos agrupados. p_status: new | seen | fixed | wontfix | all
create or replace function public.admin_client_errors(p_status text default 'new', p_limit int default 100)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._require_admin();
  return coalesce((
    select jsonb_agg(row_to_json(x) order by x.last_seen desc)
    from (
      select e.id, e.fingerprint, e.build, e.channel, e.kind, e.message, e.stack, e.source, e.count,
             e.first_seen, e.last_seen, e.last_context, e.status, p.username as last_username
      from public.client_errors e
      left join public.profiles p on p.id = e.last_user
      where p_status = 'all' or e.status = p_status
      order by e.last_seen desc
      limit least(greatest(coalesce(p_limit, 100), 1), 300)
    ) x
  ), '[]'::jsonb);
end $$;

-- Cambia el estado de todas las builds de una misma huella a la vez.
create or replace function public.admin_set_error_status(p_fingerprint text, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_admin uuid := public._require_admin();
begin
  if p_status not in ('new', 'seen', 'fixed', 'wontfix') then raise exception 'bad_status'; end if;
  update public.client_errors set status = p_status where fingerprint = p_fingerprint;
  insert into public.admin_actions (admin_id, action, note) values (v_admin, 'error:' || p_status, 'Huella ' || left(p_fingerprint, 8));
end $$;

revoke all on function public._tester_quota(text, int) from public, anon, authenticated;
revoke all on function public.submit_bug_report(jsonb, text[]) from public, anon;
grant execute on function public.submit_bug_report(jsonb, text[]) to authenticated;
revoke all on function public.log_client_error(jsonb) from public;
grant execute on function public.log_client_error(jsonb) to anon, authenticated;
revoke all on function public.admin_tester_summary(), public.admin_bug_reports(text, int), public.admin_bug_report(bigint),
  public.admin_set_bug_status(bigint, text, text), public.admin_client_errors(text, int), public.admin_set_error_status(text, text)
  from public, anon;
grant execute on function public.admin_tester_summary(), public.admin_bug_reports(text, int), public.admin_bug_report(bigint),
  public.admin_set_bug_status(bigint, text, text), public.admin_client_errors(text, int), public.admin_set_error_status(text, text)
  to authenticated;
