import { test } from "node:test";
import assert from "node:assert/strict";
import { cierre, parecido, rubros, type Compartido } from "../lib/cierre.ts";
import type { FijoPeriodo } from "../lib/tipos.ts";
const f = (id: string, monto: number, categoria_id: string | null, pagado = 0): FijoPeriodo => ({ id, nombre: id, monto, dia_pago: null, categoria_id, dueno_id: null, pagado, pagado_por: null });
const m = (descripcion: string, monto: number, categoria_id: string | null, gasto_fijo_id: string | null = null, tipo = "gasto"): Compartido => ({ id: descripcion, descripcion, monto, tipo, fecha: "2027-01-05", user_id: "a", categoria_id, gasto_fijo_id });
test("rubros: une fijos pagados, por pagar y otros gastos en cada categoría", () => {
  const r = rubros([f("Arriendo", 1000, "v", 1000), f("Luz", 200, "v"), f("Netflix", 40, null)], [m("pago", 1000, "v", "Arriendo"), m("pintura", 90, "v"), m("devolución", 30, "v", null, "ingreso"), m("alcancía", 500, null, null, "ahorro")]);
  assert.deepEqual(r.map((x) => [x.clave, x.pagados, x.pendientes, x.otros, x.total]), [["v", 1000, 200, 60, 1260], ["ahorro", 0, 0, 500, 500], ["", 0, 40, 0, 40]]);
});
test("cierre: lo que falta poner suma lo pendiente y respeta lo que ya se pagó", () => {
  const claras = [{ user_id: "a", nombre: "A", pago: 1000, le_toca: 500, liquidado_neto: 0, diferencia: 500 }, { user_id: "b", nombre: "B", pago: 0, le_toca: 500, liquidado_neto: 0, diferencia: -500 }];
  const socios = ["a", "b"].map((user_id) => ({ user_id, nombre: user_id, porcentaje: 50 }));
  assert.deepEqual(cierre(claras, socios, 200).map((x) => [x.toca, x.puso, x.falta]), [[600, 1000, -400], [600, 0, 600]]);
  assert.deepEqual(cierre(claras, socios, 0).map((x) => x.falta), [-500, 500]);
});
test("parecido: por nombre o por valor, sin repetir los ya relacionados", () => {
  assert.equal(parecido(f("Energía", 200, null), [m("OTRO", 205, null), m("PAGO ENERGIA SA", 90, null)])?.id, "PAGO ENERGIA SA");
  assert.equal(parecido(f("Luz", 200, null), [m("X", 230, null), m("Y", 215, null)])?.id, "Y");
  assert.equal(parecido(f("Luz", 200, null), [m("LUZ", 200, null, "otro")]), undefined);
});
