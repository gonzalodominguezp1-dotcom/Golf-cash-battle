-- Sala nueva con un solo jugador (botón «Jugar con amigos» del Modo Carrera): te saca de tu grupo si
-- tenías uno con más gente y crea otro contigo de líder, listo para invitar. Si ya estás solo en tu sala, la reutiliza.
create or replace function public.party_create()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_p uuid;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  select party_id into v_p from public.party_members where user_id = v_uid;
  if v_p is not null and (select count(*) from public.party_members where party_id = v_p) = 1 then
    return public.my_party();
  end if;
  if v_p is not null then perform public._party_leave(v_uid); end if;
  insert into public.parties (leader) values (v_uid) returning id into v_p;
  insert into public.party_members (user_id, party_id) values (v_uid, v_p);
  return public.my_party();
end $$;

revoke all on function public.party_create() from public, anon;
grant execute on function public.party_create() to authenticated;
