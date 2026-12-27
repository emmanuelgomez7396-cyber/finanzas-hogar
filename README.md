# Finanzas del hogar

App de gastos y finanzas para dos personas. Next.js y Supabase, basada en la guía v2.

## Base de datos

Proyecto de Supabase propio, sin otras apps.

- `supabase/migrations/`: toda la base de datos, con las 5 correcciones a la guía v2.
- `supabase/functions/finanzas-ingesta/`: recibe los correos. Se publica con `verify_jwt = false` porque valida su propia clave.
- `supabase/functions/finanzas-registro/`: crea las cuentas, solo con un código de un solo uso. También va con `verify_jwt = false`.
- `supabase/functions/finanzas-copia/`: entrega a cada persona su copia de seguridad, que guarda `public/copia-script.txt` en su Drive. Se publica con `verify_jwt = false` porque valida su propia clave.
- `.env.production`: dirección del proyecto y clave publicable. Las dos son públicas; los permisos los decide la base de datos.

## Usar y probar

    npm install
    npm run dev
    npm test

`pruebas/recorrido.py` recorre la app como dos personas. Necesita Playwright, `node pruebas/servidor.mjs` y la app compilada con la URL `http://localhost:54321`, en el puerto 3111.
