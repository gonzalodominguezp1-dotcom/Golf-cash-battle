-- La sala no sobrevive a la sesión de juego: al cerrar la pestaña (y al volver a entrar) el cliente llama aquí.
-- Si soy el líder, la sala se deshace para todos (miembros, invitaciones y vetos caen en cascada);
-- si soy un miembro, solo salgo yo. No toca torneos: uno ya pagado se sigue jugando entrando en su mesa.
create or replace function public.party_close()
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_p public.parties;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  select p.* into v_p from public.parties p join public.party_members m on m.party_id = p.id where m.user_id = v_uid for update of p;
  if v_p.id is null then return; end if;
  if v_p.leader = v_uid then
    delete from public.parties where id = v_p.id;
  else
    perform public._party_leave(v_uid);
  end if;
end $$;

revoke all on function public.party_close() from public, anon;
grant execute on function public.party_close() to authenticated;
