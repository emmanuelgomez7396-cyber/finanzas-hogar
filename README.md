# Finanzas del hogar

App de gastos y finanzas para dos personas. Next.js y Supabase, basada en la guía v2.

## Base de datos

Sin conectar. Necesita un proyecto de Supabase:

1. Aplicar `supabase/migrations/20261226100000_finanzas.sql`. Usa esquemas propios (`finanzas` y `finanzas_privado`) y no toca `public`.
2. Publicar `supabase/functions/finanzas-ingesta/` con `verify_jwt = false`, porque valida su propia clave.
3. Agregar `finanzas` en "Exposed schemas" de la Data API.
4. Completar las dos variables de `.env.example` con la dirección y la clave publicable.

## Usar y probar

    npm install
    npm run dev
    npm test

`pruebas/recorrido.py` recorre la app como dos personas. Necesita Playwright, `node pruebas/servidor.mjs` y la app compilada con la URL `http://localhost:54321`, en el puerto 3111.
