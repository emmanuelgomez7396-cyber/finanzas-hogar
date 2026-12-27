-- Las cuentas se crean solo con un código: el inicial (sin hogar) o una invitación de la pareja.
alter table privado.invitaciones alter column hogar_id drop not null;

create function tipo_de_codigo(p_codigo text) returns text
language sql stable security definer set search_path = '' as $$
  select case when hogar_id is null then 'inicio' else 'hogar' end from privado.invitaciones
  where codigo_hash = sha256(convert_to(lower(btrim(p_codigo)), 'UTF8')) and usada_en is null and vence_en > now()
$$;

-- El inicial se gasta al crear la cuenta; la invitación, al unirse al hogar.
create function gastar_codigo_inicial(p_codigo text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update privado.invitaciones set usada_en = now()
  where codigo_hash = sha256(convert_to(lower(btrim(p_codigo)), 'UTF8')) and hogar_id is null and usada_en is null and vence_en > now();
  return found;
end $$;

revoke execute on function tipo_de_codigo(text), gastar_codigo_inicial(text) from public, anon, authenticated;
grant execute on function tipo_de_codigo(text), gastar_codigo_inicial(text) to service_role;
notify pgrst, 'reload schema';
