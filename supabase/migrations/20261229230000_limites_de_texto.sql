-- La app ya limita lo que se escribe, pero quien llame a la base sin pasar por ella no. Aquí se exige lo mismo.
alter table hogares add constraint nombre_razonable check (char_length(btrim(nombre)) between 1 and 60);
alter table miembros add constraint nombre_razonable check (char_length(btrim(nombre)) between 1 and 40);
alter table cuentas add constraint nombre_razonable check (char_length(btrim(nombre)) between 1 and 60);
alter table categorias
  add constraint nombre_razonable check (char_length(btrim(nombre)) between 1 and 60),
  add constraint icono_razonable check (char_length(icono) <= 40);
alter table metas
  add constraint nombre_razonable check (char_length(btrim(nombre)) between 1 and 60),
  add constraint objetivo_razonable check (objetivo < 100000000000);
alter table deudas
  add constraint nombre_razonable check (char_length(btrim(nombre)) between 1 and 60),
  add constraint montos_razonables check (monto_inicial < 100000000000 and saldo_real < 100000000000 and cuota < 100000000000 and tasa_ea < 1000);
alter table presupuestos add constraint tope_razonable check (tope < 100000000000);
alter table gastos_fijos add constraint monto_razonable check (monto < 100000000000);
alter table movimientos
  add constraint notas_razonables check (char_length(notas) <= 1000),
  add constraint ref_razonable check (char_length(ref_externa) <= 200);
alter table ingesta_alertas add constraint textos_razonables
  check (char_length(ref_externa) <= 200 and char_length(asunto_resumen) <= 200 and char_length(motivo) <= 200);

-- Nombres que aparecen en los correos de Bre-B: hasta 10, de 1 a 80 letras.
alter table privado.claves_ingesta add constraint nombres_razonables
  check (cardinality(nombres) <= 10 and char_length(array_to_string(nombres, '')) <= 800);
notify pgrst, 'reload schema';
