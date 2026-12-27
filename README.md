# Finanzas del hogar

App de gastos y finanzas para dos personas. Next.js y Supabase, basada en la guía v2.

## Dónde vive

Comparte el proyecto de Supabase con otra app, en esquemas propios: `finanzas` y `finanzas_privado`. No toca el esquema `public`.

- `supabase/migrations/20261226100000_finanzas.sql`: toda la base de datos, con las 5 correcciones a la guía v2.
- `supabase/functions/finanzas-ingesta/`: recibe los correos. Se publica con `verify_jwt = false` porque valida su propia clave.
- `.env.production`: dirección del proyecto y clave publicable. Las dos son públicas; los permisos los decide la base de datos.

El esquema `finanzas` debe estar en "Exposed schemas" de la Data API.

## Usar y probar

    npm install
    npm run dev
    npm test

`pruebas/recorrido.py` recorre la app como dos personas. Necesita Playwright, `node pruebas/servidor.mjs` y la app compilada con la URL `http://localhost:54321`, en el puerto 3111.
