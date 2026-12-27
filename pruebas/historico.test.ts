import { test } from "node:test";
import assert from "node:assert/strict";
import { filtrar, meses, diasDelMes, rango, SIN_FILTROS, sumas } from "../lib/historico.ts";
import type { Movimiento } from "../lib/tipos.ts";
const f = (mes: string, persona: string, privado: boolean, entro: number, gastos: number, ahorro: number, por_revisar = 0) => ({ mes: `${mes}-01`, persona, privado, entro, gastos, ahorro, movimientos: 1, por_revisar });
let n = 0;
const m = (x: Partial<Movimiento>): Movimiento => ({ id: String(++n), user_id: "a", descripcion: "Tienda", monto: 100, tipo: "gasto", fecha: "2027-01-10", es_privado: false, revisado: true, es_reembolso: false, es_liquidacion: false, contraparte_id: null, liquida_fecha: null, cuenta_id: null, categoria_id: null, meta_id: null, deuda_id: null, gasto_fijo_id: null, notas: null, fuente: "manual", ...x });

test("meses: lo mío suma privado y compartido; el hogar, solo lo compartido de los dos", () => {
  const filas = [f("2027-01", "a", false, 1000, 300, 100), f("2027-01", "a", true, 0, 50, 0, 2), f("2027-01", "b", false, 500, 200, 0), f("2027-02", "a", false, 0, 80, 0)];
  assert.deepEqual(meses(filas, "a").map((x) => [x.mes, x.entro, x.gastos, x.ahorro, x.sobro, x.revisar]), [["2027-02", 0, 80, 0, -80, 0], ["2027-01", 1000, 350, 100, 550, 2]]);
  assert.deepEqual(meses(filas, "hogar").map((x) => x.sobro), [-80, 900]);
});
test("rango: varios meses, días exactos y todo", () => {
  assert.deepEqual(rango({ ...SIN_FILTROS, meses: ["2027-02", "2026-12"] }), ["2026-12-01", "2027-02-28"]);
  assert.deepEqual(rango({ ...SIN_FILTROS, desde: "2027-01-05" }), ["2027-01-05", ""]);
  assert.deepEqual(diasDelMes("2028-02"), ["2028-02-01", "2028-02-29"]);
});
test("filtrar: cada filtro y su combinación", () => {
  const l = [m({ descripcion: "ÉXITO Centro", monto: 200, categoria_id: "c" }), m({ fecha: "2027-02-01", categoria_id: "c", fuente: "bbva", revisado: false }), m({ tipo: "ingreso", es_reembolso: true, monto: 30, categoria_id: "c" }),
    m({ tipo: "ingreso", monto: 1000 }), m({ tipo: "ahorro", monto: 50, meta_id: "x" }), m({ user_id: "b", monto: 70, gasto_fijo_id: "g" }), m({ es_privado: true, monto: 9 }), m({ fecha: "2027-03-31", tipo: "transferencia" })];
  const ver = (x: object, quien = "a") => filtrar(l, { ...SIN_FILTROS, ...x }, quien).map((y) => l.indexOf(y));
  assert.deepEqual(ver({}), [0, 1, 2, 3, 4, 6, 7]);
  assert.deepEqual(ver({}, "hogar"), [0, 1, 2, 3, 4, 5, 7]);
  assert.deepEqual(ver({ meses: ["2027-01", "2027-03"] }), [0, 2, 3, 4, 6, 7]);
  assert.deepEqual(ver({ desde: "2027-02-01", hasta: "2027-03-31" }), [1, 7]);
  assert.deepEqual(ver({ tipo: "gasto" }), [0, 1, 2, 6]); // El reembolso va con los gastos porque les resta.
  assert.deepEqual(ver({ tipo: "ingreso" }), [3]);
  assert.deepEqual(ver({ categorias: ["c"] }), [0, 1, 2]);
  assert.deepEqual(ver({ categorias: [""] }), [6]); // Sin categoría: solo gastos.
  assert.deepEqual(ver({ categorias: ["c", ""], texto: "exito" }), [0]);
  assert.deepEqual(ver({ min: 100, max: 200 }), [0, 1, 7]);
  assert.deepEqual(ver({ quien: "privado" }), [6]);
  assert.deepEqual(ver({ quien: "b" }, "hogar"), [5]);
  assert.deepEqual([ver({ revisar: true }), ver({ fijos: true }, "hogar"), ver({ meta: "x" }), ver({ fuente: "bbva" })], [[1], [5], [4], [1]]);
  assert.deepEqual(sumas(filtrar(l, { ...SIN_FILTROS }, "a")), { entro: 1000, gastos: 279, ahorro: 50, traslados: 100 });
});
