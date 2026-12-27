// Camino completo del correo: script de Gmail → función ingesta → base de datos con sus permisos.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { registerHooks } from "node:module";
import fs from "node:fs";
import vm from "node:vm";
import { createClient } from "@supabase/supabase-js";

const API = "http://127.0.0.1:54399";
let servidor, manejar;
registerHooks({ resolve: (e, c, sig) => sig(e.replace(/^npm:(@supabase\/supabase-js)@2$/, "$1"), c) });
const cuerpoCompra = (valor, fecha = "2027-01-05") => `Fecha de la operación: ${fecha} Establecimiento: Tienda Valor: $${valor} Hora: 15:52`;
const envio = (a) => `Fecha y hora 2027/01/06 15:24 Valor enviado $ 28.900,00 Persona que recibe ${a} Entidad que recibe Banco Ejemplo`;
const banco = ["BBVA <BBVA@bbvanet.com.co>", "bbvanet.com.co"], breb = ["notificacionesBreB@bbva.com", "bbva.com"];
const correo = (id, [from, dom], subject, body, auth) => ({ id, from, subject, body, auth: auth ?? `mx.google.com; dkim=pass header.i=@${dom}; dmarc=pass (p=REJECT) header.from=${dom}` });

const llamar = (clave, correos, extra = {}) => manejar(new Request(`${API}/functions/v1/ingesta`, { method: "POST", headers: { "x-ingesta-token": clave, "content-type": "application/json" }, body: JSON.stringify({ correos }), ...extra }));

/** Corre el script real de Gmail. Devuelve las etiquetas que puso. */
async function gmail(clave, correos) {
  const puestas = {}, pedidos = [];
  let respuestas = [];
  const correr = () => {
    let n = 0;
    const c = { PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (k === "INGESTA_TOKEN" ? clave : "u") }) }, LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
      GmailApp: { search: () => [1], getUserLabelByName: (x) => x, getMessagesForThreads: () => [correos.map((m) => ({ getId: () => m.id, getFrom: () => m.from, getSubject: () => m.subject, getPlainBody: () => m.body, getHeader: () => m.auth, getThread: () => ({ addLabel: (l) => (puestas[m.id] = l) }) }))] },
      UrlFetchApp: { fetch: (_, o) => { if (!respuestas[n]) { pedidos.push(o); throw new Error("pendiente"); } const r = respuestas[n++]; return { getResponseCode: () => r.c, getContentText: () => r.t }; } } };
    vm.createContext(c); vm.runInContext(fs.readFileSync("public/gmail-script.txt", "utf8"), c); c.enviarMovimientos();
  };
  // Apps Script espera la respuesta; aquí se pide primero y luego se repite con ella.
  for (;;) {
    try { correr(); return puestas; } catch (e) {
      if (e.message !== "pendiente") throw e;
      const r = await llamar(pedidos.at(-1).headers["x-ingesta-token"], JSON.parse(pedidos.at(-1).payload).correos);
      respuestas.push({ c: r.status, t: await r.text() });
    }
  }
}
const persona = async (email) => { const s = createClient(API, "publica", { auth: { persistSession: false } }); const { error } = await s.auth.signUp({ email, password: "x" }); assert.ifError(error); return s; };
const ok = async (p) => { const { data, error } = await p; assert.ifError(error); return data; };

before(async () => {
  servidor = spawn(process.execPath, ["pruebas/servidor.mjs"], { env: { ...process.env, PUERTO: "54399" }, stdio: "ignore" });
  for (let i = 0; i < 80; i++) { try { await fetch(API + "/rest/v1/hogares"); break; } catch { await new Promise((r) => setTimeout(r, 250)); } }
  const env = { SUPABASE_URL: API, SUPABASE_SERVICE_ROLE_KEY: "clave-servicio" };
  globalThis.Deno = { env: { get: (k) => env[k] }, serve: (f) => { manejar = f; } };
  await import("../supabase/functions/finanzas-ingesta/index.ts");
});
after(() => servidor.kill());

test("del correo a la app, para los dos", async () => {
  const a = await persona("a@x.co"), b = await persona("b@x.co");
  await ok(a.rpc("crear_hogar", { p_hogar: "Casa", p_mi_nombre: "Luis" }));
  await ok(b.rpc("unirse_a_hogar", { p_codigo: await ok(a.rpc("crear_invitacion")), p_mi_nombre: "Ana" }));
  const kA = await ok(a.rpc("crear_clave_ingesta", { p_nombres: ["LUIS EJEMPLO"] }));
  await ok(b.rpc("crear_clave_ingesta", { p_nombres: ["ANA EJEMPLO"] }));
  const correos = [
    correo("c1", banco, "Compra Exitosa", cuerpoCompra("12,900.00")),
    correo("c6", banco, "Compra Exitosa", "Detalles de la operación:\n\n   - *Tarjeta terminada en:* *0773\n   - *Fecha de la operación:* 2027-01-07\n   - *Establecimiento:* Tiendas ara\n   - *Valor:* $10,240.00\n   - *Hora:* 10:45\n"),
    correo("c2", breb, "Tu envío con llave fue exitoso", envio("ANA EJEMPLO")),
    correo("c3", banco, "Compra Exitosa", "formato nuevo del banco"),
    correo("c4", banco, "Compra Exitosa", cuerpoCompra("99,000.00"), "mx.google.com; dmarc=fail header.from=bbvanet.com.co"),
    correo("c5", banco, "Compra No Exitosa", cuerpoCompra("5,000.00")),
  ];
  const et = await gmail(kA, correos);
  assert.deepEqual(et, { c1: "FinanzasOK", c6: "FinanzasOK", c2: "FinanzasOK", c3: "FinanzasRevisar", c4: "FinanzasRevisar" });
  await gmail(kA, correos); // La segunda vez no duplica nada.
  const m = await ok(a.from("movimientos").select("*").order("fecha"));
  assert.deepEqual(m.map((x) => [x.descripcion, x.monto, x.tipo, x.es_privado, x.revisado]), [["Tienda", 12900, "gasto", true, false], ["ANA EJEMPLO", 28900, "transferencia", true, false], ["Tiendas ara", 10240, "gasto", true, false]]);
  assert.equal((await ok(a.from("ingesta_alertas").select("*"))).length, 1);
  assert.equal((await ok(b.from("movimientos").select("*"))).length, 0);
  assert.equal((await ok(b.from("ingesta_alertas").select("*"))).length, 0);
});
test("rechaza claves malas y datos mal formados", async () => {
  assert.equal((await llamar("", [])).status, 401);
  assert.equal((await llamar("0".repeat(64), [])).status, 401);
  assert.equal((await manejar(new Request(API, { method: "GET" }))).status, 405);
});
