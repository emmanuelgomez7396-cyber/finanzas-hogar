-- COPIAS DE SEGURIDAD: cada persona guarda en su propio Drive lo que puede ver en la app.
-- La clave de copias es distinta de la de los correos: esta solo lee, y la otra solo escribe.
create table privado.claves_copia (
  user_id uuid primary key references auth.users (id) on delete cascade,
  clave_hash bytea not null unique,
  creada_en timestamptz not null default now(),
  ultima_copia timestamptz
);
revoke all on privado.claves_copia from public, anon, authenticated;

create function crear_clave_copia() returns text
language plpgsql security definer set search_path = '' as $$
declare v_clave text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if privado.mi_hogar() is null then raise exception 'No tienes un hogar'; end if;
  insert into privado.claves_copia (user_id, clave_hash)
  values ((select auth.uid()), sha256(convert_to(v_clave, 'UTF8')))
  on conflict (user_id) do update set clave_hash = excluded.clave_hash, creada_en = now();
  return v_clave;
end $$;

create function estado_copia() returns table (creada_en timestamptz, ultima_copia timestamptz)
language sql stable security definer set search_path = '' as $$
  select k.creada_en, k.ultima_copia from privado.claves_copia k
  where k.user_id = (select auth.uid()) and privado.mi_hogar() is not null
$$;

-- Lo mismo que esa persona ve en la app: lo suyo y lo del hogar. Nunca lo privado de la otra.
create function copia_de_clave(p_clave text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'formato', 1, 'creada_en', now(), 'yo', m.user_id,
    'hogar', (select h.nombre from public.hogares h where h.id = m.hogar_id),
    'miembros', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.miembros x where x.hogar_id = m.hogar_id),
    'categorias', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.categorias x where x.hogar_id = m.hogar_id),
    'cuentas', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.cuentas x where x.hogar_id = m.hogar_id),
    'periodos', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.periodos x where x.hogar_id = m.hogar_id),
    'presupuestos', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.presupuestos x where x.hogar_id = m.hogar_id),
    'metas', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.metas x where x.hogar_id = m.hogar_id),
    'deudas', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.deudas x where x.hogar_id = m.hogar_id),
    'gastos_fijos', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.gastos_fijos x
      where x.hogar_id = m.hogar_id and (x.dueno_id is null or x.dueno_id = m.user_id)),
    'movimientos', (select coalesce(jsonb_agg(to_jsonb(x) order by x.fecha, x.id), '[]') from public.movimientos x
      where x.hogar_id = m.hogar_id and (not x.es_privado or x.user_id = m.user_id)))
  from privado.claves_copia k join public.miembros m on m.user_id = k.user_id
  where k.clave_hash = sha256(convert_to(p_clave, 'UTF8'))
$$;

create function confirmar_copia(p_clave text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update privado.claves_copia set ultima_copia = now() where clave_hash = sha256(convert_to(p_clave, 'UTF8'));
  return found;
end $$;

-- Agrega solo lo que falta: no borra ni cambia nada. Corre con los permisos de quien la usa,
-- así que cada persona recupera sus propios movimientos. Con p_aplicar en false solo cuenta.
create function restaurar_copia(p_copia jsonb, p_aplicar boolean default false) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  v_hogar uuid := privado.mi_hogar();
  v_yo uuid := (select auth.uid());
  v_antes uuid;
  v_otro uuid;
  v_cats jsonb;
  v_movs int;
  v_demas int := 0;
  n int;
begin
  if v_hogar is null then raise exception 'No perteneces a un hogar'; end if;
  if p_copia ->> 'formato' is distinct from '1' then raise exception 'Ese archivo no es una copia de esta app'; end if;
  v_antes := (p_copia ->> 'yo')::uuid;
  select m.user_id into v_otro from public.miembros m where m.hogar_id = v_hogar and m.user_id <> v_yo;
  if v_otro = v_antes then raise exception 'Esta copia es de la otra persona. Usa la tuya.'; end if;
  if v_otro is null and jsonb_array_length(p_copia -> 'miembros') > 1 then
    raise exception 'Primero deben estar las dos personas en el hogar';
  end if;

  if not p_aplicar then
    select count(*) into v_movs
    from jsonb_populate_recordset(null::public.movimientos, p_copia -> 'movimientos') c
    where c.user_id = v_antes and not exists (select 1 from public.movimientos m
      where m.id = c.id or (m.user_id = v_yo and m.fuente = c.fuente and m.ref_externa = c.ref_externa));
    select
      (select count(*) from jsonb_populate_recordset(null::public.categorias, p_copia -> 'categorias') c
        where not exists (select 1 from public.categorias x where x.id = c.id or x.nombre = c.nombre))
      + (select count(*) from jsonb_populate_recordset(null::public.cuentas, p_copia -> 'cuentas') c
        where not exists (select 1 from public.cuentas x where x.id = c.id))
      + (select count(*) from jsonb_populate_recordset(null::public.periodos, p_copia -> 'periodos') c
        where not exists (select 1 from public.periodos x where x.id = c.id or x.inicio = c.inicio))
      + (select count(*) from jsonb_populate_recordset(null::public.metas, p_copia -> 'metas') c
        where not exists (select 1 from public.metas x where x.id = c.id))
      + (select count(*) from jsonb_populate_recordset(null::public.deudas, p_copia -> 'deudas') c
        where not exists (select 1 from public.deudas x where x.id = c.id))
      + (select count(*) from jsonb_populate_recordset(null::public.gastos_fijos, p_copia -> 'gastos_fijos') c
        where not exists (select 1 from public.gastos_fijos x where x.id = c.id))
      + (select count(*) from jsonb_populate_recordset(null::public.presupuestos, p_copia -> 'presupuestos') c
        left join jsonb_populate_recordset(null::public.categorias, p_copia -> 'categorias') k on k.id = c.categoria_id
        where not exists (select 1 from public.presupuestos x join public.categorias a on a.id = x.categoria_id
          where x.id = c.id or (x.desde = c.desde and (a.id = c.categoria_id or a.nombre = k.nombre))))
    into v_demas;
    return jsonb_build_object('movimientos', v_movs, 'demas', v_demas);
  end if;

  insert into public.categorias (id, hogar_id, nombre, icono)
    select c.id, v_hogar, c.nombre, c.icono from jsonb_populate_recordset(null::public.categorias, p_copia -> 'categorias') c
    on conflict do nothing;
  get diagnostics n = row_count; v_demas := v_demas + n;
  -- Si la categoría ya existe con otro identificador, se usa la que está.
  select coalesce(jsonb_object_agg(c.id, x.id), '{}') into v_cats
    from jsonb_populate_recordset(null::public.categorias, p_copia -> 'categorias') c
    cross join lateral (select k.id from public.categorias k where k.id = c.id or k.nombre = c.nombre
      order by (k.id = c.id) desc limit 1) x;
  insert into public.cuentas (id, hogar_id, user_id, nombre, clase)
    select c.id, v_hogar, case when c.user_id = v_antes then v_yo else v_otro end, c.nombre, c.clase
    from jsonb_populate_recordset(null::public.cuentas, p_copia -> 'cuentas') c
    on conflict do nothing;
  get diagnostics n = row_count; v_demas := v_demas + n;
  insert into public.periodos (id, hogar_id, inicio, saldo_inicial)
    select c.id, v_hogar, c.inicio, c.saldo_inicial from jsonb_populate_recordset(null::public.periodos, p_copia -> 'periodos') c
    on conflict do nothing;
  get diagnostics n = row_count; v_demas := v_demas + n;
  insert into public.metas (id, hogar_id, nombre, objetivo, fecha_limite)
    select c.id, v_hogar, c.nombre, c.objetivo, c.fecha_limite from jsonb_populate_recordset(null::public.metas, p_copia -> 'metas') c
    on conflict do nothing;
  get diagnostics n = row_count; v_demas := v_demas + n;
  insert into public.deudas (id, hogar_id, nombre, monto_inicial, saldo_real, fecha_saldo, tasa_ea, cuota, dia_pago)
    select c.id, v_hogar, c.nombre, c.monto_inicial, c.saldo_real, c.fecha_saldo, c.tasa_ea, c.cuota, c.dia_pago
    from jsonb_populate_recordset(null::public.deudas, p_copia -> 'deudas') c
    on conflict do nothing;
  get diagnostics n = row_count; v_demas := v_demas + n;
  insert into public.presupuestos (id, hogar_id, categoria_id, desde, tope)
    select c.id, v_hogar, (v_cats ->> c.categoria_id::text)::uuid, c.desde, c.tope
    from jsonb_populate_recordset(null::public.presupuestos, p_copia -> 'presupuestos') c
    on conflict do nothing;
  get diagnostics n = row_count; v_demas := v_demas + n;
  insert into public.gastos_fijos (id, hogar_id, nombre, monto, dia_pago, categoria_id, creado_en, dueno_id)
    select c.id, v_hogar, c.nombre, c.monto, c.dia_pago, (v_cats ->> c.categoria_id::text)::uuid, c.creado_en,
      case when c.dueno_id is null then null else v_yo end
    from jsonb_populate_recordset(null::public.gastos_fijos, p_copia -> 'gastos_fijos') c
    where c.dueno_id is null or c.dueno_id = v_antes
    on conflict do nothing;
  get diagnostics n = row_count; v_demas := v_demas + n;
  insert into public.movimientos (id, hogar_id, user_id, descripcion, monto, tipo, fecha, es_privado, revisado,
      es_reembolso, es_liquidacion, contraparte_id, cuenta_id, categoria_id, meta_id, deuda_id, gasto_fijo_id,
      liquida_fecha, notas, fuente, ref_externa, creado_en)
    select c.id, v_hogar, v_yo, c.descripcion, c.monto, c.tipo, c.fecha, c.es_privado, c.revisado,
      c.es_reembolso, c.es_liquidacion, case when c.contraparte_id is null then null else v_otro end,
      c.cuenta_id, (v_cats ->> c.categoria_id::text)::uuid, c.meta_id, c.deuda_id, c.gasto_fijo_id,
      c.liquida_fecha, c.notas, c.fuente, c.ref_externa, c.creado_en
    from jsonb_populate_recordset(null::public.movimientos, p_copia -> 'movimientos') c
    where c.user_id = v_antes
    on conflict do nothing;
  get diagnostics v_movs = row_count;
  return jsonb_build_object('movimientos', v_movs, 'demas', v_demas);
end $$;

revoke execute on function crear_clave_copia(), estado_copia(), copia_de_clave(text), confirmar_copia(text),
  restaurar_copia(jsonb, boolean) from public, anon, authenticated;
grant execute on function crear_clave_copia(), estado_copia(), restaurar_copia(jsonb, boolean) to authenticated;
grant execute on function copia_de_clave(text), confirmar_copia(text) to service_role;
notify pgrst, 'reload schema';
