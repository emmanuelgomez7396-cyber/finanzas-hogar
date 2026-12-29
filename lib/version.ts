// Una pestaña que queda abierta sigue con el código viejo después de publicar. Aquí se detecta y se recarga.
const ARCHIVO = /\/_next\/static\/[^"'\\\s?]+\.(?:js|css)/g;
const CLAVE = "recargada";

/** Hay versión nueva si la página publicada ya no usa alguno de los archivos con los que abrió esta. */
export function cambio(abiertos: readonly string[], publicada: string): boolean {
  const nuevos = new Set(publicada.match(ARCHIVO) ?? []);
  return nuevos.size > 0 && abiertos.some((a) => !nuevos.has(a));
}

const abiertos = typeof document === "undefined" ? [] : [...document.querySelectorAll("script[src],link[rel=stylesheet]")].flatMap((e) => (e.getAttribute("src") ?? e.getAttribute("href") ?? "").match(ARCHIVO) ?? []);

// No se recarga si hay algo abierto o escrito: se perdería.
const ocupada = () => Boolean(document.querySelector("dialog[open]")) || [...document.querySelectorAll<HTMLInputElement>("input:not([type=checkbox]):not([type=radio]),textarea")].some((c) => c.value || c === document.activeElement);

/** Recarga si se publicó una versión nueva. Como mucho una vez por minuto, para no quedar en un ciclo. */
export async function actualizar() {
  try {
    if (!abiertos.length || ocupada() || Date.now() - Number(sessionStorage.getItem(CLAVE) ?? 0) < 60_000) return;
    const r = await fetch("/", { cache: "no-store" });
    if (!r.ok || !cambio(abiertos, await r.text()) || ocupada()) return;
    sessionStorage.setItem(CLAVE, String(Date.now()));
    location.reload();
  } catch {} // Sin internet: se intenta la próxima vez.
}
