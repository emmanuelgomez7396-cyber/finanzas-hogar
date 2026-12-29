"use client";
import { useRef, useState } from "react";
import { codigoDelEnlace, recordarCodigo } from "@/lib/invitacion";
import { enlaceVencido, terminarRecuperacion } from "@/lib/recuperacion";
import { pedir, supabase, traducir } from "@/lib/supabase";
import { Codigo, type Fase } from "./Codigo";
import { Campo, Formulario } from "./ui";

const Marco = ({ titulo, texto, children, sigue }: { titulo: string; texto: string; children: React.ReactNode; sigue?: boolean }) => (
  <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4 py-10">
    {/* "sigue": viene de la pantalla de entrada. La tarjeta no vuelve a aparecer; solo cambian los textos. */}
    <div className={`vidrio p-6 ${sigue ? "" : "entra"}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icon-192.png" alt="" width={48} height={48} className="mb-4 rounded-xl" />
      <h1 key={titulo} className={`text-[clamp(1.25rem,5.6vw,1.5rem)] font-semibold tracking-tight text-home ${sigue ? "cambia" : ""}`}>{titulo}</h1>
      <p key={texto} className={`mb-5 mt-1.5 min-h-12 text-muted max-[400px]:text-sm max-[400px]:leading-6 ${sigue ? "cambia" : ""}`}>{texto}</p>
      {children}
    </div>
  </main>
);

// Correo y contraseña se leen del campo al enviar: el autocompletado del celular puede llenarlos sin avisarle a React.
const leer = (escrito: FormData, campo: string) => String(escrito.get(campo) ?? "");

export function Entrar() {
  const [enlace] = useState(codigoDelEnlace);
  const [nueva, setNueva] = useState(Boolean(enlace));
  const [codigo, setCodigo] = useState(enlace);
  const [correo, setCorreo] = useState("");
  const [olvido, setOlvido] = useState(false);
  async function guardar(escrito: FormData) {
    const correo = leer(escrito, "correo").trim(), clave = leer(escrito, "clave");
    if (nueva) {
      const { data, error } = await supabase.functions.invoke<{ tipo?: string; error?: string }>("finanzas-registro", { body: { correo, clave, codigo } });
      if (error || !data) throw new Error("No se pudo crear la cuenta. Revisa tu internet e intenta de nuevo.");
      if (data.error) throw new Error(data.error);
      // La invitación se usa otra vez al unirse al hogar; el código inicial ya cumplió.
      recordarCodigo(data.tipo === "hogar" ? codigo.trim() : "");
    }
    const { error } = await supabase.auth.signInWithPassword({ email: correo, password: clave });
    if (error) throw new Error(traducir(error.message));
  }
  if (olvido) return <Olvido correo={correo} alVolver={() => setOlvido(false)} />;
  return (
    <Marco titulo="Finanzas del hogar" texto={nueva && enlace ? "Te invitaron. Crea tu cuenta para entrar." : "Los gastos de los dos, las cuentas claras y cuánto queda hasta el próximo pago."}>
      <Formulario boton={nueva ? "Crear cuenta" : "Entrar"} alGuardar={guardar}
        pie={<button type="button" className="min-h-11 w-full text-home" onClick={() => setNueva(!nueva)}>{nueva ? "Ya tengo cuenta" : "Tengo una invitación"}</button>}>
        {enlaceVencido && !nueva && <p role="alert" className="text-sm font-medium text-over">El enlace venció o ya se usó. Pide otro con &ldquo;Olvidé mi contraseña&rdquo;.</p>}
        {nueva && !enlace && <Campo etiqueta="Código de invitación"><input className="campo" autoCapitalize="none" autoCorrect="off" required value={codigo} onChange={(e) => setCodigo(e.target.value)} /></Campo>}
        <Campo etiqueta="Correo"><input className="campo" type="email" autoComplete="username" required name="correo" defaultValue={correo} /></Campo>
        <div className="relative">
          <Campo etiqueta="Contraseña" ayuda={nueva ? "Mínimo 12 caracteres. Guárdala en tu iPhone." : undefined}>
            <input className="campo" type="password" autoComplete={nueva ? "new-password" : "current-password"} minLength={nueva ? 12 : undefined} maxLength={72} required name="clave" />
          </Campo>
          {!nueva && <button type="button" className="absolute -right-2 -top-3 min-h-11 px-2 text-sm text-home" onClick={(e) => { setCorreo(leer(new FormData(e.currentTarget.form!), "correo")); setOlvido(true); }}>Olvidé mi contraseña</button>}
        </div>
      </Formulario>
    </Marco>
  );
}

function Olvido({ correo, alVolver }: { correo: string; alVolver: () => void }) {
  const [enviado, setEnviado] = useState(false);
  const volver = <button type="button" className="min-h-11 w-full text-home" onClick={alVolver}>Volver</button>;
  // No dice si el correo tiene cuenta, para no revelarlo.
  if (enviado) return (
    <Marco titulo="Revisa tu correo" texto="Si ese correo tiene cuenta, te llega un enlace para poner una contraseña nueva. Sirve una sola vez y vence pronto. Si no lo ves, busca en Spam.">{volver}</Marco>
  );
  return (
    <Marco titulo="Recuperar contraseña" texto="Te enviamos un enlace al correo de tu cuenta. También vas a necesitar el código de tu app de códigos.">
      <Formulario boton="Enviar enlace" pie={volver} alGuardar={async (escrito) => {
        const { error } = await supabase.auth.resetPasswordForEmail(leer(escrito, "correo").trim(), { redirectTo: location.origin });
        if (error) throw new Error(traducir(error.message));
        setEnviado(true);
      }}>
        <Campo etiqueta="Correo"><input className="campo" type="email" autoComplete="username" required name="correo" defaultValue={correo} /></Campo>
      </Formulario>
    </Marco>
  );
}

/** Último paso de la recuperación. Supabase rechaza el cambio si falta el segundo paso. */
export function NuevaClave({ correo, alCambiar }: { correo: string; alCambiar: () => void }) {
  return (
    <Marco titulo="Contraseña nueva" texto="Al guardarla se cierra la sesión en tus otros dispositivos.">
      <Formulario boton="Guardar contraseña" alGuardar={async (escrito) => {
        const { error } = await supabase.auth.updateUser({ password: leer(escrito, "clave") });
        if (error) throw new Error(traducir(error.message));
        terminarRecuperacion();
        alCambiar();
      }}
        pie={<button type="button" className="min-h-11 w-full text-home" onClick={() => supabase.auth.signOut({ scope: "local" })}>Salir sin cambiarla</button>}>
        {/* El celular usa el correo para guardar la contraseña en la cuenta correcta. */}
        <Campo etiqueta="Correo"><input className="campo" type="email" autoComplete="username" readOnly value={correo} /></Campo>
        <Campo etiqueta="Contraseña nueva" ayuda="Mínimo 12 caracteres. Guárdala en tu iPhone.">
          <input className="campo" type="password" autoComplete="new-password" minLength={12} maxLength={72} required name="clave" />
        </Campo>
      </Formulario>
    </Marco>
  );
}

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Segundo paso. `sigue`: viene de escribir la contraseña, y ese campo se parte en casillas.
 * `alVerificar` avisa que hay una verificación en curso, para que la app no quite esta pantalla antes de tiempo.
 */
export function SegundoPaso({ correo, sigue, alVerificar, alPasar }: { correo: string; sigue: boolean; alVerificar: (enCurso: boolean) => void; alPasar: () => void }) {
  const [codigo, setCodigo] = useState("");
  const [fase, setFase] = useState<Fase>("escribe");
  const [sale, setSale] = useState(false);
  const [error, setError] = useState("");
  const campo = useRef<HTMLInputElement>(null);
  const ocupado = useRef(false);
  async function verificar(code: string) {
    if (ocupado.current) return;
    ocupado.current = true; setFase("verifica"); setError(""); alVerificar(true);
    try {
      const { data, error } = await supabase.auth.mfa.listFactors();
      if (error) throw new Error(traducir(error.message));
      const r = await supabase.auth.mfa.challengeAndVerify({ factorId: data.totp[0].id, code });
      if (r.error) throw new Error(traducir(r.error.message));
    } catch (x) {
      ocupado.current = false; alVerificar(false); setCodigo(""); setFase("error");
      setError(x instanceof Error ? x.message : "No se pudo verificar. Intenta de nuevo.");
      campo.current?.focus();
      return;
    }
    // Mientras se ve "Verificado", la app ya va cargando detrás.
    campo.current?.blur(); setFase("listo");
    const quieto = matchMedia("(prefers-reduced-motion: reduce)").matches;
    await espera(quieto ? 500 : 1050); setSale(true);
    await espera(quieto ? 0 : 480); alPasar();
  }
  const listo = fase === "listo", verifica = fase === "verifica";
  return (
    <div className={`fixed inset-0 z-40 overflow-y-auto ${sale ? "acceso-sale" : ""}`}>
      <div aria-hidden className="paisaje" />
      <div aria-hidden className="acceso-velo" />
      <Marco sigue={sigue || listo} titulo="Verificación en dos pasos" texto={listo ? "Código correcto." : "Escribe el código de 6 números de tu app de códigos."}>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); verificar(codigo); }}>
          <Campo etiqueta="Correo"><input className={`campo ${sigue ? "se-apaga" : ""} !border-transparent !text-muted`} type="email" autoComplete="username" readOnly tabIndex={-1} value={correo} /></Campo>
          <div>
            <span aria-hidden className={`mb-1.5 block text-sm font-medium ${sigue ? "cambia" : ""}`}>Código</span>
            <Codigo ref={campo} valor={codigo} fase={fase} dividir={sigue} alCambiar={(v) => { setCodigo(v); setError(""); setFase("escribe"); if (v.length === 6) verificar(v); }} />
          </div>
          {error && <p role="alert" className="text-sm font-medium text-over">{error}</p>}
          <button className="btn btn-1" disabled={verifica || listo}>{(verifica || listo) && <span aria-hidden className="gira" />}<span role="status">{listo ? "Entrando" : verifica ? "Verificando" : "Verificar"}</span></button>
          <button type="button" disabled={verifica || listo} className="min-h-11 w-full text-home" onClick={() => supabase.auth.signOut()}>Salir</button>
        </form>
      </Marco>
    </div>
  );
}

const CATEGORIAS = ["Vivienda", "Mercado", "Transporte", "Comidas fuera", "Suscripciones", "Salud y gimnasio", "Familia y regalos", "Cuotas", "Otros"];

export function Bienvenida({ alEntrar }: { alEntrar: () => void }) {
  const [enlace] = useState(codigoDelEnlace);
  const [unirse, setUnirse] = useState(Boolean(enlace));
  const [nombre, setNombre] = useState("");
  const [codigo, setCodigo] = useState(enlace);
  async function guardar() {
    if (unirse) await pedir(supabase.rpc("unirse_a_hogar", { p_codigo: codigo, p_mi_nombre: nombre }));
    else {
      await pedir(supabase.rpc("crear_hogar", { p_hogar: "Nuestro hogar", p_mi_nombre: nombre }));
      await pedir(supabase.from("categorias").insert(CATEGORIAS.map((n) => ({ nombre: n }))));
    }
    recordarCodigo("");
    alEntrar();
  }
  return (
    <Marco titulo={unirse ? "Unirme al hogar" : "Crear el hogar"} texto={unirse && enlace ? "Escribe tu nombre para entrar con tu pareja." : unirse ? "Escribe el código que te compartieron. Sirve una sola vez, durante 24 horas." : "Créalo una vez. Después invitas a tu pareja con un enlace."}>
      <Formulario boton={unirse ? "Unirme" : "Crear hogar"} alGuardar={guardar}
        pie={<>
          <button type="button" className="min-h-11 w-full text-home" onClick={() => setUnirse(!unirse)}>{unirse ? "Quiero crear un hogar nuevo" : "Tengo un código de invitación"}</button>
          <button type="button" className="min-h-11 w-full text-muted" onClick={() => supabase.auth.signOut()}>Salir</button>
        </>}>
        <Campo etiqueta="Tu nombre"><input className="campo" autoComplete="given-name" required maxLength={40} value={nombre} onChange={(e) => setNombre(e.target.value)} /></Campo>
        {unirse && !enlace && <Campo etiqueta="Código"><input className="campo" autoCapitalize="none" autoCorrect="off" required value={codigo} onChange={(e) => setCodigo(e.target.value)} /></Campo>}
      </Formulario>
    </Marco>
  );
}
