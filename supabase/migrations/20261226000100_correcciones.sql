-- 1. Un reembolso mayor que los gastos del periodo no se pierde: "Salió" puede quedar negativo.
create or replace function resumen_del_periodo(p_fecha date)
returns table (inicio date, fin date, saldo_inicial numeric, entro numeric, salio numeric, ahorrado numeric, queda numeric)
language sql stable security invoker set search_path = '' as $$
  select p.inicio, p.fin, p.saldo_inicial, t.entro, t.salio, t.ahorrado,
         p.saldo_inicial + t.entro - t.salio - t.ahorrado
  from public.periodo_de(p_fecha) p
  cross join lateral (
    select
      coalesce(sum(m.monto) filter (where m.tipo = 'ingreso' and not m.es_reembolso), 0) as entro,
      coalesce(sum(m.monto) filter (where m.tipo = 'gasto'), 0)
        - coalesce(sum(m.monto) filter (where m.tipo = 'ingreso' and m.es_reembolso), 0) as salio,
      coalesce(sum(m.monto) filter (where m.tipo = 'ahorro'), 0) as ahorrado
    from public.movimientos m
    where not m.es_privado and m.fecha >= p.inicio and (p.fin is null or m.fecha < p.fin)
  ) t
$$;

-- 2. El reparto debe nombrar a cada miembro una sola vez, para que siempre sume 100 %.
create or replace function actualizar_porcentajes_hogar(p_reparto jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_hogar uuid := privado.mi_hogar();
  v_suma numeric;
  v_count int;
  v_miembros int;
begin
  if v_hogar is null then raise exception 'No perteneces a un hogar'; end if;
  select count(*) into v_miembros from public.miembros where hogar_id = v_hogar;
  select count(*), coalesce(sum((elem->>'porcentaje')::numeric), 0)
  into v_count, v_suma from jsonb_array_elements(p_reparto) elem;
  if v_count <> v_miembros then
    raise exception 'Debes definir el porcentaje de todos los miembros del hogar';
  end if;
  if (select count(distinct m.user_id) from public.miembros m
      join jsonb_array_elements(p_reparto) e on (e->>'user_id')::uuid = m.user_id
      where m.hogar_id = v_hogar) <> v_miembros then
    raise exception 'El reparto debe incluir a cada miembro del hogar una sola vez';
  end if;
  if round(v_suma, 2) <> 100.00 then
    raise exception 'Los porcentajes deben sumar exactamente 100%% (suma actual: %)', v_suma;
  end if;
  update public.miembros m
  set porcentaje = round((elem->>'porcentaje')::numeric, 2)
  from jsonb_array_elements(p_reparto) elem
  where m.hogar_id = v_hogar and m.user_id = (elem->>'user_id')::uuid;
end $$;

-- 3. Una liquidación puede saldar un periodo ya cerrado: liquida_fecha dice cuál.
alter table movimientos add column liquida_fecha date;
alter table movimientos add constraint liquida_fecha_solo_liquidacion check (liquida_fecha is null or es_liquidacion);
grant update (liquida_fecha) on movimientos to authenticated;
create or replace function cuentas_claras(p_fecha date, p_incluir_ahorro boolean default true)
returns table (user_id uuid, nombre text, pago numeric, le_toca numeric, liquidado_neto numeric, diferencia numeric)
language sql stable security invoker set search_path = '' as $$
  with p as (select * from public.periodo_de(p_fecha)),
  aportes as (
    select m.user_id,
      coalesce(sum(
        case
          when m.tipo = 'gasto' then m.monto
          when m.tipo = 'ahorro' and p_incluir_ahorro then m.monto
          when m.tipo = 'ingreso' and m.es_reembolso then -m.monto
          else 0
        end
      ), 0) as total
    from public.movimientos m cross join p
    where not m.es_privado and m.fecha >= p.inicio and (p.fin is null or m.fecha < p.fin)
    group by 1
  ),
  liq_env as (
    select m.user_id, sum(m.monto) as total
    from public.movimientos m cross join p
    where m.es_liquidacion and coalesce(m.liquida_fecha, m.fecha) >= p.inicio
      and (p.fin is null or coalesce(m.liquida_fecha, m.fecha) < p.fin)
    group by 1
  ),
  liq_rec as (
    select m.contraparte_id as user_id, sum(m.monto) as total
    from public.movimientos m cross join p
    where m.es_liquidacion and coalesce(m.liquida_fecha, m.fecha) >= p.inicio
      and (p.fin is null or coalesce(m.liquida_fecha, m.fecha) < p.fin)
    group by 1
  ),
  tot as (select coalesce(sum(total), 0) as total from aportes),
  base as (
    select x.user_id, x.nombre, x.porcentaje,
           coalesce(a.total, 0) as pago,
           round(t.total * x.porcentaje / 100, 2) as cuota_raw,
           coalesce(le.total, 0) - coalesce(lr.total, 0) as liq_neto,
           t.total as gran_total,
           row_number() over (order by x.nombre) as rn
    from public.miembros x cross join tot t
    left join aportes a on a.user_id = x.user_id
    left join liq_env le on le.user_id = x.user_id
    left join liq_rec lr on lr.user_id = x.user_id
  ),
  ajuste as (
    select gran_total - coalesce(sum(cuota_raw), 0) as diff from base group by gran_total
  )
  select b.user_id, b.nombre, b.pago,
         b.cuota_raw + case when b.rn = 1 then coalesce(aj.diff, 0) else 0 end as le_toca,
         b.liq_neto,
         (b.pago - (b.cuota_raw + case when b.rn = 1 then coalesce(aj.diff, 0) else 0 end)) + b.liq_neto as diferencia
  from base b left join ajuste aj on true
  where exists (select 1 from p)
  order by b.nombre
$$;

notify pgrst, 'reload schema';
