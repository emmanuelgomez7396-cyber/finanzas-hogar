"use client";
import { useEffect, useState } from "react";

/** Carga datos y los conserva en pantalla mientras se actualizan. `clave` cambia cuando hay que volver a pedirlos. */
export function useDatos<T>(clave: string, cargar: () => Promise<T>) {
  const [r, setR] = useState<{ datos?: T; error?: string }>({});
  useEffect(() => {
    let vigente = true;
    cargar().then((datos) => { if (vigente) setR({ datos }); },
      (e) => { if (vigente) setR((a) => ({ ...a, error: e instanceof Error ? e.message : "No se pudo cargar." })); });
    return () => { vigente = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `clave` resume de qué depende `cargar`.
  }, [clave]);
  return r;
}
