-- Gastos fijos propios: con dueño son privados de esa persona; sin dueño son del hogar.
alter table gastos_fijos add column dueno_id uuid;
alter table gastos_fijos add constraint dueno_del_hogar
  foreign key (dueno_id, hogar_id) references miembros (user_id, hogar_id) on delete cascade;
create index gastos_fijos_dueno on gastos_fijos (dueno_id) where dueno_id is not null;

drop policy "del hogar" on gastos_fijos;
create policy "del hogar o propios" on gastos_fijos for all to authenticated
  using (hogar_id = (select privado.mi_hogar()) and (dueno_id is null or dueno_id = (select auth.uid())))
  with check (hogar_id = (select privado.mi_hogar()) and (dueno_id is null or dueno_id = (select auth.uid())));
-- Un gasto fijo no cambia de dueño: se borra y se crea en el otro lado.
revoke update on gastos_fijos from authenticated;
grant update (nombre, monto, dia_pago, categoria_id) on gastos_fijos to authenticated;

-- El pago tiene la misma privacidad que su gasto fijo.
alter table movimientos drop constraint fijo_es_gasto_compartido;
create function privado.revisar_gasto_fijo() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare dueno uuid;
begin
  if new.gasto_fijo_id is null then return new; end if;
  select g.dueno_id into dueno from public.gastos_fijos g where g.id = new.gasto_fijo_id;
  if not found or new.tipo <> 'gasto' or new.es_privado <> (dueno is not null) or (dueno is not null and dueno <> new.user_id) then
    raise exception 'Ese gasto fijo no corresponde a este movimiento';
  end if;
  return new;
end $$;
revoke all on function privado.revisar_gasto_fijo() from public;
create trigger revisar_gasto_fijo before insert or update of gasto_fijo_id, es_privado, tipo, user_id on movimientos
  for each row execute function privado.revisar_gasto_fijo();

drop function fijos_del_periodo(date);
create function fijos_del_periodo(p_fecha date)
returns table (id uuid, nombre text, monto numeric, dia_pago int, categoria_id uuid, dueno_id uuid, pagado numeric, pagado_por uuid)
language sql stable security invoker set search_path = '' as $$
  select g.id, g.nombre, g.monto, g.dia_pago, g.categoria_id, g.dueno_id, coalesce(m.total, 0), m.quien
  from public.periodo_de(p_fecha) p
  cross join public.gastos_fijos g
  left join lateral (
    select sum(x.monto) as total, (array_agg(x.user_id order by x.fecha desc))[1] as quien
    from public.movimientos x
    where x.gasto_fijo_id = g.id and x.fecha >= p.inicio and (p.fin is null or x.fecha < p.fin)
  ) m on true
  order by g.dia_pago nulls last, g.nombre
$$;
grant execute on function fijos_del_periodo(date) to authenticated;
notify pgrst, 'reload schema';
