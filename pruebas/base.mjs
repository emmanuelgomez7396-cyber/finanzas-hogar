// Base de datos de prueba en memoria: aplica las migraciones reales con usuarios simulados.
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
export const [A, B, C] = ["1", "2", "3"].map((n) => `${n.repeat(8)}-1111-1111-1111-111111111111`);
export async function crearBase(vacia) {
  const db = new PGlite();
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
create function auth.jwt() returns jsonb language sql stable as $$select jsonb_build_object('aal',coalesce(nullif(current_setting('test.aal',true),''),'aal1'))$$;
create table auth.mfa_factors(id uuid primary key default gen_random_uuid(),user_id uuid,status text);
grant usage on schema auth to authenticated,service_role,anon;grant usage on schema public to anon,authenticated,service_role;
alter default privileges in schema public grant all on tables to anon,authenticated,service_role;
alter default privileges in schema public grant execute on functions to anon,authenticated,service_role;`);
  // Otra app en el mismo proyecto: no debe cambiar.
  await db.exec(`create table public.users(id int);insert into public.users values(1);alter table public.users enable row level security;grant select on public.users to anon,authenticated;create function public.is_allowlisted_user() returns boolean language sql as 'select false'`);
  const dir = "supabase/migrations/";
  for (const f of fs.readdirSync(dir).sort()) await db.exec("begin;" + fs.readFileSync(dir + f, "utf8") + ";commit; set search_path = finanzas");
  if (vacia) return db;
  await db.exec(`insert into auth.users values('${A}'),('${B}'),('${C}')`);
  const q = async (s) => (await db.query(s)).rows;
  const como = (u) => db.exec(`reset role;set role authenticated;set test.uid='${u}'`);
  await como(A);
  const h = (await q(`select crear_hogar('Casa','Persona 1') h`))[0].h;
  const codigo = (await q(`select crear_invitacion() c`))[0].c;
  await como(B);
  await q(`select unirse_a_hogar(' ${codigo.toUpperCase()} ','Persona 2')`);
  await como(A);
  const cat = (await q(`insert into categorias(nombre) values('Mercado') returning id`))[0].id;
  await db.exec(`insert into periodos(inicio,saldo_inicial) values('2027-01-01',800000),('2027-01-26',0)`);
  return { db, q, como, h, codigo, cat };
}
