import { createClient } from "npm:@supabase/supabase-js@2";

// Entrega a cada persona su copia de seguridad. La pide el código que cada una instala en su Google Drive.
function llaveAdmin(): string {
  const directa = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (directa) return directa;
  const otras = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
  if (typeof otras.default === "string") return otras.default;
  throw new Error("Falta la clave administrativa");
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Método no permitido", { status: 405 });
  // La clave la crea cada persona en la app; en la base de datos solo está su huella.
  const clave = req.headers.get("x-copia-token") ?? "";
  if (!/^[0-9a-f]{64}$/.test(clave)) return new Response("No autorizado", { status: 401 });
  const d = await req.json().catch(() => null);
  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, llaveAdmin(), { auth: { persistSession: false } });

  // Primero se pide la copia; cuando ya está en Drive, se confirma.
  const { data, error } = await supabase.rpc(d?.guardada === true ? "confirmar_copia" : "copia_de_clave", { p_clave: clave });
  if (error) {
    console.error("No se pudo hacer la copia:", error.code);
    return new Response("Error al hacer la copia", { status: 500 });
  }
  if (!data) return new Response("No autorizado", { status: 401 });
  return Response.json(data, { headers: { "Cache-Control": "no-store" } });
});
