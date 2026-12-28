import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
const { leerCorreo } = await import("../supabase/functions/finanzas-ingesta/parser.ts");

const cuerpo = "Fecha de la operación: 2026-12-26 Establecimiento: Tienda Valor: $12,900.00 Hora: 15:52";
const correr = (mensajes, sinLeer = []) => {
  const enviados = [], etiquetas = [];
  const M = (m) => ({ getId: () => m.id, getFrom: () => m.from ?? "BBVA <BBVA@bbvanet.com.co>", getSubject: () => "Compra Exitosa", getPlainBody: () => cuerpo,
    getHeader: () => m.auth, getThread: () => ({ addLabel: (l) => etiquetas.push([m.id, l]) }) });
  const c = { PropertiesService: { getScriptProperties: () => ({ getProperty: () => "x" }) }, LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    GmailApp: { search: () => [1], getMessagesForThreads: () => [mensajes.map(M)], getUserLabelByName: (n) => n },
    UrlFetchApp: { fetch: (_, o) => { enviados.push(...JSON.parse(o.payload).correos); return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ sinLeer }) }; } } };
  vm.createContext(c);
  vm.runInContext(fs.readFileSync("public/gmail-script.txt", "utf8"), c);
  c.enviarMovimientos();
  return { ids: enviados.map((e) => e.id), enviados, etiquetas };
};
const REAL_BANCO = "mx.google.com; dkim=pass header.i=@bbvanet.com.co header.s=s1 header.b=abc; spf=pass (google.com: domain of bbva@bbvanet.com.co designates 1.2.3.4 as permitted sender) smtp.mailfrom=BBVA@bbvanet.com.co; dmarc=pass (p=REJECT sp=REJECT dis=NONE) header.from=bbvanet.com.co";

test("correo auténtico pasa y queda FinanzasOK", () => {
  const r = correr([{ id: "ok", auth: REAL_BANCO }]);
  assert.deepEqual([r.ids, r.etiquetas], [["ok"], [["ok", "FinanzasOK"]]]);
});
test("sin autenticación va a FinanzasRevisar", () => {
  const r = correr([{ id: "f", auth: "mx.google.com; spf=fail; dmarc=fail header.from=bbvanet.com.co" }]);
  assert.deepEqual([r.ids, r.etiquetas], [[], [["f", "FinanzasRevisar"]]]);
});
test("fecha inválida se descarta sola", () => {
  const l = ["2026-02-30", "2026-02-28"].map((f) => leerCorreo({ id: f, from: "BBVA@bbvanet.com.co", subject: "Compra Exitosa", body: cuerpo.replace("2026-12-26", f) }));
  assert.deepEqual([l[0], l[1]?.fecha], [null, "2026-02-28"]);
});
test("falso: firma válida de OTRO dominio que dice venir de BBVA", () => {
  const r = correr([{ id: "f", auth: "mx.google.com; dkim=pass header.i=@estafa.com; spf=pass smtp.mailfrom=x@estafa.com; dmarc=fail (p=NONE) header.from=bbvanet.com.co" }]);
  assert.deepEqual(r.ids, []);
});
test("falso: dirección de BBVA escrita en el nombre del remitente", () => {
  const from = '"<BBVA@bbvanet.com.co>" <x@estafa.com>';
  const r = correr([{ id: "f", from, auth: "mx.google.com; dkim=pass header.i=@estafa.com; dmarc=pass header.from=estafa.com" }]);
  assert.deepEqual(r.enviados.map((e) => leerCorreo(e)).filter(Boolean), []);
  assert.equal(leerCorreo({ id: "f", from, subject: "Compra Exitosa", body: cuerpo }), null);
});
test("falso: un dmarc=pass escrito entre comillas no cuenta", () => {
  const r = correr([{ id: "f", auth: 'mx.google.com; spf=pass smtp.mailfrom="a; dmarc=pass header.from=bbvanet.com.co"@estafa.com; dmarc=fail header.from=bbvanet.com.co' }]);
  assert.deepEqual([r.ids, r.etiquetas], [[], [["f", "FinanzasRevisar"]]]);
});
