import type { Movimiento, Quien, Tipo } from "./tipos";

/** Fila de la base: un mes, una persona y si es privado. */
export type FilaMes = { mes: string; persona: string; privado: boolean; entro: number; gastos: number; ahorro: number; movimientos: number; por_revisar: number };
export type Mes = { mes: string; entro: number; gastos: number; ahorro: number; sobro: number; cuantos: number; revisar: number };

/** Del más nuevo al más viejo. "Hogar" suma lo compartido de los dos; lo mío, todo lo que registré yo. */
export function meses(filas: FilaMes[], quien: Quien): Mes[] {
  const mapa = new Map<string, Mes>();
  for (const f of filas) {
    if (quien === "hogar" ? f.privado : f.persona !== quien) continue;
    const mes = f.mes.slice(0, 7);
    const t = mapa.get(mes) ?? { mes, entro: 0, gastos: 0, ahorro: 0, sobro: 0, cuantos: 0, revisar: 0 };
    t.entro += f.entro; t.gastos += f.gastos; t.ahorro += f.ahorro; t.cuantos += f.movimientos; t.revisar += f.por_revisar;
    t.sobro = centavos(t.entro - t.gastos - t.ahorro);
    mapa.set(mes, t);
  }
  return [...mapa.values()].sort((a, b) => b.mes.localeCompare(a.mes));
}

export type Filtros = {
  meses: string[]; desde: string; hasta: string; tipo: Tipo | ""; /** La clave vacía es "sin categoría". */ categorias: string[];
  /** En Hogar, el id de una persona; en lo mío, "privado" o "hogar". */ quien: string;
  texto: string; min: number | null; max: number | null; fijos: boolean; revisar: boolean; meta: string; fuente: "" | "bbva" | "manual";
};
export const SIN_FILTROS: Filtros = { meses: [], desde: "", hasta: "", tipo: "", categorias: [], quien: "", texto: "", min: null, max: null, fijos: false, revisar: false, meta: "", fuente: "" };

/** Primer y último día del mes. */
export function diasDelMes(mes: string): [string, string] {
  const [a, m] = mes.split("-").map(Number);
  return [`${mes}-01`, new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10)];
}
/** Fechas que hay que pedir a la base. Vacío: sin límite. */
export function rango(f: Filtros): [string, string] {
  if (!f.meses.length) return [f.desde, f.hasta];
  const orden = [...f.meses].sort();
  return [diasDelMes(orden[0])[0], diasDelMes(orden.at(-1)!)[1]];
}

/** Quita el residuo de sumar centavos en el navegador. */
const centavos = (n: number) => Math.round(n * 100) / 100;
const limpio = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
const esGasto = (m: Movimiento) => m.tipo === "gasto" || m.es_reembolso; // El reembolso resta de los gastos, no es un ingreso.

export function filtrar(movs: Movimiento[], f: Filtros, quien: Quien): Movimiento[] {
  const texto = limpio(f.texto);
  return movs.filter((m) =>
    (quien === "hogar" ? !m.es_privado : m.user_id === quien) &&
    (f.meses.length ? f.meses.includes(m.fecha.slice(0, 7)) : (!f.desde || m.fecha >= f.desde) && (!f.hasta || m.fecha <= f.hasta)) &&
    (!f.tipo || (f.tipo === "gasto" ? esGasto(m) : m.tipo === f.tipo && !m.es_reembolso)) &&
    (!f.categorias.length || (esGasto(m) && f.categorias.includes(m.categoria_id ?? ""))) &&
    (!f.quien || (quien === "hogar" ? m.user_id === f.quien : m.es_privado === (f.quien === "privado"))) &&
    (!texto || limpio(`${m.descripcion} ${m.notas ?? ""}`).includes(texto)) &&
    (f.min === null || m.monto >= f.min) && (f.max === null || m.monto <= f.max) &&
    (!f.fijos || m.gasto_fijo_id !== null) && (!f.revisar || !m.revisado) && (!f.meta || m.meta_id === f.meta) &&
    (!f.fuente || (m.fuente === "bbva") === (f.fuente === "bbva")));
}

/** Los mismos cálculos del resumen por mes, sobre los movimientos filtrados. */
export function sumas(movs: Movimiento[]) {
  const t = { entro: 0, gastos: 0, ahorro: 0, traslados: 0 };
  for (const m of movs) {
    if (esGasto(m)) t.gastos += m.es_reembolso ? -m.monto : m.monto;
    else if (m.tipo === "ingreso") t.entro += m.monto;
    else if (m.tipo === "ahorro") t.ahorro += m.monto;
    else t.traslados += m.monto;
  }
  return { entro: centavos(t.entro), gastos: centavos(t.gastos), ahorro: centavos(t.ahorro), traslados: centavos(t.traslados) };
}
