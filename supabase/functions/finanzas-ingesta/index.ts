import { createClient } from "npm:@supabase/supabase-js@2";
import { type Correo, leerCorreo } from "./parser.ts";

type Persona = { user_id: string; hogar_id: string; nombres: string[] };

const env = (n: string) => {
  const v = Deno.env.get(n);
  if (!v) throw new Error(`Falta la variable ${n}`);
  return v;
};

function obtenerLlaveAdmin(): string {
  const directa = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (directa) return directa;
  const jsonKeys = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (jsonKeys) {
    const parsed = JSON.parse(jsonKeys);
    if (typeof parsed?.default === "string") return parsed.default;
  }
  throw new Error("Falta clave administrativa de Supabase en secretos");
}

const esCorreo = (c: unknown): c is Correo =>
  typeof c === "object" && c !== null &&
  ["id", "from", "subject", "body"].every((k) => typeof (c as Record<string, unknown>)[k] === "string") &&
  /^[\w-]{1,200}$/.test((c as Correo).id);

const MAXIMO = 2_000_000;

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Método no permitido", { status: 405 });
  const rawLen = Number(req.headers.get("content-length") ?? "0");
  if (rawLen > MAXIMO) return new Response("Payload demasiado grande", { status: 413 });

  // La clave la crea cada persona en la app; en la base de datos solo está su huella.
  const clave = req.headers.get("x-ingesta-token") ?? "";
  if (!/^[0-9a-f]{64}$/.test(clave)) return new Response("No autorizado", { status: 401 });
  const supabase = createClient(env("SUPABASE_URL"), obtenerLlaveAdmin());
  const hallada = await supabase.rpc("persona_de_clave", { p_clave: clave });
  if (hallada.error) {
    console.error("No se pudo validar la clave:", hallada.error.code, hallada.error.message);
    return new Response("Error al validar", { status: 500 });
  }
  const persona = (hallada.data as Persona[])[0];
  if (!persona) return new Response("No autorizado", { status: 401 });

  // El tamaño declarado puede faltar o mentir: se mide lo que llegó.
  const texto = await req.text();
  if (texto.length > MAXIMO) return new Response("Payload demasiado grande", { status: 413 });
  let datos;
  try { datos = JSON.parse(texto); } catch { datos = null; }
  const correos = datos?.correos;
  if (!Array.isArray(correos) || correos.length > 100 || !correos.every(esCorreo)) {
    return new Response("Formato inválido", { status: 400 });
  }

  const leidos = correos.map((c) => leerCorreo(c, persona.nombres));
  const noLeidos = correos.filter((_, i) => !leidos[i]);
  const sinLeer = noLeidos.map((c) => c.id);
  const validos = leidos.filter((m) => m !== null);

  let nuevos = 0;
  if (validos.length > 0) {
    const filas = validos.map((m) => ({
      ...m, user_id: persona.user_id, hogar_id: persona.hogar_id,
      fuente: "bbva", revisado: false, es_privado: true,
    }));
    const { data, error } = await supabase.from("movimientos")
      .upsert(filas, { onConflict: "user_id,fuente,ref_externa", ignoreDuplicates: true })
      .select("id");
    if (error) {
      console.error("No se pudo guardar:", error.code, error.message);
      return new Response("Error al guardar", { status: 500 });
    }
    nuevos = data.length;
    // Si antes no se pudo leer y ahora sí, el aviso sobra.
    await supabase.from("ingesta_alertas").update({ resuelta: true })
      .eq("user_id", persona.user_id).in("ref_externa", validos.map((m) => m.ref_externa));
  }

  if (noLeidos.length > 0) {
    // Deja la forma del texto en los registros, sin letras ni números reales.
    for (const c of noLeidos) {
      const t = c.body.replace(/\s+/g, " ");
      const i = Math.max(0, t.search(/fecha|realizaste|valor/i));
      console.warn("Correo no leído:", t.slice(i, i + 200).replace(/\d/g, "9").replace(/\p{L}/gu, "x"));
    }
    const alertas = noLeidos.map((c) => ({
      hogar_id: persona.hogar_id,
      user_id: persona.user_id,
      ref_externa: c.id,
      asunto_resumen: c.subject.slice(0, 100),
      motivo: "Formato de correo no reconocido",
    }));
    const { error } = await supabase.from("ingesta_alertas")
      .upsert(alertas, { onConflict: "user_id,ref_externa", ignoreDuplicates: true });
    if (error) {
      console.error("No se pudo guardar la alerta:", error.code, error.message);
      return new Response("Error al guardar", { status: 500 });
    }
  }

  return Response.json({ nuevos, sinLeer });
});
