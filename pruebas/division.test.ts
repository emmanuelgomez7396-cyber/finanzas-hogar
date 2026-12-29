import assert from "node:assert/strict";
import test from "node:test";
import { centros, contorno, cortes, cuadro, DURA_DIVISION } from "../lib/division.ts";

const trozos = (d: string) => d.split("M").length - 1;
const todos = (p: number) => Array(5).fill(p);

test("El campo empieza unido y termina en 6 casillas", () => {
  assert.equal(trozos(contorno(300, 50, todos(0))), 1);
  assert.equal(trozos(contorno(300, 50, todos(1))), 6);
  assert.equal(trozos(contorno(300, 50, [1, 1, 0.3, 0, 0])), 3);
});
test("El contorno nunca se sale del campo ni da valores inválidos", () => {
  for (const ancho of [240, 312, 400]) for (let t = 0; t <= DURA_DIVISION; t += 25) {
    const d = contorno(ancho, 50, cuadro(ancho, t).avance);
    assert.doesNotMatch(d, /NaN|undefined/);
    d.match(/-?[\d.]+/g)!.map(Number).forEach((v, i) => assert.ok(v >= 0 && v <= (i % 2 ? 50 : ancho), `${v} en ${t}`));
  }
});
test("Los puntos acaban en el centro de su casilla y los cortes se abren de izquierda a derecha", () => {
  const fin = cuadro(300, DURA_DIVISION);
  assert.deepEqual(fin.puntos, centros(300)); assert.deepEqual(fin.avance, todos(1)); assert.equal(fin.luz, null);
  const { avance } = cuadro(300, 700);
  assert.deepEqual(avance, [...avance].sort((a, b) => b - a)); assert.ok(avance[0] > avance[4]);
  assert.equal(cortes(300).length, 5);
});
