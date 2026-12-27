// El código va después de "#", así no viaja al servidor ni queda en sus registros.
const leer = () => (typeof location === "undefined" ? "" : (location.hash.match(/^#codigo=([0-9a-f]{32})$/i)?.[1] ?? "").toLowerCase());
let actual: string | undefined;

/** Código con el que se abrió el enlace. Sobrevive mientras la app siga abierta. */
export function codigoDelEnlace(): string {
  actual ??= leer();
  return actual;
}
export function recordarCodigo(codigo: string) {
  actual = codigo;
  if (location.hash) history.replaceState(null, "", location.pathname);
}
export const enlaceDeInvitacion = (codigo: string) => `${location.origin}/#codigo=${codigo}`;
