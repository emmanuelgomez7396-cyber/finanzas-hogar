"use client";
import { useState } from "react";
import { ChevronLeft, ChevronRight, Search, SlidersHorizontal, X } from "lucide-react";
import { fechaCorta, hoy, leerMonto, montoATexto, nombreMes, sumarDias } from "@/lib/formato";
import { diasDelMes, filtrar, meses, rango, SIN_FILTROS, sumas, type FilaMes, type Filtros, type Mes } from "@/lib/historico";
import { pedir, supabase } from "@/lib/supabase";
import type { Hogar, Movimiento, Quien, Tipo } from "@/lib/tipos";
import { FormMovimiento } from "./FormMovimiento";
import { Graficas } from "./Graficas";
import { Renglon } from "./Movimientos";
import { Campo, Dinero, Formulario, Hoja, Interruptor, Monto } from "./ui";
import { useDatos } from "./useDatos";

type Props = { hogar: Hogar; version: number; quien: Quien; recargar: () => void };
const TIPOS: [Tipo, string][] = [["gasto", "Gastos"], ["ingreso", "Ingresos"], ["ahorro", "Ahorro"], ["transferencia", "Traslados"]];
const Volver = ({ children, alTocar }: { children: string; alTocar: () => void }) => <button onClick={alTocar} className="vidrio entra flex min-h-11 items-center gap-1 !rounded-full pl-2 pr-4 font-semibold text-home"><ChevronLeft size={20} />{children}</button>;

/** Lo que entró, se gastó, se ahorró y sobró en cada mes calendario, y la búsqueda de cualquier movimiento. */
export function Historico({ hogar, version, quien, recargar }: Props) {
  const [mes, setMes] = useState<string>();
  const [filtros, setFiltros] = useState<Filtros>();
  const [quienAntes, setQuienAntes] = useState(quien);
  if (quienAntes !== quien) { setQuienAntes(quien); if (filtros?.quien) setFiltros({ ...filtros, quien: "" }); } // El filtro "Quién" es distinto en cada vista.
  const { datos, error } = useDatos(String(version), () => pedir(supabase.rpc("resumen_por_mes")) as Promise<FilaMes[]>);
  const abrirMes = (m?: string) => { setMes(m); scrollTo(0, 0); };
  const buscar = (f?: Partial<Filtros>) => { setFiltros(f && { ...SIN_FILTROS, ...f }); scrollTo(0, 0); };
  if (error && !datos) return <section><p role="alert" className="text-over">{error}</p></section>;
  if (!datos) return <p className="p-4 font-medium">Cargando…</p>;

  const lista = meses(datos, quien);
  const primero = hogar.periodos.at(-1)?.inicio; // Los periodos vienen del más nuevo al más viejo.
  const antes = (m: string) => Boolean(primero && diasDelMes(m)[1] < primero);
  const actual = lista.find((m) => m.mes === mes);

  if (filtros) return <Busqueda {...{ hogar, version, quien, recargar, filtros }} meses={lista.map((m) => m.mes)} alCambiar={setFiltros} volver={actual ? nombreMes(actual.mes) : "Meses"} alVolver={() => buscar()} />;
  if (actual) {
    const [desde, hasta] = diasDelMes(actual.mes);
    return (
      <div className="space-y-3">
        <Volver alTocar={() => abrirMes()}>Meses</Volver>
        <section>
          <Titulo m={actual} antes={antes(actual.mes)} />
          <Cifras m={actual} antes={antes(actual.mes)} alVer={(tipo) => buscar({ meses: [actual.mes], tipo })} />
          <button className="btn btn-2 mt-3" onClick={() => buscar({ meses: [actual.mes] })}>{actual.cuantos === 1 ? "Ver el movimiento" : `Ver los ${actual.cuantos} movimientos`}</button>
          {actual.revisar > 0 && <button className="mt-2 min-h-11 w-full text-sm font-medium text-warn" onClick={() => buscar({ meses: [actual.mes], revisar: true })}>{actual.revisar} por revisar, ya {actual.revisar === 1 ? "contado" : "contados"} aquí</button>}
        </section>
        <Graficas {...{ hogar, version, quien, desde }} hasta={sumarDias(hasta, 1)} alVer={(c) => buscar({ meses: [actual.mes], categorias: [c] })} />
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <button onClick={() => buscar({})} className="vidrio entra flex min-h-14 w-full items-center gap-3 px-4 text-left"><Search size={20} className="shrink-0 text-home" /><span className="flex-1 font-semibold">Buscar y filtrar</span><ChevronRight size={20} /></button>
      {lista.length === 0 && <section><p className="text-muted">{quien === "hogar" ? "Aún no hay movimientos del hogar. Aparecen cuando cualquiera de los dos marca uno como “Del hogar”." : "Aún no tienes movimientos. Toca + para registrar uno."}</p></section>}
      {lista.map((m) => (
        <section key={m.mes} className="!p-0">
          <button className="block w-full px-[1.15rem] pb-3 pt-4 text-left" onClick={() => abrirMes(m.mes)}>
            <span className="flex items-start justify-between gap-3"><Titulo m={m} antes={antes(m.mes)} /><ChevronRight size={20} className="mt-1 shrink-0 text-muted" /></span>
            <Cifras m={m} antes={antes(m.mes)} />
          </button>
        </section>
      ))}
      {lista.length > 0 && <p className="vidrio entra px-4 py-3 text-sm text-muted">Cada mes va del día 1 al último. Inicio cuenta de pago a pago, por eso las cifras pueden ser distintas.</p>}
    </div>
  );
}

function Titulo({ m, antes }: { m: Mes; antes: boolean }) {
  const nota = antes ? "Antes de empezar, mes incompleto" : m.mes === hoy().slice(0, 7) ? "Va en curso" : "";
  return <span className="block"><span role="heading" aria-level={2} className="block text-lg font-semibold">{nombreMes(m.mes, true)}</span>{nota && <span className="block text-sm text-muted">{nota}</span>}</span>;
}

/** Las cuatro cifras del mes. Con `alVer`, cada una abre los movimientos que la forman. */
function Cifras({ m, antes, alVer }: { m: Mes; antes: boolean; alVer?: (tipo: Tipo | "") => void }) {
  // Antes de empezar no hay sueldos registrados: decir que "faltó" sería engañoso.
  const filas = ([["Entró", m.entro, "ingreso"], ["Gastos", m.gastos, "gasto"], ["Ahorro", m.ahorro, "ahorro"], [m.sobro < 0 ? "Faltó" : "Sobró", Math.abs(m.sobro), ""]] as [string, number, Tipo | ""][]).filter(([, v, t]) => !antes || t === "gasto" || (t && v));
  return (
    <span className="mt-2 block divide-y divide-line">
      {filas.map(([n, v, t]) => {
        const dentro = <><span className={t ? "text-muted" : "font-semibold"}>{n}</span><Dinero v={v} className={`ml-auto font-semibold ${t ? "" : m.sobro < 0 ? "text-over" : "text-ok"}`} /></>;
        return alVer ? <button key={n} className="flex min-h-11 w-full items-center gap-2 text-left" onClick={() => alVer(t)}>{dentro}<ChevronRight size={16} className="text-muted" /></button> : <span key={n} className="flex py-2">{dentro}</span>;
      })}
      {!antes && m.entro === 0 && <span className="block pt-2 text-sm text-muted">No hay ingresos anotados este mes.</span>}
    </span>
  );
}

function Busqueda({ hogar, version, quien, recargar, filtros: f, meses, alCambiar, volver, alVolver }: Props & { filtros: Filtros; meses: string[]; alCambiar: (f: Filtros) => void; volver: string; alVolver: () => void }) {
  const [abierto, setAbierto] = useState(false);
  const pon = (x: Partial<Filtros>) => alCambiar({ ...f, ...x });
  const [desde, hasta] = rango(f);
  const nombre = (id: string) => hogar.categorias.find((c) => c.id === id)?.nombre ?? "Sin categoría";
  const activos: [string, Partial<Filtros>][] = [
    ...[...f.meses].sort().map((m): [string, Partial<Filtros>] => [nombreMes(m, true), { meses: f.meses.filter((x) => x !== m) }]),
    ...(f.desde ? [[`Desde el ${conAno(f.desde)}`, { desde: "" }] as [string, Partial<Filtros>]] : []),
    ...(f.hasta ? [[`Hasta el ${conAno(f.hasta)}`, { hasta: "" }] as [string, Partial<Filtros>]] : []),
    ...(f.tipo ? [[TIPOS.find(([t]) => t === f.tipo)![1], { tipo: "" }] as [string, Partial<Filtros>]] : []),
    ...f.categorias.map((c): [string, Partial<Filtros>] => [nombre(c), { categorias: f.categorias.filter((x) => x !== c) }]),
    ...(f.quien ? [[opcionesDeQuien(hogar, quien).find(([v]) => v === f.quien)?.[1] ?? "", { quien: "" }] as [string, Partial<Filtros>]] : []),
    ...(f.min !== null ? [[`Desde $${montoATexto(f.min)}`, { min: null }] as [string, Partial<Filtros>]] : []),
    ...(f.max !== null ? [[`Hasta $${montoATexto(f.max)}`, { max: null }] as [string, Partial<Filtros>]] : []),
    ...(f.fijos ? [["Gastos fijos", { fijos: false }] as [string, Partial<Filtros>]] : []),
    ...(f.revisar ? [["Por revisar", { revisar: false }] as [string, Partial<Filtros>]] : []),
    ...(f.meta ? [[hogar.metas.find((m) => m.id === f.meta)?.nombre ?? "Meta", { meta: "" }] as [string, Partial<Filtros>]] : []),
    ...(f.fuente ? [[f.fuente === "bbva" ? "Llegó de BBVA" : "Anotado a mano", { fuente: "" }] as [string, Partial<Filtros>]] : []),
  ];
  return (
    <div className="space-y-3">
      <Volver alTocar={alVolver}>{volver}</Volver>
      <section>
        <div className="flex gap-2">
          <input type="search" aria-label="Buscar por nombre" placeholder="Comercio o descripción" className="campo min-w-0" value={f.texto} onChange={(e) => pon({ texto: e.target.value })} />
          <button className="flex min-h-11 shrink-0 items-center gap-2 rounded-xl bg-soft px-3.5 font-semibold text-home" onClick={() => setAbierto(true)}><SlidersHorizontal size={18} />Filtros</button>
        </div>
        {activos.length > 0 && (
          <div role="group" aria-label="Filtros puestos" className="mt-3 flex flex-wrap gap-2">
            {activos.map(([n, sin], i) => <button key={i} aria-label={`Quitar ${n}`} onClick={() => pon(sin)} className="flex min-h-10 items-center gap-1.5 rounded-full border border-home bg-soft pl-3.5 pr-2.5 text-sm font-medium text-home">{n}<X size={15} /></button>)}
            <button className="min-h-10 px-2 text-sm font-medium text-muted" onClick={() => alCambiar(SIN_FILTROS)}>Quitar todos</button>
          </div>
        )}
      </section>
      {/* Al cambiar las fechas o la vista se empieza de nuevo: nunca se suman movimientos de otro rango. */}
      <Resultado key={`${quien}|${desde}|${hasta}`} {...{ hogar, version, quien, recargar, desde, hasta }} filtros={f} />
      {abierto && <HojaFiltros {...{ hogar, quien, meses }} f={f} alCerrar={() => setAbierto(false)} alAplicar={(x) => { alCambiar(x); setAbierto(false); scrollTo(0, 0); }} />}
    </div>
  );
}
const conAno = (f: string) => `${fechaCorta(f)} ${f.slice(0, 4)}`;
const opcionesDeQuien = (hogar: Hogar, quien: Quien): [string, string][] => (quien === "hogar" ? hogar.miembros.map((m) => [m.user_id, `Lo registró ${m.nombre}`]) : [["privado", "Solo mío"], ["hogar", "Del hogar"]]);

const TANDA = 100;
function Resultado({ hogar, version, quien, recargar, filtros, desde, hasta }: Props & { filtros: Filtros; desde: string; hasta: string }) {
  const [editando, setEditando] = useState<Movimiento>();
  const [cuantos, setCuantos] = useState(TANDA);
  const { datos, error } = useDatos(String(version), async () => {
    const todos: Movimiento[] = [];
    for (let i = 0; ; i += 1000) { // La base entrega máximo 1000 por consulta; la suma necesita todos.
      let q = supabase.from("movimientos").select("*").order("fecha", { ascending: false }).order("id").range(i, i + 999);
      q = quien === "hogar" ? q.eq("es_privado", false) : q.eq("user_id", quien);
      if (desde) q = q.gte("fecha", desde);
      if (hasta) q = q.lte("fecha", hasta);
      const parte = await pedir(q) as Movimiento[];
      todos.push(...parte);
      if (parte.length < 1000) return todos;
    }
  });
  if (error && !datos) return <section><p role="alert" className="text-over">{error}</p></section>;
  if (!datos) return <p className="p-4 font-medium">Cargando…</p>;
  const lista = filtrar(datos, filtros, quien);
  const s = sumas(lista);
  const partes = ([["Entró", s.entro, (m) => m.tipo === "ingreso" && !m.es_reembolso], ["Gastos", s.gastos, (m) => m.tipo === "gasto" || m.es_reembolso], ["Ahorro", s.ahorro, (m) => m.tipo === "ahorro"], ["Traslados", s.traslados, (m) => m.tipo === "transferencia"]] as [string, number, (m: Movimiento) => boolean][]).filter(([, , es]) => lista.some(es));
  return (
    <section>
      {error && <p role="alert" className="mb-2 text-sm text-over">{error}</p>}
      {lista.length === 0 ? <p className="py-6 text-center text-muted">Ningún movimiento cumple con esos filtros.</p> : (
        <div role="status">
          <p className="text-muted">{lista.length === 1 ? "1 movimiento suma" : `${lista.length} movimientos suman`}</p>
          {partes.length === 1 ? <p><Dinero v={partes[0][1]} className="text-3xl font-semibold leading-tight" /> <span className="text-muted">{partes[0][0] === "Entró" ? "de ingresos" : `de ${partes[0][0].toLowerCase()}`}</span></p>
            : <dl className="mt-1 divide-y divide-line">{partes.map(([n, v]) => <div key={n} className="flex justify-between py-2"><dt className="text-muted">{n}</dt><dd><Dinero v={v} className="font-semibold" /></dd></div>)}</dl>}
          {s.traslados > 0 && partes.length > 1 && <p className="text-sm text-muted">Los traslados no son gasto ni ingreso.</p>}
        </div>
      )}
      <ul className="mt-2 divide-y divide-line">
        {lista.slice(0, cuantos).map((m, i) => (
          <li key={m.id}>
            {lista[i - 1]?.fecha !== m.fecha && <h3 className="pt-4 text-sm font-semibold text-muted">{conAno(m.fecha)}</h3>}
            <Renglon hogar={hogar} m={m} alTocar={() => setEditando(m)} />
          </li>
        ))}
      </ul>
      {lista.length > cuantos && <button className="btn btn-2 mt-3" onClick={() => setCuantos(cuantos + TANDA)}>Mostrar más</button>}
      {editando && <FormMovimiento hogar={hogar} mov={editando} alCerrar={() => setEditando(undefined)} alGuardar={() => { setEditando(undefined); recargar(); }} />}
    </section>
  );
}

function Opciones({ etiqueta, opciones, elegidas, alTocar }: { etiqueta: string; opciones: [string, string][]; elegidas: string[]; alTocar: (v: string) => void }) {
  return (
    <div role="group" aria-label={etiqueta}>
      <p className="mb-1.5 text-sm font-medium">{etiqueta}</p>
      <div className="flex flex-wrap gap-2">
        {opciones.map(([v, n]) => <button key={v} type="button" aria-pressed={elegidas.includes(v)} onClick={() => alTocar(v)} className={`min-h-10 rounded-full border px-3.5 text-sm ${elegidas.includes(v) ? "border-home bg-soft font-semibold text-home" : "border-line bg-card"}`}>{n}</button>)}
      </div>
    </div>
  );
}

function HojaFiltros({ hogar, quien, meses, f, alCerrar, alAplicar }: { hogar: Hogar; quien: Quien; meses: string[]; f: Filtros; alCerrar: () => void; alAplicar: (f: Filtros) => void }) {
  const [v, setV] = useState(f);
  const [min, setMin] = useState(f.min === null ? "" : montoATexto(f.min));
  const [max, setMax] = useState(f.max === null ? "" : montoATexto(f.max));
  const pon = (x: Partial<Filtros>) => setV({ ...v, ...x });
  const alternar = (l: string[], x: string) => (l.includes(x) ? l.filter((y) => y !== x) : [...l, x]);
  const uno = (actual: string, x: string) => (actual === x ? "" : x);
  return (
    <Hoja titulo="Filtros" alCerrar={alCerrar}>
      <Formulario boton="Ver resultado" alGuardar={async () => {
        const a = leerMonto(min), b = leerMonto(max);
        if (a !== null && b !== null && a > b) throw new Error("El monto “desde” es mayor que el “hasta”.");
        if (v.desde && v.hasta && v.desde > v.hasta) throw new Error("La fecha “desde” es posterior a la “hasta”.");
        alAplicar({ ...v, min: a, max: b });
      }}>
        {/* Meses o días exactos: elegir unos borra los otros. */}
        <Opciones etiqueta="Meses" opciones={meses.map((m) => [m, nombreMes(m, true)])} elegidas={v.meses} alTocar={(m) => pon({ meses: alternar(v.meses, m), desde: "", hasta: "" })} />
        <div className="grid grid-cols-2 gap-3">
          <Campo etiqueta="O desde el día"><input className="campo min-w-0" type="date" value={v.desde} onChange={(e) => pon({ desde: e.target.value, meses: [] })} /></Campo>
          <Campo etiqueta="Hasta el día"><input className="campo min-w-0" type="date" value={v.hasta} onChange={(e) => pon({ hasta: e.target.value, meses: [] })} /></Campo>
        </div>
        <Opciones etiqueta="Tipo" opciones={TIPOS} elegidas={[v.tipo]} alTocar={(t) => pon({ tipo: uno(v.tipo, t) as Tipo | "" })} />
        <Opciones etiqueta="Categoría" opciones={[...hogar.categorias.map((c): [string, string] => [c.id, c.nombre]), ["", "Sin categoría"]]} elegidas={v.categorias} alTocar={(c) => pon({ categorias: alternar(v.categorias, c) })} />
        <Opciones etiqueta="Quién" opciones={opcionesDeQuien(hogar, quien)} elegidas={[v.quien]} alTocar={(x) => pon({ quien: uno(v.quien, x) })} />
        <div className="grid grid-cols-2 gap-3">
          <Campo etiqueta="Monto desde"><Monto valor={min} alCambiar={setMin} /></Campo>
          <Campo etiqueta="Monto hasta"><Monto valor={max} alCambiar={setMax} /></Campo>
        </div>
        <Opciones etiqueta="Cómo llegó" opciones={[["bbva", "Llegó de BBVA"], ["manual", "Anotado a mano"]]} elegidas={[v.fuente]} alTocar={(x) => pon({ fuente: uno(v.fuente, x) as Filtros["fuente"] })} />
        {hogar.metas.length > 0 && <Opciones etiqueta="Meta" opciones={hogar.metas.map((m) => [m.id, m.nombre])} elegidas={[v.meta]} alTocar={(x) => pon({ meta: uno(v.meta, x) })} />}
        <div>
          <Interruptor activo={v.fijos} alCambiar={(x) => pon({ fijos: x })}>Solo gastos fijos</Interruptor>
          <Interruptor activo={v.revisar} alCambiar={(x) => pon({ revisar: x })}>Solo por revisar</Interruptor>
        </div>
      </Formulario>
    </Hoja>
  );
}
