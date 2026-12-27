import { test } from "node:test";
import assert from "node:assert/strict";
import { porCategoria, porDia, topeEje } from "../lib/grafica.ts";
const g = (fecha: string, persona: string, categoria: string | null, neto: number) => ({ fecha, persona, categoria, privado: false, neto });
const series = ["a", "b"].map((p) => ({ nombre: p, color: "", es: (x: { persona: string }) => x.persona === p }));
const gastos = [g("2027-01-02", "a", "m", 100), g("2027-01-02", "b", "m", 50), g("2027-01-04", "b", null, 200)];
test("por categoría: ordena y reparte por persona", () =>
  assert.deepEqual(porCategoria(gastos, series), [{ clave: "", partes: [0, 200], total: 200 }, { clave: "m", partes: [100, 50], total: 150 }]));
test("por día: incluye días vacíos y pasa a semanas en rangos largos", () => {
  assert.deepEqual(porDia(gastos, series, "2027-01-01", "2027-01-05").filas.map((f) => f.total), [0, 150, 0, 200]);
  const s = porDia(gastos, series, "2027-01-01", "2027-03-01");
  assert.deepEqual([s.cada, s.filas[0].total, s.filas.reduce((t, f) => t + f.total, 0)], [7, 350, 350]);
});
test("eje redondo", () => assert.deepEqual([0, 150, 200000, 210000, 999].map(topeEje), [1, 200, 200000, 500000, 1000]));
