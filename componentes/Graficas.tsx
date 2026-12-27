"use client";
import { use, useState, type KeyboardEvent, type PointerEvent } from "react";
import { fechaCorta, hoy, sumarDias } from "@/lib/formato";
import { porCategoria, porDia, topeEje, type Fila, type Serie } from "@/lib/grafica";
import { pedir, supabase } from "@/lib/supabase";
import type { GastoDia, Hogar, Quien } from "@/lib/tipos";
import { Dinero, Oculto } from "./ui";
import { useDatos } from "./useDatos";

const corto = (n: number) => (n >= 1e6 ? `$${String(n / 1e6).replace(".", ",")} M` : n >= 1000 ? `$${n / 1000} mil` : `$${n}`);
const Punto = ({ color }: { color: string }) => <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: color }} />;

/** Gastos de un rango: del hogar (por persona) o de una persona (compartidos y privados). */
export function Graficas({ hogar, version, quien, desde, hasta }: { hogar: Hogar; version: number; quien: Quien; desde: string | null; hasta: string | null }) {
  const { datos, error } = useDatos(`${version}|${desde}|${hasta}`, () => pedir(supabase.rpc("gastos_agrupados", { p_desde: desde, p_hasta: hasta })) as Promise<GastoDia[]>);
  if (error && !datos) return <p role="alert" className="text-over">{error}</p>;
  if (!datos) return <p className="text-muted">Cargando…</p>;

  const color = (id: string) => `var(--person-${hogar.miembros.findIndex((m) => m.user_id === id) === 0 ? 1 : 2})`;
  const persona = hogar.miembros.find((m) => m.user_id === quien);
  const yo = quien === hogar.yo;
  const gastos = datos.filter((g) => (persona ? g.persona === quien : !g.privado));
  const series: Serie[] = !persona ? hogar.miembros.map((m) => ({ nombre: m.nombre, color: color(m.user_id), es: (g) => g.persona === m.user_id }))
    : [{ nombre: "Del hogar", color: color(quien), es: (g: GastoDia) => !g.privado }, ...(yo ? [{ nombre: "Solo mío", color: `color-mix(in oklab, ${color(quien)} 45%, var(--bg-canvas))`, es: (g: GastoDia) => g.privado }] : [])];
  const totales = series.map((s) => gastos.reduce((t, g) => t + (s.es(g) ? g.neto : 0), 0));
  const total = totales.reduce((a, b) => a + b, 0);
  const categorias = porCategoria(gastos, series);
  const primero = desde ?? gastos[0]?.fecha;
  const manana = sumarDias(hoy(), 1), trasUltimo = gastos.length ? sumarDias(gastos.at(-1)!.fecha, 1) : manana;
  const semana = sumarDias(primero ?? manana, 7); // Al menos una semana, para que un solo día no llene la gráfica.
  const final = [hasta ?? "9999", [manana, trasUltimo, semana].sort()[2]].sort()[0];
  const nota = persona && !yo && <p className="text-sm text-muted">Solo ves lo que {persona.nombre} marca como del hogar. Lo privado es suyo.</p>;

  if (!gastos.length || !primero) return (
    <section className="space-y-2">
      <h2 className="text-lg font-semibold">{persona ? `Gastos de ${persona.nombre}` : "Gastos compartidos"}</h2>
      <p className="text-muted">{!persona ? "Aún no hay gastos compartidos en estas fechas. Aparecen cuando cualquiera de los dos marca uno como “Del hogar”." : yo ? "Aún no tienes gastos en estas fechas." : `${persona.nombre} aún no ha compartido gastos en estas fechas.`}</p>
      {nota}
    </section>
  );
  return (
    <div className="space-y-7">
      <section>
        <h2 className="text-lg font-semibold">{persona ? `Gastos de ${persona.nombre}` : "Gastos compartidos"}</h2>
        <Dinero v={total} className="block text-3xl font-semibold leading-tight" />
        <div aria-hidden className="mt-3 flex h-4 gap-0.5">
          {series.map((s, i) => totales[i] > 0 && <span key={s.nombre} className="h-full first:rounded-l last:rounded-r" style={{ background: s.color, flexGrow: totales[i], flexBasis: 0 }} />)}
        </div>
        <ul className="mt-3 space-y-1.5">
          {series.map((s, i) => (
            <li key={s.nombre} className="flex items-center gap-2.5"><Punto color={s.color} /><span className="flex-1">{persona ? s.nombre : `Pagó ${s.nombre}`}</span>
              {total > 0 && totales.every((t) => t >= 0) && <span className="text-sm text-muted">{Math.round((totales[i] / total) * 100)} %</span>}<Dinero v={totales[i]} className="min-w-24 text-right font-semibold" /></li>
          ))}
        </ul>
        {nota && <div className="mt-3">{nota}</div>}
      </section>
      <section>
        <h2 className="mb-2 text-lg font-semibold">Por categoría</h2>
        <Categorias filas={categorias} series={series} nombre={(id) => hogar.categorias.find((c) => c.id === id)?.nombre ?? "Sin categoría"} />
      </section>
      <PorDia key={`${quien}|${primero}|${final}`} {...porDia(gastos, series, primero, final)} series={series} />
    </div>
  );
}

function Barra({ f, max, series }: { f: Fila; max: number; series: Serie[] }) {
  const vistas = series.map((s, i) => ({ s, v: Math.max(f.partes[i], 0) })).filter((x) => x.v > 0);
  const suma = vistas.reduce((t, x) => t + x.v, 0);
  return <span aria-hidden className="mt-1.5 flex h-3 gap-0.5" style={{ width: `${Math.max((suma / max) * 100, 1)}%` }}>{vistas.map(({ s, v }) => <span key={s.nombre} className="h-full last:rounded-r" style={{ background: s.color, flexGrow: v, flexBasis: 0 }} />)}</span>;
}

function Categorias({ filas, series, nombre }: { filas: Fila[]; series: Serie[]; nombre: (id: string) => string }) {
  const [abierta, setAbierta] = useState<string>();
  const max = Math.max(...filas.map((f) => f.partes.reduce((t, v) => t + Math.max(v, 0), 0)), 1);
  return (
    <ul>
      {filas.map((f) => (
        <li key={f.clave}>
          <button className="block w-full py-2 text-left" aria-expanded={abierta === f.clave} onClick={() => setAbierta(abierta === f.clave ? undefined : f.clave)}>
            <span className="flex justify-between gap-3"><span className="font-medium">{nombre(f.clave)}</span><Dinero v={f.total} className="font-semibold" /></span>
            <Barra f={f} max={max} series={series} />
          </button>
          {abierta === f.clave && <ul className="space-y-1 pb-2 text-sm">{series.map((s, i) => <li key={s.nombre} className="flex items-center gap-2"><Punto color={s.color} /><span className="flex-1 text-muted">{s.nombre}</span><Dinero v={f.partes[i]} /></li>)}</ul>}
        </li>
      ))}
    </ul>
  );
}

function PorDia({ filas, cada, series }: { filas: Fila[]; cada: number; series: Serie[] }) {
  const mayor = filas.reduce((m, f, i) => (f.total > filas[m].total ? i : m), 0);
  const [i, setI] = useState(mayor);
  const oculto = use(Oculto);
  const f = filas[Math.min(i, filas.length - 1)];
  const eje = topeEje(Math.max(...filas.map((x) => x.partes.reduce((t, v) => t + Math.max(v, 0), 0))));
  const nombre = (x: Fila) => (cada === 1 ? fechaCorta(x.clave) : `Semana del ${fechaCorta(x.clave)}`);
  const elegir = (e: PointerEvent<HTMLDivElement>) => {
    if (e.type === "pointermove" && e.pointerType !== "mouse" && !e.buttons) return;
    const r = e.currentTarget.getBoundingClientRect();
    setI(Math.min(filas.length - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * filas.length))));
  };
  const tecla = (e: KeyboardEvent) => {
    const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (d) { e.preventDefault(); setI((n) => Math.min(filas.length - 1, Math.max(0, n + d))); }
  };
  return (
    <section>
      <h2 className="text-lg font-semibold">{cada === 1 ? "Día a día" : "Semana a semana"}</h2>
      <div className="mt-1 min-h-12">
        <p><span className="font-medium">{nombre(f)}</span> <Dinero v={f.total} className="font-semibold" /></p>
        <p className="flex flex-wrap gap-x-4 text-sm text-muted">{series.map((s, n) => <span key={s.nombre} className="flex items-center gap-1.5"><Punto color={s.color} />{s.nombre} <Dinero v={f.partes[n]} /></span>)}</p>
      </div>
      <div className="relative mt-3 h-36 border-b border-line">
        {[1, 0.5].map((k) => <span key={k} aria-hidden className="absolute inset-x-0 border-t border-line" style={{ bottom: `${k * 100}%` }}>{!oculto && <span className="absolute right-0 top-0.5 bg-canvas pl-1 text-xs text-muted">{corto(eje * k)}</span>}</span>)}
        <div role="slider" tabIndex={0} aria-label="Elegir día" aria-valuemin={0} aria-valuemax={filas.length - 1} aria-valuenow={i} aria-valuetext={nombre(f)} onPointerDown={elegir} onPointerMove={elegir} onKeyDown={tecla}
          className="absolute inset-y-0 left-0 right-14 flex cursor-pointer touch-pan-y">
          {filas.map((x, n) => (
            <span key={x.clave} className={`flex h-full flex-1 flex-col-reverse items-center gap-0.5 ${n === i ? "bg-line/70" : ""}`}>
              {series.map((s, k) => x.partes[k] > 0 && <span key={s.nombre} className="w-[calc(100%-2px)] max-w-6 last:rounded-t" style={{ background: s.color, height: `${(x.partes[k] / eje) * 100}%`, minHeight: 2 }} />)}
            </span>
          ))}
        </div>
      </div>
      <div className="mr-14 mt-1 flex justify-between text-xs text-muted"><span>{fechaCorta(filas[0].clave)}</span>{filas.length > 1 && <span>{fechaCorta(filas.at(-1)!.clave)}</span>}</div>
    </section>
  );
}
