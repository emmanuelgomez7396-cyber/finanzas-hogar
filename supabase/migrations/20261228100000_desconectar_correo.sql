-- DESCONECTAR EL CORREO: la clave deja de servir de inmediato.
-- Los nombres se conservan: con ellos se reconocen los envíos entre las dos personas.
alter table privado.claves_ingesta alter column clave_hash drop not null;

create function desconectar_correo() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if privado.mi_hogar() is null then raise exception 'No tienes un hogar'; end if;
  update privado.claves_ingesta set clave_hash = null where user_id = (select auth.uid());
end $$;
revoke execute on function desconectar_correo() from public, anon, authenticated;
grant execute on function desconectar_correo() to authenticated;

create or replace function correo_conectado() returns timestamptz
language sql stable security definer set search_path = '' as $$
  select creada_en from privado.claves_ingesta
  where user_id = (select auth.uid()) and clave_hash is not null and privado.mi_hogar() is not null
$$;
notify pgrst, 'reload schema';
