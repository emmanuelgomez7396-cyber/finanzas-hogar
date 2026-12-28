"use client";
import { useState } from "react";
import { codigoDelEnlace, recordarCodigo } from "@/lib/invitacion";
import { enlaceVencido, terminarRecuperacion } from "@/lib/recuperacion";
import { pedir, supabase, traducir } from "@/lib/supabase";
import { Campo, Formulario } from "./ui";

const Marco = ({ titulo, texto, children }: { titulo: string; texto: string; children: React.ReactNode }) => (
  <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4 py-10">
    <div className="vidrio entra p-6">
    <h1 className="text-3xl font-semibold tracking-tight text-home">{titulo}</h1>
    <p className="mb-7 mt-2 text-muted">{texto}</p>
    {children}
    </div>
  </main>
);

export function Entrar() {
  const [enlace] = useState(codigoDelEnlace);
  const [nueva, setNueva] = useState(Boolean(enlace));
  const [codigo, setCodigo] = useState(enlace);
  const [correo, setCorreo] = useState("");
  const [clave, setClave] = useState("");
  const [olvido, setOlvido] = useState(false);
  async function guardar() {
    if (nueva) {
      const { data, error } = await supabase.functions.invoke<{ tipo?: string; error?: string }>("finanzas-registro", { body: { correo, clave, codigo } });
      if (error || !data) throw new Error("No se pudo crear la cuenta. Revisa tu internet e intenta de nuevo.");
      if (data.error) throw new Error(data.error);
      // La invitación se usa otra vez al unirse al hogar; el código inicial ya cumplió.
      recordarCodigo(data.tipo === "hogar" ? codigo.trim() : "");
    }
    const { error } = await supabase.auth.signInWithPassword({ email: correo.trim(), password: clave });
    if (error) throw new Error(traducir(error.message));
  }
  if (olvido) return <Olvido correo={correo} setCorreo={setCorreo} alVolver={() => setOlvido(false)} />;
  return (
    <Marco titulo="Finanzas del hogar" texto={nueva && enlace ? "Te invitaron. Crea tu cuenta para entrar." : "Los gastos de los dos, las cuentas claras y cuánto queda hasta el próximo pago."}>
      <Formulario boton={nueva ? "Crear cuenta" : "Entrar"} alGuardar={guardar}
        pie={<>
          {!nueva && <button type="button" className="min-h-11 w-full text-home" onClick={() => setOlvido(true)}>Olvidé mi contraseña</button>}
          <button type="button" className="min-h-11 w-full text-home" onClick={() => setNueva(!nueva)}>{nueva ? "Ya tengo cuenta" : "Tengo una invitación"}</button>
        </>}>
        {enlaceVencido && !nueva && <p role="alert" className="text-sm font-medium text-over">El enlace venció o ya se usó. Pide otro con &ldquo;Olvidé mi contraseña&rdquo;.</p>}
        {nueva && !enlace && <Campo etiqueta="Código de invitación"><input className="campo" autoCapitalize="none" autoCorrect="off" required value={codigo} onChange={(e) => setCodigo(e.target.value)} /></Campo>}
        <Campo etiqueta="Correo"><input className="campo" type="email" autoComplete="username" required value={correo} onChange={(e) => setCorreo(e.target.value)} /></Campo>
        <Campo etiqueta="Contraseña" ayuda={nueva ? "Mínimo 12 caracteres. Guárdala en tu iPhone." : undefined}>
          <input className="campo" type="password" autoComplete={nueva ? "new-password" : "current-password"} minLength={nueva ? 12 : undefined} maxLength={72} required value={clave} onChange={(e) => setClave(e.target.value)} />
        </Campo>
      </Formulario>
    </Marco>
  );
}

function Olvido({ correo, setCorreo, alVolver }: { correo: string; setCorreo: (v: string) => void; alVolver: () => void }) {
  const [enviado, setEnviado] = useState(false);
  const volver = <button type="button" className="min-h-11 w-full text-home" onClick={alVolver}>Volver</button>;
  // No dice si el correo tiene cuenta, para no revelarlo.
  if (enviado) return (
    <Marco titulo="Revisa tu correo" texto="Si ese correo tiene cuenta, te llega un enlace para poner una contraseña nueva. Sirve una sola vez y vence pronto. Si no lo ves, busca en Spam.">{volver}</Marco>
  );
  return (
    <Marco titulo="Recuperar contraseña" texto="Te enviamos un enlace al correo de tu cuenta. También vas a necesitar el código de tu app de códigos.">
      <Formulario boton="Enviar enlace" pie={volver} alGuardar={async () => {
        const { error } = await supabase.auth.resetPasswordForEmail(correo.trim(), { redirectTo: location.origin });
        if (error) throw new Error(traducir(error.message));
        setEnviado(true);
      }}>
        <Campo etiqueta="Correo"><input className="campo" type="email" autoComplete="username" required value={correo} onChange={(e) => setCorreo(e.target.value)} /></Campo>
      </Formulario>
    </Marco>
  );
}

/** Último paso de la recuperación. Supabase rechaza el cambio si falta el segundo paso. */
export function NuevaClave({ correo, alCambiar }: { correo: string; alCambiar: () => void }) {
  const [clave, setClave] = useState("");
  return (
    <Marco titulo="Contraseña nueva" texto="Al guardarla se cierra la sesión en tus otros dispositivos.">
      <Formulario boton="Guardar contraseña" alGuardar={async () => {
        const { error } = await supabase.auth.updateUser({ password: clave });
        if (error) throw new Error(traducir(error.message));
        terminarRecuperacion();
        alCambiar();
      }}
        pie={<button type="button" className="min-h-11 w-full text-home" onClick={() => supabase.auth.signOut({ scope: "local" })}>Salir sin cambiarla</button>}>
        {/* El celular usa el correo para guardar la contraseña en la cuenta correcta. */}
        <Campo etiqueta="Correo"><input className="campo" type="email" autoComplete="username" readOnly value={correo} /></Campo>
        <Campo etiqueta="Contraseña nueva" ayuda="Mínimo 12 caracteres. Guárdala en tu iPhone.">
          <input className="campo" type="password" autoComplete="new-password" minLength={12} maxLength={72} required value={clave} onChange={(e) => setClave(e.target.value)} />
        </Campo>
      </Formulario>
    </Marco>
  );
}

export function SegundoPaso({ alPasar }: { alPasar: () => void }) {
  const [codigo, setCodigo] = useState("");
  async function guardar() {
    const { data, error } = await supabase.auth.mfa.listFactors();
    if (error) throw new Error(traducir(error.message));
    const r = await supabase.auth.mfa.challengeAndVerify({ factorId: data.totp[0].id, code: codigo.trim() });
    if (r.error) throw new Error(traducir(r.error.message));
    alPasar();
  }
  return (
    <Marco titulo="Verificación en dos pasos" texto="Escribe el código de 6 números de tu app de códigos.">
      <Formulario boton="Verificar" alGuardar={guardar}
        pie={<button type="button" className="min-h-11 w-full text-home" onClick={() => supabase.auth.signOut()}>Salir</button>}>
        <Campo etiqueta="Código"><input className="campo money text-center !text-2xl" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={codigo} onChange={(e) => setCodigo(e.target.value)} /></Campo>
      </Formulario>
    </Marco>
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
