"use client";
import { useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, CircleAlert } from "lucide-react";
import { diasEntre, diasSinCorreos, fechaCorta, hoy, leerMonto, ritmo, sumarDias } from "@/lib/formato";
import { pedir, supabase } from "@/lib/supabase";
import type { Claras, FijoPeriodo, Hogar, Modo, Periodo, Presupuesto, Quien, Resumen } from "@/lib/tipos";
import { falta, Fijos } from "./Fijos";
import { Graficas } from "./Graficas";
import { Campo, Contador, Dinero, Formulario, Hoja, Monto, Segmento } from "./ui";
import { useDatos } from "./useDatos";

type Props = { hogar: Hogar; version: number; periodo: Periodo; fin: string | null; antes: boolean; quien: Quien; anterior?: () => void; siguiente?: () => void; recargar: () => void; irA: (m: Modo) => void; irAAjustes: () => void };

export function Inicio({ hogar, version, periodo, fin, antes, quien, anterior, siguiente, recargar, irA, irAAjustes }: Props) {
  const f = periodo.inicio;
  const dia = hoy();
  const { datos: avisos } = useDatos(String(version), async () => {
    const mios = () => supabase.from("movimientos").select("id,creado_en").eq("user_id", hogar.yo).limit(100);
    const [revisar, sinCategoria, ultimo, clave] = await Promise.all([
      pedir(mios().eq("revisado", false)), pedir(mios().eq("revisado", true).eq("tipo", "gasto").is("categoria_id", null)),
      pedir(mios().eq("fuente", "bbva").order("creado_en", { ascending: false })), pedir(supabase.rpc("correo_conectado")) as Promise<string | null>]);
    return { revisar: revisar.length, sinCategoria: sinCategoria.length, silencio: diasSinCorreos(clave, ultimo[0]?.creado_en, dia) };
  });
  const [sub, setSub] = useState<"resumen" | "mios" | "hogar">("resumen");
  const [quienAntes, setQuienAntes] = useState(quien);
  if (quienAntes !== quien) { setQuienAntes(quien); if (sub !== "resumen") setSub(quien === "hogar" ? "hogar" : "mios"); } // Al cambiar de vista, los fijos que se ven también cambian.
  const enFijos = sub !== "resumen";
  // Los fijos del primer periodo se preparan desde antes de que empiece.
  const previo = antes && !enFijos;
  const cierra = antes && enFijos ? hogar.periodos.at(-2)?.inicio ?? null : fin; // Los periodos vienen del más nuevo al más viejo.
  const { datos: fijos, error: fallo } = useDatos(`${version}|${f}`, () => pedir(supabase.rpc("fijos_del_periodo", { p_fecha: f })) as Promise<FijoPeriodo[]>);
  const propios = quien !== "hogar";
  const porPagar = falta((fijos ?? []).filter((x) => (x.dueno_id !== null) === propios));
  const faltan = diasEntre(dia, f);
  const graficas = <Graficas {...{ hogar, version, quien }} desde={antes ? null : f} hasta={antes ? f : fin} />;
  return (
    <div className="space-y-3">
      <div className="vidrio entra p-1.5">
        <Segmento etiqueta="Qué ver" className="bg-soft" opciones={propios ? [["resumen", "Resumen"], ["mios", "Mis fijos"], ["hogar", "Fijos hogar"]] : [["resumen", "Resumen"], ["hogar", "Fijos hogar"]]} valor={sub} alCambiar={setSub} />
      <nav aria-label="Periodo" className="flex items-center justify-between px-2 pt-2 pb-1">
        <button className="-ml-2 grid size-11 place-items-center rounded-full disabled:opacity-20" aria-label="Periodo anterior" disabled={!anterior || (antes && enFijos)} onClick={anterior}><ChevronLeft /></button>
        <p className="text-center text-sm text-muted">
          <span className="block font-semibold text-ink">{previo ? `Antes del ${fechaCorta(f)}` : `${fechaCorta(f)} a ${cierra ? fechaCorta(sumarDias(cierra, -1)) : "próximo pago"}`}</span>
          {previo ? "No entra en las cuentas del hogar" : faltan > 0 ? `Empieza en ${faltan} ${faltan === 1 ? "día" : "días"}` : !cierra ? `Día ${diasEntre(f, dia) + 1}` : "Periodo cerrado"}
        </p>
        <button className="-mr-2 grid size-11 place-items-center rounded-full disabled:opacity-20" aria-label="Periodo siguiente" disabled={!siguiente || (antes && enFijos && faltan > 0)} onClick={siguiente}><ChevronRight /></button>
      </nav>
      </div>
      {!enFijos && avisos?.silencio && (
        <button onClick={irAAjustes} className="flex min-h-14 w-full items-center gap-3 vidrio entra px-4 py-3 text-left">
          <CircleAlert className="shrink-0 text-warn" size={20} />
          <span className="flex-1"><span className="block font-semibold">Hace {avisos.silencio} días no llega nada de BBVA</span><span className="text-sm text-muted">Si usaste el banco en estos días, revisa la conexión.</span></span><ChevronRight size={20} />
        </button>
      )}
      {!enFijos && !!avisos && avisos.revisar === 0 && avisos.sinCategoria > 0 && (
        <button onClick={() => irA("clasificar")} className="flex min-h-14 w-full items-center gap-3 vidrio entra px-4 text-left">
          <CircleAlert className="shrink-0 text-home" size={20} />
          <span className="flex-1 font-semibold">{avisos.sinCategoria === 100 ? "100 o más" : avisos.sinCategoria} sin categoría</span><ChevronRight size={20} />
        </button>
      )}
      {!enFijos && !!avisos && avisos.revisar > 0 && (
        <button onClick={() => irA("revisar")} className="flex min-h-14 w-full items-center gap-3 vidrio entra px-4 text-left">
          <CircleAlert className="shrink-0 text-home" size={20} />
          <span className="flex-1 font-semibold">{avisos.revisar === 100 ? "100 o más" : avisos.revisar} por revisar</span><ChevronRight size={20} />
        </button>
      )}
      {!enFijos && porPagar > 0 && !fin && (
        <button onClick={() => { setSub(propios ? "mios" : "hogar"); scrollTo(0, 0); }} className="flex min-h-14 w-full items-center gap-3 vidrio entra px-4 text-left">
          <span className="flex-1">Faltan <Dinero v={porPagar} className="font-semibold" /> de gastos fijos</span><ChevronRight size={20} />
        </button>
      )}
      {enFijos ? (fijos ? <Fijos key={sub} {...{ hogar, version, periodo, recargar }} fin={cierra} propios={sub === "mios"} todos={fijos} /> : <p className="p-4 font-medium">{fallo ?? "Cargando…"}</p>)
        : quien === "hogar" && !antes ? <DelHogar {...{ hogar, version, periodo, fin, recargar }} pendiente={porPagar}>{graficas}</DelHogar> : graficas}
    </div>
  );
}

function DelHogar({ hogar, version, periodo, fin, recargar, pendiente, children }: Pick<Props, "hogar" | "version" | "periodo" | "fin" | "recargar"> & { pendiente: number; children: ReactNode }) {
  const [pagando, setPagando] = useState(false);
  const [saldando, setSaldando] = useState(false);
  const f = periodo.inicio;
  const { datos, error } = useDatos(`${version}|${f}`, async () => {
    const [resumen, presupuesto, claras, tarjeta] = await Promise.all([
      pedir(supabase.rpc("resumen_del_periodo", { p_fecha: f })) as Promise<Resumen[]>,
      pedir(supabase.rpc("presupuesto_del_periodo", { p_fecha: f })) as Promise<Presupuesto[]>,
      pedir(supabase.rpc("cuentas_claras", { p_fecha: f })) as Promise<Claras[]>,
      supabase.rpc("tarjeta_por_pagar").then((r) => { if (r.error) throw new Error(r.error.message); return Number(r.data); }),
    ]);
    return { r: resumen[0], presupuesto, claras, tarjeta };
  });
  if (error && !datos) return <p role="alert" className="p-6 text-over">{error}</p>;
  if (!datos?.r) return <p className="p-4 font-medium">Cargando…</p>;
  const { r, presupuesto, claras, tarjeta } = datos;
  const dia = hoy();
  const abierto = !fin;
  const futuro = f > dia;
  const pace = ritmo(f, fin, dia);
  const barras = presupuesto.filter((p) => p.tope !== null);
  const debe = claras.find((c) => c.diferencia < 0), recibe = claras.find((c) => c.diferencia > 0);
  const color = (id: string) => (hogar.miembros.findIndex((m) => m.user_id === id) === 0 ? "bg-p1" : "bg-p2");

  return (
    <div className="space-y-3">
      <section>
        <h2 className="text-muted">{abierto ? "Queda del hogar" : r.queda < 0 ? "Faltó" : "Sobró"}</h2>
        <Contador v={abierto ? r.queda : Math.abs(r.queda)} className={`block text-[2.75rem] font-semibold leading-tight ${r.queda < 0 ? "text-over" : ""}`} />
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
                    <div className="h-full overflow-hidden rounded-full bg-line"><div className={`crece-x h-full rounded-full ${estado[2]}`} style={{ width: `${Math.min(uso!, 100)}%` }} /></div>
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

      {pagando && <MePagaron queda={r.queda} inicio={f} alCerrar={() => setPagando(false)} alGuardar={() => { setPagando(false); recargar(); }} />}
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

function MePagaron({ queda, inicio, alCerrar, alGuardar }: { queda: number; inicio: string; alCerrar: () => void; alGuardar: () => void }) {
  const [monto, setMonto] = useState("");
  const [antes, setAntes] = useState("");
  const [fecha, setFecha] = useState(hoy());
  // En los primeros 20 días lo normal es que sea el sueldo del otro, no el que abre el periodo siguiente.
  const van = diasEntre(inicio, hoy());
  const [nuevo, setNuevo] = useState(van >= 20);
  return (
    <Hoja titulo="Me pagaron" alCerrar={alCerrar}>
      <Formulario boton={nuevo ? "Empezar periodo nuevo" : "Sumar a este periodo"} alGuardar={async () => {
        const n = leerMonto(monto);
        if (!n) throw new Error("Escribe cuánto te pagaron.");
        if (nuevo) await pedir(supabase.rpc("me_pagaron", { p_monto: n, p_fecha: fecha, p_saldo_anterior: leerMonto(antes) ?? 0 }));
        else await pedir(supabase.from("movimientos").insert({ descripcion: "Pago", monto: n, tipo: "ingreso", fecha, es_privado: false, revisado: true }));
        alGuardar();
      }}>
        <div role="radiogroup" aria-label="Qué hacer con este pago" className="space-y-2">
          {([[false, "Sumar a este periodo", "Es el sueldo del otro o un pago adicional. El periodo sigue igual."], [true, "Empezar periodo nuevo", "Cierra el actual y vuelve a contar los gastos desde este pago."]] as const).filter(([v]) => !v || van >= 1).map(([v, n, d]) => (
            <button key={n} type="button" role="radio" aria-checked={nuevo === v} onClick={() => setNuevo(v)} className={`block w-full rounded-xl border-2 p-3.5 text-left ${nuevo === v ? "border-home bg-soft" : "border-line bg-card"}`}><span className="block font-semibold">{n}</span><span className="text-sm text-muted">{d}</span></button>
          ))}
        </div>
        {nuevo && <p className="rounded-xl bg-soft p-3.5">El periodo cierra con <Dinero v={Math.abs(queda)} className="font-semibold" /> {queda < 0 ? "de faltante" : "de sobra"}, según lo registrado hasta hoy.</p>}
        <Campo etiqueta="¿Cuánto te pagaron?"><Monto grande required valor={monto} alCambiar={setMonto} /></Campo>
        <Campo etiqueta="¿Qué día?"><input className="campo" type="date" required min={nuevo ? sumarDias(inicio, 1) : inicio} max={hoy()} value={fecha} onChange={(e) => setFecha(e.target.value)} /></Campo>
        {nuevo && <Campo etiqueta="¿Cuánta plata arrastras de antes?" ayuda="Solo lo que tenías antes de este pago. Déjalo vacío si empiezas de cero."><Monto valor={antes} alCambiar={setAntes} /></Campo>}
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
