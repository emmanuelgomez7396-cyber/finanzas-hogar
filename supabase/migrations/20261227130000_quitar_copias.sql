-- Se quitan las copias de seguridad: la opción se retiró de la app.
drop function crear_clave_copia(), estado_copia(), copia_de_clave(text), confirmar_copia(text), restaurar_copia(jsonb, boolean);
drop table privado.claves_copia;
notify pgrst, 'reload schema';
