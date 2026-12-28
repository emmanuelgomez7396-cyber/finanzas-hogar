import assert from "node:assert/strict";
import test from "node:test";
import { leerEnlace } from "../lib/recuperacion.ts";

test("reconoce el enlace de recuperación solo si trae la sesión", () => {
  assert.equal(leerEnlace("#access_token=a&refresh_token=b&type=recovery"), "recuperar");
  assert.equal(leerEnlace("#type=recovery"), null);
  assert.equal(leerEnlace("#access_token=a&type=signup"), null);
});
test("reconoce un enlace vencido o ya usado", () => {
  assert.equal(leerEnlace("#error=access_denied&error_code=otp_expired&error_description=x"), "vencido");
});
test("no confunde una invitación ni una entrada normal", () => {
  assert.equal(leerEnlace(""), null);
  assert.equal(leerEnlace("#codigo=" + "0".repeat(32)), null);
});
