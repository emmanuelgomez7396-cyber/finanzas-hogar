-- Vive en esquemas propios (finanzas y finanzas_privado) para compartir el proyecto con otra app sin tocarla.
create schema finanzas;
set local search_path = finanzas, extensions;
create schema finanzas_privado;
create type tipo_movimiento as enum ('ingreso', 'gasto', 'ahorro', 'transferencia');
create table hogares (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  creado_en timestamptz not null default now()
);
create table miembros (
  user_id uuid primary key references auth.users (id) on delete cascade,
  hogar_id uuid not null references hogares (id) on delete cascade,
  nombre text not null,
  porcentaje numeric(5,2) not null default 50 check (porcentaje between 0 and 100),
  unique (user_id, hogar_id)
);
create table finanzas_privado.invitaciones (
  codigo_hash bytea primary key,
  hogar_id uuid not null references hogares (id) on delete cascade,
  vence_en timestamptz not null default now() + interval '24 hours',
  usada_en timestamptz
);
create function finanzas_privado.mi_hogar() returns uuid
language sql stable security definer set search_path = '' as $$
  select m.hogar_id from finanzas.miembros m
  where m.user_id = (select auth.uid())
    and (coalesce((select auth.jwt()) ->> 'aal', 'aal1') = 'aal2'
      or not exists (select 1 from auth.mfa_factors f
                     where f.user_id = (select auth.uid()) and f.status = 'verified'))
$$;
create function crear_hogar(p_hogar text, p_mi_nombre text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_hogar uuid;
begin
  if (select auth.uid()) is null then raise exception 'Debes iniciar sesión'; end if;
  if finanzas_privado.mi_hogar() is not null then raise exception 'Ya perteneces a un hogar'; end if;
  insert into finanzas.hogares (nombre) values (btrim(p_hogar)) returning id into v_hogar;
  insert into finanzas.miembros (user_id, hogar_id, nombre) values ((select auth.uid()), v_hogar, btrim(p_mi_nombre));
  return v_hogar;
end $$;
create function crear_invitacion() returns text
language plpgsql security definer set search_path = '' as $$
declare v_codigo text := replace(gen_random_uuid()::text, '-', '');
begin
  if finanzas_privado.mi_hogar() is null then raise exception 'No tienes un hogar'; end if;
  insert into finanzas_privado.invitaciones (codigo_hash, hogar_id)
  values (sha256(convert_to(v_codigo, 'UTF8')), finanzas_privado.mi_hogar());
  return v_codigo;
end $$;
create function unirse_a_hogar(p_codigo text, p_mi_nombre text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_hogar uuid;
  v_clean text := lower(btrim(coalesce(p_codigo, '')));
  v_actuales int;
begin
  if (select auth.uid()) is null then raise exception 'Debes iniciar sesión'; end if;
  if finanzas_privado.mi_hogar() is not null then raise exception 'Ya perteneces a un hogar'; end if;
  update finanzas_privado.invitaciones set usada_en = now()
  where codigo_hash = sha256(convert_to(v_clean, 'UTF8'))
    and usada_en is null and vence_en > now()
  returning hogar_id into v_hogar;
  if v_hogar is null then raise exception 'Código inválido o vencido'; end if;
  select count(*) into v_actuales from finanzas.miembros where hogar_id = v_hogar;
  if v_actuales >= 2 then raise exception 'Este hogar ya tiene los 2 integrantes permitidos'; end if;
  insert into finanzas.miembros (user_id, hogar_id, nombre) values ((select auth.uid()), v_hogar, btrim(p_mi_nombre));
  return v_hogar;
end $$;
create function actualizar_porcentajes_hogar(p_reparto jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_hogar uuid := finanzas_privado.mi_hogar();
  v_suma numeric;
  v_count int;
  v_miembros int;
begin
  if v_hogar is null then raise exception 'No perteneces a un hogar'; end if;
  select count(*) into v_miembros from finanzas.miembros where hogar_id = v_hogar;
  select count(*), coalesce(sum((elem->>'porcentaje')::numeric), 0)
  into v_count, v_suma from jsonb_array_elements(p_reparto) elem;
  if v_count <> v_miembros then
    raise exception 'Debes definir el porcentaje de todos los miembros del hogar';
  end if;
  if (select count(distinct m.user_id) from finanzas.miembros m
      join jsonb_array_elements(p_reparto) e on (e->>'user_id')::uuid = m.user_id
      where m.hogar_id = v_hogar) <> v_miembros then
    raise exception 'El reparto debe incluir a cada miembro del hogar una sola vez';
  end if;
  if round(v_suma, 2) <> 100.00 then
    raise exception 'Los porcentajes deben sumar exactamente 100%% (suma actual: %)', v_suma;
  end if;
  update finanzas.miembros m
  set porcentaje = round((elem->>'porcentaje')::numeric, 2)
  from jsonb_array_elements(p_reparto) elem
  where m.hogar_id = v_hogar and m.user_id = (elem->>'user_id')::uuid;
end $$;
create table cuentas (
  id uuid primary key default gen_random_uuid(),
  hogar_id uuid not null default finanzas_privado.mi_hogar() references hogares (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  nombre text not null,
  clase text not null check (clase in ('debito', 'credito', 'efectivo', 'ahorro')),
  unique (id, hogar_id)
);
create table categorias (
  id uuid primary key default gen_random_uuid(),
  hogar_id uuid not null default finanzas_privado.mi_hogar() references hogares (id) on delete cascade,
  nombre text not null,
  icono text,
  unique (hogar_id, nombre),
  unique (id, hogar_id)
);
create table presupuestos (
  id uuid primary key default gen_random_uuid(),
  hogar_id uuid not null default finanzas_privado.mi_hogar() references hogares (id) on delete cascade,
  categoria_id uuid not null,
  desde date not null,
  tope numeric(14,2) not null check (tope >= 0),
  unique (categoria_id, desde),
  foreign key (categoria_id, hogar_id) references categorias (id, hogar_id) on delete cascade
);
create table periodos (
  id uuid primary key default gen_random_uuid(),
  hogar_id uuid not null default finanzas_privado.mi_hogar() references hogares (id) on delete cascade,
  inicio date not null,
  saldo_inicial numeric(14,2) not null default 0,
  unique (hogar_id, inicio)
);
create table metas (
  id uuid primary key default gen_random_uuid(),
  hogar_id uuid not null default finanzas_privado.mi_hogar() references hogares (id) on delete cascade,
  nombre text not null,
  objetivo numeric(14,2) not null check (objetivo > 0),
  fecha_limite date,
  unique (id, hogar_id)
);
create table deudas (
  id uuid primary key default gen_random_uuid(),
  hogar_id uuid not null default finanzas_privado.mi_hogar() references hogares (id) on delete cascade,
  nombre text not null,
  monto_inicial numeric(14,2) not null check (monto_inicial > 0),
  saldo_real numeric(14,2) check (saldo_real >= 0),
  fecha_saldo date,
  tasa_ea numeric(6,3) check (tasa_ea >= 0),
  cuota numeric(14,2) check (cuota > 0),
  dia_pago int check (dia_pago between 1 and 31),
  unique (id, hogar_id)
);
create table movimientos (
  id uuid primary key default gen_random_uuid(),
  hogar_id uuid not null default finanzas_privado.mi_hogar(),
  user_id uuid not null default auth.uid(),
  descripcion text not null check (char_length(btrim(descripcion)) between 1 and 180),
  monto numeric(14,2) not null check (monto > 0),
  tipo tipo_movimiento not null,
  fecha date not null default (now() at time zone 'America/Bogota')::date,
  es_privado boolean not null default true,
  revisado boolean not null default false,
  es_reembolso boolean not null default false,
  es_liquidacion boolean not null default false,
  contraparte_id uuid,
  cuenta_id uuid,
  categoria_id uuid,
  meta_id uuid,
  deuda_id uuid,
  liquida_fecha date,
  notas text,
  fuente text not null default 'manual' check (fuente in ('manual', 'bbva', 'importado')),
  ref_externa text,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  actualizado_por uuid references auth.users (id),
  unique (user_id, fuente, ref_externa),
  check (liquida_fecha is null or es_liquidacion),
  check (not es_reembolso or tipo = 'ingreso'),
  check (not es_liquidacion or (tipo = 'transferencia' and not es_privado and contraparte_id is not null and contraparte_id <> user_id)),
  foreign key (user_id, hogar_id) references miembros (user_id, hogar_id) on delete restrict,
  foreign key (contraparte_id, hogar_id) references miembros (user_id, hogar_id) on delete restrict,
  foreign key (cuenta_id, hogar_id) references cuentas (id, hogar_id) on delete set null (cuenta_id),
  foreign key (categoria_id, hogar_id) references categorias (id, hogar_id) on delete set null (categoria_id),
  foreign key (meta_id, hogar_id) references metas (id, hogar_id) on delete set null (meta_id),
  foreign key (deuda_id, hogar_id) references deudas (id, hogar_id) on delete set null (deuda_id)
);
create index movimientos_hogar_fecha on movimientos (hogar_id, fecha desc);
create index idx_mov_por_revisar on movimientos (user_id, fecha desc) where not revisado;
create index idx_mov_compartidos_fecha on movimientos (hogar_id, fecha desc) where not es_privado;
create table ingesta_alertas (
  id uuid primary key default gen_random_uuid(),
  hogar_id uuid not null references hogares (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  ref_externa text not null,
  asunto_resumen text not null,
  motivo text not null,
  resuelta boolean not null default false,
  creado_en timestamptz not null default now(),
  unique (user_id, ref_externa)
);
create function finanzas_privado.auditar_edicion_movimiento() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.actualizado_en := now();
  new.actualizado_por := (select auth.uid());
  return new;
end $$;
create trigger trg_auditar_movimientos
  before update on movimientos
  for each row execute function finanzas_privado.auditar_edicion_movimiento();
revoke all on schema finanzas from public;
grant usage on schema finanzas to authenticated, service_role;
revoke all on schema finanzas_privado from public;
grant usage on schema finanzas_privado to authenticated, service_role;
revoke all on all tables in schema finanzas_privado from public, anon, authenticated;
revoke execute on all functions in schema finanzas from public, anon;
revoke execute on function finanzas_privado.mi_hogar() from public, anon;
grant execute on function finanzas_privado.mi_hogar() to authenticated, service_role;
grant execute on function crear_hogar(text, text), crear_invitacion(), unirse_a_hogar(text, text), actualizar_porcentajes_hogar(jsonb) to authenticated;
alter table hogares enable row level security;
create policy "mi hogar" on hogares for select to authenticated
  using (id = (select finanzas_privado.mi_hogar()));
grant select on hogares to authenticated;
alter table miembros enable row level security;
create policy "ver mi hogar" on miembros for select to authenticated
  using (hogar_id = (select finanzas_privado.mi_hogar()));
create policy "editar solo mi nombre" on miembros for update to authenticated
  using (hogar_id = (select finanzas_privado.mi_hogar()) and user_id = (select auth.uid()))
  with check (hogar_id = (select finanzas_privado.mi_hogar()) and user_id = (select auth.uid()));
grant select, update (nombre) on miembros to authenticated;
alter table ingesta_alertas enable row level security;
create policy "solo dueno ve sus alertas" on ingesta_alertas for all to authenticated
  using (hogar_id = (select finanzas_privado.mi_hogar()) and user_id = (select auth.uid()))
  with check (hogar_id = (select finanzas_privado.mi_hogar()) and user_id = (select auth.uid()));
grant select, update (resuelta) on ingesta_alertas to authenticated;
do $$
declare t text;
begin
  foreach t in array array['cuentas','categorias','presupuestos','periodos','metas','deudas'] loop
    execute format('alter table %I enable row level security', t);
    execute format(
      'create policy "del hogar" on %I for all to authenticated
         using (hogar_id = (select finanzas_privado.mi_hogar()))
         with check (hogar_id = (select finanzas_privado.mi_hogar()))', t);
    execute format('grant select, insert, update, delete on %I to authenticated', t);
  end loop;
end $$;
alter table movimientos enable row level security;
create policy "ver" on movimientos for select to authenticated
  using (hogar_id = (select finanzas_privado.mi_hogar()) and (not es_privado or user_id = (select auth.uid())));
create policy "crear los míos" on movimientos for insert to authenticated
  with check (hogar_id = (select finanzas_privado.mi_hogar()) and user_id = (select auth.uid()));
create policy "editar" on movimientos for update to authenticated
  using (hogar_id = (select finanzas_privado.mi_hogar()) and (not es_privado or user_id = (select auth.uid())))
  with check (hogar_id = (select finanzas_privado.mi_hogar()) and (not es_privado or user_id = (select auth.uid())));
create policy "borrar los míos" on movimientos for delete to authenticated
  using (hogar_id = (select finanzas_privado.mi_hogar()) and user_id = (select auth.uid()));
grant select, insert, delete,
  update (descripcion, monto, tipo, fecha, es_privado, revisado, es_reembolso, es_liquidacion, contraparte_id, liquida_fecha, cuenta_id, categoria_id, meta_id, deuda_id, notas)
  on movimientos to authenticated;
grant all on all tables in schema finanzas to service_role;
create function periodo_de(p_fecha date)
returns table (inicio date, fin date, saldo_inicial numeric)
language sql stable security invoker set search_path = '' as $$
  select p.inicio,
         (select min(n.inicio) from finanzas.periodos n where n.inicio > p.inicio),
         p.saldo_inicial
  from finanzas.periodos p
  where p.inicio <= p_fecha
  order by p.inicio desc limit 1
$$;
create function resumen_del_periodo(p_fecha date)
returns table (inicio date, fin date, saldo_inicial numeric, entro numeric, salio numeric, ahorrado numeric, queda numeric)
language sql stable security invoker set search_path = '' as $$
  select p.inicio, p.fin, p.saldo_inicial, t.entro, t.salio, t.ahorrado,
         p.saldo_inicial + t.entro - t.salio - t.ahorrado
  from finanzas.periodo_de(p_fecha) p
  cross join lateral (
    select
      coalesce(sum(m.monto) filter (where m.tipo = 'ingreso' and not m.es_reembolso), 0) as entro,
      coalesce(sum(m.monto) filter (where m.tipo = 'gasto'), 0)
        - coalesce(sum(m.monto) filter (where m.tipo = 'ingreso' and m.es_reembolso), 0) as salio,
      coalesce(sum(m.monto) filter (where m.tipo = 'ahorro'), 0) as ahorrado
    from finanzas.movimientos m
    where not m.es_privado and m.fecha >= p.inicio and (p.fin is null or m.fecha < p.fin)
  ) t
$$;
create function presupuesto_del_periodo(p_fecha date)
returns table (categoria_id uuid, nombre text, tope numeric, gastado numeric, disponible numeric, porcentaje_uso numeric)
language sql stable security invoker set search_path = '' as $$
  select c.id, c.nombre, t.tope, coalesce(g.neto, 0),
         case when t.tope is null then null else t.tope - coalesce(g.neto, 0) end,
         case when t.tope is null or t.tope <= 0 then null
              else round(coalesce(g.neto, 0) * 100.0 / t.tope, 1) end
  from finanzas.periodo_de(p_fecha) p
  cross join finanzas.categorias c
  left join lateral (
    select b.tope from finanzas.presupuestos b
    where b.categoria_id = c.id and b.desde <= p.inicio
    order by b.desde desc limit 1
  ) t on true
  left join lateral (
    select greatest(0,
      coalesce(sum(m.monto) filter (where m.tipo = 'gasto'), 0)
      - coalesce(sum(m.monto) filter (where m.tipo = 'ingreso' and m.es_reembolso), 0)
    ) as neto
    from finanzas.movimientos m
    where m.categoria_id = c.id and not m.es_privado
      and m.fecha >= p.inicio and (p.fin is null or m.fecha < p.fin)
  ) g on true
  order by c.nombre
$$;
create function cuentas_claras(p_fecha date, p_incluir_ahorro boolean default true)
returns table (user_id uuid, nombre text, pago numeric, le_toca numeric, liquidado_neto numeric, diferencia numeric)
language sql stable security invoker set search_path = '' as $$
  with p as (select * from finanzas.periodo_de(p_fecha)),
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
    from finanzas.movimientos m cross join p
    where not m.es_privado and m.fecha >= p.inicio and (p.fin is null or m.fecha < p.fin)
    group by 1
  ),
  liq_env as (
    select m.user_id, sum(m.monto) as total
    from finanzas.movimientos m cross join p
    where m.es_liquidacion and coalesce(m.liquida_fecha, m.fecha) >= p.inicio
      and (p.fin is null or coalesce(m.liquida_fecha, m.fecha) < p.fin)
    group by 1
  ),
  liq_rec as (
    select m.contraparte_id as user_id, sum(m.monto) as total
    from finanzas.movimientos m cross join p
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
    from finanzas.miembros x cross join tot t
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
revoke execute on function periodo_de(date), resumen_del_periodo(date),
  presupuesto_del_periodo(date), cuentas_claras(date, boolean) from public, anon;
grant execute on function periodo_de(date), resumen_del_periodo(date),
  presupuesto_del_periodo(date), cuentas_claras(date, boolean) to authenticated;
create function me_pagaron(p_monto numeric, p_fecha date, p_saldo_anterior numeric default 0, p_descripcion text default 'Pago')
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if exists (select 1 from finanzas.periodos where inicio >= p_fecha) then
    raise exception 'Ya hay un periodo que empieza en esa fecha o después';
  end if;
  insert into finanzas.periodos (inicio, saldo_inicial) values (p_fecha, coalesce(p_saldo_anterior, 0));
  insert into finanzas.movimientos (descripcion, monto, tipo, fecha, es_privado, revisado)
  values (p_descripcion, p_monto, 'ingreso', p_fecha, false, true);
end $$;
create function tarjeta_por_pagar() returns numeric
language sql stable security invoker set search_path = '' as $$
  select greatest(0, coalesce(sum(case when m.tipo = 'gasto' then m.monto
    when m.tipo = 'transferencia' or m.es_reembolso then -m.monto else 0 end), 0))
  from finanzas.movimientos m join finanzas.cuentas c on c.id = m.cuenta_id
  where c.clase = 'credito' and not m.es_privado
$$;
create function avance_metas() returns table (meta_id uuid, ahorrado numeric)
language sql stable security invoker set search_path = '' as $$
  select m.meta_id, sum(m.monto) from finanzas.movimientos m
  where m.tipo = 'ahorro' and m.meta_id is not null and not m.es_privado group by 1
$$;
create table finanzas_privado.claves_ingesta (
  user_id uuid primary key references auth.users (id) on delete cascade,
  clave_hash bytea not null unique,
  nombres text[] not null default '{}',
  creada_en timestamptz not null default now()
);
revoke all on finanzas_privado.claves_ingesta from public, anon, authenticated;
create function crear_clave_ingesta(p_nombres text[]) returns text
language plpgsql security definer set search_path = '' as $$
declare v_clave text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if finanzas_privado.mi_hogar() is null then raise exception 'No tienes un hogar'; end if;
  if cardinality(coalesce(p_nombres, '{}')) = 0 then raise exception 'Escribe tu nombre como aparece en BBVA'; end if;
  insert into finanzas_privado.claves_ingesta (user_id, clave_hash, nombres)
  values ((select auth.uid()), sha256(convert_to(v_clave, 'UTF8')), p_nombres)
  on conflict (user_id) do update set clave_hash = excluded.clave_hash, nombres = excluded.nombres, creada_en = now();
  return v_clave;
end $$;
create function correo_conectado() returns timestamptz
language sql stable security definer set search_path = '' as $$
  select creada_en from finanzas_privado.claves_ingesta where user_id = (select auth.uid()) and finanzas_privado.mi_hogar() is not null
$$;
create function persona_de_clave(p_clave text) returns table (user_id uuid, hogar_id uuid, nombres text[])
language sql stable security definer set search_path = '' as $$
  select m.user_id, m.hogar_id,
    (select coalesce(array_agg(n), '{}') from finanzas_privado.claves_ingesta k2
       join finanzas.miembros m2 on m2.user_id = k2.user_id, unnest(k2.nombres) n
     where m2.hogar_id = m.hogar_id)
  from finanzas_privado.claves_ingesta k join finanzas.miembros m on m.user_id = k.user_id
  where k.clave_hash = sha256(convert_to(p_clave, 'UTF8'))
$$;
revoke execute on function me_pagaron(numeric, date, numeric, text), tarjeta_por_pagar(), avance_metas(),
  crear_clave_ingesta(text[]), correo_conectado(), persona_de_clave(text) from public, anon, authenticated;
grant execute on function me_pagaron(numeric, date, numeric, text), tarjeta_por_pagar(), avance_metas(),
  crear_clave_ingesta(text[]), correo_conectado() to authenticated;
grant execute on function persona_de_clave(text) to service_role;
