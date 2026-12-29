import { createClient } from "npm:@supabase/supabase-js@2";

// Crea una cuenta solo si trae un código vigente. La cuenta queda confirmada: el código ya prueba quién es.
const CORS = {
  "Access-Control-Allow-Origin": "https://finanzas-hogar-kappa-navy.vercel.app",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const responder = (datos: Record<string, string>) => Response.json(datos, { headers: CORS });

function llaveAdmin(): string {
  const directa = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (directa) return directa;
  const otras = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
  if (typeof otras.default === "string") return otras.default;
  throw new Error("Falta la clave administrativa");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return new Response("Método no permitido", { status: 405, headers: CORS });
  // Correo, contraseña y código caben de sobra en 2.000 letras.
  if (Number(req.headers.get("content-length") ?? 0) > 2_000) return new Response("Demasiado grande", { status: 413, headers: CORS });
  const texto = await req.text();
  if (texto.length > 2_000) return new Response("Demasiado grande", { status: 413, headers: CORS });
  let d;
  try { d = JSON.parse(texto); } catch { d = null; }
  const correo = typeof d?.correo === "string" ? d.correo.trim().toLowerCase() : "";
  const clave = typeof d?.clave === "string" ? d.clave : "";
  const codigo = typeof d?.codigo === "string" ? d.codigo.trim().toLowerCase() : "";
  if (!/^[0-9a-f]{32}$/.test(codigo)) return responder({ error: "El código no es válido o ya venció." });

  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, llaveAdmin(), { auth: { persistSession: false } });
  const { data: tipo, error } = await supabase.rpc("tipo_de_codigo", { p_codigo: codigo });
  if (error) {
    console.error("No se pudo revisar el código:", error.code);
    return responder({ error: "No se pudo revisar el código. Intenta de nuevo." });
  }
  if (!tipo) return responder({ error: "El código no es válido o ya venció." });
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(correo) || correo.length > 254) return responder({ error: "Revisa el correo." });
  if (clave.length < 12 || clave.length > 72) return responder({ error: "La contraseña debe tener entre 12 y 72 caracteres." });

  const r = await supabase.auth.admin.createUser({ email: correo, password: clave, email_confirm: true });
  if (r.error) {
    console.error("No se pudo crear la cuenta:", r.error.code);
    if (r.error.code === "email_exists") return responder({ error: "Ese correo ya tiene cuenta. Entra con tu contraseña." });
    if (r.error.code === "weak_password") return responder({ error: "Usa una contraseña más difícil." });
    return responder({ error: "No se pudo crear la cuenta. Ya puede haber dos cuentas en la app." });
  }
  if (tipo === "inicio") {
    const g = await supabase.rpc("gastar_codigo_inicial", { p_codigo: codigo });
    if (g.error || !g.data) {
      await supabase.auth.admin.deleteUser(r.data.user.id);
      return responder({ error: "El código no es válido o ya venció." });
    }
  }
  return responder({ tipo });
});
