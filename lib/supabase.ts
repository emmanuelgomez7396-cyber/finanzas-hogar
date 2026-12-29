import { createClient } from "@supabase/supabase-js";
import { traducir } from "./errores";
import { leerEnlace } from "./recuperacion"; // Lee el enlace del correo antes de que el cliente lo borre.

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const clave = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";

export { traducir };
export const configurado = Boolean(url && clave);
// La clave publicable puede ir en el navegador: los permisos los decide la base de datos.
// La sesión no se toma de la dirección, salvo la del enlace para recuperar la contraseña.
export const supabase = createClient(url || "http://sin-configurar.localhost", clave || "sin-configurar", { auth: { detectSessionInUrl: (u) => leerEnlace(u.hash) === "recuperar" } });
export const URL_INGESTA = `${url}/functions/v1/finanzas-ingesta`;

/** Devuelve los datos o lanza el error con un mensaje que se le pueda mostrar a la persona. */
export async function pedir<T>(consulta: PromiseLike<{ data: T; error: { message: string; code?: string } | null }>): Promise<NonNullable<T>> {
  const { data, error } = await consulta;
  if (error) throw new Error(traducir(error.message, error.code));
  return data as NonNullable<T>;
}
