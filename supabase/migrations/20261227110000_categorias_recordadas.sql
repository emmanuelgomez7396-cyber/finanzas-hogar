-- La última categoría que se le puso a cada comercio, entre los movimientos que la persona puede ver.
create function categorias_recordadas() returns table (comercio text, categoria_id uuid)
language sql stable security invoker set search_path = '' as $$
  select distinct on (lower(btrim(m.descripcion))) lower(btrim(m.descripcion)), m.categoria_id
  from public.movimientos m
  where m.categoria_id is not null and m.tipo = 'gasto'
  order by lower(btrim(m.descripcion)), (m.user_id = (select auth.uid())) desc, m.actualizado_en desc
$$;
grant execute on function categorias_recordadas() to authenticated;
notify pgrst, 'reload schema';
