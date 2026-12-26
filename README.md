# Finanzas del hogar

App de gastos y finanzas para dos personas. Next.js y Supabase, basada en la guía v2.

## Qué cambió frente a la guía

Corregido en `20261226000100_correcciones.sql`, `parser.ts` y el script de Gmail:

1. Un reembolso mayor que los gastos del periodo sí suma en "Queda".
2. El reparto exige nombrar a cada persona una sola vez, para que siempre sume 100 %.
3. Una liquidación puede saldar un periodo ya cerrado (`liquida_fecha`).
4. y 5. El correo solo entra si Gmail confirma (DMARC) el dominio exacto de BBVA del remitente.

Agregado en `20261226000200_automatizacion.sql`:

- `me_pagaron` abre el periodo y registra el ingreso en un solo paso.
- La base de datos exige el segundo paso a quien lo tenga activo.
- Cada persona crea la clave de su correo desde la app. Reemplaza el secreto `INGESTA_PERSONAS`: en la base solo queda la huella.

La app habla directo con Supabase con la clave publicable; los permisos los decide la base de datos.

## Conectar

1. Aplicar en orden los tres archivos de `supabase/migrations/` en un proyecto nuevo.
2. Publicar la función `ingesta` con `verify_jwt = false` (valida su propia clave).
3. Copiar `.env.example` como `.env.local` y completarlo con la URL y la clave publicable.
4. Cuando los dos tengan cuenta, desactivar los registros nuevos en Supabase Auth.

## Usar y probar

    npm install
    npm run dev
    npm test

`pruebas/recorrido.py` recorre la app como dos personas. Necesita Playwright, `node pruebas/servidor.mjs` y la app compilada con la URL `http://localhost:54321`, en el puerto 3111.
