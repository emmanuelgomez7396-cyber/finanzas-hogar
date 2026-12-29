"use client";
import { useCallback, useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { CalendarDays, ChartNoAxesColumn, Eye, EyeOff, House, List, Moon, Plus, Settings, Sun } from "lucide-react";
import { fechaLarga, hoy, saludo } from "@/lib/formato";
import { limpiarEnlaceVencido, recuperando, terminarRecuperacion } from "@/lib/recuperacion";
import { configurado, pedir, supabase } from "@/lib/supabase";
import { sesionVencida } from "@/lib/sesion";
import { actualizar } from "@/lib/version";
import type { Hogar, Modo, Quien } from "@/lib/tipos";
import { Bienvenida, Entrar, NuevaClave, SegundoPaso } from "./Acceso";
import { FormMovimiento } from "./FormMovimiento";
import { Historico } from "./Historico";
import { HogarTab } from "./HogarTab";
import { Inicio, PrimerPeriodo } from "./Inicio";
import { Movimientos } from "./Movimientos";
import { Plan } from "./Plan";
import { Oculto, Segmento } from "./ui";
import { useDatos } from "./useDatos";

const Centro = ({ children }: { children: React.ReactNode }) => <main className="mx-auto grid min-h-dvh max-w-md place-content-center px-6 text-center font-medium">{children}</main>;

export function App() {
  const [sesion, setSesion] = useState<Session | null>();
  const [segundo, setSegundo] = useState<boolean>();
  const [claveNueva, setClaveNueva] = useState(recuperando);
  const [desdeEntrada, setDesdeEntrada] = useState(false); // Acaba de escribir su contraseña.
  const [verificando, setVerificando] = useState(false);
  const usuario = sesion?.user.id;
  const token = sesion?.access_token;
  useEffect(() => {
    limpiarEnlaceVencido();
    const { data } = supabase.auth.onAuthStateChange((evento, actual) => {
      const vencida = actual !== null && sesionVencida(actual.access_token);
      if (vencida) setTimeout(() => supabase.auth.signOut({ scope: "local" })); // También la cierra en Supabase.
      const s = vencida ? null : actual;
      setSesion(s); if (!s) { setDesdeEntrada(true); setVerificando(false); setSegundo(undefined); setClaveNueva(false); terminarRecuperacion(); } if (evento === "SIGNED_OUT") setTimeout(actualizar); });
    // Al volver a la app o al salir de la sesión se busca una versión nueva.
    const alVolver = () => { if (document.visibilityState === "visible") actualizar(); };
    document.addEventListener("visibilitychange", alVolver);
    return () => { data.subscription.unsubscribe(); document.removeEventListener("visibilitychange", alVolver); };
  }, []);
  useEffect(() => {
    if (!token) return;
    let vigente = true;
    supabase.auth.mfa.getAuthenticatorAssuranceLevel().then(({ data }) => { if (vigente) setSegundo(data?.nextLevel === "aal2" && data.currentLevel !== "aal2"); },
      () => { if (vigente) setSegundo(false); }); // Si falla, la base de datos igual exige el segundo paso.
    return () => { vigente = false; };
  }, [token]);

  if (!configurado) return <Centro>La app está publicada. Falta conectar la base de datos.</Centro>;
  if (sesion === undefined) return <Centro>Cargando…</Centro>;
  // La entrada se queda a la vista mientras se sabe si falta el segundo paso.
  if (!usuario || (segundo === undefined && desdeEntrada)) return <Entrar />;
  if (segundo === undefined) return <Centro>Cargando…</Centro>;
  return (
    <>
      {!segundo && <div inert={verificando}>{claveNueva ? <NuevaClave correo={sesion?.user.email ?? ""} alCambiar={() => setClaveNueva(false)} /> : <Casa key={usuario} yo={usuario} />}</div>}
      {(segundo || verificando) && <SegundoPaso correo={sesion?.user.email ?? ""} sigue={desdeEntrada} alVerificar={setVerificando} alPasar={() => { setSegundo(false); setVerificando(false); }} />}
    </>
  );
}

async function cargarHogar(yo: string): Promise<Hogar | null> {
  const [h] = await pedir(supabase.from("hogares").select("id,nombre"));
  if (!h) return null;
  const t = (tabla: string, orden: string, asc = true) => pedir(supabase.from(tabla).select("*").order(orden, { ascending: asc }));
  const [miembros, categorias, cuentas, periodos, metas, deudas, fijos] = await Promise.all([t("miembros", "nombre"), t("categorias", "nombre"), t("cuentas", "nombre"), t("periodos", "inicio", false), t("metas", "nombre"), t("deudas", "nombre"), t("gastos_fijos", "nombre")]);
  return { id: h.id, nombre: h.nombre, yo, miembros, categorias, cuentas, periodos, metas, deudas, fijos } as Hogar;
}

type Vista = "inicio" | "movimientos" | "plan" | "historico" | "ajustes";
const NAV: [Vista, string, typeof House][] = [["inicio", "Inicio", House], ["movimientos", "Movimientos", List], ["plan", "Plan", ChartNoAxesColumn], ["historico", "Histórico", CalendarDays]];
const ANTES = "antes";
const recordar = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch {} };

function Casa({ yo }: { yo: string }) {
  const [version, setVersion] = useState(0);
  const recargar = useCallback(() => setVersion((v) => v + 1), []);
  const { datos: hogar, error } = useDatos(String(version), () => cargarHogar(yo));
  const [vista, setVista] = useState<Vista>("inicio");
  const [modo, setModo] = useState<Modo>("todos");
  const [nuevo, setNuevo] = useState(false);
  const [visto, setVisto] = useState<string>();
  const [quien, setQuien] = useState<Quien>(() => { try { return localStorage.getItem("quien") ?? "hogar"; } catch { return "hogar"; } });
  const [oculto, setOculto] = useState(() => { try { return localStorage.getItem("oculto") === "1"; } catch { return false; } });
  const [oscuro, setOscuro] = useState(() => document.documentElement.dataset.theme === "dark");
  useEffect(() => {
    // Al volver a la app se traen los movimientos nuevos.
    const alVolver = () => { if (document.visibilityState === "visible") recargar(); };
    document.addEventListener("visibilitychange", alVolver);
    return () => document.removeEventListener("visibilitychange", alVolver);
  }, [recargar]);

  if (error && !hogar) return <Centro><p role="alert">{error}</p><button className="btn btn-2 mt-4" onClick={recargar}>Intentar de nuevo</button></Centro>;
  if (hogar === undefined) return <Centro>Cargando…</Centro>;
  if (hogar === null) return <Bienvenida alEntrar={recargar} />;

  // Del más nuevo al más viejo. Por defecto, el que contiene hoy; si no ha empezado ninguno, lo de antes de empezar.
  const ps = hogar.periodos;
  const actual = ps.findIndex((p) => p.inicio <= hoy());
  const elegido = ps.findIndex((p) => p.inicio === visto);
  const i = visto === ANTES ? ps.length : elegido >= 0 ? elegido : actual >= 0 ? actual : ps.length;
  const antes = ps.length > 0 && i === ps.length; // Movimientos anteriores al primer periodo.
  const periodo = ps[i] ?? ps.at(-1);
  const de = quien === yo ? yo : "hogar"; // Cada quien ve lo suyo y lo del hogar.
  const fin = i > 0 ? ps[i - 1].inicio : null;
  const lugar = NAV.findIndex(([v]) => v === vista); // Ajustes no está en la barra: se abre con el botón de arriba.
  const ir = (v: Vista) => { setVista(v); if (v === "movimientos") setModo("todos"); scrollTo(0, 0); };
  const mover = (d: number) => (i + d >= 0 && i + d <= ps.length ? () => setVisto(ps[i + d]?.inicio ?? ANTES) : undefined);

  return (
    <Oculto value={oculto}>
      <div className="mx-auto min-h-dvh max-w-lg px-4 pb-[calc(7.5rem+env(safe-area-inset-bottom))] pt-[env(safe-area-inset-top)]">
        <header className="flex min-h-18 items-center justify-between gap-3 py-3">
          <div className="min-w-0">
            <h1 className="line-clamp-2 text-2xl font-semibold leading-tight tracking-tight">{vista === "inicio" ? `${saludo()}, ${hogar.miembros.find((m) => m.user_id === yo)?.nombre ?? ""}` : NAV[lugar]?.[1] ?? "Ajustes"}</h1>
            {vista === "inicio" && <p className="text-sm">{fechaLarga(hoy())}</p>}
          </div>
          <div className="vidrio flex shrink-0 !rounded-full text-ink">
            <button className="grid size-11 place-items-center rounded-full" aria-label={oculto ? "Mostrar montos" : "Ocultar montos"} onClick={() => { setOculto(!oculto); recordar("oculto", oculto ? "0" : "1"); }}>{oculto ? <EyeOff size={20} /> : <Eye size={20} />}</button>
            <button className="grid size-11 place-items-center rounded-full" aria-label={oscuro ? "Modo claro" : "Modo oscuro"} onClick={() => { const t = oscuro ? "light" : "dark"; document.documentElement.dataset.theme = t; recordar("tema", t); setOscuro(!oscuro); }}>{oscuro ? <Sun size={20} /> : <Moon size={20} />}</button>
            <button className={`grid size-11 place-items-center rounded-full ${vista === "ajustes" ? "text-elegida" : ""}`} aria-label="Ajustes" aria-current={vista === "ajustes" ? "page" : undefined} onClick={() => ir("ajustes")}><Settings size={20} /></button>
          </div>
        </header>
        {error && <p role="alert" className="mb-3 text-sm text-over">{error}</p>}
        {((vista === "inicio" && periodo) || (vista === "movimientos" && modo === "todos") || vista === "historico") && (
          <Segmento etiqueta="Vista" className="vidrio mb-3" opciones={[[yo, "Mis gastos"], ["hogar", "Hogar"]]} valor={de} alCambiar={(v) => { setQuien(v); recordar("quien", v); }} />
        )}
        <main className="vistas">
          {vista === "inicio" && (periodo ? <Inicio {...{ hogar, version, periodo, fin, antes, recargar }} quien={de} anterior={mover(1)} siguiente={mover(-1)} irA={(m) => { setModo(m); setVista("movimientos"); scrollTo(0, 0); }} irAAjustes={() => ir("ajustes")} /> : <PrimerPeriodo alGuardar={recargar} />)}
          {vista === "movimientos" && <Movimientos {...{ hogar, version, periodo, fin, antes, recargar, modo, setModo }} quien={de} />}
          {vista === "plan" && <Plan {...{ hogar, version, periodo, recargar }} />}
          {vista === "historico" && <Historico {...{ hogar, version, recargar }} quien={de} />}
          {vista === "ajustes" && <HogarTab {...{ hogar, version, recargar }} />}
        </main>
      </div>
      <nav aria-label="Principal" className="pointer-events-none fixed inset-x-0 bottom-0 z-20 px-3 pb-[max(0.75rem,calc(env(safe-area-inset-bottom)-0.5rem))]">
        <div className="vidrio denso pointer-events-auto relative mx-auto grid max-w-lg grid-cols-5 items-center !rounded-[1.9rem] p-1.5">
          {lugar >= 0 && <span aria-hidden className="pastilla absolute inset-y-1.5 left-1.5 w-[calc((100%-0.75rem)/5)] rounded-3xl" style={{ transform: `translateX(${[0, 1, 3, 4][lugar] * 100}%)` }} />}
          {NAV.slice(0, 2).map(boton)}
          <button aria-label="Nuevo movimiento" onClick={() => setNuevo(true)} className="mx-auto grid size-13 place-items-center rounded-full bg-home text-onhome shadow-lg shadow-home/35"><Plus size={26} /></button>
          {NAV.slice(2).map(boton)}
        </div>
      </nav>
      {nuevo && <FormMovimiento hogar={hogar} alCerrar={() => setNuevo(false)} alGuardar={() => { setNuevo(false); setVisto(undefined); recargar(); }} />}
    </Oculto>
  );
  function boton([v, n, Icono]: (typeof NAV)[number]) {
    return <button key={v} aria-current={vista === v ? "page" : undefined} onClick={() => ir(v)} className={`relative flex min-h-14 flex-col items-center justify-center gap-0.5 text-[0.7rem] font-medium ${vista === v ? "text-elegida" : "text-muted"}`}><Icono size={22} />{n}</button>;
  }
}
