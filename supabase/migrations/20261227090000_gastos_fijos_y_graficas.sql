-- GASTOS FIJOS DEL HOGAR: se repiten cada periodo. Cada pago es un gasto compartido que apunta a su gasto fijo.
create table gastos_fijos (
  id uuid primary key default gen_random_uuid(),
  hogar_id uuid not null default privado.mi_hogar() references hogares (id) on delete cascade,
  nombre text not null check (char_length(btrim(nombre)) between 1 and 60),
  monto numeric(14,2) not null check (monto > 0),
  dia_pago int check (dia_pago between 1 and 31),
  categoria_id uuid,
  creado_en timestamptz not null default now(),
  unique (id, hogar_id),
  foreign key (categoria_id, hogar_id) references categorias (id, hogar_id) on delete set null (categoria_id)
);
alter table gastos_fijos enable row level security;
create policy "del hogar" on gastos_fijos for all to authenticated
  using (hogar_id = (select privado.mi_hogar())) with check (hogar_id = (select privado.mi_hogar()));
grant select, insert, update, delete on gastos_fijos to authenticated;
grant all on gastos_fijos to service_role;

alter table movimientos add column gasto_fijo_id uuid;
alter table movimientos add constraint fijo_del_hogar
  foreign key (gasto_fijo_id, hogar_id) references gastos_fijos (id, hogar_id) on delete set null (gasto_fijo_id);
alter table movimientos add constraint fijo_es_gasto_compartido
  check (gasto_fijo_id is null or (tipo = 'gasto' and not es_privado));
grant update (gasto_fijo_id) on movimientos to authenticated;
create index movimientos_gasto_fijo on movimientos (gasto_fijo_id) where gasto_fijo_id is not null;

create function fijos_del_periodo(p_fecha date)
returns table (id uuid, nombre text, monto numeric, dia_pago int, categoria_id uuid, pagado numeric, pagado_por uuid)
language sql stable security invoker set search_path = '' as $$
  select g.id, g.nombre, g.monto, g.dia_pago, g.categoria_id, coalesce(m.total, 0), m.quien
  from public.periodo_de(p_fecha) p
  cross join public.gastos_fijos g
  left join lateral (
    select sum(x.monto) as total, (array_agg(x.user_id order by x.fecha desc))[1] as quien
    from public.movimientos x
    where x.gasto_fijo_id = g.id and x.fecha >= p.inicio and (p.fin is null or x.fecha < p.fin)
  ) m on true
  order by g.dia_pago nulls last, g.nombre
$$;

-- GRÁFICAS: gastos netos (menos reembolsos) por día, persona y categoría. Cada quien suma solo lo que puede ver.
create function gastos_agrupados(p_desde date, p_hasta date) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('fecha', t.fecha, 'persona', t.user_id, 'categoria', t.categoria_id, 'privado', t.es_privado, 'neto', t.neto) order by t.fecha), '[]'::jsonb)
  from (
    select m.fecha, m.user_id, m.categoria_id, m.es_privado,
      sum(case when m.tipo = 'gasto' then m.monto else -m.monto end) as neto
    from public.movimientos m
    where (m.tipo = 'gasto' or m.es_reembolso)
      and (p_desde is null or m.fecha >= p_desde) and (p_hasta is null or m.fecha < p_hasta)
    group by 1, 2, 3, 4
  ) t
$$;
grant execute on function fijos_del_periodo(date), gastos_agrupados(date, date) to authenticated;
notify pgrst, 'reload schema';
