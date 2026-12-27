export type Correo = { id: string; from: string; subject: string; body: string };
export type Movimiento = {
  descripcion: string;
  monto: number;
  tipo: "gasto" | "ingreso" | "transferencia";
  fecha: string;
  ref_externa: string;
};

const BANCO = "bbva@bbvanet.com.co";
const BREB = "notificacionesbreb@bbva.com";

const limpiar = (t: string) => t.replace(/[*|•]/g, " ").replace(/\s+/g, " ").trim();
const direccion = (f: string) => (f.match(/<([^<>]+)>\s*$/)?.[1] ?? f).trim().toLowerCase();
const normalizarAsunto = (s: string) => s.normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();
const normalizarNombre = (t: string) =>
  t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[.,*•|]/g, " ").replace(/\s+/g, " ").toLowerCase().trim();

const fechaValida = (iso?: string): iso is string => {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
};

// Compras y facturas: 12,900.00 | Bre-B: 28.900,00 (tolera enteros sin ,00)
const miles = (t: string) => Number(t.replace(/,/g, ""));
const milesPunto = (t: string) => Number(t.replace(/\./g, "").replace(",", "."));

/** Devuelve null si el correo no es un movimiento o le falta un dato. Nunca adivina. */
export function leerCorreo(c: Correo, nombresHogar: string[] = []): Movimiento | null {
  const de = direccion(c.from);
  const asunto = normalizarAsunto(c.subject);
  const t = limpiar(c.body);

  const crear = (
    descripcion?: string, monto?: number, fecha?: string, tipo: Movimiento["tipo"] = "gasto",
  ): Movimiento | null =>
    descripcion?.trim() && monto && Number.isFinite(monto) && monto > 0 && monto < 1e11 && fechaValida(fecha)
      ? { descripcion: descripcion.trim().slice(0, 180), monto, tipo, fecha, ref_externa: c.id }
      : null;

  // Gmail convierte la lista del correo en renglones con guion: "- Establecimiento: ...".
  if (de === BANCO && asunto === "compra exitosa") {
    const m = t.match(
      /Fecha de la operación: ?(\d{4}-\d{2}-\d{2})(?: -)? Establecimiento: ?(.+?)(?: -)? Valor: ?\$ ?([\d,]+(?:\.\d{2})?)(?: -)? Hora:/i,
    );
    return m ? crear(m[2], miles(m[3]), m[1]) : null;
  }
  if (de === BANCO && asunto === "bbva móvil - pago de facturas") {
    const m = t.match(
      /Realizaste un pago por \$ ?([\d,]+(?:\.\d{2})?) de (?:\d+ )?(.+?) ?, referencia de pago .+? el (\d{4}-\d{2}-\d{2})/i,
    );
    return m ? crear(m[2], miles(m[1]), m[3]) : null;
  }
  if (de === BREB) {
    const fecha = t.match(/Fecha y hora (\d{4})\/(\d{2})\/(\d{2})/i);
    const delHogar = (n: string) => nombresHogar.some((h) => normalizarNombre(h) === normalizarNombre(n));
    const f = fecha ? `${fecha[1]}-${fecha[2]}-${fecha[3]}` : undefined;
    if (asunto === "tu envío con llave fue exitoso") {
      const v = t.match(/Valor enviado \$ ?([\d.]+(?:,\d{2})?)/i);
      const p = t.match(/Persona que recibe (.+?) Entidad que recibe/i);
      if (!v || !p) return null;
      return crear(p[1], milesPunto(v[1]), f, delHogar(p[1]) ? "transferencia" : "gasto");
    }
    if (asunto === "recibiste dinero en tu cuenta a través de bre-b.") {
      const v = t.match(/Valor recibido \$ ?([\d.]+(?:,\d{2})?)/i);
      const p = t.match(/Persona que envía (.+?) Tipo de llave/i);
      if (!v || !p) return null;
      return crear(`Recibido de ${p[1]}`, milesPunto(v[1]), f, delHogar(p[1]) ? "transferencia" : "ingreso");
    }
  }
  return null;
}
