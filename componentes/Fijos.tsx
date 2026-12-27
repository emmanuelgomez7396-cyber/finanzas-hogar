"use client";
import { useState } from "react";
import { Check, Plus } from "lucide-react";
import { diasEntre, fechaCorta, fechaDePago, hoy, leerMonto, montoATexto } from "@/lib/formato";
import { pedir, supabase } from "@/lib/supabase";
import type { Fijo, FijoPeriodo, Hogar, Periodo } from "@/lib/tipos";
import { FormMovimiento } from "./FormMovimiento";
import { Campo, Contador, Dinero, Formulario, Hoja, Monto } from "./ui";

const suma = (fs: FijoPeriodo[], de: (f: FijoPeriodo) => number) => fs.reduce((t, f) => t + de(f), 0);
export const falta = (fs: FijoPeriodo[]) => suma(fs, (f) => (f.pagado > 0 ? 0 : f.monto));

/** Los gastos fijos del hogar, o los míos, con lo que falta por pagar en el periodo. */
export function Fijos({ hogar, todos, propios, periodo, fin, recargar }: { hogar: Hogar; todos: FijoPeriodo[]; propios: boolean; periodo: Periodo; fin: string | null; recargar: () => void }) {
  const [editando, setEditando] = useState<Partial<Fijo>>();
  const [pagando, setPagando] = useState<Fijo>();
  const lista = todos.filter((f) => (f.dueno_id !== null) === propios);
  const total = suma(lista, (f) => (f.pagado > 0 ? f.pagado : f.monto));
  const pagado = suma(lista, (f) => f.pagado), pendiente = falta(lista);
  const dia = hoy(), futuro = periodo.inicio > dia;
  const yo = hogar.miembros.find((m) => m.user_id === hogar.yo);
  const mio = propios ? total : 0;
  const miParte = Math.round((suma(todos.filter((f) => f.dueno_id === null), (f) => (f.pagado > 0 ? f.pagado : f.monto)) * (yo?.porcentaje ?? 100)) / 100);
  const listo = () => { setEditando(undefined); setPagando(undefined); recargar(); };
  const faltan = lista.filter((f) => !(f.pagado > 0)), pagados = lista.filter((f) => f.pagado > 0);

  function vence(f: FijoPeriodo): [string, string] {
    if (!f.dia_pago) return ["Sin día fijo", "text-muted"];
    const cuando = fechaDePago(periodo.inicio, f.dia_pago), d = diasEntre(dia, cuando);
    if (fin || futuro || d > 3) return [`Se paga el ${fechaCorta(cuando)}`, "text-muted"];
    if (d < 0) return [`Venció el ${fechaCorta(cuando)}`, "text-over"];
    return [d === 0 ? "Vence hoy" : d === 1 ? "Vence mañana" : `Vence en ${d} días`, "text-warn"];
  }
  const fila = (f: FijoPeriodo) => {
    const [texto, color] = f.pagado > 0 ? [propios ? "Pagado" : `Pagado por ${hogar.miembros.find((m) => m.user_id === f.pagado_por)?.nombre ?? "el hogar"}`, "text-muted"] : vence(f);
    return (
      <li key={f.id} className="flex items-center gap-2">
        <button onClick={() => setEditando(f)} aria-label={`Editar ${f.nombre}`} className="flex min-h-16 min-w-0 flex-1 items-center gap-3 py-2 text-left">
          <span className="min-w-0 flex-1"><span className="block truncate font-medium">{f.nombre}</span><span className={`text-sm ${color}`}>{texto}</span></span>
          <Dinero v={f.pagado > 0 ? f.pagado : f.monto} className="font-semibold" />
        </button>
        {f.pagado > 0 ? <span className="grid size-11 shrink-0 place-items-center text-ok"><Check size={20} aria-label="Pagado" /></span>
          : !futuro && !fin && <button className="min-h-11 shrink-0 rounded-xl bg-soft px-3.5 text-sm font-semibold text-home" aria-label={`Pagar ${f.nombre}`} onClick={() => setPagando(f)}>Pagar</button>}
      </li>
    );
  };

  return (
    <div className="space-y-3">
      <section>
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">{propios ? "Mis gastos fijos" : "Gastos fijos del hogar"}</h2>
          {lista.length > 0 && <button onClick={() => setEditando({})} aria-label="Nuevo gasto fijo" className="-mr-2 grid size-11 place-items-center rounded-full text-home"><Plus /></button>}
        </div>
        {lista.length === 0 ? (
          <>
            <p className="mb-4 text-muted">{propios ? "Agrega lo que pagas tú cada periodo: plan de celular, gimnasio, suscripciones. Solo tú los ves." : "Agreguen lo que pagan entre los dos cada periodo: arriendo, servicios, internet. Los dos los ven y los pueden cambiar."}</p>
            <button className="btn btn-1" onClick={() => setEditando({})}>Agregar gasto fijo</button>
          </>
        ) : (
          <>
            <Contador v={total} className="block text-[2.75rem] font-semibold leading-tight" />
            <div role="img" aria-label={`${Math.round((pagado / total) * 100)} % pagado`} className="mt-3 h-2.5 overflow-hidden rounded-full bg-line"><div className="crece-x h-full rounded-full bg-home" style={{ width: `${(pagado / total) * 100}%` }} /></div>
            <dl className="mt-3 grid grid-cols-2 gap-4">
              <div><dt className="text-sm text-muted">Pagado</dt><dd><Dinero v={pagado} className="font-semibold" /></dd></div>
              <div className="text-right"><dt className="text-sm text-muted">Falta</dt><dd><Dinero v={pendiente} className="font-semibold" /></dd></div>
            </dl>
            {futuro && <p className="mt-3 text-sm text-muted">Empiezan a contar el {fechaCorta(periodo.inicio)}.</p>}
          </>
        )}
      </section>

      {faltan.length > 0 && <section><h2 className="font-semibold">Por pagar</h2><ul className="divide-y divide-line">{faltan.map(fila)}</ul></section>}
      {pagados.length > 0 && <section><h2 className="font-semibold">Pagados</h2><ul className="divide-y divide-line">{pagados.map(fila)}</ul></section>}

      {!propios && lista.length > 0 && hogar.miembros.length > 1 && (
        <section><h2 className="font-semibold">Lo que le toca a cada uno</h2>
          <dl className="divide-y divide-line">{hogar.miembros.map((m) => <div key={m.user_id} className="flex justify-between py-3"><dt>{m.nombre} <span className="text-sm text-muted">{m.porcentaje} %</span></dt><dd><Dinero v={Math.round((total * m.porcentaje) / 100)} className="font-semibold" /></dd></div>)}</dl>
        </section>
      )}
      {propios && mio + miParte > 0 && (
        <section><h2 className="font-semibold">Tu compromiso fijo</h2>
          <dl className="divide-y divide-line">
            {([["Tus gastos fijos", mio], ["Tu parte de los del hogar", miParte], ["Total por periodo", mio + miParte]] as const).map(([n, v], i) => <div key={n} className="flex justify-between py-3"><dt className={i === 2 ? "font-medium" : "text-muted"}>{n}</dt><dd><Dinero v={v} className="font-semibold" /></dd></div>)}
          </dl>
        </section>
      )}
      {editando && <HojaFijo f={editando} propio={propios} hogar={hogar} alCerrar={() => setEditando(undefined)} listo={listo} />}
      {pagando && <FormMovimiento hogar={hogar} pagar={pagando} alCerrar={() => setPagando(undefined)} alGuardar={listo} />}
    </div>
  );
}

function HojaFijo({ f, propio, hogar, alCerrar, listo }: { f: Partial<Fijo>; propio: boolean; hogar: Hogar; alCerrar: () => void; listo: () => void }) {
  const [nombre, setNombre] = useState(f.nombre ?? "");
  const [monto, setMonto] = useState(f.monto ? montoATexto(f.monto) : "");
  const [dia, setDia] = useState(f.dia_pago ? String(f.dia_pago) : "");
  const [categoria, setCategoria] = useState(f.categoria_id ?? "");
  async function borrar() {
    if (!confirm(`¿Borrar "${f.nombre}"? Los pagos ya registrados no se borran.`)) return;
    try { await pedir(supabase.from("gastos_fijos").delete().eq("id", f.id!)); listo(); } catch (e) { alert((e as Error).message); }
  }
  return (
    <Hoja titulo={f.id ? "Editar gasto fijo" : propio ? "Nuevo gasto fijo mío" : "Nuevo gasto fijo del hogar"} alCerrar={alCerrar}>
      <Formulario boton="Guardar gasto fijo" alGuardar={async () => {
        const n = leerMonto(monto);
        if (!n) throw new Error("Escribe cuánto se paga.");
        const fila = { nombre: nombre.trim(), monto: n, dia_pago: dia ? Number(dia) : null, categoria_id: categoria || null };
        await pedir(f.id ? supabase.from("gastos_fijos").update(fila).eq("id", f.id) : supabase.from("gastos_fijos").insert({ ...fila, dueno_id: propio ? hogar.yo : null })); listo();
      }} pie={f.id && <button type="button" className="min-h-11 w-full font-medium text-over" onClick={borrar}>Borrar</button>}>
        <p className="text-sm text-muted">{propio ? "Solo tú lo ves. No entra en las cuentas del hogar." : "Lo ven los dos y se reparte entre ustedes."}</p>
        <Campo etiqueta="¿Qué se paga?"><input className="campo" required maxLength={60} placeholder={propio ? "Plan de celular" : "Arriendo"} value={nombre} onChange={(e) => setNombre(e.target.value)} /></Campo>
        <Campo etiqueta="¿Cuánto por periodo?" ayuda="Si cambia cada mes, pon un aproximado. Al pagarlo escribes el valor real."><Monto required valor={monto} alCambiar={setMonto} /></Campo>
        <div className="grid grid-cols-2 gap-3">
          <Campo etiqueta="Día de pago"><input className="campo" type="number" inputMode="numeric" min={1} max={31} placeholder="Opcional" value={dia} onChange={(e) => setDia(e.target.value)} /></Campo>
          <Campo etiqueta="Categoría"><select className="campo" value={categoria} onChange={(e) => setCategoria(e.target.value)}><option value="">Sin categoría</option>{hogar.categorias.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select></Campo>
        </div>
      </Formulario>
    </Hoja>
  );
}
