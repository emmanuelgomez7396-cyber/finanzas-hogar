# Finanzas del hogar

App de gastos y finanzas para dos personas. Next.js y Supabase, basada en la guía v2.

## Base de datos

Proyecto de Supabase propio, sin otras apps.

- `supabase/migrations/`: toda la base de datos, con las 5 correcciones a la guía v2.
- `supabase/functions/finanzas-ingesta/`: recibe los correos. Se publica con `verify_jwt = false` porque valida su propia clave.
- `supabase/functions/finanzas-registro/`: crea las cuentas, solo con un código de un solo uso. También va con `verify_jwt = false`.
- `.env.production`: dirección del proyecto y clave publicable. Las dos son públicas; los permisos los decide la base de datos.

## Usar y probar

    npm install
    npm run dev
    npm test

`pruebas/recorrido.py` recorre la app como dos personas. Necesita Playwright, `node pruebas/servidor.mjs` y la app compilada con la URL `http://localhost:54321`, en el puerto 3111.

## Recuperar la contraseña

La app envía un enlace al correo de la cuenta. Quien lo abre pasa por la verificación en dos pasos y después escribe la contraseña nueva; Supabase rechaza el cambio si falta ese paso. Necesita dos ajustes en Supabase, Authentication:

- URL Configuration, Site URL: la dirección publicada de la app.
- Emails, SMTP Settings: un servidor de correo propio. El de Supabase solo escribe a los miembros de la organización.
