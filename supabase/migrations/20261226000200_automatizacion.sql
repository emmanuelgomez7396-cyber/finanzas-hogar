-- 1. VERIFICACIÓN EN DOS PASOS: si la persona la activó, la base de datos también la exige.
create or replace function privado.mi_hogar() returns uuid
language sql stable security definer set search_path = '' as $$
  select m.hogar_id from public.miembros m
  where m.user_id = (select auth.uid())
    and (coalesce((select auth.jwt()) ->> 'aal', 'aal1') = 'aal2'
      or not exists (select 1 from auth.mfa_factors f
                     where f.user_id = (select auth.uid()) and f.status = 'verified'))
$$;

drop policy "borrar los míos" on movimientos;
create policy "borrar los míos" on movimientos for delete to authenticated
  using (hogar_id = (select privado.mi_hogar()) and user_id = (select auth.uid()));
drop policy "editar solo mi nombre" on miembros;
create policy "editar solo mi nombre" on miembros for update to authenticated
  using (hogar_id = (select privado.mi_hogar()) and user_id = (select auth.uid()))
  with check (hogar_id = (select privado.mi_hogar()) and user_id = (select auth.uid()));
drop policy "solo dueno ve sus alertas" on ingesta_alertas;
create policy "solo dueno ve sus alertas" on ingesta_alertas for all to authenticated
  using (hogar_id = (select privado.mi_hogar()) and user_id = (select auth.uid()))
  with check (hogar_id = (select privado.mi_hogar()) and user_id = (select auth.uid()));

-- 2. ME PAGARON: abre el periodo y registra el ingreso, o no hace nada.
create function me_pagaron(p_monto numeric, p_fecha date, p_saldo_anterior numeric default 0, p_descripcion text default 'Pago')
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if exists (select 1 from public.periodos where inicio >= p_fecha) then
    raise exception 'Ya hay un periodo que empieza en esa fecha o después';
  end if;
  insert into public.periodos (inicio, saldo_inicial) values (p_fecha, coalesce(p_saldo_anterior, 0));
  insert into public.movimientos (descripcion, monto, tipo, fecha, es_privado, revisado)
  values (p_descripcion, p_monto, 'ingreso', p_fecha, false, true);
end $$;

-- 3. TARJETA Y METAS ---------------------------------------------------------
-- Compras y reembolsos de las tarjetas de crédito, menos las transferencias registradas en ellas (pagos).
create function tarjeta_por_pagar() returns numeric
language sql stable security invoker set search_path = '' as $$
  select greatest(0, coalesce(sum(case when m.tipo = 'gasto' then m.monto
    when m.tipo = 'transferencia' or m.es_reembolso then -m.monto else 0 end), 0))
  from public.movimientos m join public.cuentas c on c.id = m.cuenta_id
  where c.clase = 'credito' and not m.es_privado
$$;

create function avance_metas() returns table (meta_id uuid, ahorrado numeric)
language sql stable security invoker set search_path = '' as $$
  select m.meta_id, sum(m.monto) from public.movimientos m
  where m.tipo = 'ahorro' and m.meta_id is not null and not m.es_privado group by 1
$$;

-- 4. CLAVE PARA CONECTAR EL CORREO -------------------------------------------
-- Cada persona crea la suya desde la app. Solo se guarda la huella; crear otra anula la anterior.
create table privado.claves_ingesta (
  user_id uuid primary key references auth.users (id) on delete cascade,
  clave_hash bytea not null unique,
  nombres text[] not null default '{}',
  creada_en timestamptz not null default now()
);
revoke all on privado.claves_ingesta from public, anon, authenticated;

create function crear_clave_ingesta(p_nombres text[]) returns text
language plpgsql security definer set search_path = '' as $$
declare v_clave text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if privado.mi_hogar() is null then raise exception 'No tienes un hogar'; end if;
  if cardinality(coalesce(p_nombres, '{}')) = 0 then raise exception 'Escribe tu nombre como aparece en BBVA'; end if;
  insert into privado.claves_ingesta (user_id, clave_hash, nombres)
  values ((select auth.uid()), sha256(convert_to(v_clave, 'UTF8')), p_nombres)
  on conflict (user_id) do update set clave_hash = excluded.clave_hash, nombres = excluded.nombres, creada_en = now();
  return v_clave;
end $$;

create function correo_conectado() returns timestamptz
language sql stable security definer set search_path = '' as $$
  select creada_en from privado.claves_ingesta where user_id = (select auth.uid()) and privado.mi_hogar() is not null
$$;

-- Solo la usa la función que recibe los correos.
create function persona_de_clave(p_clave text) returns table (user_id uuid, hogar_id uuid, nombres text[])
language sql stable security definer set search_path = '' as $$
  select m.user_id, m.hogar_id,
    (select coalesce(array_agg(n), '{}') from privado.claves_ingesta k2
       join public.miembros m2 on m2.user_id = k2.user_id, unnest(k2.nombres) n
     where m2.hogar_id = m.hogar_id)
  from privado.claves_ingesta k join public.miembros m on m.user_id = k.user_id
  where k.clave_hash = sha256(convert_to(p_clave, 'UTF8'))
$$;

revoke execute on function me_pagaron(numeric, date, numeric, text), tarjeta_por_pagar(), avance_metas(),
  crear_clave_ingesta(text[]), correo_conectado(), persona_de_clave(text) from public, anon, authenticated;
grant execute on function me_pagaron(numeric, date, numeric, text), tarjeta_por_pagar(), avance_metas(),
  crear_clave_ingesta(text[]), correo_conectado() to authenticated;
grant execute on function persona_de_clave(text) to service_role;

notify pgrst, 'reload schema';
