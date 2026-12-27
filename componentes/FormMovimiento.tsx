"use client";
import { useState } from "react";
import { House, Lock } from "lucide-react";
import { hoy, leerMonto, montoATexto } from "@/lib/formato";
import { pedir, supabase } from "@/lib/supabase";
import type { Fijo, Hogar, Movimiento, Tipo } from "@/lib/tipos";
import { Campo, Formulario, Hoja, Interruptor, Monto } from "./ui";

const TIPOS: [Tipo, string][] = [["gasto", "Gasto"], ["ingreso", "Ingreso"], ["ahorro", "Ahorro"], ["transferencia", "Traslado"]];

export function FormMovimiento({ hogar, mov, pagar, alCerrar, alGuardar }: { hogar: Hogar; mov?: Movimiento; pagar?: Fijo; alCerrar: () => void; alGuardar: () => void }) {
  const [tipo, setTipo] = useState<Tipo>(mov?.tipo ?? "gasto");
  const [monto, setMonto] = useState(mov || pagar ? montoATexto((mov ?? pagar)!.monto) : "");
  const [descripcion, setDescripcion] = useState(mov?.descripcion ?? pagar?.nombre ?? "");
  const [categoria, setCategoria] = useState(mov?.categoria_id ?? pagar?.categoria_id ?? "");
  const [cuenta, setCuenta] = useState(mov?.cuenta_id ?? "");
  const [meta, setMeta] = useState(mov?.meta_id ?? "");
  const [deuda, setDeuda] = useState(mov?.deuda_id ?? "");
  const [fijo, setFijo] = useState(mov?.gasto_fijo_id ?? pagar?.id ?? "");
  const [fecha, setFecha] = useState(mov?.fecha ?? hoy());
  const [privado, setPrivado] = useState(mov?.es_privado ?? Boolean(pagar?.dueno_id));
  const [reembolso, setReembolso] = useState(mov?.es_reembolso ?? false);
  const fijos = hogar.fijos.filter((f) => (f.dueno_id !== null) === privado); // El pago y su gasto fijo tienen la misma privacidad.
  const mio = !mov || mov.user_id === hogar.yo;
  const conCategoria = tipo === "gasto" || (tipo === "ingreso" && reembolso);

  function elegirFijo(id: string) {
    setFijo(id);
    const f = hogar.fijos.find((x) => x.id === id);
    if (!f) return;
    if (!monto) setMonto(montoATexto(f.monto));
    if (!descripcion) setDescripcion(f.nombre);
    if (!categoria) setCategoria(f.categoria_id ?? "");
  }
  async function guardar() {
    const n = leerMonto(monto);
    if (!n) throw new Error("Escribe un monto mayor que cero.");
    const nombreCat = hogar.categorias.find((c) => c.id === categoria)?.nombre;
    const fila = {
      tipo, monto: n, fecha, es_privado: privado, revisado: true,
      descripcion: descripcion.trim() || (conCategoria && nombreCat) || TIPOS.find(([t]) => t === tipo)![1],
      categoria_id: (conCategoria && categoria) || null, cuenta_id: cuenta || null,
      meta_id: (tipo === "ahorro" && meta) || null, deuda_id: (tipo === "gasto" && deuda) || null,
      gasto_fijo_id: (tipo === "gasto" && fijos.some((f) => f.id === fijo) && fijo) || null,
      es_reembolso: tipo === "ingreso" && reembolso,
    };
    if (mov) {
      const filas = await pedir(supabase.from("movimientos").update(fila).eq("id", mov.id).select("id"));
      if (!filas.length) throw new Error("Este movimiento ya no está disponible.");
    } else await pedir(supabase.from("movimientos").insert(fila));
    alGuardar();
  }
  async function borrar() {
    if (!mov || !confirm(`¿Borrar "${mov.descripcion}"? No se puede recuperar.`)) return;
    try { await pedir(supabase.from("movimientos").delete().eq("id", mov.id)); alGuardar(); }
    catch (e) { alert((e as Error).message); }
  }

  if (mov?.es_liquidacion) return (
    <Hoja titulo="Cuentas saldadas" alCerrar={alCerrar}>
      <p className="mb-4 text-muted">Este pago dejó a mano a los dos. Si fue un error, quien lo registró puede borrarlo.</p>
      {mio && <button className="btn btn-2 text-over" onClick={borrar}>Borrar este pago</button>}
    </Hoja>
  );
  return (
    <Hoja titulo={mov ? "Editar movimiento" : pagar ? `Pagar ${pagar.nombre}` : "Nuevo movimiento"} alCerrar={alCerrar}>
      <Formulario boton={mov && !mov.revisado ? "Confirmar" : "Guardar"} alGuardar={guardar}
        pie={mov && mio && <button type="button" className="min-h-11 w-full font-medium text-over" onClick={borrar}>Borrar movimiento</button>}>
        <div role="group" aria-label="Tipo" className="grid grid-cols-4 rounded-xl border border-line bg-card p-1">
          {TIPOS.map(([t, n]) => <button key={t} type="button" aria-pressed={tipo === t} onClick={() => setTipo(t)} className={`min-h-10 rounded-lg text-sm font-medium ${tipo === t ? "bg-home text-onhome" : "text-muted"}`}>{n}</button>)}
        </div>
        {tipo === "transferencia" && <p className="text-sm text-muted">Plata entre cuentas propias, entre ustedes dos o para pagar la tarjeta. No cuenta como gasto.</p>}
        <div>
          <Monto grande autoFocus={!mov && !pagar} required aria-label="Monto" valor={monto} alCambiar={setMonto} />
          <div className="mt-2 grid grid-cols-3 gap-2">
            {[10, 20, 50].map((k) => <button key={k} type="button" className="min-h-11 rounded-xl border border-line bg-card text-sm font-medium" onClick={() => setMonto(montoATexto((leerMonto(monto) ?? 0) + k * 1000))}>+${k}.000</button>)}
          </div>
        </div>
        {tipo === "ingreso" && <Interruptor activo={reembolso} alCambiar={setReembolso}>Es un reembolso o devolución</Interruptor>}
        {conCategoria && (
          <div role="group" aria-label="Categoría" className="flex flex-wrap gap-2">
            {hogar.categorias.map((c) => <button key={c.id} type="button" aria-pressed={categoria === c.id} onClick={() => setCategoria(categoria === c.id ? "" : c.id)}
              className={`min-h-10 rounded-full border px-3.5 text-sm ${categoria === c.id ? "border-home bg-soft font-semibold text-home" : "border-line bg-card"}`}>{c.nombre}</button>)}
          </div>
        )}
        <Campo etiqueta="Descripción"><input className="campo" maxLength={180} placeholder="Opcional" value={descripcion} onChange={(e) => setDescripcion(e.target.value)} /></Campo>
        <div className="grid grid-cols-2 gap-3">
          <Campo etiqueta="Fecha"><input className="campo min-w-0" type="date" required value={fecha} onChange={(e) => setFecha(e.target.value)} /></Campo>
          <Campo etiqueta="Cuenta"><select className="campo" value={cuenta} onChange={(e) => setCuenta(e.target.value)}><option value="">Sin cuenta</option>{hogar.cuentas.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select></Campo>
        </div>
        {tipo === "ahorro" && hogar.metas.length > 0 && <Campo etiqueta="Meta"><select className="campo" value={meta} onChange={(e) => setMeta(e.target.value)}><option value="">Sin meta</option>{hogar.metas.map((m) => <option key={m.id} value={m.id}>{m.nombre}</option>)}</select></Campo>}
        {tipo === "gasto" && hogar.deudas.length > 0 && <Campo etiqueta="¿Es el pago de una deuda?"><select className="campo" value={deuda} onChange={(e) => setDeuda(e.target.value)}><option value="">No</option>{hogar.deudas.map((d) => <option key={d.id} value={d.id}>{d.nombre}</option>)}</select></Campo>}
        {tipo === "gasto" && fijos.length > 0 && <Campo etiqueta={privado ? "¿Es un gasto fijo tuyo?" : "¿Es un gasto fijo del hogar?"}><select className="campo" value={fijos.some((f) => f.id === fijo) ? fijo : ""} onChange={(e) => elegirFijo(e.target.value)}><option value="">No</option>{fijos.map((f) => <option key={f.id} value={f.id}>{f.nombre}</option>)}</select></Campo>}
        {mio ? (
          <div role="group" aria-label="Quién lo ve" className="grid grid-cols-2 gap-2">
            {([[false, "Del hogar", House], [true, "Solo mío", Lock]] as const).map(([v, n, Icono]) => (
              <button key={n} type="button" aria-pressed={privado === v} onClick={() => setPrivado(v)}
                className={`flex min-h-14 items-center justify-center gap-2 rounded-xl border-2 font-semibold ${privado === v ? "border-home bg-soft text-home" : "border-line bg-card text-muted"}`}><Icono size={18} />{n}</button>
            ))}
          </div>
        ) : <p className="text-sm text-muted">Lo registró {hogar.miembros.find((m) => m.user_id === mov?.user_id)?.nombre}. Puedes corregirlo, pero no borrarlo ni volverlo privado.</p>}
      </Formulario>
    </Hoja>
  );
}
