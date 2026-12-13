-- «Volver a jugar» en sala (antes «Revancha»).
--
-- Quien está en un grupo (sala) solo vuelve a buscar partida si LOS DEL GRUPO
-- aceptan, y tienen 10 s. El plazo lo manda el servidor:
--   · expires_at lo fija el servidor al abrir la votación (clock_timestamp() + 10 s);
--   · «caducada» se calcula en el servidor en cada llamada (expires_at <= clock_timestamp()),
--     así que si un cliente se queda sin red no deja a nadie esperando: no hace falta que
--     nadie llame ni que corra ningún proceso; quien consulte después ve «caducada»;
--   · cuando acepta el último antes de expires_at, el servidor mete al grupo en el mismo
--     torneo con _party_queue (lo mismo que hace «Listo»). Ningún cliente decide por otro.
-- Los clientes solo dibujan la cuenta atrás con los segundos que devuelve el servidor.

insert into public.app_config (key, value) values ('party_replay_seconds', '10') on conflict (key) do nothing;

create table if not exists public.party_replays (
  id uuid primary key default gen_random_uuid(),
  party_id uuid not null references public.parties(id) on delete cascade,
  tier_id text not null references public.tiers(id),
  proposed_by uuid not null references auth.users(id) on delete cascade,
  -- pending: abierta · launched: aceptaron todos y el grupo entró en un torneo
  -- rejected: alguien dijo «ahora no» · expired: pasaron los 10 s · failed: aceptaron pero no se pudo entrar (saldo, torneo a medias...)
  status text not null default 'pending' check (status in ('pending', 'launched', 'rejected', 'expired', 'failed')),
  tournament_id uuid references public.tournaments(id),
  created_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null,
  resolved_at timestamptz
);
-- como mucho una votación abierta por grupo: la base de datos lo garantiza aunque dos llamadas vayan a la vez
create unique index if not exists party_replays_one_pending_idx on public.party_replays (party_id) where status = 'pending';
create index if not exists party_replays_party_idx on public.party_replays (party_id, created_at desc);

create table if not exists public.party_replay_votes (
  replay_id uuid not null references public.party_replays(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  voted_at timestamptz not null default clock_timestamp(),
  -- un voto por persona y votación: votar dos veces no duplica
  primary key (replay_id, user_id)
);

-- sin políticas: solo se tocan desde las funciones de abajo
alter table public.party_replays enable row level security;
alter table public.party_replay_votes enable row level security;
revoke all on table public.party_replays, public.party_replay_votes from public, anon, authenticated;

-- Estado de una votación tal como lo ve p_uid. Solo lectura: «caducada» se calcula aquí, no se espera a que alguien la escriba.
create or replace function public._party_replay_json(p_replay uuid, p_uid uuid)
returns jsonb language sql volatile security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', r.id,
    'status', case r.status
                when 'pending' then case when r.expires_at > clock_timestamp() then 'pending' else 'expired' end
                when 'launched' then 'accepted'
                else r.status end,
    'tier_id', r.tier_id,
    'tournament_id', r.tournament_id,
    'proposed_by', coalesce((select username from public.profiles where id = r.proposed_by), 'Jugador'),
    'proposed_by_me', r.proposed_by = p_uid,
    'duration', (public._cfg('party_replay_seconds'))::int,
    -- segundos desde que se abrió: un cliente que llega tarde distingue una votación vieja de una recién resuelta
    'age', round(greatest(0, extract(epoch from (clock_timestamp() - r.created_at)))::numeric, 2),
    -- segundos que quedan según el reloj del servidor (los clientes no comparan relojes)
    'remaining', case when r.status = 'pending'
                      then round(greatest(0, extract(epoch from (r.expires_at - clock_timestamp())))::numeric, 2)
                      else 0 end,
    'i_accepted', exists (select 1 from public.party_replay_votes v where v.replay_id = r.id and v.user_id = p_uid),
    'last_error', (select p.last_error from public.parties p where p.id = r.party_id),
    'members', coalesce((
      select jsonb_agg(jsonb_build_object(
               'name', coalesce(pr.username, 'Jugador'),
               'me', m.user_id = p_uid,
               'accepted', exists (select 1 from public.party_replay_votes v where v.replay_id = r.id and v.user_id = m.user_id)
             ) order by m.joined_at, m.user_id)
      from public.party_members m join public.profiles pr on pr.id = m.user_id
      where m.party_id = r.party_id
    ), '[]'::jsonb)
  )
  from public.party_replays r where r.id = p_replay
$$;

-- Cierra lo que toque de una votación abierta. Llamar con el grupo YA bloqueado (for update) y con p_now sacado
-- después de bloquearlo, para que el reloj sea el del momento real y no el del inicio de la transacción.
--   · caducada (expires_at <= p_now) -> expired; un voto que llegue a las 10,01 s ya no cuenta;
--   · aceptaron todos los miembros de ahora -> _party_queue (entran juntos) -> launched, o failed si alguien no puede.
create or replace function public._party_replay_settle(p_replay uuid, p_now timestamptz)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_r public.party_replays;
  v_t uuid;
begin
  select * into v_r from public.party_replays where id = p_replay for update;
  if not found or v_r.status <> 'pending' then return; end if;
  if v_r.expires_at <= p_now then
    update public.party_replays set status = 'expired', resolved_at = p_now where id = p_replay;
    return;
  end if;
  if (select count(*) from public.party_members where party_id = v_r.party_id) >= 2
     and not exists (select 1 from public.party_members m
                     where m.party_id = v_r.party_id
                       and not exists (select 1 from public.party_replay_votes v where v.replay_id = p_replay and v.user_id = m.user_id)) then
    perform public._settle_due();
    update public.parties set tier_id = v_r.tier_id where id = v_r.party_id and tier_id is distinct from v_r.tier_id;
    v_t := public._party_queue(v_r.party_id);
    update public.party_replays set status = case when v_t is null then 'failed' else 'launched' end,
                                    tournament_id = v_t, resolved_at = clock_timestamp()
      where id = p_replay;
  end if;
end $$;

-- Defensivo: si una versión previa (sin control de mesa) llegó a aplicarse, sus sobrecargas no se quedan concedidas.
drop function if exists public.party_replay_start();
drop function if exists public.party_replay_vote(boolean);

-- Abre la votación de «volver a jugar» de mi grupo (o, si ya hay una abierta, equivale a aceptarla).
-- Quien la abre cuenta como que acepta. Idempotente: pulsarlo dos veces no abre dos.
-- p_tier = la mesa que el cliente tiene delante. Aceptar es aceptar pagar ESA entrada: si la mesa de la votación
-- (o la del grupo, al abrir una nueva) ya no es esa -> 'tier_changed' y el voto no cuenta. Así nadie paga una mesa
-- que no vio (p. ej. el líder cambia a una cara justo antes de que llegue el voto).
create or replace function public.party_replay_start(p_tier text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_p public.parties;
  v_now timestamptz;
  v_r public.party_replays;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  -- se bloquea el grupo (el mismo bloqueo que party_ready): todo lo de abajo va de uno en uno por grupo
  select p.* into v_p from public.parties p join public.party_members m on m.party_id = p.id where m.user_id = v_uid for update of p;
  if v_p.id is null then raise exception 'no_party'; end if;
  v_now := clock_timestamp();
  -- las vencidas se cierran antes de decidir si ya hay una abierta
  update public.party_replays set status = 'expired', resolved_at = v_now
    where party_id = v_p.id and status = 'pending' and expires_at <= v_now;
  select * into v_r from public.party_replays where party_id = v_p.id and status = 'pending';
  if v_r.id is not null and v_r.tier_id is distinct from p_tier then raise exception 'tier_changed'; end if;
  if v_r.id is null then
    if v_p.tier_id is null then raise exception 'no_tier'; end if;
    if v_p.tier_id is distinct from p_tier then raise exception 'tier_changed'; end if;
    if (select count(*) from public.party_members where party_id = v_p.id) < 2 then raise exception 'party_alone'; end if;
    delete from public.party_replays where party_id = v_p.id and created_at < v_now - interval '1 day';
    insert into public.party_replays (party_id, tier_id, proposed_by, created_at, expires_at)
      values (v_p.id, v_p.tier_id, v_uid, v_now,
              v_now + make_interval(secs => (public._cfg('party_replay_seconds'))::int))
      returning * into v_r;
  end if;
  insert into public.party_replay_votes (replay_id, user_id, voted_at) values (v_r.id, v_uid, v_now)
    on conflict (replay_id, user_id) do nothing;
  perform public._party_replay_settle(v_r.id, clock_timestamp());
  return public._party_replay_json(v_r.id, v_uid);
end $$;

-- Acepto (true) o digo «ahora no» (false) en la votación abierta de mi grupo. Sin votación abierta no hace nada
-- y devuelve el estado de la última (así un voto tardío NUNCA abre una votación nueva).
create or replace function public.party_replay_vote(p_accept boolean, p_tier text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_p public.parties;
  v_now timestamptz;
  v_r public.party_replays;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  select p.* into v_p from public.parties p join public.party_members m on m.party_id = p.id where m.user_id = v_uid for update of p;
  if v_p.id is null then raise exception 'no_party'; end if;
  v_now := clock_timestamp();
  select * into v_r from public.party_replays where party_id = v_p.id and status = 'pending';
  if v_r.id is not null then
    if v_r.expires_at <= v_now then
      -- llegó tarde: se da por caducada y el voto no cuenta
      update public.party_replays set status = 'expired', resolved_at = v_now where id = v_r.id;
    elsif p_accept then
      -- aceptar es aceptar pagar la mesa que el cliente vio; si no coincide, el voto no cuenta
      if v_r.tier_id is distinct from p_tier then raise exception 'tier_changed'; end if;
      insert into public.party_replay_votes (replay_id, user_id, voted_at) values (v_r.id, v_uid, v_now)
        on conflict (replay_id, user_id) do nothing;
      perform public._party_replay_settle(v_r.id, clock_timestamp());
    else
      update public.party_replays set status = 'rejected', resolved_at = v_now where id = v_r.id;
    end if;
  else
    select * into v_r from public.party_replays where party_id = v_p.id order by created_at desc limit 1;
  end if;
  if v_r.id is null then return jsonb_build_object('status', 'none'); end if;
  return public._party_replay_json(v_r.id, v_uid);
end $$;

-- Estado de la última votación de mi grupo (solo si es reciente: pasado el plazo y un margen ya no importa).
-- Si sigue abierta, antes de contestar la evalúa (bloqueando el grupo como el resto): cierra la caducada y, si ya
-- han aceptado todos los miembros de AHORA (p. ej. el único que faltaba salió del grupo), lanza la partida.
-- Devuelve {status:'none'} si no hay nada vigente.
create or replace function public.party_replay_status()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_party uuid;
  v_r public.party_replays;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  select party_id into v_party from public.party_members where user_id = v_uid;
  if v_party is null then return jsonb_build_object('status', 'none'); end if;
  select * into v_r from public.party_replays
    where party_id = v_party
      and created_at > clock_timestamp() - make_interval(secs => (public._cfg('party_replay_seconds'))::int + 5)
    order by created_at desc limit 1;
  if v_r.id is null then return jsonb_build_object('status', 'none'); end if;
  if v_r.status = 'pending' then
    perform 1 from public.parties where id = v_party for update;
    perform public._party_replay_settle(v_r.id, clock_timestamp());
  end if;
  return public._party_replay_json(v_r.id, v_uid);
end $$;

revoke all on function public._party_replay_json(uuid, uuid), public._party_replay_settle(uuid, timestamptz)
  from public, anon, authenticated;
revoke all on function public.party_replay_start(text), public.party_replay_vote(boolean, text), public.party_replay_status()
  from public, anon;
grant execute on function public.party_replay_start(text), public.party_replay_vote(boolean, text), public.party_replay_status()
  to authenticated;
