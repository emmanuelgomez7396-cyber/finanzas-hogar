-- Con dos cuentas confirmadas, nadie más puede registrarse.
create function privado.limitar_registro() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from auth.users where email_confirmed_at is not null) >= 2 then
    raise exception 'REGISTRO_CERRADO' using errcode = '42501';
  end if;
  return new;
end $$;
revoke execute on function privado.limitar_registro() from public, anon, authenticated;
create trigger limitar_registro before insert on auth.users
  for each row execute function privado.limitar_registro();
