const DIA = 86_400_000;

export const cop = (n: number) =>
  new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", minimumFractionDigits: n % 1 === 0 ? 0 : 2, maximumFractionDigits: n % 1 === 0 ? 0 : 2 })
    .format(n).replace(/\s/g, "");

/** Fecha de hoy en Colombia, como AAAA-MM-DD. */
export const hoy = (ahora = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota", year: "numeric", month: "2-digit", day: "2-digit" }).format(ahora);

const utc = (f: string) => Date.parse(`${f}T00:00:00Z`);
export const sumarDias = (f: string, d: number) => new Date(utc(f) + d * DIA).toISOString().slice(0, 10);
export const diasEntre = (a: string, b: string) => Math.round((utc(b) - utc(a)) / DIA);
export const fechaCorta = (f: string) =>
  new Intl.DateTimeFormat("es-CO", { timeZone: "UTC", day: "numeric", month: "short" }).format(utc(f)).replace(/ de /g, " ").replace(".", "");

/** "12.900,50" → 12900.5. Devuelve null si no es un monto. */
export function leerMonto(t: string): number | null {
  const s = t.replace(/[^\d,]/g, "").replace(",", ".");
  const n = Number(s);
  return s && Number.isFinite(n) && n < 1e11 ? n : null;
}
/** Da formato mientras se escribe: "12900" → "12.900". */
export function escribirMonto(t: string): string {
  const [entero, ...resto] = t.replace(/[^\d,]/g, "").split(",");
  const miles = entero.replace(/^0+(?=\d)/, "").replace(/\B(?=(\d{3})+$)/g, ".");
  return resto.length ? `${miles || "0"},${resto.join("").slice(0, 2)}` : miles;
}
export const montoATexto = (n: number) => escribirMonto(String(n).replace(".", ","));

/** Saludo según la hora en Colombia. */
export function saludo(ahora = new Date()) {
  const h = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Bogota", hour: "numeric", hourCycle: "h23" }).format(ahora));
  return h < 5 || h >= 19 ? "Buenas noches" : h < 12 ? "Buenos días" : "Buenas tardes";
}
export const fechaLarga = (f: string) => new Intl.DateTimeFormat("es-CO", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).format(utc(f)).replace(/^./, (c) => c.toUpperCase());

/** "2027-01" → "Enero", o "Enero 2027" si se pide el año. */
export const nombreMes = (mes: string, conAno = false) => new Intl.DateTimeFormat("es-CO", { timeZone: "UTC", month: "long" }).format(utc(`${mes}-01`)).replace(/^./, (c) => c.toUpperCase()) + (conAno ? ` ${mes.slice(0, 4)}` : "");

/** Una celda de CSV que Excel no puede confundir con una fórmula. */
export function celda(v: unknown): string {
  let s = String(v ?? "");
  if (typeof v !== "number") s = s.replace(/^(?=[\t\r])|(^|[,;\t\r\n])(\s*)(?=[=+\-@])/g, "$1$2'");
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Avance del periodo (0 a 1). Sin próximo pago conocido se calcula con 30 días. */
export function ritmo(inicio: string, fin: string | null, dia: string) {
  const total = fin ? diasEntre(inicio, fin) : 30;
  const van = Math.min(Math.max(diasEntre(inicio, dia) + 1, 0), Math.max(total, 1));
  return { total, van, parte: van / total };
}

/** Primera fecha desde `inicio` que cae en ese día del mes (el 31 pasa al último día en los meses cortos). */
export function fechaDePago(inicio: string, dia: number): string {
  const [a, m] = inicio.split("-").map(Number);
  const en = (mes: number) => new Date(Date.UTC(a, mes, Math.min(dia, new Date(Date.UTC(a, mes + 1, 0)).getUTCDate()))).toISOString().slice(0, 10);
  return en(m - 1) >= inicio ? en(m - 1) : en(m);
}

/** Días sin recibir correos de BBVA si ya son 3 o más; null si no hay conexión o todo va normal. */
export function diasSinCorreos(clave: string | null, ultimo: string | undefined, dia: string): number | null {
  if (!clave) return null;
  const d = diasEntre(hoy(new Date([clave, ultimo ?? clave].sort((a, b) => Date.parse(a) - Date.parse(b))[1])), dia);
  return d >= 3 ? d : null;
}
