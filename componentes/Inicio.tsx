"use client";
import { useState, type ReactNode } from "react";
import { Check, ChevronLeft, ChevronRight, CircleAlert } from "lucide-react";
import { diasEntre, fechaCorta, hoy, leerMonto, ritmo, sumarDias } from "@/lib/formato";
import { pedir, supabase } from "@/lib/supabase";
import type { Claras, FijoPeriodo, Hogar, Movimiento, Periodo, Presupuesto, Quien, Resumen } from "@/lib/tipos";
import { FormMovimiento } from "./FormMovimiento";
import { Graficas } from "./Graficas";
import { Campo, Dinero, Formulario, Hoja, Monto } from "./ui";
import { useDatos } from "./useDatos";

type Props = { hogar: Hogar; version: number; periodo: Periodo; fin: string | null; antes: boolean; quien: Quien; irAPlan: () => void; anterior?: () => void; siguiente?: () => void; recargar: () => void; irARevisar: () => void };

export function Inicio({ hogar, version, periodo, fin, antes, quien, anterior, siguiente, recargar, irARevisar, irAPlan }: Props) {
  const f = periodo.inicio;
  const dia = hoy();
  const { datos: porRevisar = 0 } = useDatos(String(version), async () => (await pedir(supabase.from("movimientos").select("id").eq("user_id", hogar.yo).eq("revisado", false).limit(100)) as Pick<Movimiento, "id">[]).length);
  const faltan = diasEntre(dia, f);
  const graficas = <Graficas {...{ hogar, version, quien }} desde={antes ? null : f} hasta={antes ? f : fin} />;
  return (
    <div className="space-y-7">
      <nav aria-label="Periodo" className="flex items-center justify-between">
        <button className="-ml-2 grid size-11 place-items-center rounded-full disabled:opacity-20" aria-label="Periodo anterior" disabled={!anterior} onClick={anterior}><ChevronLeft /></button>
        <p className="text-center text-sm text-muted">
          <span className="block font-semibold text-ink">{antes ? `Antes del ${fechaCorta(f)}` : `${fechaCorta(f)} a ${fin ? fechaCorta(sumarDias(fin, -1)) : "próximo pago"}`}</span>
          {antes ? "No entra en las cuentas del hogar" : faltan > 0 ? `Empieza en ${faltan} ${faltan === 1 ? "día" : "días"}` : !fin ? `Día ${diasEntre(f, dia) + 1}` : "Periodo cerrado"}
        </p>
        <button className="-mr-2 grid size-11 place-items-center rounded-full disabled:opacity-20" aria-label="Periodo siguiente" disabled={!siguiente} onClick={siguiente}><ChevronRight /></button>
      </nav>
      {porRevisar > 0 && (quien === "hogar" || quien === hogar.yo) && (
        <button onClick={irARevisar} className="flex min-h-14 w-full items-center gap-3 rounded-2xl bg-soft px-4 text-left">
          <CircleAlert className="shrink-0 text-home" size={20} />
          <span className="flex-1 font-semibold">{porRevisar === 100 ? "100 o más" : porRevisar} por revisar</span><ChevronRight size={20} />
        </button>
      )}
      {quien === "hogar" && !antes ? <DelHogar {...{ hogar, version, periodo, fin, recargar, irAPlan }}>{graficas}</DelHogar> : graficas}
    </div>
  );
}

function DelHogar({ hogar, version, periodo, fin, recargar, irAPlan, children }: Pick<Props, "hogar" | "version" | "periodo" | "fin" | "recargar" | "irAPlan"> & { children: ReactNode }) {
  const [pagarFijo, setPagarFijo] = useState<FijoPeriodo>();
  const [pagando, setPagando] = useState(false);
  const [saldando, setSaldando] = useState(false);
  const f = periodo.inicio;
  const { datos, error } = useDatos(`${version}|${f}`, async () => {
    const [resumen, presupuesto, claras, tarjeta, fijos] = await Promise.all([
      pedir(supabase.rpc("resumen_del_periodo", { p_fecha: f })) as Promise<Resumen[]>,
      pedir(supabase.rpc("presupuesto_del_periodo", { p_fecha: f })) as Promise<Presupuesto[]>,
      pedir(supabase.rpc("cuentas_claras", { p_fecha: f })) as Promise<Claras[]>,
      supabase.rpc("tarjeta_por_pagar").then((r) => { if (r.error) throw new Error(r.error.message); return Number(r.data); }),
      pedir(supabase.rpc("fijos_del_periodo", { p_fecha: f })) as Promise<FijoPeriodo[]>,
    ]);
    return { r: resumen[0], presupuesto, claras, tarjeta, fijos };
  });
  if (error && !datos) return <p role="alert" className="p-6 text-over">{error}</p>;
  if (!datos?.r) return <p className="p-6 text-muted">Cargando…</p>;
  const { r, presupuesto, claras, tarjeta, fijos } = datos;
  const dia = hoy();
  const abierto = !fin;
  const futuro = f > dia;
  const pace = ritmo(f, fin, dia);
  const barras = presupuesto.filter((p) => p.tope !== null);
  const pendiente = fijos.reduce((t, x) => t + (x.pagado > 0 ? 0 : x.monto), 0);
  const nombre = (id: string | null) => hogar.miembros.find((m) => m.user_id === id)?.nombre;
  const debe = claras.find((c) => c.diferencia < 0), recibe = claras.find((c) => c.diferencia > 0);
  const color = (id: string) => (hogar.miembros.findIndex((m) => m.user_id === id) === 0 ? "bg-p1" : "bg-p2");

  return (
    <div className="space-y-7">
      <section>
        <h2 className="text-muted">{abierto ? "Queda del hogar" : r.queda < 0 ? "Faltó" : "Sobró"}</h2>
        <Dinero v={abierto ? r.queda : Math.abs(r.queda)} className={`block text-[2.75rem] font-semibold leading-tight ${r.queda < 0 ? "text-over" : ""}`} />
        <dl className="mt-3 divide-y divide-line border-y border-line">
          {([["Tenían al empezar", r.saldo_inicial], ["Entró", r.entro], ["Salió", -r.salio], ["Ahorro", -r.ahorrado]] as const).map(([n, v]) => (
            <div key={n} className="flex justify-between py-2"><dt className="text-muted">{n}</dt><dd className="font-medium"><Dinero v={v || 0} /></dd></div>
          ))}
        </dl>
        {tarjeta > 0 && <p className="mt-3 text-sm text-muted">Tarjeta por pagar: <Dinero v={tarjeta} className="font-semibold text-ink" />. Ya está contada en lo que salió.</p>}
        {abierto && pendiente > 0 && <p className="mt-3 text-sm text-muted">Después de pagar los fijos que faltan {r.queda < pendiente ? "faltarían" : "quedarían"} <Dinero v={Math.abs(r.queda - pendiente)} className="font-semibold text-ink" />.</p>}
      </section>

      {abierto && !futuro && <button className="btn btn-1" onClick={() => setPagando(true)}>Me pagaron</button>}

      {children}

      <section>
        <h2 className="mb-1 text-lg font-semibold">Gastos fijos</h2>
        {fijos.length === 0 ? <><p className="mb-3 text-muted">Agrega lo que pagan entre los dos cada periodo y aquí ven qué falta.</p><button className="btn btn-2" onClick={irAPlan}>Agregar gastos fijos</button></>
          : <p className="text-sm text-muted">{pendiente > 0 ? <>Faltan por pagar <Dinero v={pendiente} className="font-semibold text-ink" /></> : "Todos están pagados."}</p>}
        <ul className="divide-y divide-line">
          {fijos.map((x) => (
            <li key={x.id} className="flex items-center gap-3 py-3">
              <span className="min-w-0 flex-1"><span className="block font-medium">{x.nombre}</span><span className="text-sm text-muted">{x.pagado > 0 ? `Pagado por ${nombre(x.pagado_por) ?? "el hogar"}` : x.dia_pago ? `Se paga el ${x.dia_pago}` : "Sin día fijo"}</span></span>
              <Dinero v={x.pagado > 0 ? x.pagado : x.monto} className="font-semibold" />
              {x.pagado > 0 ? <span className="grid size-11 place-items-center text-ok"><Check size={20} aria-label="Pagado" /></span>
                : !futuro && abierto && <button className="min-h-11 rounded-xl bg-soft px-3.5 text-sm font-semibold text-home" aria-label={`Pagar ${x.nombre}`} onClick={() => setPagarFijo(x)}>Pagar</button>}
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 className="mb-3 text-lg font-semibold">Presupuesto</h2>
        {barras.length === 0 && <p className="text-muted">Pon en Plan cuánto quieren gastar por categoría y aquí ven cómo van.</p>}
        <ul className="space-y-4">
          {barras.map((p) => {
            const uso = p.porcentaje_uso;
            const estado = uso === null ? null : uso >= 100 ? ["Pasado", "text-over", "bg-over"] : uso >= 80 ? ["Cerca del tope", "text-warn", "bg-warnfill"] : ["", "", "bg-home"];
            return (
              <li key={p.categoria_id}>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-medium">{p.nombre}{estado?.[0] && <span className={`ml-2 text-sm ${estado[1]}`}>{estado[0]}</span>}</span>
                  <span className="shrink-0 text-sm text-muted"><Dinero v={p.gastado} className="font-semibold text-ink" />{p.tope !== null && <> de <Dinero v={p.tope} /></>}</span>
                </div>
                {estado ? (
                  <div className="relative mt-2 h-2.5" role="img" aria-label={`${uso} % usado`}>
                    <div className="h-full overflow-hidden rounded-full bg-line"><div className={`h-full rounded-full ${estado[2]}`} style={{ width: `${Math.min(uso!, 100)}%` }} /></div>
                    {abierto && !futuro && <span className="absolute -inset-y-1 w-0.5 bg-ink" style={{ left: `${pace.parte * 100}%` }} />}
                  </div>
                ) : <p className="text-sm text-muted">Sin tope</p>}
              </li>
            );
          })}
        </ul>
        {abierto && !futuro && barras.some((p) => p.porcentaje_uso !== null) && <p className="mt-3 text-sm text-muted">La línea marca el día {pace.van} de {pace.total}{fin ? "" : " (estimado)"}: a su izquierda van con calma.</p>}
      </section>

      <section>
        <h2 className="mb-1 text-lg font-semibold">Cuentas claras</h2>
        <ul className="divide-y divide-line">
          {claras.map((c) => (
            <li key={c.user_id} className="flex items-center gap-3 py-3">
              <span className={`size-3 shrink-0 rounded-full ${color(c.user_id)}`} />
              <span className="min-w-0 flex-1"><span className="block font-medium">{c.nombre}</span><span className="text-sm text-muted">Pagó <Dinero v={c.pago} />, le toca <Dinero v={c.le_toca} /></span></span>
              <span className="text-right text-sm font-medium">{c.diferencia === 0 ? "A mano" : <>{c.diferencia > 0 ? "Le deben" : "Debe"}<Dinero v={Math.abs(c.diferencia)} className="block text-base font-semibold" /></>}</span>
            </li>
          ))}
        </ul>
        {claras.length < 2 && <p className="text-sm text-muted">Invita a tu pareja desde Ajustes para repartir los gastos.</p>}
        {debe && recibe && (debe.user_id === hogar.yo
          ? <button className="btn btn-2 mt-2" onClick={() => setSaldando(true)}>Ya le pagué a {recibe.nombre}</button>
          : <p className="mt-1 text-sm text-muted">Cuando {debe.nombre} te pague, lo registra desde su teléfono.</p>)}
      </section>

      {pagarFijo && <FormMovimiento hogar={hogar} pagar={pagarFijo} alCerrar={() => setPagarFijo(undefined)} alGuardar={() => { setPagarFijo(undefined); recargar(); }} />}
      {pagando && <MePagaron queda={r.queda} minima={sumarDias(f, 1)} alCerrar={() => setPagando(false)} alGuardar={() => { setPagando(false); recargar(); }} />}
      {saldando && debe && recibe && (
        <Hoja titulo={`Pagarle a ${recibe.nombre}`} alCerrar={() => setSaldando(false)}>
          <Formulario boton="Registrar pago" alGuardar={async () => {
            await pedir(supabase.from("movimientos").insert({ descripcion: `Cuentas claras con ${recibe.nombre}`, monto: Math.abs(debe.diferencia), tipo: "transferencia", fecha: hoy(), es_privado: false, revisado: true, es_liquidacion: true, contraparte_id: recibe.user_id, liquida_fecha: f }));
            setSaldando(false); recargar();
          }}>
            <p>Registra que ya le enviaste <Dinero v={Math.abs(debe.diferencia)} className="font-semibold" />. La app no mueve plata: el envío lo haces en tu banco.</p>
          </Formulario>
        </Hoja>
      )}
    </div>
  );
}

function MePagaron({ queda, minima, alCerrar, alGuardar }: { queda: number; minima: string; alCerrar: () => void; alGuardar: () => void }) {
  const [monto, setMonto] = useState("");
  const [antes, setAntes] = useState("");
  const [fecha, setFecha] = useState(hoy());
  return (
    <Hoja titulo="Me pagaron" alCerrar={alCerrar}>
      <Formulario boton="Empezar periodo nuevo" alGuardar={async () => {
        const n = leerMonto(monto);
        if (!n) throw new Error("Escribe cuánto te pagaron.");
        await pedir(supabase.rpc("me_pagaron", { p_monto: n, p_fecha: fecha, p_saldo_anterior: leerMonto(antes) ?? 0 }));
        alGuardar();
      }}>
        <p className="rounded-xl bg-soft p-3.5">El periodo cierra con <Dinero v={Math.abs(queda)} className="font-semibold" /> {queda < 0 ? "de faltante" : "de sobra"}, según lo registrado hasta hoy.</p>
        <Campo etiqueta="¿Cuánto te pagaron?"><Monto grande required valor={monto} alCambiar={setMonto} /></Campo>
        <Campo etiqueta="¿Qué día?"><input className="campo" type="date" required min={minima} max={hoy()} value={fecha} onChange={(e) => setFecha(e.target.value)} /></Campo>
        <Campo etiqueta="¿Cuánta plata arrastras de antes?" ayuda="Solo lo que tenías antes de este pago. Déjalo vacío si empiezas de cero."><Monto valor={antes} alCambiar={setAntes} /></Campo>
      </Formulario>
    </Hoja>
  );
}

export function PrimerPeriodo({ alGuardar }: { alGuardar: () => void }) {
  const dia = hoy();
  const [fecha, setFecha] = useState(dia < "2027-01-01" ? "2027-01-01" : dia);
  const [saldo, setSaldo] = useState("");
  return (
    <section>
      <h2 className="text-2xl font-semibold tracking-tight">Crea tu primer periodo</h2>
      <p className="mb-6 mt-2 text-muted">Desde ese día la app cuenta lo que entra, lo que sale y lo que queda. Cuando te paguen, empiezas uno nuevo.</p>
      <Formulario boton="Crear periodo" alGuardar={async () => { await pedir(supabase.from("periodos").insert({ inicio: fecha, saldo_inicial: leerMonto(saldo) ?? 0 })); alGuardar(); }}>
        <Campo etiqueta="Empieza el"><input className="campo" type="date" required value={fecha} onChange={(e) => setFecha(e.target.value)} /></Campo>
        <Campo etiqueta="Plata disponible ese día" ayuda="Si aún no lo sabes, déjalo vacío. Se puede corregir en Ajustes."><Monto valor={saldo} alCambiar={setSaldo} /></Campo>
      </Formulario>
    </section>
  );
}
