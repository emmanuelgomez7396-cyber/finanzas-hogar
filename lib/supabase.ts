import { createClient } from "@supabase/supabase-js";
import { leerEnlace } from "./recuperacion"; // Lee el enlace del correo antes de que el cliente lo borre.

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const clave = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";

export const configurado = Boolean(url && clave);
// La clave publicable puede ir en el navegador: los permisos los decide la base de datos.
// La sesión no se toma de la dirección, salvo la del enlace para recuperar la contraseña.
export const supabase = createClient(url || "http://sin-configurar.localhost", clave || "sin-configurar", { auth: { detectSessionInUrl: (u) => leerEnlace(u.hash) === "recuperar" } });
export const URL_INGESTA = `${url}/functions/v1/finanzas-ingesta`;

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
  if (/different from the old password/i.test(m)) return "Esa es tu contraseña actual. Escribe una nueva o vuelve a entrar con ella.";
  if (/session missing|session.*not (found|exist)/i.test(m)) return "La sesión venció. Pide otro enlace.";
  if (/address not authorized|sending recovery email/i.test(m)) return "No se pudo enviar el correo. Falta configurar el envío.";
  if (/only request this after/i.test(m)) return "Acabas de pedir un enlace. Espera un minuto.";
  if (/password should/i.test(m)) return "Usa una contraseña más larga.";
  if (/invalid.*(totp|code)/i.test(m)) return "El código no es correcto. Escribe el que ves ahora en tu app.";
  if (/rate limit/i.test(m)) return "Demasiados intentos. Espera unos minutos.";
  if (/duplicate key/i.test(m)) return "Eso ya existe.";
  return m;
}
