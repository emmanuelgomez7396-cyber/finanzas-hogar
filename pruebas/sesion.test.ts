import { test } from "node:test";
import assert from "node:assert/strict";
import { sesionVencida } from "../lib/sesion.ts";
import { traducir } from "../lib/errores.ts";

const ahora = Date.UTC(2027, 0, 31, 12);
const token = (amr: unknown) => `x.${Buffer.from(JSON.stringify({ amr, nombre: "ñ?>" })).toString("base64url")}.x`;
const hace = (dias: number, method = "password") => ({ method, timestamp: ahora / 1000 - dias * 86400 });

test("la sesión caduca a los 30 días de escribir la contraseña", () => {
  assert.equal(sesionVencida(token([hace(29)]), ahora), false);
  assert.equal(sesionVencida(token([hace(31)]), ahora), true);
  assert.equal(sesionVencida(token([hace(31), hace(1, "totp")]), ahora), true);
  for (const malo of ["", "x", token(undefined), token([]), token([{ method: "password" }])]) assert.equal(sesionVencida(malo, ahora), true);
});

test("un error interno no se le muestra a la persona", () => {
  assert.equal(traducir('new row violates check constraint "monto_razonable"', "23514"), "Un dato no es válido. Revísalo e intenta de nuevo.");
  assert.equal(traducir('permission denied for table movimientos', "42501"), "No tienes permiso para hacer ese cambio.");
  assert.equal(traducir('column "x" does not exist', "42703"), "No se pudo completar. Intenta de nuevo.");
  assert.equal(traducir("Código inválido o vencido", "P0001"), "Código inválido o vencido");
  assert.equal(traducir("Invalid login credentials"), "El correo o la contraseña no coinciden.");
});
