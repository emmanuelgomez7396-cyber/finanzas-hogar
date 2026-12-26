export type Tipo = "gasto" | "ingreso" | "ahorro" | "transferencia";
export type Movimiento = {
  id: string; user_id: string; descripcion: string; monto: number; tipo: Tipo; fecha: string;
  es_privado: boolean; revisado: boolean; es_reembolso: boolean; es_liquidacion: boolean;
  contraparte_id: string | null; liquida_fecha: string | null; cuenta_id: string | null;
  categoria_id: string | null; meta_id: string | null; deuda_id: string | null;
  notas: string | null; fuente: "manual" | "bbva" | "importado";
};
export type Miembro = { user_id: string; nombre: string; porcentaje: number };
export type Categoria = { id: string; nombre: string };
export type Cuenta = { id: string; user_id: string; nombre: string; clase: "debito" | "credito" | "efectivo" | "ahorro" };
export type Periodo = { id: string; inicio: string; saldo_inicial: number };
export type Meta = { id: string; nombre: string; objetivo: number; fecha_limite: string | null };
export type Deuda = { id: string; nombre: string; monto_inicial: number; saldo_real: number | null; fecha_saldo: string | null; tasa_ea: number | null; cuota: number | null; dia_pago: number | null };
export type Resumen = { inicio: string; fin: string | null; saldo_inicial: number; entro: number; salio: number; ahorrado: number; queda: number };
export type Presupuesto = { categoria_id: string; nombre: string; tope: number | null; gastado: number; disponible: number | null; porcentaje_uso: number | null };
export type Claras = { user_id: string; nombre: string; pago: number; le_toca: number; liquidado_neto: number; diferencia: number };
export type Alerta = { id: string; asunto_resumen: string; motivo: string; creado_en: string };
/** Lo que no cambia con el periodo. */
export type Hogar = { id: string; nombre: string; yo: string; miembros: Miembro[]; categorias: Categoria[]; cuentas: Cuenta[]; periodos: Periodo[]; metas: Meta[]; deudas: Deuda[] };
