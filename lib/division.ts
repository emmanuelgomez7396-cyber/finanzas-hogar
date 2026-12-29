// Geometría del campo que se divide en 6 casillas (y se vuelve a unir). Todo en píxeles.
export const CASILLAS = 6;
export const ESPACIO = 8;
const RADIO = 12;
const n = (v: number) => Math.round(v * 100) / 100;

/** Centro de cada casilla ya separada. */
export const centros = (ancho: number) => {
  const c = (ancho - ESPACIO * (CASILLAS - 1)) / CASILLAS;
  return Array.from({ length: CASILLAS }, (_, i) => n(i * (c + ESPACIO) + c / 2));
};
/** Centro de los cortes entre casillas. */
export const cortes = (ancho: number) => centros(ancho).slice(1).map((x, i) => n((x + centros(ancho)[i]) / 2));

/**
 * Contorno del campo. `avance` trae un valor por corte: 0 unido, 0,5 los bordes se tocan en la mitad, 1 separado.
 * Hasta 0,5 el borde se hunde arriba y abajo; desde ahí se abre el espacio y se redondean las esquinas.
 */
export function contorno(ancho: number, alto: number, avance: readonly number[]): string {
  const xs = cortes(ancho);
  // Cada lado de un corte: dónde queda el borde y cuánto baja la curva.
  const lado = (i: number) => {
    const p = avance[i], abre = Math.max(0, p * 2 - 1);
    return { x: xs[i], mitad: (ESPACIO / 2) * abre, baja: p < 0.5 ? alto * p : alto / 2 + (RADIO - alto / 2) * abre };
  };
  const grupos: number[][] = [[]];
  avance.forEach((p, i) => (p >= 0.5 ? grupos.push([]) : grupos.at(-1)!.push(i)));
  let primero = 0;
  return grupos.map((hundidos) => {
    const ultimo = primero + hundidos.length; // Corte donde termina este trozo.
    const a = primero > 0 ? lado(primero - 1) : { x: 0, mitad: 0, baja: RADIO };
    const b = ultimo < avance.length ? lado(ultimo) : { x: ancho, mitad: 0, baja: RADIO };
    primero = ultimo + 1;
    const iz = a.x + a.mitad, de = b.x - b.mitad, k = 0.45;
    const arriba = hundidos.map((i) => { const { x, baja: y } = lado(i); return `L${n(x - RADIO)} 0C${n(x - RADIO * k)} 0 ${n(x)} ${n(y * k)} ${n(x)} ${n(y)}C${n(x)} ${n(y * k)} ${n(x + RADIO * k)} 0 ${n(x + RADIO)} 0`; });
    const abajo = hundidos.map((i) => { const { x, baja: y } = lado(i); return `L${n(x + RADIO)} ${alto}C${n(x + RADIO * k)} ${alto} ${n(x)} ${n(alto - y * k)} ${n(x)} ${n(alto - y)}C${n(x)} ${n(alto - y * k)} ${n(x - RADIO * k)} ${alto} ${n(x - RADIO)} ${alto}`; }).reverse();
    return `M${n(iz + RADIO)} 0${arriba.join("")}L${n(de - RADIO)} 0C${n(de - RADIO * k)} 0 ${n(de)} ${n(b.baja * k)} ${n(de)} ${n(b.baja)}L${n(de)} ${n(alto - b.baja)}C${n(de)} ${n(alto - b.baja * k)} ${n(de - RADIO * k)} ${alto} ${n(de - RADIO)} ${alto}${abajo.join("")}L${n(iz + RADIO)} ${alto}C${n(iz + RADIO * k)} ${alto} ${n(iz)} ${n(alto - a.baja * k)} ${n(iz)} ${n(alto - a.baja)}L${n(iz)} ${n(a.baja)}C${n(iz)} ${n(a.baja * k)} ${n(iz + RADIO * k)} 0 ${n(iz + RADIO)} 0Z`;
  }).join("");
}

const entre = (v: number) => Math.min(1, Math.max(0, v));
const suave = (v: number) => 1 - (1 - entre(v)) ** 3;
export const DURA_DIVISION = 1150;

/** Cuadro de la división a los `t` ms: puntos que se reparten, luz que recorre el campo y cortes que se abren a su paso. */
export function cuadro(ancho: number, t: number) {
  const luz = (t - 420) / 480; // 0 a 1: recorrido de la luz.
  return {
    puntos: centros(ancho).map((x, i) => { const de = 18 + i * 10; return n(de + (x - de) * suave((t - i * 22) / 340)); }),
    luz: luz > 0 && luz < 1 ? n(luz * ancho) : null,
    avance: cortes(ancho).map((x) => entre((t - 420 - (x / ancho) * 480) / 230)),
  };
}
