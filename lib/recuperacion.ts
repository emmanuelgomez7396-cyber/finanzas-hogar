// El enlace del correo deja la sesión después de "#". Se lee antes de crear el cliente de Supabase, que lo borra al usarlo.
const CLAVE = "recuperando";
const guardado = () => { try { return sessionStorage.getItem(CLAVE) === "1"; } catch { return false; } };

/** Qué trae el enlace: una recuperación, un error (vencido o ya usado) o nada. */
export function leerEnlace(hash: string): "recuperar" | "vencido" | null {
  const p = new URLSearchParams(hash.replace(/^#/, ""));
  if (p.has("error") || p.has("error_code")) return "vencido";
  return p.get("type") === "recovery" && p.has("access_token") ? "recuperar" : null;
}

const enlace = typeof location === "undefined" ? null : leerEnlace(location.hash);
let activa = typeof location !== "undefined" && (enlace === "recuperar" || guardado());
// Se recuerda en la pestaña: buscar el código en otra app puede hacer que el celular la recargue.
if (enlace === "recuperar") try { sessionStorage.setItem(CLAVE, "1"); } catch {}

export const enlaceVencido = enlace === "vencido";
/** Quita el error de la dirección cuando la página ya cargó; antes, Next lo vuelve a poner. */
export function limpiarEnlaceVencido() {
  if (enlaceVencido && location.hash) history.replaceState(null, "", location.pathname);
}
export const recuperando = () => activa;
export function terminarRecuperacion() {
  activa = false;
  try { sessionStorage.removeItem(CLAVE); } catch {}
}
