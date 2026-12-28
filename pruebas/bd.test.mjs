import { test } from "node:test";
import assert from "node:assert/strict";
import { crearBase, A, B, C } from "./base.mjs";
const base = () => crearBase();
const res = async (q, f) => { const r = (await q(`select * from resumen_del_periodo('${f}')`))[0]; return r && [+r.entro, +r.salio, +r.ahorrado, +r.queda]; };
const claras = async (q, f) => (await q(`select * from cuentas_claras('${f}')`)).map((r) => +r.diferencia);

test("privacidad: 'Solo mío' no se ve ni suma", async () => {
  const { db, q, como } = await base();
  await db.exec(`insert into movimientos(descripcion,monto,tipo,fecha) values('regalo',90000,'gasto','2027-01-05')`);
  await como(B);
  assert.equal((await q(`select 1 from movimientos`)).length, 0);
  assert.deepEqual(await res(q, "2027-01-10"), [0, 0, 0, 800000]);
});
test("extraños: no ven nada; código de un uso; no entra un tercero", async () => {
  const { q, como, codigo } = await base();
  const nuevo = (await q(`select crear_invitacion() c`))[0].c;
  await como(C);
  for (const t of ["hogares", "miembros", "movimientos", "categorias", "periodos", "resumen_del_periodo('2027-01-10')"]) assert.equal((await q(`select 1 from ${t}`)).length, 0);
  await assert.rejects(q(`select unirse_a_hogar('${codigo}','x')`), /inválido/);
  await assert.rejects(q(`select unirse_a_hogar('${nuevo}','x')`), /2 integrantes/);
});
test("sin sesión: todo cerrado", async () => {
  const { db, q } = await base();
  await db.exec("set role anon");
  for (const s of ["select * from movimientos", "select * from resumen_del_periodo('2027-01-01')", "select crear_hogar('a','b')", "select * from ingesta_alertas"]) await assert.rejects(q(s), /permission denied/);
});
test("edición compartida: el otro edita, pero no la vuelve privada, no la borra ni cambia el dueño", async () => {
  const { db, q, como } = await base();
  await db.exec(`insert into movimientos(descripcion,monto,tipo,fecha,es_privado) values('m',1000,'gasto','2027-01-05',false)`);
  await como(B);
  await db.exec(`update movimientos set monto=2000`);
  const m = (await q(`select monto,actualizado_por from movimientos`))[0];
  assert.deepEqual([+m.monto, m.actualizado_por], [2000, B]);
  await assert.rejects(q(`update movimientos set es_privado=true`), /row-level/);
  await assert.rejects(q(`update movimientos set user_id='${B}'`), /permission denied/);
  await db.exec(`delete from movimientos`);
  assert.equal((await q(`select 1 from movimientos`)).length, 1);
});
test("la transferencia no cambia Queda", async () => {
  const { db, q } = await base();
  await db.exec(`insert into movimientos(descripcion,monto,tipo,fecha,es_privado) values('t',50000,'transferencia','2027-01-05',false)`);
  assert.deepEqual(await res(q, "2027-01-10"), [0, 0, 0, 800000]);
});
test("periodos de pago a pago", async () => {
  const { db, q } = await base();
  await db.exec(`insert into movimientos(descripcion,monto,tipo,fecha,es_privado) values('a',150000,'gasto','2027-01-25',false),('sueldo',4000000,'ingreso','2027-01-26',false),('b',100000,'gasto','2027-01-26',false)`);
  assert.deepEqual(await res(q, "2027-01-25"), [0, 150000, 0, 650000]);
  assert.deepEqual(await res(q, "2027-02-10"), [4000000, 100000, 0, 3900000]);
  assert.equal(await res(q, "2026-12-01"), undefined);
});
test("reembolso resta del gasto sin inflar lo que entró; sin tope no hay porcentaje", async () => {
  const { db, q, cat } = await base();
  await db.exec(`insert into movimientos(descripcion,monto,tipo,fecha,es_privado,categoria_id,es_reembolso) values('g',100000,'gasto','2027-01-05',false,'${cat}',false),('r',30000,'ingreso','2027-01-06',false,'${cat}',true)`);
  assert.deepEqual(await res(q, "2027-01-10"), [0, 70000, 0, 730000]);
  const p = (await q(`select * from presupuesto_del_periodo('2027-01-10')`))[0];
  assert.deepEqual([+p.gastado, p.tope, p.porcentaje_uso], [70000, null, null]);
});
test("liquidar deja ambos en $0 sin mover Queda", async () => {
  const { db, q, como } = await base();
  await db.exec(`insert into movimientos(descripcion,monto,tipo,fecha,es_privado) values('a',300000,'gasto','2027-01-05',false)`);
  await como(B);
  await db.exec(`insert into movimientos(descripcion,monto,tipo,fecha,es_privado) values('b',100000,'gasto','2027-01-06',false)`);
  assert.deepEqual(await claras(q, "2027-01-10"), [100000, -100000]);
  const antes = await res(q, "2027-01-10");
  await db.exec(`insert into movimientos(descripcion,monto,tipo,fecha,es_privado,es_liquidacion,contraparte_id) values('s',100000,'transferencia','2027-01-10',false,true,'${A}')`);
  assert.deepEqual(await claras(q, "2027-01-10"), [0, 0]);
  assert.deepEqual(await res(q, "2027-01-10"), antes);
});
test("el mismo correo no se duplica", async () => {
  const { db, q, h } = await base();
  await db.exec("reset role;set role service_role");
  for (let i = 0; i < 2; i++) await db.exec(`insert into movimientos(hogar_id,user_id,descripcion,monto,tipo,fuente,ref_externa) values('${h}','${B}','x',1,'gasto','bbva','m1') on conflict(user_id,fuente,ref_externa) do nothing`);
  assert.equal((await q(`select 1 from movimientos`)).length, 1);
});
test("reparto: rechaza lo que no suma 100", async () => {
  const { q } = await base();
  await assert.rejects(q(`select actualizar_porcentajes_hogar('[{"user_id":"${A}","porcentaje":60},{"user_id":"${B}","porcentaje":50}]')`), /sumar/);
});
// ---- Casos que la guía v2 no cubría ----
test("reembolso mayor que el gasto del periodo: la plata sí debe contar", async () => {
  const { db, q } = await base();
  await db.exec(`insert into movimientos(descripcion,monto,tipo,fecha,es_privado,es_reembolso) values('devuelven compra vieja',200000,'ingreso','2027-01-06',false,true)`);
  assert.equal((await res(q, "2027-01-10"))[3], 1000000);
});
test("reparto con persona repetida o ajena: debe rechazarse", async () => {
  const { q } = await base();
  for (const otra of [A, C]) await assert.rejects(q(`select actualizar_porcentajes_hogar('[{"user_id":"${A}","porcentaje":70},{"user_id":"${otra}","porcentaje":30}]')`));
  const s = (await q(`select sum(porcentaje) s from miembros`))[0].s;
  assert.equal(+s, 100);
});
test("saldar un periodo ya cerrado: el viejo queda en $0 y el nuevo no se altera", async () => {
  const { db, q, como } = await base();
  await db.exec(`insert into movimientos(descripcion,monto,tipo,fecha,es_privado) values('a',200000,'gasto','2027-01-05',false)`);
  await como(B);
  const extra = [",liquida_fecha", ",'2027-01-25'"];
  await db.exec(`insert into movimientos(descripcion,monto,tipo,fecha,es_privado,es_liquidacion,contraparte_id${extra[0]}) values('s',100000,'transferencia','2027-01-27',false,true,'${A}'${extra[1]})`);
  assert.deepEqual([await claras(q, "2027-01-25"), await claras(q, "2027-01-27")], [[0, 0], [0, 0]]);
});

test("Me pagaron: abre el periodo y registra el pago en un solo paso", async () => {
  const { db, q } = await base();
  await db.exec(`select me_pagaron(4400000,'2027-02-24',150000)`);
  assert.deepEqual(await res(q, "2027-03-01"), [4400000, 0, 0, 4550000]);
  await assert.rejects(q(`select me_pagaron(1,'2027-02-24')`), /Ya hay un periodo/);
  await assert.rejects(q(`select me_pagaron(-5,'2027-03-24')`), /check/);
  assert.equal((await q(`select 1 from periodos where inicio='2027-03-24'`)).length, 0);
});
test("dos pasos: con la verificación activa, la sola contraseña no abre nada", async () => {
  const { db, q } = await base();
  await db.exec(`insert into movimientos(descripcion,monto,tipo,fecha) values('m',1000,'gasto','2027-01-05');reset role;insert into auth.mfa_factors(user_id,status) values('${A}','verified');set role authenticated`);
  for (const t of ["movimientos", "hogares", "periodos"]) assert.equal((await q(`select 1 from ${t}`)).length, 0);
  await db.exec(`delete from movimientos;set test.aal='aal2'`);
  assert.equal((await q(`select 1 from movimientos`)).length, 1);
});
test("clave del correo: identifica a la persona, se anula al crear otra y nadie más la consulta", async () => {
  const { db, q, como } = await base();
  const k1 = (await q(`select crear_clave_ingesta(array['ANA EJEMPLO']) k`))[0].k;
  const k2 = (await q(`select crear_clave_ingesta(array['ANA EJEMPLO']) k`))[0].k;
  assert.match(k2, /^[0-9a-f]{64}$/);
  await assert.rejects(q(`select * from persona_de_clave('${k2}')`), /permission denied/);
  await assert.rejects(q(`select * from privado.claves_ingesta`), /permission denied/);
  await como(B);
  await q(`select crear_clave_ingesta(array['LUIS EJEMPLO'])`);
  await db.exec("reset role;set role service_role");
  assert.equal((await q(`select 1 from persona_de_clave('${k1}')`)).length, 0);
  const p = (await q(`select * from persona_de_clave('${k2}')`))[0];
  assert.deepEqual([p.user_id, p.nombres.sort()], [A, ["ANA EJEMPLO", "LUIS EJEMPLO"]]);
});
test("tarjeta por pagar baja con el pago, y el pago no cuenta como gasto", async () => {
  const { db, q } = await base();
  const t = (await q(`insert into cuentas(nombre,clase) values('Tarjeta','credito') returning id`))[0].id;
  await db.exec(`insert into movimientos(descripcion,monto,tipo,fecha,es_privado,cuenta_id) values('c',620000,'gasto','2027-01-05',false,'${t}'),('pago',500000,'transferencia','2027-01-06',false,'${t}')`);
  assert.equal(+(await q(`select tarjeta_por_pagar() v`))[0].v, 120000);
  assert.deepEqual(await res(q, "2027-01-10"), [0, 620000, 0, 180000]);
});

test("con dos cuentas confirmadas se cierra el registro", async () => {
  const { db, q } = await base();
  await db.exec("reset role;update auth.users set email_confirmed_at=now() where id in (select id from auth.users limit 2)");
  await assert.rejects(q("insert into auth.users(id) values(gen_random_uuid())"), /REGISTRO_CERRADO/);
});
test("gastos fijos: pendientes, pagados y solo como gasto compartido", async () => {
  const { db, q, como } = await base();
  const id = (await q(`insert into gastos_fijos(nombre,monto,dia_pago) values('Arriendo',1200000,5) returning id`))[0].id;
  const estado = async (f) => (await q(`select pagado,pagado_por from fijos_del_periodo('${f}')`))[0];
  assert.equal(+(await estado("2027-01-10")).pagado, 0);
  await como(B);
  await assert.rejects(q(`insert into movimientos(descripcion,monto,tipo,fecha,es_privado,gasto_fijo_id) values('a',1,'gasto','2027-01-05',true,'${id}')`), /no corresponde/);
  await db.exec(`insert into movimientos(descripcion,monto,tipo,fecha,es_privado,gasto_fijo_id) values('Arriendo',1200000,'gasto','2027-01-05',false,'${id}')`);
  assert.deepEqual([+(await estado("2027-01-10")).pagado, (await estado("2027-01-10")).pagado_por, +(await estado("2027-01-27")).pagado], [1200000, B, 0]);
  await como(C);
  assert.equal((await q("select 1 from gastos_fijos")).length, 0);
  await como(A);
  await db.exec(`delete from gastos_fijos`);
  assert.equal((await q("select 1 from movimientos")).length, 1);
});
test("gráficas: cada quien ve lo suyo y lo compartido, con reembolsos restados", async () => {
  const { db, q, como } = await base();
  await db.exec(`insert into movimientos(descripcion,monto,tipo,fecha,es_privado,es_reembolso) values('a',100,'gasto','2027-01-05',false,false),('p',50,'gasto','2027-01-05',true,false),('r',30,'ingreso','2027-01-05',false,true),('t',999,'transferencia','2027-01-05',false,false)`);
  const suma = async () => (await q(`select gastos_agrupados('2027-01-01','2027-01-26') j`))[0].j.map((x) => [x.privado, +x.neto]).sort();
  assert.deepEqual(await suma(), [[false, 70], [true, 50]]);
  await como(B);
  assert.deepEqual(await suma(), [[false, 70]]);
  await db.exec("set role anon");
  await assert.rejects(q("select gastos_agrupados(null,null)"), /permission denied/);
});

test("gastos fijos propios: solo su dueño los ve, y el pago queda privado", async () => {
  const { db, q, como } = await base();
  const id = (await q(`insert into gastos_fijos(nombre,monto,dueno_id) values('Gimnasio',110000,'${A}') returning id`))[0].id;
  const del = (await q(`insert into gastos_fijos(nombre,monto) values('Arriendo',1000) returning id`))[0].id;
  const pago = (priv, f) => `insert into movimientos(descripcion,monto,tipo,fecha,es_privado,gasto_fijo_id) values('g',110000,'gasto','2027-01-05',${priv},'${f}')`;
  await assert.rejects(q(pago(false, id)), /no corresponde/);
  await db.exec(pago(true, id));
  await assert.rejects(q(`update movimientos set es_privado=false`), /no corresponde/);
  await assert.rejects(q(`update gastos_fijos set dueno_id=null`), /permission denied/);
  await como(B);
  assert.deepEqual((await q(`select nombre from fijos_del_periodo('2027-01-10')`)).map((x) => x.nombre), ["Arriendo"]);
  await assert.rejects(q(pago(true, id)), /no corresponde/);
  await assert.rejects(q(`insert into gastos_fijos(nombre,monto,dueno_id) values('x',1,'${A}')`), /row-level/);
  await db.exec(`update gastos_fijos set monto=5; delete from gastos_fijos where id='${id}'; update gastos_fijos set nombre='Arriendo' where id='${del}'`);
  await como(A);
  assert.deepEqual((await q(`select nombre,monto,pagado from fijos_del_periodo('2027-01-10') order by nombre`)).map((x) => [x.nombre, +x.monto, +x.pagado]), [["Arriendo", 5, 0], ["Gimnasio", 110000, 110000]]);
  assert.deepEqual(await res(q, "2027-01-10"), [0, 0, 0, 800000]);
});

test("categorías recordadas: la última del comercio, sin mostrar las privadas del otro", async () => {
  const { db, q, como, h: hogar } = await base();
  await db.exec(`insert into categorias(nombre) values('Una prueba'),('Otra prueba')`);
  const [c1, c2] = (await q(`select id from categorias where nombre like '%prueba' order by nombre`)).map((x) => x.id);
  // La fecha de edición la pone la base de datos: solo la prueba puede fijarla, como administradora.
  const pon = async (d, c, priv, h, u = A) => {
    await db.exec(`reset role;insert into movimientos(user_id,hogar_id,descripcion,monto,tipo,fecha,es_privado,categoria_id,actualizado_en) values('${u}','${hogar}','${d}',1,'gasto','2027-01-05',${priv},'${c}','2027-01-05 ${h}:00')`);
    await como(u);
  };
  await pon("TIENDA", c1, false, 10); await pon("tienda ", c2, false, 11); await pon("Regalo", c1, true, 10);
  const ver = async () => Object.fromEntries((await q("select * from categorias_recordadas()")).map((x) => [x.comercio, x.categoria_id]));
  assert.deepEqual(await ver(), { tienda: c2, regalo: c1 });
  await como(B);
  assert.deepEqual(await ver(), { tienda: c2 });
  await pon("Tienda", c1, true, 9, B);
  assert.deepEqual(await ver(), { tienda: c1 });
});

test("histórico: suma por mes calendario, sin traslados y sin mostrar lo privado del otro", async () => {
  const { db, q, como } = await base();
  await db.exec(`insert into movimientos(descripcion,monto,tipo,fecha,es_privado,es_reembolso,revisado) values
    ('dic',70,'gasto','2026-12-31',true,false,true),('sueldo',1000,'ingreso','2027-01-31',false,false,true),('g',300,'gasto','2027-01-01',false,false,true),('p',50,'gasto','2027-01-31',true,false,false),
    ('dev',30,'ingreso','2027-01-10',false,true,true),('a',200,'ahorro','2027-01-12',false,false,true),('t',999,'transferencia','2027-01-12',false,false,true),('feb',5,'gasto','2027-02-01',false,false,true)`);
  const ver = async () => (await q(`select to_char(mes,'YYYY-MM') mes,privado,entro,gastos,ahorro,movimientos n,por_revisar r from resumen_por_mes() order by mes,privado`)).map((x) => [x.mes, x.privado, +x.entro, +x.gastos, +x.ahorro, x.n, x.r]);
  const comun = [["2027-01", false, 1000, 270, 200, 5, 0], ["2027-02", false, 0, 5, 0, 1, 0]];
  assert.deepEqual(await ver(), [["2026-12", true, 0, 70, 0, 1, 0], comun[0], ["2027-01", true, 0, 50, 0, 1, 1], comun[1]]);
  await como(B);
  assert.deepEqual(await ver(), comun);
  await como(C);
  assert.deepEqual(await ver(), []);
  await db.exec("set role anon");
  await assert.rejects(q("select * from resumen_por_mes()"), /permission denied/);
});

test("liquidación: solo la cambia quien la registró", async () => {
  const { db, q, como } = await base();
  await db.exec(`insert into movimientos(descripcion,monto,tipo,fecha,es_privado,es_liquidacion,contraparte_id) values('pago',50000,'transferencia','2027-01-06',false,true,'${B}')`);
  await como(B);
  assert.equal((await q(`update movimientos set monto=1 returning id`)).length, 0);
  await como(A);
  assert.equal((await q(`update movimientos set monto=60000 returning id`)).length, 1);
});
test("fechas y montos fuera de rango se rechazan", async () => {
  const { q } = await base();
  for (const [m, f] of [["'NaN'", "2027-01-05"], ["1", "infinity"], ["1", "10000-01-01"]])
    await assert.rejects(q(`insert into movimientos(descripcion,monto,tipo,fecha) values('x',${m},'gasto','${f}')`), /razonable/);
  await assert.rejects(q(`insert into periodos(inicio,saldo_inicial) values('2027-03-01','NaN')`), /razonable/);
});
test("el origen y la auditoría no se pueden escribir desde la app", async () => {
  const { q } = await base();
  for (const [c, v] of [["fuente", "bbva"], ["actualizado_por", B]])
    await assert.rejects(q(`insert into movimientos(descripcion,monto,tipo,${c}) values('x',1,'gasto','${v}')`), /permission denied/);
});

test("desconectar el correo: la clave deja de servir, solo la propia, y los nombres se conservan", async () => {
  const { db, q, como } = await base();
  const servicio = async (k) => { await db.exec("reset role;set role service_role"); return q(`select * from persona_de_clave('${k}')`); };
  const kA = (await q(`select crear_clave_ingesta(array['ANA EJEMPLO']) k`))[0].k;
  await como(B);
  const kB = (await q(`select crear_clave_ingesta(array['LUIS EJEMPLO']) k`))[0].k;
  await como(A);
  await q(`select desconectar_correo()`);
  assert.equal((await q(`select correo_conectado() c`))[0].c, null);
  assert.equal((await servicio(kA)).length, 0);
  assert.deepEqual((await servicio(kB))[0].nombres.sort(), ["ANA EJEMPLO", "LUIS EJEMPLO"]);
  await como(A);
  const otra = (await q(`select crear_clave_ingesta(array['ANA EJEMPLO']) k`))[0].k;
  assert.ok((await q(`select correo_conectado() c`))[0].c);
  assert.equal((await servicio(otra)).length, 1);
  await como(C);
  await assert.rejects(q(`select desconectar_correo()`), /No tienes un hogar/);
  await db.exec("set role anon");
  await assert.rejects(q(`select desconectar_correo()`), /permission denied/);
});
