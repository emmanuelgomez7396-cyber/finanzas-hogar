"use client";
import { useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { fechaCorta, hoy, leerMonto, montoATexto } from "@/lib/formato";
import { pedir, supabase } from "@/lib/supabase";
import type { Deuda, Fijo, Hogar, Meta, Periodo, Presupuesto } from "@/lib/tipos";
import { Campo, Dinero, Formulario, Hoja, Monto } from "./ui";
import { useDatos } from "./useDatos";

const Titulo = ({ children, accion, alTocar }: { children: string; accion: string; alTocar: () => void }) => (
  <div className="mb-1 flex items-center justify-between"><h2 className="text-lg font-semibold">{children}</h2><button onClick={alTocar} aria-label={accion} className="-mr-2 grid size-11 place-items-center rounded-full text-home"><Plus /></button></div>
);

export function Plan({ hogar, version, periodo, recargar }: { hogar: Hogar; version: number; periodo?: Periodo; recargar: () => void }) {
  const [cat, setCat] = useState<Partial<Presupuesto>>();
  const [meta, setMeta] = useState<Partial<Meta>>();
  const [deuda, setDeuda] = useState<Partial<Deuda>>();
  const [fijo, setFijo] = useState<Partial<Fijo>>();
  const { datos, error } = useDatos(`${version}|${periodo?.inicio}`, async () => ({
    pres: periodo ? await pedir(supabase.rpc("presupuesto_del_periodo", { p_fecha: periodo.inicio })) as Presupuesto[] : hogar.categorias.map((c) => ({ categoria_id: c.id, nombre: c.nombre, tope: null, gastado: 0, disponible: null, porcentaje_uso: null })),
    avance: await pedir(supabase.rpc("avance_metas")) as { meta_id: string; ahorrado: number }[],
  }));
  const listo = () => { setCat(undefined); setMeta(undefined); setDeuda(undefined); setFijo(undefined); recargar(); };
  const total = (datos?.pres ?? []).reduce((s, p) => s + (p.tope ?? 0), 0);
  const totalFijos = hogar.fijos.reduce((s, f) => s + f.monto, 0);
  const deudas = [...hogar.deudas].sort((a, b) => (b.tasa_ea ?? -1) - (a.tasa_ea ?? -1));

  return (
    <div className="space-y-8">
      {error && <p role="alert" className="text-over">{error}</p>}
      <section>
        <Titulo accion="Nuevo gasto fijo" alTocar={() => setFijo({})}>Gastos fijos del hogar</Titulo>
        <p className="mb-2 text-sm text-muted">{hogar.fijos.length === 0 ? "Agrega lo que pagan entre los dos cada periodo: arriendo, servicios, internet." : <>Suman <Dinero v={totalFijos} className="font-semibold text-ink" /> por periodo.{hogar.miembros.length > 1 && <> {hogar.miembros.map((m, i) => <span key={m.user_id}>{i > 0 && "; "}{m.nombre}, <Dinero v={Math.round(totalFijos * m.porcentaje / 100)} className="font-semibold text-ink" /></span>)}.</>}</>}</p>
        <ul className="divide-y divide-line">
          {[...hogar.fijos].sort((a, b) => (a.dia_pago ?? 99) - (b.dia_pago ?? 99)).map((f) => (
            <li key={f.id}><button onClick={() => setFijo(f)} className="flex min-h-13 w-full items-center justify-between gap-3 py-2 text-left">
              <span><span className="block font-medium">{f.nombre}</span>{f.dia_pago && <span className="text-sm text-muted">Se paga el {f.dia_pago}</span>}</span>
              <span className="flex items-center gap-3"><Dinero v={f.monto} className="font-semibold" /><Pencil size={15} className="text-muted" /></span>
            </button></li>
          ))}
        </ul>
      </section>
      <section>
        <Titulo accion="Nueva categoría" alTocar={() => setCat({})}>Topes por categoría</Titulo>
        <p className="mb-2 text-sm text-muted">{periodo ? <>Suman <Dinero v={total} className="font-semibold text-ink" />. Se repiten cada periodo hasta que los cambies.</> : "Crea el primer periodo en Inicio para poner topes."}</p>
        <ul className="divide-y divide-line">
          {datos?.pres.map((p) => (
            <li key={p.categoria_id}><button onClick={() => setCat(p)} className="flex min-h-13 w-full items-center justify-between gap-3 text-left">
              <span className="font-medium">{p.nombre}</span>
              <span className="flex items-center gap-3">{p.tope === null ? <span className="text-muted">Sin tope</span> : <Dinero v={p.tope} className="font-semibold" />}<Pencil size={15} className="text-muted" /></span>
            </button></li>
          ))}
        </ul>
      </section>
      <section>
        <Titulo accion="Nueva meta" alTocar={() => setMeta({})}>Metas</Titulo>
        {hogar.metas.length === 0 && <p className="text-muted">Crea una meta y marca cada ahorro que vaya para ella.</p>}
        <ul className="space-y-4">
          {hogar.metas.map((m) => {
            const van = datos?.avance.find((a) => a.meta_id === m.id)?.ahorrado ?? 0;
            const parte = Math.min(100, Math.round((van / m.objetivo) * 100));
            return (
              <li key={m.id}><button className="w-full py-1 text-left" onClick={() => setMeta(m)}>
                <span className="flex justify-between gap-3"><span className="font-medium">{m.nombre}</span><span className="text-sm text-muted">{parte} %</span></span>
                <span className="my-2 block h-2.5 overflow-hidden rounded-full bg-line"><span className="block h-full rounded-full bg-home" style={{ width: `${parte}%` }} /></span>
                <span className="text-sm text-muted"><Dinero v={van} /> de <Dinero v={m.objetivo} />{m.fecha_limite && `, para el ${fechaCorta(m.fecha_limite)} de ${m.fecha_limite.slice(0, 4)}`}</span>
              </button></li>
            );
          })}
        </ul>
      </section>
      <section>
        <Titulo accion="Nueva deuda" alTocar={() => setDeuda({})}>Deudas</Titulo>
        {deudas.length === 0 ? <p className="text-muted">Anota las deudas con el saldo del extracto para saber cuál pagar primero.</p>
          : deudas.length > 1 && deudas[0].tasa_ea !== null && <p className="mb-2 text-sm text-muted">La primera es la que más interés cobra. Abonarle a esa ahorra más.</p>}
        <ul className="divide-y divide-line">
          {deudas.map((d) => (
            <li key={d.id}><button className="flex w-full items-center justify-between gap-3 py-3 text-left" onClick={() => setDeuda(d)}>
              <span><span className="block font-medium">{d.nombre}</span><span className="text-sm text-muted">{[d.tasa_ea !== null && `${String(d.tasa_ea).replace(".", ",")} % EA`, d.dia_pago && `se paga el ${d.dia_pago}`, d.fecha_saldo && `saldo del ${fechaCorta(d.fecha_saldo)}`].filter(Boolean).join(", ")}</span></span>
              <span className="text-right"><Dinero v={d.saldo_real ?? d.monto_inicial} className="block font-semibold" />{d.cuota && <span className="text-sm text-muted">Cuota <Dinero v={d.cuota} /></span>}</span>
            </button></li>
          ))}
        </ul>
      </section>
      {fijo && <HojaFijo f={fijo} hogar={hogar} alCerrar={() => setFijo(undefined)} listo={listo} />}
      {cat && <HojaCategoria c={cat} periodo={periodo} alCerrar={() => setCat(undefined)} listo={listo} />}
      {meta && <HojaMeta m={meta} alCerrar={() => setMeta(undefined)} listo={listo} />}
      {deuda && <HojaDeuda d={deuda} alCerrar={() => setDeuda(undefined)} listo={listo} />}
    </div>
  );
}

type Hj = { alCerrar: () => void; listo: () => void };
const borrar = async (tabla: string, id: string, nombre: string, listo: () => void) => {
  if (!confirm(`¿Borrar "${nombre}"? Los movimientos no se borran.`)) return;
  try { await pedir(supabase.from(tabla).delete().eq("id", id)); listo(); } catch (e) { alert((e as Error).message); }
};
const Borrar = ({ alTocar }: { alTocar: () => void }) => <button type="button" className="min-h-11 w-full font-medium text-over" onClick={alTocar}>Borrar</button>;
const num = (t: string) => { const n = Number(t.replace(",", ".")); return t.trim() && Number.isFinite(n) ? n : null; };

function HojaCategoria({ c, periodo, alCerrar, listo }: Hj & { c: Partial<Presupuesto>; periodo?: Periodo }) {
  const [nombre, setNombre] = useState(c.nombre ?? "");
  const [tope, setTope] = useState(c.tope ? montoATexto(c.tope) : "");
  return (
    <Hoja titulo={c.categoria_id ? c.nombre! : "Nueva categoría"} alCerrar={alCerrar}>
      <Formulario boton="Guardar" alGuardar={async () => {
        let id = c.categoria_id;
        if (id) await pedir(supabase.from("categorias").update({ nombre: nombre.trim() }).eq("id", id));
        else id = (await pedir(supabase.from("categorias").insert({ nombre: nombre.trim() }).select("id")) as { id: string }[])[0].id;
        const n = leerMonto(tope);
        if (periodo && (n !== null || c.tope)) await pedir(supabase.from("presupuestos").upsert({ categoria_id: id, desde: periodo.inicio, tope: n ?? 0 }, { onConflict: "categoria_id,desde" }));
        listo();
      }} pie={c.categoria_id && <Borrar alTocar={() => borrar("categorias", c.categoria_id!, c.nombre!, listo)} />}>
        <Campo etiqueta="Nombre"><input className="campo" required maxLength={40} value={nombre} onChange={(e) => setNombre(e.target.value)} /></Campo>
        {periodo && <Campo etiqueta="Tope por periodo" ayuda={`Vale desde el periodo que empieza el ${fechaCorta(periodo.inicio)}. Los anteriores no cambian.`}><Monto valor={tope} alCambiar={setTope} /></Campo>}
      </Formulario>
    </Hoja>
  );
}
function HojaFijo({ f, hogar, alCerrar, listo }: Hj & { f: Partial<Fijo>; hogar: Hogar }) {
  const [nombre, setNombre] = useState(f.nombre ?? "");
  const [monto, setMonto] = useState(f.monto ? montoATexto(f.monto) : "");
  const [dia, setDia] = useState(f.dia_pago ? String(f.dia_pago) : "");
  const [categoria, setCategoria] = useState(f.categoria_id ?? "");
  return (
    <Hoja titulo={f.id ? "Editar gasto fijo" : "Nuevo gasto fijo"} alCerrar={alCerrar}>
      <Formulario boton="Guardar gasto fijo" alGuardar={async () => {
        const n = leerMonto(monto);
        if (!n) throw new Error("Escribe cuánto pagan.");
        const fila = { nombre: nombre.trim(), monto: n, dia_pago: num(dia), categoria_id: categoria || null };
        await pedir(f.id ? supabase.from("gastos_fijos").update(fila).eq("id", f.id) : supabase.from("gastos_fijos").insert(fila)); listo();
      }} pie={f.id && <Borrar alTocar={() => borrar("gastos_fijos", f.id!, f.nombre!, listo)} />}>
        <Campo etiqueta="¿Qué pagan?"><input className="campo" required maxLength={60} placeholder="Arriendo" value={nombre} onChange={(e) => setNombre(e.target.value)} /></Campo>
        <Campo etiqueta="¿Cuánto por periodo?" ayuda="Si cambia cada mes, pon un aproximado. Al pagarlo escribes el valor real."><Monto required valor={monto} alCambiar={setMonto} /></Campo>
        <div className="grid grid-cols-2 gap-3">
          <Campo etiqueta="Día de pago"><input className="campo" type="number" inputMode="numeric" min={1} max={31} placeholder="Opcional" value={dia} onChange={(e) => setDia(e.target.value)} /></Campo>
          <Campo etiqueta="Categoría"><select className="campo" value={categoria} onChange={(e) => setCategoria(e.target.value)}><option value="">Sin categoría</option>{hogar.categorias.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select></Campo>
        </div>
      </Formulario>
    </Hoja>
  );
}
function HojaMeta({ m, alCerrar, listo }: Hj & { m: Partial<Meta> }) {
  const [nombre, setNombre] = useState(m.nombre ?? "");
  const [objetivo, setObjetivo] = useState(m.objetivo ? montoATexto(m.objetivo) : "");
  const [fecha, setFecha] = useState(m.fecha_limite ?? "");
  return (
    <Hoja titulo={m.id ? "Editar meta" : "Nueva meta"} alCerrar={alCerrar}>
      <Formulario boton="Guardar meta" alGuardar={async () => {
        const fila = { nombre: nombre.trim(), objetivo: leerMonto(objetivo), fecha_limite: fecha || null };
        await pedir(m.id ? supabase.from("metas").update(fila).eq("id", m.id) : supabase.from("metas").insert(fila)); listo();
      }} pie={m.id && <Borrar alTocar={() => borrar("metas", m.id!, m.nombre!, listo)} />}>
        <Campo etiqueta="¿Para qué?"><input className="campo" required maxLength={60} value={nombre} onChange={(e) => setNombre(e.target.value)} /></Campo>
        <Campo etiqueta="¿Cuánto necesitan?"><Monto required valor={objetivo} alCambiar={setObjetivo} /></Campo>
        <Campo etiqueta="¿Para cuándo?" ayuda="Opcional"><input className="campo" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} /></Campo>
      </Formulario>
    </Hoja>
  );
}
function HojaDeuda({ d, alCerrar, listo }: Hj & { d: Partial<Deuda> }) {
  const [v, setV] = useState({ nombre: d.nombre ?? "", saldo: d.id ? montoATexto(d.saldo_real ?? d.monto_inicial!) : "", tasa: d.tasa_ea == null ? "" : String(d.tasa_ea).replace(".", ","), cuota: d.cuota ? montoATexto(d.cuota) : "", dia: d.dia_pago ? String(d.dia_pago) : "" });
  const pon = (k: keyof typeof v) => (x: string) => setV({ ...v, [k]: x });
  return (
    <Hoja titulo={d.id ? "Editar deuda" : "Nueva deuda"} alCerrar={alCerrar}>
      <Formulario boton="Guardar deuda" alGuardar={async () => {
        const saldo = leerMonto(v.saldo);
        if (saldo === null) throw new Error("Escribe el saldo actual.");
        const fila = { nombre: v.nombre.trim(), saldo_real: saldo, fecha_saldo: hoy(), tasa_ea: num(v.tasa), cuota: leerMonto(v.cuota) || null, dia_pago: num(v.dia) };
        await pedir(d.id ? supabase.from("deudas").update(fila).eq("id", d.id) : supabase.from("deudas").insert({ ...fila, monto_inicial: saldo })); listo();
      }} pie={d.id && <Borrar alTocar={() => borrar("deudas", d.id!, d.nombre!, listo)} />}>
        <Campo etiqueta="Nombre"><input className="campo" required maxLength={60} value={v.nombre} onChange={(e) => pon("nombre")(e.target.value)} /></Campo>
        <Campo etiqueta="Saldo actual" ayuda="El que sale en el extracto del banco."><Monto required valor={v.saldo} alCambiar={pon("saldo")} /></Campo>
        <div className="grid grid-cols-2 gap-3">
          <Campo etiqueta="Tasa anual (EA)"><input className="campo" inputMode="decimal" placeholder="%" pattern="[0-9]{1,3}([,.][0-9]{1,3})?" value={v.tasa} onChange={(e) => pon("tasa")(e.target.value)} /></Campo>
          <Campo etiqueta="Día de pago"><input className="campo" type="number" inputMode="numeric" min={1} max={31} value={v.dia} onChange={(e) => pon("dia")(e.target.value)} /></Campo>
        </div>
        <Campo etiqueta="Cuota"><Monto valor={v.cuota} alCambiar={pon("cuota")} /></Campo>
      </Formulario>
    </Hoja>
  );
}
