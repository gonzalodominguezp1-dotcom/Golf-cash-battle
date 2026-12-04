-- Popup de bienvenida + tutorial (FTD 02-DOCS/wiki/ftd/tutorial-bienvenida.md).
-- «Ya lo vio» se guarda en la cuenta para que no vuelva a salir en otro dispositivo.
--  * No va en profiles.progress: save_progress (20261027120000) reconstruye progress con una lista
--    fija de claves y descartaría `tutorialDone`.
--  * claim_welcome_tutorial() marca la cuenta y dice si era la primera vez, en una sola llamada y
--    sin carrera entre dos pestañas o dispositivos: solo una recibe true. Cerrar a medias cuenta
--    como visto, así que se marca al enseñarlo.
--  * Solo devuelve un booleano del propio usuario: nada de email, saldo ni KYC.
-- SQL no probado contra Postgres.

alter table public.profiles add column if not exists tutorial_seen_at timestamptz;

create or replace function public.claim_welcome_tutorial()
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_hit int;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  update public.profiles set tutorial_seen_at = now()
   where id = v_uid and tutorial_seen_at is null;
  get diagnostics v_hit = row_count;
  return v_hit > 0;
end $$;

revoke all on function public.claim_welcome_tutorial() from public, anon;
grant execute on function public.claim_welcome_tutorial() to authenticated;
