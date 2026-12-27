"use client";
import { useState } from "react";
import { House, Lock } from "lucide-react";
import { diasEntre, fechaCorta, sumarDias } from "@/lib/formato";
import { pedir, supabase } from "@/lib/supabase";
import type { Fijo, Hogar, Modo, Movimiento, Periodo, Quien, Tipo } from "@/lib/tipos";
import { FormMovimiento } from "./FormMovimiento";
import { Dinero } from "./ui";
import { useDatos } from "./useDatos";

const signo = (m: Movimiento) => (m.tipo === "gasto" || m.tipo === "ahorro" ? -m.monto : m.monto);

const comercio = (m: Movimiento) => m.descripcion.trim().toLowerCase();

function Categoria({ hogar, m, valor, sugerida, alCambiar }: { hogar: Hogar; m: Movimiento; valor: string; sugerida?: string; alCambiar: (c: string) => void }) {
  const s = hogar.categorias.find((c) => c.id === sugerida);
  return (
    <div className="flex gap-2 pb-2">
      <select aria-label={`Categoría de ${m.descripcion}`} className={`campo min-w-0 !py-2.5 ${valor ? "" : "!text-muted"}`} value={valor} onChange={(e) => alCambiar(e.target.value)}><option value="">Elige la categoría</option>{hogar.categorias.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select>
      {s && <button className="min-h-11 shrink-0 rounded-xl bg-soft px-3.5 text-sm font-semibold text-home" onClick={() => alCambiar(s.id)}>{s.nombre}</button>}
    </div>
  );
}

export function Movimientos({ hogar, version, periodo, fin, antes, quien, recargar, modo, setModo }: { hogar: Hogar; version: number; periodo?: Periodo; fin: string | null; antes: boolean; quien: Quien; recargar: () => void; modo: Modo; setModo: (v: Modo) => void }) {
  const [editando, setEditando] = useState<Movimiento>();
  const [filtros, setFiltros] = useState({ tipo: "" as Tipo | "", categoria: "" });
  const [fallo, setFallo] = useState("");
  const [hecho, setHecho] = useState("");
  const [elegidas, setElegidas] = useState<Record<string, string>>({}); // Categoría elegida en "Por revisar", antes de confirmar.
  const revisar = modo === "revisar", clasificar = modo === "clasificar";
  const { datos, error } = useDatos(`${version}|${periodo?.inicio}|${fin}|${antes}|${modo}`, async () => {
    const base = supabase.from("movimientos").select("*").order("fecha", { ascending: false }).order("creado_en", { ascending: false }).limit(1000);
    const recordadas = async () => new Map((await pedir(supabase.rpc("categorias_recordadas")) as { comercio: string; categoria_id: string }[]).map((r) => [r.comercio, r.categoria_id]));
    if (clasificar) {
      const [lista, memoria] = await Promise.all([pedir(base.eq("user_id", hogar.yo).eq("revisado", true).eq("tipo", "gasto").is("categoria_id", null)) as Promise<Movimiento[]>, recordadas()]);
      return { lista, cerca: [] as Movimiento[], memoria };
    }
    if (revisar) {
      const lista = await pedir(base.eq("user_id", hogar.yo).eq("revisado", false)) as Movimiento[];
      if (!lista.length) return { lista, cerca: [] as Movimiento[], memoria: new Map<string, string>() };
      const fechas = lista.map((m) => m.fecha).sort();
      const [cerca, memoria] = await Promise.all([pedir(supabase.from("movimientos").select("*").in("monto", [...new Set(lista.map((m) => m.monto))])
        .gte("fecha", sumarDias(fechas[0], -1)).lte("fecha", sumarDias(fechas.at(-1)!, 1))) as Promise<Movimiento[]>, recordadas()]);
      return { lista, cerca, memoria };
    }
    let q = base;
    if (periodo && !antes) q = q.gte("fecha", periodo.inicio);
    if (fin) q = q.lt("fecha", fin);
    return { lista: await pedir(q) as Movimiento[], cerca: [] as Movimiento[], memoria: new Map<string, string>() };
  });
  const nombreCat = (id: string | null) => hogar.categorias.find((c) => c.id === id)?.nombre;
  const persona = (id: string) => hogar.miembros.find((m) => m.user_id === id)?.nombre;
  const lista = (datos?.lista ?? []).filter((m) => modo !== "todos" || ((quien === "hogar" ? !m.es_privado : m.user_id === quien) && (!filtros.tipo || m.tipo === filtros.tipo) && (!filtros.categoria || m.categoria_id === filtros.categoria)));

  const elegida = (m: Movimiento) => elegidas[m.id] ?? m.categoria_id ?? datos?.memoria.get(comercio(m)) ?? "";
  async function ponerCategoria(m: Movimiento, categoria_id: string) {
    setFallo(""); setHecho("");
    const iguales = lista.filter((x) => comercio(x) === comercio(m)).map((x) => x.id);
    try {
      await pedir(supabase.from("movimientos").update({ categoria_id }).in("id", iguales));
      setHecho(`${iguales.length === 1 ? "1 gasto" : `${iguales.length} gastos`} de ${m.descripcion} en ${nombreCat(categoria_id)}.`); recargar();
    } catch (e) { setFallo((e as Error).message); }
  }
  async function confirmar(m: Movimiento, es_privado: boolean, fijo?: Fijo) {
    setFallo("");
    try { await pedir(supabase.from("movimientos").update({ es_privado, revisado: true, ...(m.tipo === "gasto" && { categoria_id: elegida(m) || fijo?.categoria_id || null }), ...(fijo && { gasto_fijo_id: fijo.id }) }).eq("id", m.id)); recargar(); }
    catch (e) { setFallo((e as Error).message); }
  }

  return (
    <div>
      <div role="group" aria-label="Qué ver" className="mb-4 grid grid-cols-3 rounded-xl border border-line bg-card p-1">
        {([["todos", antes ? `Antes del ${fechaCorta(periodo!.inicio)}` : periodo ? "Del periodo" : "Todos"], ["revisar", "Por revisar"], ["clasificar", "Sin categoría"]] as const).map(([v, n]) => <button key={n} aria-pressed={modo === v} onClick={() => { setModo(v); setHecho(""); }} className={`min-h-10 rounded-lg px-1 text-sm font-medium ${modo === v ? "bg-home text-onhome" : "text-muted"}`}>{n}</button>)}
      </div>
      {clasificar && lista.length > 0 && <p className="mb-2 text-sm text-muted">Tus gastos ya revisados. La categoría que elijas se pone a todos los del mismo comercio, y la app la recuerda para los próximos.</p>}
      {hecho && <p role="status" className="mb-2 text-sm font-medium text-ok">{hecho}</p>}
      {modo === "todos" && (
        <div className="mb-3 grid grid-cols-2 gap-2 text-sm">
          <select aria-label="Tipo" className="campo !px-2 !py-2.5" value={filtros.tipo} onChange={(e) => setFiltros({ ...filtros, tipo: e.target.value as Tipo })}><option value="">Todo tipo</option><option value="gasto">Gastos</option><option value="ingreso">Ingresos</option><option value="ahorro">Ahorro</option><option value="transferencia">Traslados</option></select>
          <select aria-label="Categoría" className="campo !px-2 !py-2.5" value={filtros.categoria} onChange={(e) => setFiltros({ ...filtros, categoria: e.target.value })}><option value="">Categorías</option>{hogar.categorias.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select>
        </div>
      )}
      {(error || fallo) && <p role="alert" className="mb-3 text-over">{fallo || error}</p>}
      {datos && lista.length === 0 && <p className="py-8 text-center text-muted">{revisar ? "Todo está revisado." : clasificar ? "Todos tus gastos revisados tienen categoría." : quien === "hogar" ? "No hay movimientos compartidos aquí. Los que marques “Del hogar” aparecen para los dos." : "No hay movimientos aquí. Toca + para registrar uno."}</p>}
      <ul className="divide-y divide-line">
        {lista.map((m, i) => {
          const doble = revisar && datos!.cerca.find((o) => o.id !== m.id && o.monto === m.monto && Math.abs(diasEntre(o.fecha, m.fecha)) <= 1);
          const fijo = revisar && m.tipo === "gasto" && hogar.fijos.find((f) => Math.abs(f.monto - m.monto) <= f.monto * 0.1);
          return (
            <li key={m.id}>
              {lista[i - 1]?.fecha !== m.fecha && <h3 className="pt-4 text-sm font-semibold text-muted">{fechaCorta(m.fecha)}</h3>}
              <button onClick={() => setEditando(revisar && m.tipo === "gasto" ? { ...m, categoria_id: elegida(m) || null } : m)} className="flex min-h-15 w-full items-center gap-3 py-2.5 text-left">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{m.descripcion}</span>
                  <span className="flex items-center gap-1.5 text-sm text-muted">{m.es_privado ? <Lock size={13} aria-label="Solo mío" /> : <House size={13} aria-label="Del hogar" />}{persona(m.user_id)}{nombreCat(m.categoria_id) ? `, ${nombreCat(m.categoria_id)}` : m.tipo === "transferencia" ? ", traslado" : m.tipo === "gasto" ? ", sin categoría" : ""}</span>
                </span>
                <Dinero v={signo(m)} className={`shrink-0 font-semibold ${m.tipo === "ingreso" ? "text-ok" : m.tipo === "transferencia" ? "text-muted" : ""}`} />
              </button>
              {doble && <p className="pb-2 text-sm font-medium text-warn">Posible duplicado: hay otro igual el {fechaCorta(doble.fecha)}, &ldquo;{doble.descripcion}&rdquo;.</p>}
              {clasificar && <Categoria hogar={hogar} m={m} valor="" sugerida={datos!.memoria.get(comercio(m))} alCambiar={(c) => c && ponerCategoria(m, c)} />}
              {revisar && m.tipo === "gasto" && <Categoria hogar={hogar} m={m} valor={elegida(m)} alCambiar={(c) => setElegidas({ ...elegidas, [m.id]: c })} />}
              {revisar && (
                <div className="grid grid-cols-2 gap-2 pb-3">
                  <button className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-soft font-semibold text-home" onClick={() => confirmar(m, false)}><House size={16} />Del hogar</button>
                  <button className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-line bg-card font-medium" onClick={() => confirmar(m, true)}><Lock size={16} />Solo mío</button>
                  {fijo && <button className="col-span-2 min-h-11 rounded-xl border border-line bg-card font-medium" onClick={() => confirmar(m, fijo.dueno_id !== null, fijo)}>Es {fijo.dueno_id ? "mi gasto fijo" : "el gasto fijo del hogar"} {fijo.nombre}</button>}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {editando && <FormMovimiento hogar={hogar} mov={editando} alCerrar={() => setEditando(undefined)} alGuardar={() => { setEditando(undefined); recargar(); }} />}
    </div>
  );
}
