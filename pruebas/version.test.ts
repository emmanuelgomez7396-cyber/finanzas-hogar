import assert from "node:assert/strict";
import test from "node:test";
import { cambio } from "../lib/version.ts";

const pagina = (...f: string[]) => f.map((x) => `<script src="/_next/static/${x}"></script>`).join("");
test("Detecta una versión nueva solo si cambió algún archivo", () => {
  const abiertos = ["/_next/static/a1.js", "/_next/static/b1.css"];
  assert.equal(cambio(abiertos, pagina("a1.js", "b1.css", "otro.js")), false);
  assert.equal(cambio(abiertos, pagina("a2.js", "b1.css")), true);
  assert.equal(cambio(abiertos, "<h1>Error</h1>"), false);
});
