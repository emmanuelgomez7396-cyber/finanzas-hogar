"use client";
import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { celda, fechaCorta, hoy, leerMonto, montoATexto } from "@/lib/formato";
import { enlaceDeInvitacion } from "@/lib/invitacion";
import { cambiarClave, cerrarOtros, pedir, supabase, traducir, URL_INGESTA } from "@/lib/supabase";
import type { Alerta, Cuenta, Hogar, Movimiento, Periodo } from "@/lib/tipos";
import { Campo, Dinero, Formulario, Hoja, Monto } from "./ui";
import { useDatos } from "./useDatos";

const CLASES: Record<Cuenta["clase"], string> = { debito: "Débito", credito: "Tarjeta de crédito", efectivo: "Efectivo", ahorro: "Ahorro" };
const Fila = ({ titulo, detalle, alTocar }: { titulo: string; detalle?: React.ReactNode; alTocar: () => void }) => (
  <li><button onClick={alTocar} className="flex min-h-14 w-full items-center gap-3 py-2 text-left"><span className="flex-1"><span className="block font-medium">{titulo}</span>{detalle && <span className="text-sm text-muted">{detalle}</span>}</span><ChevronRight size={18} className="text-muted" /></button></li>
);

export function HogarTab({ hogar, version, recargar }: { hogar: Hogar; version: number; recargar: () => void }) {
  const [codigo, setCodigo] = useState("");
  const [cuenta, setCuenta] = useState<Partial<Cuenta>>();
  const [periodo, setPeriodo] = useState<Periodo>();
  const [hoja, setHoja] = useState<"correo" | "pasos" | "clave">();
  const [aviso, setAviso] = useState("");
  const [hecho, setHecho] = useState("");
  const confirmar = (t: string) => { setAviso(""); setHecho(t); scrollTo(0, 0); }; // El mensaje sale arriba.
  const { datos } = useDatos(String(version), async () => {
    const [c, a, m, u] = await Promise.all([supabase.rpc("correo_conectado"), supabase.from("ingesta_alertas").select("*").eq("resuelta", false).order("creado_en", { ascending: false }).limit(20), supabase.auth.mfa.listFactors(), supabase.from("movimientos").select("creado_en").eq("user_id", hogar.yo).eq("fuente", "bbva").order("creado_en", { ascending: false }).limit(1)]);
    return { correo: c.data as string | null, ultimo: u.data?.[0]?.creado_en as string | undefined, alertas: (a.data ?? []) as Alerta[], pasos: Boolean(m.data?.totp.length) };
  });
  const intentar = async (f: () => Promise<void>) => { setAviso(""); setHecho(""); try { await f(); } catch (e) { setAviso((e as Error).message); } };
  const listo = () => { setCuenta(undefined); setPeriodo(undefined); setHoja(undefined); recargar(); };

  async function exportar() {
    const filas: Movimiento[] = [];
    for (let i = 0; ; i += 1000) {
      const parte = await pedir(supabase.from("movimientos").select("*").order("fecha").order("id").range(i, i + 999)) as Movimiento[];
      filas.push(...parte);
      if (parte.length < 1000) break;
    }
    const de = (l: { id: string; nombre: string }[], id: string | null) => l.find((x) => x.id === id)?.nombre ?? "";
    const csv = [["Fecha", "Descripción", "Tipo", "Monto", "Categoría", "Cuenta", "Persona", "Visible para", "Reembolso", "Origen", "Notas"],
      ...filas.map((m) => [m.fecha, m.descripcion, m.tipo, String(m.monto).replace(".", ","), de(hogar.categorias, m.categoria_id), de(hogar.cuentas, m.cuenta_id), hogar.miembros.find((x) => x.user_id === m.user_id)?.nombre, m.es_privado ? "Solo mío" : "Del hogar", m.es_reembolso ? "Sí" : "No", m.fuente, m.notas])]
      .map((f) => f.map(celda).join(";")).join("\r\n");
    const archivo = new File(["\ufeff" + csv], `finanzas-${hoy()}.csv`, { type: "text/csv" });
    if (navigator.canShare?.({ files: [archivo] })) { try { await navigator.share({ files: [archivo] }); } catch (e) { if ((e as Error).name !== "AbortError") throw e; } return; }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(archivo); a.download = archivo.name; a.click(); URL.revokeObjectURL(a.href);
  }

  return (
    <div className="space-y-3">
      {hecho && <p role="status" className="vidrio p-4 font-medium">{hecho}</p>}
      {aviso && <p role="alert" className="text-over">{aviso}</p>}
      <section>
        <h2 className="text-lg font-semibold">Personas</h2>
        <ul className="divide-y divide-line">{hogar.miembros.map((m) => <li key={m.user_id} className="flex justify-between py-3"><span className="font-medium">{m.nombre}{m.user_id === hogar.yo && <span className="text-muted"> (tú)</span>}</span><span className="text-muted">{String(m.porcentaje).replace(".", ",")} % de los gastos</span></li>)}</ul>
        {hogar.miembros.length < 2 && !codigo && <button className="btn btn-1 mt-2" onClick={() => intentar(async () => setCodigo(await pedir(supabase.rpc("crear_invitacion")) as string))}>Invitar a mi pareja</button>}
        {codigo && <div className="panel mt-2 p-4">
          <p className="text-sm text-muted">Envía este enlace solo a tu pareja. Sirve una vez, durante 24 horas, y no se vuelve a mostrar.</p>
          <p className="my-3 select-all break-all font-medium">{enlaceDeInvitacion(codigo)}</p>
          <button className="btn btn-1" onClick={() => intentar(async () => {
            const url = enlaceDeInvitacion(codigo);
            if (navigator.share) { try { await navigator.share({ title: "Finanzas del hogar", url }); } catch (e) { if ((e as Error).name !== "AbortError") throw e; } return; }
            await navigator.clipboard.writeText(url).then(() => setAviso("Enlace copiado."), () => setAviso("No se pudo copiar. Mantén presionado el enlace."));
          })}>Enviar invitación</button>
        </div>}
      </section>
      <section>
        <h2 className="text-lg font-semibold">Mi configuración</h2>
        <ul className="divide-y divide-line">
          <Fila titulo="Correos de BBVA" detalle={datos?.correo ? datos.ultimo ? `Último movimiento recibido el ${fechaCorta(hoy(new Date(datos.ultimo)))}` : `Clave creada el ${fechaCorta(hoy(new Date(datos.correo)))}. Aún no llega ningún movimiento.` : "Sin conectar. Los cobros no entran solos."} alTocar={() => setHoja("correo")} />
          <Fila titulo="Verificación en dos pasos" detalle={datos?.pasos ? "Activa" : "Sin activar"} alTocar={() => (datos?.pasos ? setAviso("La verificación en dos pasos ya está activa.") : setHoja("pasos"))} />
          <Fila titulo="Contraseña" detalle="Cambiarla cierra tus otros dispositivos" alTocar={() => setHoja("clave")} />
          <Fila titulo="Cerrar sesión en otros dispositivos" detalle="Si perdiste un teléfono o dejaste la app abierta" alTocar={() => { if (confirm("¿Cerrar tu sesión en los demás dispositivos? En este sigues dentro.")) intentar(async () => { await cerrarOtros(); confirmar("Listo. Los otros dispositivos ya no pueden renovar tu sesión y normalmente salen en menos de una hora."); }); }} />
          <Fila titulo="Exportar mis datos" detalle="Archivo para Excel con lo que tú puedes ver" alTocar={() => intentar(exportar)} />
        </ul>
        {datos?.alertas.map((a) => <div key={a.id} className="mt-2 rounded-xl bg-soft p-3.5"><p className="font-medium">No se pudo leer un correo: {a.asunto_resumen}</p><p className="text-sm text-muted">Búscalo en Gmail con la etiqueta FinanzasRevisar y registra el movimiento a mano.</p><button className="mt-1 min-h-11 font-semibold text-home" onClick={() => intentar(async () => { await pedir(supabase.from("ingesta_alertas").update({ resuelta: true }).eq("id", a.id)); recargar(); })}>Ya lo registré</button></div>)}
      </section>
      <section>
        <h2 className="text-lg font-semibold">Cuentas y tarjetas</h2>
        <ul className="divide-y divide-line">{hogar.cuentas.map((c) => <Fila key={c.id} titulo={c.nombre} detalle={CLASES[c.clase]} alTocar={() => setCuenta(c)} />)}</ul>
        <button className="btn btn-2 mt-2" onClick={() => setCuenta({})}>Agregar cuenta</button>
      </section>
      <section>
        <h2 className="text-lg font-semibold">Periodos</h2>
        <ul className="divide-y divide-line">{hogar.periodos.map((p) => <Fila key={p.id} titulo={`Desde el ${fechaCorta(p.inicio)} de ${p.inicio.slice(0, 4)}`} detalle={<>Empezó con <Dinero v={p.saldo_inicial} /></>} alTocar={() => setPeriodo(p)} />)}</ul>
      </section>
      <button className="btn vidrio" onClick={() => supabase.auth.signOut({ scope: "local" })}>Salir</button>

      {hoja === "correo" && <Correo conectado={Boolean(datos?.correo)} alCerrar={listo} />}
      {hoja === "clave" && <Clave alCerrar={() => setHoja(undefined)} listo={() => { listo(); confirmar("Contraseña cambiada. Tus otros dispositivos tendrán que entrar de nuevo."); }} />}
      {hoja === "pasos" && <DosPasos alCerrar={() => setHoja(undefined)} listo={listo} />}
      {cuenta && <HojaCuenta c={cuenta} alCerrar={() => setCuenta(undefined)} listo={listo} />}
      {periodo && <HojaPeriodo p={periodo} alCerrar={() => setPeriodo(undefined)} listo={listo} />}
    </div>
  );
}

type Hj = { alCerrar: () => void; listo: () => void };
function HojaCuenta({ c, alCerrar, listo }: Hj & { c: Partial<Cuenta> }) {
  const [nombre, setNombre] = useState(c.nombre ?? "");
  const [clase, setClase] = useState(c.clase ?? "debito");
  return (
    <Hoja titulo={c.id ? "Editar cuenta" : "Agregar cuenta"} alCerrar={alCerrar}>
      <Formulario boton="Guardar cuenta" alGuardar={async () => { const f = { nombre: nombre.trim(), clase }; await pedir(c.id ? supabase.from("cuentas").update(f).eq("id", c.id) : supabase.from("cuentas").insert(f)); listo(); }}
        pie={c.id && <button type="button" className="min-h-11 w-full font-medium text-over" onClick={async () => { if (!confirm(`¿Borrar "${c.nombre}"? Los movimientos no se borran.`)) return; try { await pedir(supabase.from("cuentas").delete().eq("id", c.id!)); listo(); } catch (e) { alert((e as Error).message); } }}>Borrar cuenta</button>}>
        <Campo etiqueta="Nombre" ayuda="No escribas el número de la cuenta."><input className="campo" required maxLength={40} value={nombre} onChange={(e) => setNombre(e.target.value)} /></Campo>
        <Campo etiqueta="Clase"><select className="campo" value={clase} onChange={(e) => setClase(e.target.value as Cuenta["clase"])}>{Object.entries(CLASES).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Campo>
      </Formulario>
    </Hoja>
  );
}
function HojaPeriodo({ p, alCerrar, listo }: Hj & { p: Periodo }) {
  const [inicio, setInicio] = useState(p.inicio);
  const [saldo, setSaldo] = useState(montoATexto(Math.abs(p.saldo_inicial)));
  return (
    <Hoja titulo="Corregir periodo" alCerrar={alCerrar}>
      <Formulario boton="Guardar" alGuardar={async () => { await pedir(supabase.from("periodos").update({ inicio, saldo_inicial: leerMonto(saldo) ?? 0 }).eq("id", p.id)); listo(); }}
        pie={<button type="button" className="min-h-11 w-full font-medium text-over" onClick={async () => { if (!confirm("¿Borrar este periodo? Sus movimientos pasan al periodo anterior.")) return; try { await pedir(supabase.from("periodos").delete().eq("id", p.id)); listo(); } catch (e) { alert((e as Error).message); } }}>Borrar periodo</button>}>
        <Campo etiqueta="Empieza el"><input className="campo" type="date" required value={inicio} onChange={(e) => setInicio(e.target.value)} /></Campo>
        <Campo etiqueta="Plata disponible al empezar"><Monto valor={saldo} alCambiar={setSaldo} /></Campo>
      </Formulario>
    </Hoja>
  );
}
function Clave({ alCerrar, listo }: Hj) {
  const [actual, setActual] = useState("");
  const [nueva, setNueva] = useState("");
  const [otra, setOtra] = useState("");
  return (
    <Hoja titulo="Cambiar contraseña" alCerrar={alCerrar}>
      <Formulario boton="Cambiar contraseña" alGuardar={async () => {
        if (nueva !== otra) throw new Error("Las dos contraseñas nuevas no coinciden.");
        await cambiarClave(actual, nueva);
        listo();
      }}>
        <Campo etiqueta="Contraseña actual"><input className="campo" type="password" autoComplete="current-password" required maxLength={72} value={actual} onChange={(e) => setActual(e.target.value)} /></Campo>
        <Campo etiqueta="Contraseña nueva" ayuda="Mínimo 12 caracteres. Guárdala en tu iPhone: la app no tiene cómo recuperarla."><input className="campo" type="password" autoComplete="new-password" required minLength={12} maxLength={72} value={nueva} onChange={(e) => setNueva(e.target.value)} /></Campo>
        <Campo etiqueta="Repite la contraseña nueva"><input className="campo" type="password" autoComplete="new-password" required minLength={12} maxLength={72} value={otra} onChange={(e) => setOtra(e.target.value)} /></Campo>
      </Formulario>
    </Hoja>
  );
}
function Correo({ conectado, alCerrar }: { conectado: boolean; alCerrar: () => void }) {
  const [nombres, setNombres] = useState("");
  const [guion, setGuion] = useState("");
  const [aviso, setAviso] = useState("");
  if (guion) return (
    <Hoja titulo="Conecta tu Gmail" alCerrar={alCerrar}>
      <ol className="list-decimal space-y-3 pl-5">
        <li>Copia el código. Lleva tu clave, así que no lo compartas.<button className="btn btn-1 mt-2" onClick={() => navigator.clipboard.writeText(guion).then(() => setAviso("Código copiado."), () => setAviso("No se pudo copiar. Intenta de nuevo."))}>Copiar código</button>{aviso && <span role="status" className="mt-1 block text-sm">{aviso}</span>}</li>
        <li>Abre script.google.com con el Gmail donde te escribe BBVA. Es más cómodo desde un computador.</li>
        <li>Crea un proyecto nuevo, borra lo que trae, pega el código y guarda.</li>
        <li>Elige la función <strong>configurar</strong>, toca Ejecutar y acepta los permisos de tu cuenta.</li>
      </ol>
      <p className="mt-4 text-sm text-muted">Desde ahí revisa cada 5 minutos. Si creas otra clave, este código deja de servir.</p>
    </Hoja>
  );
  return (
    <Hoja titulo="Correos de BBVA" alCerrar={alCerrar}>
      <Formulario boton={conectado ? "Crear otra clave" : "Crear mi clave"}
        pie={conectado && <button type="button" className="min-h-11 w-full font-medium text-over" onClick={async () => {
          if (!confirm("¿Desconectar los correos de BBVA? Los cobros dejan de entrar solos. Tus movimientos no se borran.")) return;
          try { await pedir(supabase.rpc("desconectar_correo")); alert("Desconectado. Borra también el proyecto en script.google.com para que no siga intentando."); alCerrar(); } catch (e) { alert((e as Error).message); }
        }}>Desconectar correos</button>}
        alGuardar={async () => {
        const lista = nombres.split("\n").map((n) => n.trim()).filter(Boolean);
        const r = await fetch("/gmail-script.txt");
        if (!r.ok) throw new Error("No se pudo cargar el código. Intenta de nuevo.");
        const codigo = await r.text();
        const clave = await pedir(supabase.rpc("crear_clave_ingesta", { p_nombres: lista })) as string;
        setGuion(`// Ejecuta esta función una sola vez.\nfunction configurar() {\n  PropertiesService.getScriptProperties().setProperties({\n    URL_INGESTA: ${JSON.stringify(URL_INGESTA)},\n    INGESTA_TOKEN: ${JSON.stringify(clave)},\n  });\n  enviarMovimientos();\n  instalarActivador();\n}\n\n${codigo}`);
      }}>
        <p>Las compras, facturas y envíos Bre-B entran solos como &ldquo;Solo mío&rdquo; hasta que los revises.</p>
        <Campo etiqueta="Tu nombre como sale en los correos de Bre-B" ayuda="Uno por línea si aparece de varias formas. Así los envíos entre ustedes no cuentan como gasto."><textarea className="campo" rows={3} required value={nombres} onChange={(e) => setNombres(e.target.value)} /></Campo>
      </Formulario>
    </Hoja>
  );
}
function DosPasos({ alCerrar, listo }: Hj) {
  const [f, setF] = useState<{ id: string; qr: string; clave: string }>();
  const [codigo, setCodigo] = useState("");
  if (!f) return (
    <Hoja titulo="Verificación en dos pasos" alCerrar={alCerrar}>
      <Formulario boton="Empezar" alGuardar={async () => {
        const previos = await supabase.auth.mfa.listFactors();
        for (const x of previos.data?.all.filter((y) => y.status === "unverified") ?? []) await supabase.auth.mfa.unenroll({ factorId: x.id });
        const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: "Finanzas del hogar" });
        if (error) throw new Error(traducir(error.message));
        setF({ id: data.id, qr: data.totp.qr_code, clave: data.totp.secret });
      }}><p>Además de tu contraseña, te pedirá un código que cambia cada 30 segundos. Puedes guardarlo en Contraseñas del iPhone.</p></Formulario>
    </Hoja>
  );
  return (
    <Hoja titulo="Agrega el código" alCerrar={alCerrar}>
      <Formulario boton="Activar" alGuardar={async () => {
        const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: f.id, code: codigo.trim() });
        if (error) throw new Error(traducir(error.message));
        listo();
      }}>
        <p>Escanea la imagen con tu app de códigos o pega esta clave en ella:</p>
        {/* eslint-disable-next-line @next/next/no-img-element -- es una imagen incrustada que entrega Supabase */}
        <img src={f.qr} alt="Código QR para tu app de códigos" className="mx-auto size-48 rounded-xl bg-white p-2" />
        <p className="select-all break-all text-center font-semibold">{f.clave}</p>
        <Campo etiqueta="Código de 6 números"><input className="campo money text-center !text-2xl" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={codigo} onChange={(e) => setCodigo(e.target.value)} /></Campo>
      </Formulario>
    </Hoja>
  );
}
