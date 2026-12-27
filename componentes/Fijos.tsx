"use client";
import { useState } from "react";
import { Check, ChevronDown, Link2, Plus } from "lucide-react";
import { diasEntre, fechaCorta, fechaDePago, hoy, leerMonto, montoATexto } from "@/lib/formato";
import { pedir, supabase } from "@/lib/supabase";
import { cierre, neto, parecido, rubros, type Compartido, type Rubro } from "@/lib/cierre";
import type { Claras, Fijo, FijoPeriodo, Hogar, Periodo } from "@/lib/tipos";
import { FormMovimiento } from "./FormMovimiento";
import { Campo, Contador, Dinero, Formulario, Hoja, Monto } from "./ui";
import { useDatos } from "./useDatos";

const suma = (fs: FijoPeriodo[], de: (f: FijoPeriodo) => number) => fs.reduce((t, f) => t + de(f), 0);
export const falta = (fs: FijoPeriodo[]) => suma(fs, (f) => (f.pagado > 0 ? 0 : f.monto));

/** Los gastos fijos del hogar, o los míos, con lo que falta por pagar en el periodo. */
export function Fijos({ hogar, version, todos, propios, periodo, fin, recargar }: { hogar: Hogar; version: number; todos: FijoPeriodo[]; propios: boolean; periodo: Periodo; fin: string | null; recargar: () => void }) {
  const [editando, setEditando] = useState<Partial<Fijo>>();
  const [pagando, setPagando] = useState<Fijo>();
  const lista = todos.filter((f) => (f.dueno_id !== null) === propios);
  const total = suma(lista, (f) => (f.pagado > 0 ? f.pagado : f.monto));
  const pagado = suma(lista, (f) => f.pagado), pendiente = falta(lista);
  const dia = hoy(), futuro = periodo.inicio > dia;
  const yo = hogar.miembros.find((m) => m.user_id === hogar.yo);
  const mio = propios ? total : 0;
  const miParte = Math.round((suma(todos.filter((f) => f.dueno_id === null), (f) => (f.pagado > 0 ? f.pagado : f.monto)) * (yo?.porcentaje ?? 100)) / 100);
  // En el hogar, los fijos se cruzan con todo lo que comparten en el periodo.
  const { datos: junto, error } = useDatos(`${version}|${periodo.inicio}|${propios}`, async () => {
    if (propios) return null;
    let q = supabase.from("movimientos").select("id,descripcion,monto,tipo,fecha,user_id,categoria_id,gasto_fijo_id,es_reembolso").eq("es_privado", false).gte("fecha", periodo.inicio).order("fecha", { ascending: false }).limit(1000);
    if (fin) q = q.lt("fecha", fin);
    const [movs, claras] = await Promise.all([pedir(q) as Promise<(Compartido & { es_reembolso: boolean })[]>, pedir(supabase.rpc("cuentas_claras", { p_fecha: periodo.inicio })) as Promise<Claras[]>]);
    return { movs: movs.filter((m) => m.tipo === "gasto" || m.tipo === "ahorro" || m.es_reembolso) as Compartido[], claras };
  });
  const [aviso, setAviso] = useState("");
  async function relacionar(f: Fijo, m: Compartido) {
    setAviso("");
    try { await pedir(supabase.from("movimientos").update({ gasto_fijo_id: f.id, categoria_id: m.categoria_id ?? f.categoria_id }).eq("id", m.id)); recargar(); }
    catch (e) { setAviso((e as Error).message); }
  }
  const porCubrir = fin ? 0 : pendiente; // En un periodo cerrado solo cuenta lo que se pagó.
  const reparto = junto && cierre(junto.claras, hogar.miembros, porCubrir);
  const alCierre = reparto?.reduce((t, x) => t + x.toca, 0) ?? 0;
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
    const igual = !propios && !(f.pagado > 0) && junto && parecido(f, junto.movs);
    return (
      <li key={f.id}><div className="flex items-center gap-2">
        <button onClick={() => setEditando(f)} aria-label={`Editar ${f.nombre}`} className="flex min-h-16 min-w-0 flex-1 items-center gap-3 py-2 text-left">
          <span className="min-w-0 flex-1"><span className="block truncate font-medium">{f.nombre}</span><span className={`text-sm ${color}`}>{texto}</span></span>
          <Dinero v={f.pagado > 0 ? f.pagado : f.monto} className="font-semibold" />
        </button>
        {f.pagado > 0 ? <span className="grid size-11 shrink-0 place-items-center text-ok"><Check size={20} aria-label="Pagado" /></span>
          : !futuro && !fin && <button className="min-h-11 shrink-0 rounded-xl bg-soft px-3.5 text-sm font-semibold text-home" aria-label={`Pagar ${f.nombre}`} onClick={() => setPagando(f)}>Pagar</button>}
        </div>
        {igual && <button onClick={() => relacionar(f, igual)} className="mb-3 flex min-h-11 w-full items-center gap-2.5 rounded-xl bg-soft px-3.5 py-2 text-left text-sm"><Link2 size={17} className="shrink-0 text-home" /><span className="min-w-0 flex-1">¿Es este gasto? <span className="font-semibold">{igual.descripcion}</span>, <Dinero v={igual.monto} /> el {fechaCorta(igual.fecha)}</span><span className="font-semibold text-home">Sí, relacionar</span></button>}
      </li>
    );
  };

  return (
    <div className="space-y-3">
      <section>
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">{propios ? "Mis gastos fijos" : "Gastos fijos hogar"}</h2>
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

      {(aviso || error) && <p role="alert" className="vidrio p-4 text-over">{aviso || error}</p>}
      {!propios && reparto && alCierre > 0 && (
        <section>
          <h2 className="font-semibold">{fin ? "Lo que pagaron entre los dos" : "Lo que deben cubrir entre los dos"}</h2>
          <Contador v={Math.round(alCierre)} className="block text-3xl font-semibold leading-tight" />
          <p className="text-sm text-muted">{fin ? "Total compartido del periodo." : "Fijos más lo que ya han compartido, hasta el cierre del periodo."}</p>
          <ul className="mt-3 divide-y divide-line border-t border-line">
            {reparto.map((x) => (
              <li key={x.user_id} className="flex items-center gap-3 py-3">
                <span aria-hidden className="size-3 shrink-0 rounded-full" style={{ background: `var(--person-${hogar.miembros.findIndex((m) => m.user_id === x.user_id) === 0 ? 1 : 2})` }} />
                <span className="min-w-0 flex-1"><span className="block font-medium">{x.nombre}</span><span className="block text-sm text-muted">Le toca <Dinero v={Math.round(x.toca)} />, ya puso <Dinero v={Math.round(x.puso)} /></span></span>
                <span className="text-right text-sm">{Math.round(x.falta) === 0 ? "Al día" : <>{x.falta > 0 ? "Le falta poner" : "Puso de más"}<Dinero v={Math.abs(Math.round(x.falta))} className="block text-base font-semibold" /></>}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {faltan.length > 0 && <section><h2 className="font-semibold">Por pagar</h2><ul className="divide-y divide-line">{faltan.map(fila)}</ul></section>}
      {pagados.length > 0 && <section><h2 className="font-semibold">Pagados</h2><ul className="divide-y divide-line">{pagados.map(fila)}</ul></section>}

      {!propios && junto && <PorRubro hogar={hogar} rubros={rubros(fin ? lista.filter((f) => f.pagado > 0) : lista, junto.movs)} />}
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

const PARTES = [["pagados", "Fijos pagados", "var(--fijo)"], ["pendientes", "Fijos por pagar", "color-mix(in oklab, var(--fijo) 40%, var(--bg-canvas))"], ["otros", "Otros gastos compartidos", "var(--otros)"]] as const;

/** Lo fijo y lo demás que comparten, juntos en cada categoría. */
function PorRubro({ hogar, rubros: rs }: { hogar: Hogar; rubros: Rubro[] }) {
  const [abierto, setAbierto] = useState<string>();
  if (!rs.length) return null;
  const max = Math.max(...rs.map((r) => PARTES.reduce((t, [k]) => t + Math.max(r[k], 0), 0)), 1);
  const nombre = (c: string) => (c === "ahorro" ? "Ahorro" : hogar.categorias.find((x) => x.id === c)?.nombre ?? "Sin categoría");
  return (
    <section>
      <h2 className="font-semibold">Por categoría</h2>
      <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">{PARTES.filter(([k]) => rs.some((r) => r[k] > 0)).map(([k, n, c]) => <li key={k} className="flex items-center gap-1.5"><span aria-hidden className="size-2.5 rounded-full" style={{ background: c }} />{n}</li>)}</ul>
      <ul className="mt-2">
        {rs.map((r) => (
          <li key={r.clave}>
            <button className="block w-full py-2.5 text-left" aria-expanded={abierto === r.clave} onClick={() => setAbierto(abierto === r.clave ? undefined : r.clave)}>
              <span className="flex items-center gap-2"><span className="flex-1 font-medium">{nombre(r.clave)}</span><Dinero v={r.total} className="font-semibold" /><ChevronDown aria-hidden size={17} className={`text-muted transition-transform ${abierto === r.clave ? "rotate-180" : ""}`} /></span>
              <span aria-hidden className="crece-x mt-1.5 flex h-3 gap-0.5" style={{ width: `${Math.max((PARTES.reduce((t, [k]) => t + Math.max(r[k], 0), 0) / max) * 100, 1)}%` }}>{PARTES.map(([k, , c]) => r[k] > 0 && <span key={k} className="h-full last:rounded-r" style={{ background: c, flexGrow: r[k], flexBasis: 0 }} />)}</span>
            </button>
            {abierto === r.clave && (
              <div className="mb-2 rounded-xl bg-soft p-3.5 text-sm">
                <ul className="space-y-1.5">
                  {r.pendientesDe.map((f) => <li key={f.id} className="flex gap-3"><span className="min-w-0 flex-1 truncate">{f.nombre} <span className="text-muted">por pagar</span></span><Dinero v={f.monto} /></li>)}
                  {r.gastos.slice(0, 12).map((m) => <li key={m.id} className="flex gap-3"><span className="min-w-0 flex-1 truncate">{m.descripcion} <span className="text-muted">{m.gasto_fijo_id ? "fijo, " : ""}{fechaCorta(m.fecha)}</span></span><Dinero v={neto(m)} /></li>)}
                  {r.gastos.length > 12 && <li className="text-muted">Y {r.gastos.length - 12} más, en Movimientos.</li>}
                </ul>
                <dl className="mt-2.5 space-y-1.5 border-t border-line pt-2.5">{hogar.miembros.map((m) => <div key={m.user_id} className="flex justify-between"><dt>Le toca a {m.nombre}</dt><dd><Dinero v={Math.round((r.total * m.porcentaje) / 100)} className="font-semibold" /></dd></div>)}</dl>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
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
