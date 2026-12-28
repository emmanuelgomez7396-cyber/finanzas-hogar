import { test } from "node:test";
import assert from "node:assert/strict";
import { celda, cop, diasSinCorreos, escribirMonto, fechaDePago, hoy, leerMonto, montoATexto, ritmo, saludo, sumarDias } from "../lib/formato.ts";

test("montos: leer, escribir y mostrar", () => {
  assert.equal(leerMonto("12.900,50"), 12900.5);
  assert.equal(leerMonto(""), null);
  assert.equal(escribirMonto("1234567"), "1.234.567");
  assert.equal(escribirMonto("12.9001"), "129.001");
  assert.equal(leerMonto(montoATexto(4417703.55)), 4417703.55);
  assert.equal(cop(1400000), "$1.400.000");
  assert.equal(cop(4417703.5), "$4.417.703,50");
  assert.equal(cop(-100000), "-$100.000");
});
test("CSV: neutraliza fórmulas y respeta números", () => {
  for (const c of ["=1+1", "+57", "-x", "@a", "\tx"]) assert.ok(celda(c).replace(/^"/, "").startsWith("'"));
  assert.equal(celda(-5), "-5");
  assert.equal(celda("x,=1+1,y"), "x,'=1+1,y");
  assert.equal(celda("Cafe-bar, sede 2"), "Cafe-bar, sede 2");
  assert.equal(celda('a;"b"'), '"a;""b"""');
});
test("hoy usa la hora de Colombia", () => assert.equal(hoy(new Date("2027-01-01T03:00:00Z")), "2026-12-31"));
test("ritmo del periodo", () => {
  assert.deepEqual(ritmo("2027-01-01", "2027-01-26", "2027-01-05"), { total: 25, van: 5, parte: 0.2 });
  assert.equal(ritmo("2027-01-01", "2027-01-26", "2027-03-01").parte, 1);
  assert.equal(sumarDias("2027-03-01", -1), "2027-02-28");
});

test("día de pago dentro del periodo", () =>
  assert.deepEqual([fechaDePago("2027-01-26", 28), fechaDePago("2027-01-26", 5), fechaDePago("2027-02-10", 31), fechaDePago("2026-12-26", 5), fechaDePago("2027-01-31", 30)], ["2027-01-28", "2027-02-05", "2027-02-28", "2027-01-05", "2027-02-28"]));

test("aviso de BBVA: desde el tercer día sin correos", () => {
  const d = (u: string | undefined, dia: string, clave: string | null = "2027-01-01T12:00:00Z") => diasSinCorreos(clave, u, dia);
  assert.deepEqual([d("2027-01-10T15:00:00Z", "2027-01-12"), d("2027-01-10T15:00:00Z", "2027-01-13"), d(undefined, "2027-01-05"), d("2026-12-01T15:00:00+00:00", "2027-01-02"), d(undefined, "2027-02-01", null)], [null, 3, 4, null, null]);
});

test("saludo según la hora de Colombia", () =>
  assert.deepEqual(["2027-01-01T13:00:00Z", "2027-01-01T18:00:00Z", "2027-01-02T01:00:00Z", "2027-01-01T08:00:00Z"].map((x) => saludo(new Date(x))), ["Buenos días", "Buenas tardes", "Buenas noches", "Buenas noches"]));
