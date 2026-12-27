"use client";
import { useCallback, useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { ChartNoAxesColumn, Eye, EyeOff, House, List, Moon, Plus, Settings, Sun } from "lucide-react";
import { hoy } from "@/lib/formato";
import { configurado, pedir, supabase } from "@/lib/supabase";
import type { Hogar, Modo, Quien } from "@/lib/tipos";
import { Bienvenida, Entrar, SegundoPaso } from "./Acceso";
import { FormMovimiento } from "./FormMovimiento";
import { HogarTab } from "./HogarTab";
import { Inicio, PrimerPeriodo } from "./Inicio";
import { Movimientos } from "./Movimientos";
import { Plan } from "./Plan";
import { Oculto } from "./ui";
import { useDatos } from "./useDatos";

const Centro = ({ children }: { children: React.ReactNode }) => <main className="mx-auto grid min-h-dvh max-w-md place-content-center px-6 text-center text-muted">{children}</main>;

export function App() {
  const [sesion, setSesion] = useState<Session | null>();
  const [segundo, setSegundo] = useState<boolean>();
  const usuario = sesion?.user.id;
  const token = sesion?.access_token;
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_, s) => { setSesion(s); if (!s) setSegundo(undefined); });
    return () => data.subscription.unsubscribe();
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
  if (!usuario) return <Entrar />;
  if (segundo === undefined) return <Centro>Cargando…</Centro>;
  if (segundo) return <SegundoPaso alPasar={() => setSegundo(false)} />;
  return <Casa key={usuario} yo={usuario} />;
}

async function cargarHogar(yo: string): Promise<Hogar | null> {
  const [h] = await pedir(supabase.from("hogares").select("id,nombre"));
  if (!h) return null;
  const t = (tabla: string, orden: string, asc = true) => pedir(supabase.from(tabla).select("*").order(orden, { ascending: asc }));
  const [miembros, categorias, cuentas, periodos, metas, deudas, fijos] = await Promise.all([t("miembros", "nombre"), t("categorias", "nombre"), t("cuentas", "nombre"), t("periodos", "inicio", false), t("metas", "nombre"), t("deudas", "nombre"), t("gastos_fijos", "nombre")]);
  return { id: h.id, nombre: h.nombre, yo, miembros, categorias, cuentas, periodos, metas, deudas, fijos } as Hogar;
}

type Vista = "inicio" | "movimientos" | "plan" | "ajustes";
const NAV: [Vista, string, typeof House][] = [["inicio", "Inicio", House], ["movimientos", "Movimientos", List], ["plan", "Plan", ChartNoAxesColumn], ["ajustes", "Ajustes", Settings]];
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
  const ir = (v: Vista) => { setVista(v); if (v === "movimientos") setModo("todos"); scrollTo(0, 0); };
  const mover = (d: number) => (i + d >= 0 && i + d <= ps.length ? () => setVisto(ps[i + d]?.inicio ?? ANTES) : undefined);

  return (
    <Oculto value={oculto}>
      <div className="mx-auto min-h-dvh max-w-lg px-5 pb-[calc(7rem+env(safe-area-inset-bottom))] pt-[env(safe-area-inset-top)]">
        <header className="flex h-16 items-center justify-between">
          <h1 className="text-xl font-semibold tracking-tight">{NAV.find(([v]) => v === vista)![1]}</h1>
          <div className="-mr-2 flex text-muted">
            <button className="grid size-11 place-items-center rounded-full" aria-label={oculto ? "Mostrar montos" : "Ocultar montos"} onClick={() => { setOculto(!oculto); recordar("oculto", oculto ? "0" : "1"); }}>{oculto ? <EyeOff size={20} /> : <Eye size={20} />}</button>
            <button className="grid size-11 place-items-center rounded-full" aria-label={oscuro ? "Modo claro" : "Modo oscuro"} onClick={() => { const t = oscuro ? "light" : "dark"; document.documentElement.dataset.theme = t; recordar("tema", t); setOscuro(!oscuro); }}>{oscuro ? <Sun size={20} /> : <Moon size={20} />}</button>
          </div>
        </header>
        {error && <p role="alert" className="mb-3 text-sm text-over">{error}</p>}
        {((vista === "inicio" && periodo) || (vista === "movimientos" && modo === "todos")) && (
          <div role="group" aria-label="Vista" className="mb-4 grid auto-cols-fr grid-flow-col rounded-xl border border-line bg-card p-1">
            {[{ user_id: yo, nombre: "Mis gastos" }, { user_id: "hogar", nombre: "Hogar" }].map((m) => (
              <button key={m.user_id} aria-pressed={de === m.user_id} onClick={() => { setQuien(m.user_id); recordar("quien", m.user_id); }} className={`min-h-10 min-w-0 truncate rounded-lg px-2 text-sm font-medium ${de === m.user_id ? "bg-home text-onhome" : "text-muted"}`}>{m.nombre}</button>
            ))}
          </div>
        )}
        <main>
          {vista === "inicio" && (periodo ? <Inicio {...{ hogar, version, periodo, fin, antes, recargar }} quien={de} anterior={mover(1)} siguiente={mover(-1)} irA={(m) => { setModo(m); setVista("movimientos"); scrollTo(0, 0); }} irAAjustes={() => ir("ajustes")} /> : <PrimerPeriodo alGuardar={recargar} />)}
          {vista === "movimientos" && <Movimientos {...{ hogar, version, periodo, fin, antes, recargar, modo, setModo }} quien={de} />}
          {vista === "plan" && <Plan {...{ hogar, version, periodo, recargar }} />}
          {vista === "ajustes" && <HogarTab {...{ hogar, version, recargar }} />}
        </main>
      </div>
      <nav aria-label="Principal" className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-card pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto grid max-w-lg grid-cols-5 items-center">
          {NAV.slice(0, 2).map(boton)}
          <button aria-label="Nuevo movimiento" onClick={() => setNuevo(true)} className="mx-auto grid size-13 place-items-center rounded-full bg-home text-onhome"><Plus size={26} /></button>
          {NAV.slice(2).map(boton)}
        </div>
      </nav>
      {nuevo && <FormMovimiento hogar={hogar} alCerrar={() => setNuevo(false)} alGuardar={() => { setNuevo(false); setVisto(undefined); recargar(); }} />}
    </Oculto>
  );
  function boton([v, n, Icono]: (typeof NAV)[number]) {
    return <button key={v} aria-current={vista === v ? "page" : undefined} onClick={() => ir(v)} className={`flex min-h-16 flex-col items-center justify-center gap-1 text-[0.7rem] font-medium ${vista === v ? "text-home" : "text-muted"}`}><Icono size={22} />{n}</button>;
  }
}
