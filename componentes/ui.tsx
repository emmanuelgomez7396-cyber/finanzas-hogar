"use client";
import { createContext, use, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { X } from "lucide-react";
import { cop, escribirMonto } from "@/lib/formato";

export const Oculto = createContext(false);
export function Dinero({ v, className = "" }: { v: number; className?: string }) {
  return <span className={`money ${className}`}>{use(Oculto) ? "$ ••••••" : cop(v)}</span>;
}

/** Cifra principal: corre desde el valor anterior hasta el nuevo. */
export function Contador({ v, className = "" }: { v: number; className?: string }) {
  const [visto, setVisto] = useState(0);
  const desde = useRef(0);
  useEffect(() => {
    const de = desde.current;
    let id = 0, inicio = 0;
    const paso = (t: number) => {
      inicio ||= t;
      const p = matchMedia("(prefers-reduced-motion: reduce)").matches ? 1 : Math.min((t - inicio) / 700, 1);
      desde.current = p === 1 ? v : Math.round(de + (v - de) * (1 - (1 - p) ** 4));
      setVisto(desde.current);
      if (p < 1) id = requestAnimationFrame(paso);
    };
    id = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(id);
  }, [v]);
  return <Dinero v={visto} className={className} />;
}

/** Opciones con una pastilla de vidrio que se desliza hasta la elegida. */
export function Segmento<T extends string | boolean>({ etiqueta, opciones, valor, alCambiar, className = "" }: { etiqueta: string; opciones: readonly (readonly [T, string])[]; valor: T; alCambiar: (v: T) => void; className?: string }) {
  const i = opciones.findIndex(([v]) => v === valor);
  return (
    <div role="group" aria-label={etiqueta} className={`relative flex rounded-2xl p-1 ${className}`}>
      <span aria-hidden className="pastilla absolute inset-y-1 left-1 rounded-xl" style={{ width: `calc((100% - 0.5rem) / ${opciones.length})`, transform: `translateX(${i * 100}%)` }} />
      {opciones.map(([v, n]) => <button key={n} type="button" aria-pressed={v === valor} onClick={() => alCambiar(v)} className={`relative min-h-11 min-w-0 flex-1 truncate px-1 text-sm ${v === valor ? "font-semibold text-elegida" : "font-medium text-muted"}`}>{n}</button>)}
    </div>
  );
}

export function Hoja({ titulo, alCerrar, children }: { titulo: string; alCerrar: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (!ref.current?.open) ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} onCancel={(e) => { e.preventDefault(); alCerrar(); }} aria-label={titulo}
      className="m-0 mt-auto max-h-[94dvh] w-full max-w-none overflow-y-auto overscroll-contain rounded-t-3xl bg-canvas text-ink backdrop:bg-black/45 sm:mx-auto sm:max-w-lg">
      <div className="sticky top-0 z-10 flex items-center justify-between bg-canvas px-5 pb-2 pt-4">
        <h2 className="text-lg font-semibold">{titulo}</h2>
        <button type="button" onClick={alCerrar} aria-label="Cerrar" className="-mr-2 grid size-11 place-items-center rounded-full text-muted"><X size={22} /></button>
      </div>
      <div className="px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">{children}</div>
    </dialog>
  );
}

export function Campo({ etiqueta, ayuda, children }: { etiqueta: string; ayuda?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium">{etiqueta}</span>
      {children}
      {ayuda && <span className="mt-1.5 block text-sm text-muted">{ayuda}</span>}
    </label>
  );
}

export function Monto({ valor, alCambiar, grande, ...resto }: { valor: string; alCambiar: (v: string) => void; grande?: boolean; required?: boolean; autoFocus?: boolean; "aria-label"?: string }) {
  return (
    <span className="relative block">
      <span aria-hidden className={`absolute left-3.5 top-1/2 -translate-y-1/2 text-muted ${grande ? "text-3xl" : ""}`}>$</span>
      <input {...resto} className={`campo money ${grande ? "!py-3.5 !pl-10 !text-3xl font-semibold" : "!pl-8"}`} inputMode="decimal" autoComplete="off"
        placeholder="0" value={valor} onChange={(e) => alCambiar(escribirMonto(e.target.value))} />
    </span>
  );
}

/** Formulario que guarda una sola vez y muestra el error si algo falla. Entrega lo que hay escrito en los campos con nombre. */
export function Formulario({ boton, alGuardar, children, pie }: { boton: string; alGuardar: (escrito: FormData) => Promise<void>; children: ReactNode; pie?: ReactNode }) {
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (ocupado) return;
    const escrito = new FormData(e.currentTarget);
    setOcupado(true); setError("");
    try { await alGuardar(escrito); } catch (x) { setError(x instanceof Error ? x.message : "No se pudo guardar. Intenta de nuevo."); }
    setOcupado(false);
  }
  return (
    <form onSubmit={enviar} className="space-y-4">
      {children}
      {error && <p role="alert" className="text-sm font-medium text-over">{error}</p>}
      <button className="btn btn-1" disabled={ocupado}>{ocupado ? "Un momento…" : boton}</button>
      {pie}
    </form>
  );
}

export const Interruptor = ({ activo, alCambiar, children }: { activo: boolean; alCambiar: (v: boolean) => void; children: ReactNode }) => (
  <label className="flex min-h-11 items-center gap-3">
    <input type="checkbox" className="size-5 accent-[var(--brand-home)]" checked={activo} onChange={(e) => alCambiar(e.target.checked)} />
    <span>{children}</span>
  </label>
);
