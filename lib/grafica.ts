import type { GastoDia } from "./tipos";
import { diasEntre, sumarDias } from "./formato.ts";

export type Serie = { nombre: string; color: string; es: (g: GastoDia) => boolean };
export type Fila = { clave: string; partes: number[]; total: number };

const sumar = (series: Serie[], gastos: GastoDia[]) => series.map((s) => gastos.reduce((t, g) => t + (s.es(g) ? g.neto : 0), 0));
const fila = (clave: string, series: Serie[], gastos: GastoDia[]): Fila => { const partes = sumar(series, gastos); return { clave, partes, total: partes.reduce((a, b) => a + b, 0) }; };

/** De mayor a menor. La clave vacía es "sin categoría". */
export function porCategoria(gastos: GastoDia[], series: Serie[]): Fila[] {
  const grupos = agrupar(gastos);
  return [...grupos].map(([c, gs]) => fila(c, series, gs)).filter((f) => f.total !== 0).sort((a, b) => b.total - a.total);
}
function agrupar(gastos: GastoDia[]) {
  const m = new Map<string, GastoDia[]>();
  for (const g of gastos) { const k = g.categoria ?? ""; m.set(k, [...(m.get(k) ?? []), g]); }
  return m;
}
/** Una columna por día, incluidos los días sin gastos. Si son más de 35 días, una por semana. */
export function porDia(gastos: GastoDia[], series: Serie[], desde: string, hasta: string): { cada: number; filas: Fila[] } {
  const dias = Math.max(diasEntre(desde, hasta), 1), cada = dias > 35 ? 7 : 1;
  return { cada, filas: Array.from({ length: Math.ceil(dias / cada) }, (_, i) => {
    const a = sumarDias(desde, i * cada), b = sumarDias(a, cada);
    return fila(a, series, gastos.filter((g) => g.fecha >= a && g.fecha < b));
  }) };
}
/** Tope del eje: el siguiente número redondo (1, 2 o 5 por una potencia de 10). */
export function topeEje(max: number) {
  if (max <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(max));
  return [1, 2, 5, 10].find((k) => k * p >= max)! * p;
}
