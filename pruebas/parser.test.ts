import { test } from "node:test";
import assert from "node:assert/strict";
import { leerCorreo } from "../supabase/functions/finanzas-ingesta/parser.ts";

const banco = "BBVA <BBVA@bbvanet.com.co>";
const breb = "notificacionesBreB@bbva.com";
const compra = `Detalles de la operación:
* Tarjeta terminada en: *0000
* Fecha de la operación: 2026-12-25
* Establecimiento: Tienda Ejemplo
* Valor: $12,900.00
* Hora: 15:52`;
const envio = (quien: string) => `Fecha y hora
2026/12/25 15:24
Valor enviado
$ 28.900,00
Persona que recibe
${quien}
Entidad que recibe
Banco Ejemplo`;

test("compra con tarjeta", () => {
  assert.deepEqual(leerCorreo({ id: "a1", from: banco, subject: "Compra Exitosa", body: compra }), {
    descripcion: "Tienda Ejemplo", monto: 12900, tipo: "gasto", fecha: "2026-12-25", ref_externa: "a1",
  });
});
test("envío Bre-B: el punto separa miles", () => {
  const m = leerCorreo({ id: "b1", from: breb, subject: "Tu envío con llave fue exitoso", body: envio("ANA EJEMPLO") });
  assert.equal(m?.monto, 28900);
  assert.equal(m?.tipo, "gasto");
});
test("envío a una cuenta propia no es gasto", () => {
  const m = leerCorreo(
    { id: "b2", from: breb, subject: "Tu envío con llave fue exitoso", body: envio("José Pérez") }, ["JOSE PEREZ"]);
  assert.equal(m?.tipo, "transferencia");
});
test("entrada Bre-B", () => {
  const m = leerCorreo({ id: "b3", from: breb, subject: "Recibiste dinero en tu cuenta a través de Bre-B.",
    body: "Fecha y hora 2026/12/16 19:11 Valor recibido $ 1.400.000,00 Persona que envía ANA EJEMPLO Tipo de llave X" });
  assert.equal(m?.monto, 1400000);
  assert.equal(m?.tipo, "ingreso");
});
test("plata entre la pareja: ni gasto ni ingreso", () => {
  const nombres = ["ANA EJEMPLO GOMEZ", "ANA EJEMPLO"]; // completo en el envío, corto en la entrada
  const sale = leerCorreo({ id: "p1", from: breb, subject: "Tu envío con llave fue exitoso",
    body: envio("ANA EJEMPLO GOMEZ") }, nombres);
  const entra = leerCorreo({ id: "p2", from: breb, subject: "Recibiste dinero en tu cuenta a través de Bre-B.",
    body: "Fecha y hora 2026/12/16 19:11 Valor recibido $ 50.000,00 Persona que envía ANA EJEMPLO Tipo de llave X" }, nombres);
  assert.equal(sale?.tipo, "transferencia");
  assert.equal(entra?.tipo, "transferencia");
});
test("pago de factura", () => {
  const m = leerCorreo({ id: "c1", from: banco, subject: "BBVA Móvil - Pago de Facturas",
    body: "Realizaste un pago por $44,600.00 de *123 OPERADOR MOVIL*, referencia de pago 999 desde tu cuenta No.XXXX0000. Hora 16:11 el 2026-12-16." });
  assert.equal(m?.descripcion, "OPERADOR MOVIL");
  assert.equal(m?.monto, 44600);
});
test("ignora lo que no es un movimiento", () => {
  assert.equal(leerCorreo({ id: "d1", from: banco, subject: "Compra No Exitosa", body: compra }), null);
  assert.equal(leerCorreo({ id: "d2", from: "falso@otro.com", subject: "Compra Exitosa", body: compra }), null);
  assert.equal(leerCorreo({ id: "d3", from: banco, subject: "Compra Exitosa", body: "sin datos" }), null);
});
