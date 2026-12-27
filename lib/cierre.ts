import type { Claras, FijoPeriodo, Miembro } from "./tipos";

/** Movimiento compartido del periodo: gasto, ahorro o reembolso. */
export type Compartido = { id: string; descripcion: string; monto: number; tipo: string; fecha: string; user_id: string; categoria_id: string | null; gasto_fijo_id: string | null };
export type Rubro = { clave: string; pagados: number; pendientes: number; otros: number; total: number; pendientesDe: FijoPeriodo[]; gastos: Compartido[] };

const AHORRO = "ahorro";
export const neto = (m: Compartido) => (m.tipo === "ingreso" ? -m.monto : m.monto);
const porPagar = (f: FijoPeriodo) => !(f.pagado > 0);

/** Une lo fijo (pagado y por pagar) con los demás gastos compartidos, categoría por categoría. */
export function rubros(fijos: FijoPeriodo[], movs: Compartido[]): Rubro[] {
  const mapa = new Map<string, Rubro>();
  const de = (clave: string) => mapa.get(clave) ?? mapa.set(clave, { clave, pagados: 0, pendientes: 0, otros: 0, total: 0, pendientesDe: [], gastos: [] }).get(clave)!;
  for (const f of fijos.filter(porPagar)) { const r = de(f.categoria_id ?? ""); r.pendientes += f.monto; r.total += f.monto; r.pendientesDe.push(f); }
  for (const m of movs) {
    const r = de(m.tipo === "ahorro" ? AHORRO : m.categoria_id ?? "");
    if (m.gasto_fijo_id) r.pagados += neto(m); else r.otros += neto(m);
    r.total += neto(m); r.gastos.push(m);
  }
  return [...mapa.values()].sort((a, b) => b.total - a.total);
}

/** Cuánto le toca a cada uno al cierre, contando lo fijo que falta, y cuánto le falta poner. */
export function cierre(claras: Claras[], miembros: Miembro[], pendiente: number) {
  return claras.map((c) => {
    const toca = c.le_toca + (pendiente * (miembros.find((m) => m.user_id === c.user_id)?.porcentaje ?? 0)) / 100;
    const falta = toca - c.le_toca - c.diferencia; // La diferencia ya trae lo pagado y lo que se han enviado.
    return { user_id: c.user_id, nombre: c.nombre, toca, puso: toca - falta, falta };
  });
}

const limpio = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
/** Un gasto compartido sin relacionar que parece ser el pago de este fijo: mismo nombre o un valor a menos del 10 %. */
export function parecido(f: FijoPeriodo, movs: Compartido[]) {
  const libres = movs.filter((m) => m.tipo === "gasto" && !m.gasto_fijo_id);
  return libres.find((m) => limpio(m.descripcion).includes(limpio(f.nombre))) ?? libres.find((m) => Math.abs(m.monto - f.monto) <= f.monto * 0.1);
}
