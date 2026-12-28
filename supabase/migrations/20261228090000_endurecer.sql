-- 1. Solo quien registró una liquidación puede cambiarla.
drop policy "editar" on movimientos;
create policy "editar" on movimientos for update to authenticated
  using (hogar_id = (select privado.mi_hogar())
    and (not es_privado or user_id = (select auth.uid()))
    and (not es_liquidacion or user_id = (select auth.uid())))
  with check (hogar_id = (select privado.mi_hogar())
    and (not es_privado or user_id = (select auth.uid()))
    and (not es_liquidacion or user_id = (select auth.uid())));

-- 2. Fechas y montos dentro de rangos razonables (NaN e infinity quedan fuera).
alter table movimientos
  add constraint fecha_razonable check (fecha between date '2000-01-01' and date '2100-12-31'),
  add constraint monto_razonable check (monto < 100000000000);
alter table periodos
  add constraint inicio_razonable check (inicio between date '2000-01-01' and date '2100-12-31'),
  add constraint saldo_razonable check (saldo_inicial between -100000000000 and 100000000000);

-- 3. La persona solo escribe las columnas que la app usa.
revoke insert on movimientos from authenticated;
grant insert (descripcion, monto, tipo, fecha, es_privado, revisado, es_reembolso,
  es_liquidacion, contraparte_id, liquida_fecha, cuenta_id, categoria_id, meta_id,
  deuda_id, gasto_fijo_id, notas) on movimientos to authenticated;

-- 4. Los límites de dos personas se cuentan por turnos.
create or replace function privado.limitar_registro() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(727001);
  if (select count(*) from auth.users where email_confirmed_at is not null) >= 2 then
    raise exception 'REGISTRO_CERRADO' using errcode = '42501';
  end if;
  return new;
end $$;
create function privado.limitar_miembros() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.hogares where id = new.hogar_id for update;
  if (select count(*) from public.miembros where hogar_id = new.hogar_id) >= 2 then
    raise exception 'Este hogar ya tiene los 2 integrantes permitidos';
  end if;
  return new;
end $$;
revoke execute on function privado.limitar_miembros() from public, anon, authenticated;
create trigger limitar_miembros before insert on miembros
  for each row execute function privado.limitar_miembros();
notify pgrst, 'reload schema';
