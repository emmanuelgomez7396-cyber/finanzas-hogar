import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const clave = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";

export const configurado = Boolean(url && clave);
// La clave publicable puede ir en el navegador: los permisos los decide la base de datos.
export const supabase = createClient(url || "http://sin-configurar.localhost", clave || "sin-configurar", { auth: { detectSessionInUrl: false } });
export const URL_INGESTA = `${url}/functions/v1/finanzas-ingesta`;

/** Cambia la contraseña y cierra las sesiones de los demás dispositivos. */
export async function cambiarClave(actual: string, nueva: string) {
  const { data } = await supabase.auth.getSession();
  const email = data.session?.user.email;
  if (!email) throw new Error("Vuelve a entrar y repite el cambio.");
  // La contraseña actual se comprueba en una sesión aparte, que no se guarda.
  const aparte = createClient(url, clave, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "comprobar" } });
  const r = await aparte.auth.signInWithPassword({ email, password: actual });
  if (r.error) throw new Error(/invalid login/i.test(r.error.message) ? "La contraseña actual no es correcta." : traducir(r.error.message));
  await aparte.auth.signOut({ scope: "local" });
  const { error } = await supabase.auth.updateUser({ password: nueva, current_password: actual });
  if (error) throw new Error(traducir(error.message));
  await cerrarOtros("La contraseña cambió, pero no se pudieron cerrar los otros dispositivos. Usa la opción de Ajustes.");
}
export async function cerrarOtros(siFalla = "No se pudieron cerrar los otros dispositivos. Intenta de nuevo.") {
  const { error } = await supabase.auth.signOut({ scope: "others" });
  if (error) throw new Error(siFalla);
}

/** Devuelve los datos o lanza el error con un mensaje que se le pueda mostrar a la persona. */
export async function pedir<T>(consulta: PromiseLike<{ data: T; error: { message: string; code?: string } | null }>): Promise<NonNullable<T>> {
  const { data, error } = await consulta;
  if (error) throw new Error(traducir(error.message));
  return data as NonNullable<T>;
}

export function traducir(m: string): string {
  if (/fetch|network|load failed/i.test(m)) return "No hay conexión. Revisa tu internet e intenta de nuevo.";
  if (/invalid login/i.test(m)) return "El correo o la contraseña no coinciden.";
  if (/already registered/i.test(m)) return "Ese correo ya tiene cuenta. Entra con tu contraseña.";
  if (/signups? not allowed|signup.*disabled/i.test(m)) return "Los registros están cerrados.";
  if (/database error saving new user|registro_cerrado/i.test(m)) return "Los registros están cerrados.";
  if (/email not confirmed/i.test(m)) return "Confirma tu correo con el enlace que te enviamos y vuelve a entrar.";
  if (/different from the old/i.test(m)) return "La contraseña nueva debe ser distinta de la actual.";
  if (/current password/i.test(m)) return "La contraseña actual no es correcta.";
  if (/reauthenticat|aal2/i.test(m)) return "Por seguridad, sal de la app, vuelve a entrar y repite el cambio.";
  if (/known to be weak|easy to guess/i.test(m)) return "Esa contraseña es fácil de adivinar. Usa otra.";
  if (/password should/i.test(m)) return "Usa una contraseña más larga.";
  if (/invalid.*(totp|code)/i.test(m)) return "El código no es correcto. Escribe el que ves ahora en tu app.";
  if (/rate limit/i.test(m)) return "Demasiados intentos. Espera unos minutos.";
  if (/duplicate key/i.test(m)) return "Eso ya existe.";
  return m;
}
