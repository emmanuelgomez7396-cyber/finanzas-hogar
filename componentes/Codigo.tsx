"use client";
import { useLayoutEffect, useRef, useState, type Ref } from "react";
import { CASILLAS, centros, contorno, cuadro, DURA_DIVISION } from "@/lib/division";

const ALTO = 50;
export type Fase = "escribe" | "verifica" | "error" | "listo";
const quieto = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Código de 6 números. El campo de la contraseña se parte en casillas; al acertar, se vuelven a unir. */
export function Codigo({ valor, alCambiar, fase, dividir, ref }: { valor: string; alCambiar: (v: string) => void; fase: Fase; dividir: boolean; ref?: Ref<HTMLInputElement> }) {
  const caja = useRef<HTMLDivElement>(null);
  const borde = useRef<SVGPathElement>(null);
  const luz = useRef<SVGGElement>(null);
  const puntos = useRef<SVGGElement>(null);
  const inicio = useRef(0); // Cuándo empezó la división: si cambia el ancho, sigue donde iba.
  const [ancho, setAncho] = useState(0);
  const [partido, setPartido] = useState(!dividir);
  const [enfoque, setEnfoque] = useState(false);
  const listo = fase === "listo";

  useLayoutEffect(() => {
    const medir = () => setAncho(caja.current!.clientWidth);
    medir(); // Antes de pintar, para que el campo no desaparezca un instante.
    const o = new ResizeObserver(medir);
    o.observe(caja.current!);
    return () => o.disconnect();
  }, []);

  useLayoutEffect(() => {
    if (!ancho) return;
    const pintar = (c: ReturnType<typeof cuadro>) => {
      borde.current?.setAttribute("d", contorno(ancho, ALTO, c.avance));
      c.puntos.forEach((x, i) => puntos.current?.children[i].setAttribute("cx", String(x)));
      luz.current?.setAttribute("transform", `translate(${c.luz ?? 0} 0)`);
      luz.current?.setAttribute("opacity", c.luz === null ? "0" : "1");
    };
    let id = 0, desde = 0;
    const paso = (ahora: number) => {
      if (listo) {
        desde ||= ahora;
        const p = quieto() ? 1 : Math.min((ahora - desde) / 320, 1);
        pintar({ puntos: centros(ancho), luz: null, avance: Array(CASILLAS - 1).fill(1 - p) });
        if (p < 1) id = requestAnimationFrame(paso);
        return;
      }
      inicio.current ||= ahora;
      const t = dividir && !quieto() ? ahora - inicio.current : DURA_DIVISION;
      pintar(cuadro(ancho, Math.min(t, DURA_DIVISION)));
      if (t < DURA_DIVISION) id = requestAnimationFrame(paso); else setPartido(true);
    };
    if (!listo) pintar(cuadro(ancho, dividir && !quieto() ? (inicio.current ? performance.now() - inicio.current : 0) : DURA_DIVISION));
    id = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(id);
  }, [ancho, dividir, listo]);

  return (
    <div ref={caja} className="codigo relative" data-fase={fase} data-partido={partido} style={{ height: ALTO }}>
      <svg aria-hidden className="absolute inset-0 overflow-visible" width="100%" height={ALTO}>
        <defs><linearGradient id="luz-codigo"><stop offset="0" stopColor="var(--brand-home)" stopOpacity="0" /><stop offset="1" stopColor="var(--brand-home)" stopOpacity="0.45" /></linearGradient></defs>
        <path ref={borde} className="codigo-borde" />
        <g ref={luz} opacity="0"><rect x="-34" width="34" height={ALTO} fill="url(#luz-codigo)" /><rect x="-1" width="2" height={ALTO} fill="var(--brand-home)" /></g>
        <g ref={puntos} className="codigo-puntos">{Array.from({ length: CASILLAS }, (_, i) => <circle key={i} cx="-20" cy={ALTO / 2} r="3" opacity={listo || valor[i] || (partido && enfoque && i === valor.length) ? 0 : 1} />)}</g>
      </svg>
      <div aria-hidden className="absolute inset-0 grid grid-cols-6 gap-2">
        {Array.from({ length: CASILLAS }, (_, i) => (
          <span key={i} className="relative grid place-items-center" style={{ "--i": i } as React.CSSProperties}>
            {partido && enfoque && fase !== "verifica" && !listo && i === valor.length && <span className="codigo-aqui"><i /></span>}
            {valor[i] && <b key={valor[i]} className="codigo-numero money">{valor[i]}</b>}
          </span>
        ))}
      </div>
      {listo && (
        <span aria-hidden className="codigo-listo">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 13l4.5 4.5L19 7.5" pathLength="1" /></svg>Verificado
        </span>
      )}
      {/* Un solo campo real encima: así el celular puede pegar o sugerir el código completo. Sin maxLength: "123 456" pegado perdería un número. */}
      <input ref={ref} className="codigo-campo" aria-label="Código" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required autoFocus
        readOnly={fase === "verifica" || listo} value={valor} onFocus={() => setEnfoque(true)} onBlur={() => setEnfoque(false)}
        onSelect={(e) => { const c = e.currentTarget, f = c.value.length; if (c.selectionStart !== f || c.selectionEnd !== f) c.setSelectionRange(f, f); }}
        onChange={(e) => alCambiar(e.target.value.replace(/\D/g, "").slice(0, CASILLAS))} />
    </div>
  );
}
