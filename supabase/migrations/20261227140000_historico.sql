-- HISTÓRICO: totales por mes calendario, persona y privacidad. Solo lee, y cada quien suma solo lo que puede ver.
create function resumen_por_mes()
returns table (mes date, persona uuid, privado boolean, entro numeric, gastos numeric, ahorro numeric, movimientos int, por_revisar int)
language sql stable security invoker set search_path = '' as $$
  select date_trunc('month', m.fecha::timestamp)::date, m.user_id, m.es_privado,
    coalesce(sum(m.monto) filter (where m.tipo = 'ingreso' and not m.es_reembolso), 0),
    coalesce(sum(case when m.es_reembolso then -m.monto else m.monto end) filter (where m.tipo = 'gasto' or m.es_reembolso), 0),
    coalesce(sum(m.monto) filter (where m.tipo = 'ahorro'), 0),
    count(*)::int, (count(*) filter (where not m.revisado))::int
  from public.movimientos m
  group by 1, 2, 3
  order by 1 desc
$$;
grant execute on function resumen_por_mes() to authenticated;
notify pgrst, 'reload schema';
