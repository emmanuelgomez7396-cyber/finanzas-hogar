"use client";
import { useState } from "react";
import { pedir, supabase, URL_COPIA } from "@/lib/supabase";
import { Hoja } from "./ui";

type Faltan = { movimientos: number; demas: number };
const decir = (f: Faltan) => [f.movimientos && `${f.movimientos} ${f.movimientos === 1 ? "movimiento" : "movimientos"}`,
  f.demas && `${f.demas} ${f.demas === 1 ? "dato" : "datos"} del plan y los ajustes`].filter(Boolean).join(" y ");

export function Copias({ activa, listo }: { activa: boolean; listo: () => void }) {
  const [guion, setGuion] = useState("");
  const [copia, setCopia] = useState<{ datos: unknown; faltan: Faltan }>();
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const hacer = async (f: () => Promise<void>) => { setAviso(""); setOcupado(true); try { await f(); } catch (e) { setAviso((e as Error).message); } finally { setOcupado(false); } };

  if (guion) return (
    <Hoja titulo="Activa la copia diaria" alCerrar={listo}>
      <ol className="list-decimal space-y-3 pl-5">
        <li>Copia el código. Lleva tu clave, así que no lo compartas.<button className="btn btn-1 mt-2" onClick={() => navigator.clipboard.writeText(guion).then(() => setAviso("Código copiado."), () => setAviso("No se pudo copiar. Intenta de nuevo."))}>Copiar código</button>{aviso && <span role="status" className="mt-1 block text-sm">{aviso}</span>}</li>
        <li>Abre script.google.com con tu cuenta de Google. Es más cómodo desde un computador.</li>
        <li>Crea un proyecto nuevo, aparte del de los correos. Borra lo que trae, pega el código y guarda.</li>
        <li>Elige la función <strong>configurar</strong>, toca Ejecutar y acepta los permisos de tu cuenta.</li>
      </ol>
      <p className="mt-4 text-sm text-muted">La primera copia se guarda en ese momento, en la carpeta &ldquo;Copias Finanzas Hogar&rdquo; de tu Drive. Después se hace una cada madrugada.</p>
    </Hoja>
  );

  return (
    <Hoja titulo="Copias de seguridad" alCerrar={listo}>
      <p>Cada madrugada se guarda en tu Google Drive una copia de lo que tú ves en la app: lo tuyo y lo del hogar.</p>
      <button className="btn btn-1 mt-3" disabled={ocupado} onClick={() => {
        if (activa && !confirm("¿Crear otro código? El que tienes instalado deja de servir.")) return;
        hacer(async () => {
          const r = await fetch("/copia-script.txt");
          if (!r.ok) throw new Error("No se pudo cargar el código. Intenta de nuevo.");
          const codigo = await r.text();
          const clave = await pedir(supabase.rpc("crear_clave_copia")) as string;
          setGuion(`// Ejecuta esta función una sola vez.\nfunction configurar() {\n  PropertiesService.getScriptProperties().setProperties({\n    URL_COPIA: ${JSON.stringify(URL_COPIA)},\n    COPIA_TOKEN: ${JSON.stringify(clave)},\n  });\n  guardarCopia();\n  instalarCopiaDiaria();\n}\n\n${codigo}`);
        });
      }}>{activa ? "Crear otro código" : "Activar copia diaria"}</button>

      <h3 className="mt-6 font-semibold">Recuperar desde una copia</h3>
      <p className="text-sm text-muted">Agrega solo lo que falte. No borra ni cambia lo que ya tienes. Si borraste algo a propósito después de esa copia, vuelve a aparecer.</p>
      <label className="btn btn-2 mt-2 cursor-pointer focus-within:outline-2">Elegir archivo
        <input type="file" accept=".json,application/json" className="sr-only" disabled={ocupado} onChange={(e) => {
          const archivo = e.target.files?.[0]; e.target.value = "";
          if (!archivo) return;
          setCopia(undefined);
          hacer(async () => {
            let datos: unknown;
            try { datos = JSON.parse(await archivo.text()); } catch { throw new Error("Ese archivo no es una copia de esta app"); }
            const faltan = await pedir(supabase.rpc("restaurar_copia", { p_copia: datos, p_aplicar: false })) as Faltan;
            if (decir(faltan)) setCopia({ datos, faltan }); else setAviso("No falta nada: todo lo de esa copia ya está en la app.");
          });
        }} />
      </label>
      {copia && <div className="panel mt-3 p-4">
        <p>Por recuperar: {decir(copia.faltan)}.</p>
        <button className="btn btn-1 mt-2" disabled={ocupado} onClick={() => hacer(async () => {
          const r = await pedir(supabase.rpc("restaurar_copia", { p_copia: copia.datos, p_aplicar: true })) as Faltan;
          setCopia(undefined); setAviso(`Listo. Recuperado: ${decir(r) || "nada nuevo"}.`);
        })}>Recuperar</button>
      </div>}
      {aviso && <p role="status" className="mt-3">{aviso}</p>}
    </Hoja>
  );
}
