/** Mensaje para la persona. Lo que no se reconoce no se muestra: puede nombrar tablas o reglas internas. */
export function traducir(m: string, codigo = ""): string {
  if (/fetch|network|load failed/i.test(m)) return "No hay conexión. Revisa tu internet e intenta de nuevo.";
  if (/invalid login/i.test(m)) return "El correo o la contraseña no coinciden.";
  if (/already registered/i.test(m)) return "Ese correo ya tiene cuenta. Entra con tu contraseña.";
  if (/signups? not allowed|signup.*disabled/i.test(m)) return "Los registros están cerrados.";
  if (/database error saving new user|registro_cerrado/i.test(m)) return "Los registros están cerrados.";
  if (/email not confirmed/i.test(m)) return "Confirma tu correo con el enlace que te enviamos y vuelve a entrar.";
  if (/different from the old password/i.test(m)) return "Esa es tu contraseña actual. Escribe una nueva o vuelve a entrar con ella.";
  if (/session missing|session.*not (found|exist)/i.test(m)) return "La sesión venció. Pide otro enlace.";
  if (/address not authorized|sending recovery email/i.test(m)) return "No se pudo enviar el correo. Falta configurar el envío.";
  if (/only request this after/i.test(m)) return "Acabas de pedir un enlace. Espera un minuto.";
  if (/password should/i.test(m)) return "Usa una contraseña más larga.";
  if (/invalid.*(totp|code)/i.test(m)) return "El código no es correcto. Escribe el que ves ahora en tu app.";
  if (/rate limit/i.test(m)) return "Demasiados intentos. Espera unos minutos.";
  if (/duplicate key/i.test(m)) return "Eso ya existe.";
  if (codigo === "P0001") return m; // Mensajes escritos para la persona en las funciones de la base.
  if (codigo === "42501") return "No tienes permiso para hacer ese cambio.";
  if (/^(22|23)/.test(codigo)) return "Un dato no es válido. Revísalo e intenta de nuevo.";
  return "No se pudo completar. Intenta de nuevo.";
}
