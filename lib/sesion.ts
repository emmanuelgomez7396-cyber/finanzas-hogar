// Supabase renueva la sesión sin límite. Aquí caduca a los 30 días de escribir la contraseña.
const MAXIMO = 30 * 24 * 60 * 60;

/** La hora de entrada viene en "amr", dentro del token, y renovarlo no la cambia. Sin ella, se da por vencida. */
export function sesionVencida(token: string, ahora = Date.now()): boolean {
  try {
    const { amr } = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    const horas = (amr as { method: string; timestamp: number }[]).filter((a) => !/^(totp$|mfa\/)/.test(a.method)).map((a) => a.timestamp);
    return !(ahora / 1000 - Math.max(...horas) <= MAXIMO);
  } catch { return true; }
}
