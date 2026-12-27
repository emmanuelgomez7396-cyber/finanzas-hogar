// Copias de seguridad: qué lleva cada una, cómo se guarda en Drive y cómo se recupera.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { registerHooks } from "node:module";
import { crearBase, A, B, C } from "./base.mjs";

const lit = (o) => `'${JSON.stringify(o).replaceAll("'", "''")}'::jsonb`;
async function conDatos() {
  const x = await crearBase();
  const { db, q, como, cat } = x;
  await db.exec(`insert into cuentas(nombre,clase) values('Nómina','debito');
    insert into metas(nombre,objetivo) values('Viaje',1000000);insert into deudas(nombre,monto_inicial) values('Crédito',500000);
    insert into presupuestos(categoria_id,desde,tope) values('${cat}','2027-01-01',400000);
    insert into gastos_fijos(nombre,monto) values('Arriendo',900000);
    insert into gastos_fijos(nombre,monto,dueno_id) values('Gimnasio A',80000,'${A}');
    insert into movimientos(descripcion,monto,tipo,fecha,es_privado,categoria_id,fuente,ref_externa) values('privado A',1000,'gasto','2027-01-05',true,'${cat}','bbva','r1');
    insert into movimientos(descripcion,monto,tipo,fecha,es_privado,gasto_fijo_id) select 'arriendo pagado',900000,'gasto','2027-01-06',false,id from gastos_fijos where nombre='Arriendo';
    insert into movimientos(descripcion,monto,tipo,fecha,es_privado,es_liquidacion,contraparte_id) values('liquida',5000,'transferencia','2027-01-07',false,true,'${B}')`);
  await como(B);
  await db.exec(`insert into gastos_fijos(nombre,monto,dueno_id) values('Curso B',70000,'${B}');
    insert into movimientos(descripcion,monto,tipo,fecha,es_privado) values('privado B',2000,'gasto','2027-01-05',true),('compartido B',3000,'gasto','2027-01-05',false)`);
  const clave = async (u) => { await como(u); return (await q(`select crear_clave_copia() c`))[0].c; };
  const copia = async (k) => { await db.exec("reset role;set role service_role"); return (await q(`select copia_de_clave('${k}') c`))[0].c; };
  const restaurar = async (c, aplicar) => (await q(`select restaurar_copia(${lit(c)},${aplicar}) r`))[0].r;
  return { ...x, clave, copia, restaurar };
}
const nombres = (c, t = "movimientos", k = "descripcion") => c[t].map((m) => m[k]).sort();

test("cada copia lleva lo propio y lo del hogar, nunca lo privado del otro", async () => {
  const { clave, copia } = await conDatos();
  const a = await copia(await clave(A)), b = await copia(await clave(B));
  assert.deepEqual(nombres(a), ["arriendo pagado", "compartido B", "liquida", "privado A"]);
  assert.deepEqual(nombres(b), ["arriendo pagado", "compartido B", "liquida", "privado B"]);
  assert.deepEqual(nombres(a, "gastos_fijos", "nombre"), ["Arriendo", "Gimnasio A"]);
  assert.deepEqual(nombres(b, "gastos_fijos", "nombre"), ["Arriendo", "Curso B"]);
  assert.ok(!JSON.stringify(a).includes("privado B") && !JSON.stringify(b).includes("privado A"));
});
test("permisos: la copia solo sale con la clave, y otra clave anula la anterior", async () => {
  const { db, q, como, clave, copia } = await conDatos();
  const vieja = await clave(A), nueva = await clave(A);
  assert.equal(await copia(vieja), null);
  assert.ok(await copia(nueva));
  for (const r of ["anon", "authenticated"]) {
    await db.exec(`reset role;set role ${r}`);
    for (const s of [`select copia_de_clave('${nueva}')`, `select confirmar_copia('${nueva}')`, "select * from privado.claves_copia"]) await assert.rejects(q(s), /permission denied/);
  }
  await db.exec("reset role;set role anon");
  for (const s of ["select crear_clave_copia()", "select * from estado_copia()", "select restaurar_copia('{}')"]) await assert.rejects(q(s), /permission denied/);
  await como(C);
  await assert.rejects(q("select crear_clave_copia()"), /No tienes un hogar/);
  await assert.rejects(q(`select restaurar_copia('{"formato":1}')`), /No perteneces/);
});
test("con dos pasos activos, no se crea una clave sin el segundo paso", async () => {
  const { db, q, como } = await conDatos();
  await db.exec(`reset role;insert into auth.mfa_factors(user_id,status) values('${A}','verified')`);
  await como(A);
  await assert.rejects(q("select crear_clave_copia()"), /No tienes un hogar/);
  await db.exec("set test.aal='aal2'");
  assert.match((await q("select crear_clave_copia() c"))[0].c, /^[0-9a-f]{64}$/);
});
test("recuperar agrega lo borrado sin tocar lo demás ni duplicar", async () => {
  const { db, q, como, clave, copia, restaurar } = await conDatos();
  const c = await copia(await clave(A));
  await como(A);
  const foto = async () => ({ m: await q("select * from movimientos order by id"), f: await q("select * from gastos_fijos order by id"), p: await q("select * from presupuestos order by id"), k: await q("select * from categorias order by id") });
  const antes = await foto();
  assert.deepEqual(await restaurar(c, true), { movimientos: 0, demas: 0 });
  assert.deepEqual(await foto(), antes);

  await db.exec(`update movimientos set monto=1500 where descripcion='arriendo pagado';delete from movimientos where descripcion in ('privado A','liquida');delete from metas;delete from categorias`);
  assert.deepEqual(await restaurar(c, false), { movimientos: 2, demas: 3 }); // Meta, categoría y su tope.
  assert.equal((await q("select 1 from metas")).length, 0); // Contar no cambia nada.
  assert.deepEqual(await restaurar(c, true), { movimientos: 2, demas: 3 });
  const m = await q("select descripcion,monto,categoria_id from movimientos order by descripcion");
  assert.deepEqual(m.map((x) => [x.descripcion, +x.monto]), [["arriendo pagado", 1500], ["compartido B", 3000], ["liquida", 5000], ["privado A", 1000]]);
  assert.ok(m[3].categoria_id);
  assert.deepEqual(await restaurar(c, true), { movimientos: 0, demas: 0 });
  // Lo privado recuperado sigue siendo privado.
  await como(B);
  assert.equal((await q("select 1 from movimientos where descripcion='privado A'")).length, 0);
});
test("si el correo ya volvió a entrar, no se duplica", async () => {
  const { db, q, como, clave, copia, restaurar } = await conDatos();
  const c = await copia(await clave(A));
  await como(A);
  await db.exec(`delete from movimientos where descripcion='privado A';insert into movimientos(descripcion,monto,tipo,fecha,fuente,ref_externa) values('otra vez',1000,'gasto','2027-01-05','bbva','r1')`);
  assert.deepEqual(await restaurar(c, false), { movimientos: 0, demas: 0 });
  assert.deepEqual(await restaurar(c, true), { movimientos: 0, demas: 0 });
  assert.equal((await q("select 1 from movimientos where ref_externa='r1'")).length, 1);
});
test("no sirve la copia de la otra persona ni un archivo cualquiera", async () => {
  const { como, clave, copia, restaurar } = await conDatos();
  const b = await copia(await clave(B));
  await como(A);
  await assert.rejects(restaurar(b, true), /otra persona/);
  for (const x of [{}, [], { formato: 2 }]) await assert.rejects(restaurar(x, true), /no es una copia/);
});
test("base nueva, cuentas nuevas: entre las dos copias vuelve todo", async () => {
  const x = await conDatos();
  const a = await x.copia(await x.clave(A)), b = await x.copia(await x.clave(B));
  const n = await crearBase(true);
  const [A2, B2] = ["4", "5"].map((d) => `${d.repeat(8)}-1111-1111-1111-111111111111`);
  await n.exec(`insert into auth.users values('${A2}'),('${B2}')`);
  const q = async (s) => (await n.query(s)).rows, como = (u) => n.exec(`reset role;set role authenticated;set test.uid='${u}'`);
  const restaurar = async (c) => (await q(`select restaurar_copia(${lit(c)},true) r`))[0].r;
  await como(A2);
  await q("select crear_hogar('Casa','P1')");
  await n.exec("insert into categorias(nombre) values('Mercado')"); // La app crea categorías al empezar.
  await assert.rejects(restaurar(a), /las dos personas/);
  const cod = (await q("select crear_invitacion() c"))[0].c;
  await como(B2); await q(`select unirse_a_hogar('${cod}','P2')`);
  await como(A2); assert.equal((await restaurar(a)).movimientos, 3);
  await como(B2); assert.equal((await restaurar(b)).movimientos, 2);
  await n.exec("reset role");
  const m = await q("select m.descripcion d, m.user_id u, m.es_privado p, c.nombre c, m.contraparte_id k, g.nombre f from movimientos m left join categorias c on c.id=m.categoria_id left join gastos_fijos g on g.id=m.gasto_fijo_id order by 1");
  assert.deepEqual(m.map((r) => [r.d, r.u, r.p, r.c, r.k, r.f]), [["arriendo pagado", A2, false, null, null, "Arriendo"], ["compartido B", B2, false, null, null, null],
    ["liquida", A2, false, null, B2, null], ["privado A", A2, true, "Mercado", null, null], ["privado B", B2, true, null, null, null]]);
  assert.equal((await q("select 1 from categorias")).length, 1);
  assert.deepEqual((await q("select nombre, dueno_id from gastos_fijos order by 1")).map((r) => [r.nombre, r.dueno_id]), [["Arriendo", null], ["Curso B", B2], ["Gimnasio A", A2]]);
});

/** Drive y Apps Script de mentira, con el código real. */
function drive({ archivos = [], props = {}, respuestas }) {
  const carpetas = {}, pedidos = [];
  const P = { URL_COPIA: "u", COPIA_TOKEN: "k", ...props };
  const Archivo = (name, texto = "") => ({ name, texto, basura: false, getName() { return this.name; }, setContent(t) { this.texto = t; }, setTrashed(v) { this.basura = v; } });
  const it = (l) => { let i = 0; return { hasNext: () => i < l.length, next: () => l[i++] }; };
  const Carpeta = (id, fs_) => (carpetas[id] = { id, fs: fs_, getId: () => id, isTrashed: () => false, getFiles() { return it(this.fs.filter((f) => !f.basura)); }, getFilesByName(n) { return it(this.fs.filter((f) => f.name === n && !f.basura)); }, createFile(n, t) { this.fs.push(Archivo(n, t)); } });
  if (P.CARPETA) Carpeta(P.CARPETA, archivos.map((n) => Archivo(n)));
  const c = { console, PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => P[k] ?? null, setProperty: (k, v) => (P[k] = v) }) },
    Utilities: { formatDate: () => "2027-03-15" }, DriveApp: { getFolderById: (i) => { if (!carpetas[i]) throw new Error("no"); return carpetas[i]; }, createFolder: () => Carpeta("nueva", []) },
    UrlFetchApp: { fetch: (_, o) => { pedidos.push(JSON.parse(o.payload)); const r = respuestas[pedidos.length - 1]; return { getResponseCode: () => r[0], getContentText: () => r[1] }; } } };
  vm.createContext(c); vm.runInContext(fs.readFileSync("public/copia-script.txt", "utf8"), c);
  return { correr: () => c.guardarCopia(), carpetas, pedidos, P };
}
const OK = [200, '{"formato":1}'], SI = [200, "true"];
test("Drive: guarda, confirma y no repite la copia del mismo día", () => {
  const d = drive({ respuestas: [OK, SI, [200, '{"formato":1,"x":2}'], SI] });
  d.correr(); d.correr();
  assert.equal(d.P.CARPETA, "nueva");
  assert.deepEqual(d.carpetas.nueva.fs.map((f) => [f.name, f.texto]), [["finanzas-2027-03-15.json", '{"formato":1,"x":2}']]);
  assert.deepEqual(d.pedidos, [{}, { guardada: true }, {}, { guardada: true }]);
});
test("Drive: si la copia falla o llega mal, no guarda ni confirma", () => {
  for (const r of [[401, "No autorizado"], [500, "x"], [200, "<html>"], [200, "{}"]]) {
    const d = drive({ props: { CARPETA: "c" }, archivos: ["finanzas-2027-03-14.json"], respuestas: [r] });
    assert.throws(d.correr);
    assert.deepEqual([d.pedidos.length, d.carpetas.c.fs.length], [1, 1]);
  }
});
test("Drive: deja las últimas 30 y la primera de cada mes; no toca otros archivos", () => {
  const dias = []; for (let t = Date.UTC(2027, 0, 1); t < Date.UTC(2027, 2, 15); t += 864e5) dias.push(`finanzas-${new Date(t).toISOString().slice(0, 10)}.json`);
  const d = drive({ props: { CARPETA: "c" }, archivos: [...dias, "notas.json"], respuestas: [OK, SI] });
  d.correr();
  const quedan = d.carpetas.c.fs.filter((f) => !f.basura).map((f) => f.name).sort();
  assert.equal(quedan.length, 30 + 2 + 1);
  for (const n of ["finanzas-2027-01-01.json", "finanzas-2027-02-01.json", "finanzas-2027-03-15.json", "notas.json"]) assert.ok(quedan.includes(n), n);
});
test("función: exige la clave y separa pedir de confirmar", async () => {
  const { db, q, clave } = await conDatos();
  const k = await clave(A);
  await db.exec("reset role;set role service_role");
  registerHooks({ resolve: (e, c, sig) => (e.startsWith("npm:@supabase") ? { url: "data:text/javascript,export const createClient=(...a)=>globalThis.clienteDePrueba(...a)", shortCircuit: true } : sig(e, c)) });
  let manejar; const usadas = [];
  globalThis.Deno = { env: { get: () => "x" }, serve: (f) => { manejar = f; } };
  globalThis.clienteDePrueba = () => ({ rpc: async (f, a) => { usadas.push(f); return { data: (await q(`select ${f}('${a.p_clave}') r`))[0].r, error: null }; } });
  await import("../supabase/functions/finanzas-copia/index.ts");
  const llamar = (t, d) => manejar(new Request("http://x", { method: "POST", headers: { "x-copia-token": t }, body: JSON.stringify(d) }));
  assert.equal((await manejar(new Request("http://x"))).status, 405);
  assert.equal((await llamar("", {})).status, 401);
  assert.equal(usadas.length, 0);
  assert.equal((await llamar("0".repeat(64), {})).status, 401);
  assert.equal((await llamar("0".repeat(64), { guardada: true })).status, 401);
  const r = await llamar(k, {});
  assert.deepEqual([r.status, (await r.json()).formato], [200, 1]);
  const ultima = async () => { await db.exec("reset role"); const u = (await q("select ultima_copia u from privado.claves_copia"))[0].u; await db.exec("set role service_role"); return u; };
  assert.equal(await ultima(), null); // Pedirla no cuenta como guardada.
  assert.equal((await llamar(k, { guardada: true })).status, 200);
  assert.ok(await ultima());
});
