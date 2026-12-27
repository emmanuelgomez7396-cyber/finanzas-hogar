# Recorre la app como dos personas en dos iPhone. Necesita servidor.mjs y la app abierta en el puerto 3111.
import json, re, sys
from playwright.sync_api import sync_playwright, expect
D = sys.argv[1]; URL = "http://localhost:3111"
with sync_playwright() as p:
    n = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-proxy-server"])
    errores = []
    def tel(nombre, enlace):
        c = n.new_context(viewport={"width": 440, "height": 956}, device_scale_factor=2, is_mobile=True, has_touch=True, locale="es-CO", timezone_id="America/Bogota", permissions=["clipboard-read", "clipboard-write"])
        c.clock.set_fixed_time("2027-01-12T15:00:00Z")
        g = c.new_page(); g.on("pageerror", lambda e: errores.append(str(e))); g.on("console", lambda m: errores.append(m.text) if m.type == "error" else None)
        g.on("dialog", lambda d: d.accept())
        g.goto(enlace)
        g.get_by_label("Correo").fill(f"{nombre}@ejemplo.com"); g.get_by_label("Contraseña").fill("clave-de-prueba-123"); 
        if nombre == "p1": g.screenshot(path=f"{D}/0-entrar.png")
        g.get_by_role("button", name="Crear cuenta").click()
        return g
    tab = lambda g, t: g.get_by_role("navigation", name="Principal").get_by_role("button", name=t, exact=True).click()
    def nuevo(g, monto, cat=None, tipo=None, priv=False, desc=None, cuenta=None, reemb=False):
        g.get_by_role("button", name="Nuevo movimiento").click()
        if tipo: g.get_by_role("button", name=tipo, exact=True).click()
        g.get_by_role("textbox", name="Monto").fill(monto)
        if reemb: g.get_by_text("Es un reembolso").click()
        if cat: g.get_by_role("button", name=cat, exact=True).click()
        if desc: g.get_by_label("Descripción").fill(desc)
        if cuenta: g.get_by_role("combobox", name="Cuenta").select_option(label=cuenta)
        if priv: g.get_by_role("button", name="Solo mío").click()
        if desc == "Mercado de la semana": g.screenshot(path=f"{D}/2-nuevo.png")
        g.get_by_role("button", name="Guardar").click(); expect(g.get_by_role("dialog")).to_have_count(0)
    a = tel("p1", URL + "/#codigo=" + "0" * 32)
    a.set_default_timeout(8000)
    a.get_by_label("Tu nombre").fill("Persona 1"); a.get_by_role("button", name="Crear hogar", exact=True).click()
    expect(a.get_by_text("Crea tu primer periodo")).to_be_visible()
    a.get_by_label("Empieza el").fill("2027-01-01"); a.get_by_label("Plata disponible").fill("800000"); a.get_by_role("button", name="Crear periodo").click()
    expect(a.get_by_text("Queda del hogar")).to_be_visible()
    tab(a, "Ajustes"); a.get_by_role("button", name="Invitar a mi pareja").click()
    cod = a.locator(".select-all").inner_text()
    a.get_by_role("button", name="Agregar cuenta").click(); a.get_by_label("Nombre").fill("Tarjeta BBVA"); a.get_by_label("Clase").select_option("credito"); a.get_by_role("button", name="Guardar cuenta").click()
    expect(a.get_by_role("dialog")).to_have_count(0)
    b = tel("p2", cod); b.get_by_label("Tu nombre").fill("Persona 2"); b.get_by_role("button", name="Unirme", exact=True).click()
    expect(b.get_by_text("Queda del hogar")).to_be_visible()
    tab(a, "Plan"); 
    for c, t in (("Mercado", "500000"), ("Transporte", "300000")):
        a.get_by_role("button", name=re.compile("^" + c)).click(); a.get_by_label("Tope por periodo").fill(t); a.get_by_role("button", name="Guardar").click(); expect(a.get_by_role("dialog")).to_have_count(0)
    nuevo(a, "300000", "Mercado", desc="Mercado de la semana", cuenta="Tarjeta BBVA")
    nuevo(a, "60000", "Transporte"); nuevo(a, "90000", "Otros", priv=True, desc="Regalo sorpresa")
    nuevo(b, "150000", "Mercado"); nuevo(b, "10000", "Mercado", tipo="Ingreso", reemb=True)
    # Totales: 800.000 - (300+60+150-10=500) = 300.000. Cada uno debe 250.000: P1 pagó 360, P2 140.
    for g in (a, b):
        tab(g, "Ajustes"); tab(g, "Inicio"); expect(g.get_by_text("$300.000").first).to_be_visible(); expect(g.get_by_text("-$500.000")).to_be_visible()
        expect(g.get_by_text("Le deben$110.000")).to_be_visible()
    expect(a.get_by_text("Tarjeta por pagar: $300.000")).to_be_visible()
    a.screenshot(path=f"{D}/1-inicio.png", full_page=True)
    tab(b, "Movimientos"); expect(b.get_by_text("Mercado de la semana")).to_be_visible(); expect(b.get_by_text("Regalo sorpresa")).to_have_count(0)
    b.get_by_text("Mercado de la semana").click(); expect(b.get_by_role("button", name="Borrar movimiento")).to_have_count(0); expect(b.get_by_role("button", name="Solo mío")).to_have_count(0); b.get_by_role("button", name="Cerrar").click()
    tab(b, "Inicio"); b.get_by_role("button", name="Ya le pagué a Persona 1").click(); b.get_by_role("button", name="Registrar pago").click()
    expect(b.get_by_text("A mano")).to_have_count(2); expect(b.get_by_text("$300.000").first).to_be_visible()
    # Vistas: hogar, y lo mío (con lo privado)
    ver = lambda g, t: g.get_by_role("group", name="Vista").get_by_role("button", name=t).click()
    expect(a.get_by_text("Gastos compartidos")).to_be_visible(); a.reload(); expect(a.get_by_text("Pagó Persona 1")).to_be_visible()
    a.get_by_role("button", name=re.compile("^Mercado")).first.click(); a.screenshot(path=f"{D}/7-hogar.png", full_page=True)
    ver(a, "Mis gastos"); expect(a.get_by_text("$450.000").first).to_be_visible(); a.screenshot(path=f"{D}/8-yo.png", full_page=True)
    expect(a.get_by_role("group", name="Vista").get_by_role("button")).to_have_count(2)
    ver(b, "Mis gastos"); expect(b.get_by_text("$140.000").first).to_be_visible(); expect(b.get_by_text("$360.000")).to_have_count(0); ver(b, "Hogar")
    ver(a, "Mis gastos"); tab(a, "Movimientos"); expect(a.get_by_text("Regalo sorpresa")).to_be_visible(); ver(a, "Hogar"); expect(a.get_by_text("Regalo sorpresa")).to_have_count(0); tab(a, "Inicio")
    a.get_by_role("button", name="Periodo anterior").click(); expect(a.get_by_text("Antes del 1 ene")).to_be_visible(); expect(a.get_by_text("Aún no hay gastos compartidos")).to_be_visible(); a.get_by_role("button", name="Periodo siguiente").click()
    # Cobro del banco, repetido a mano: avisa duplicado
    b.evaluate("""async()=>{const s=JSON.parse(Object.entries(localStorage).find(([k])=>k.includes('auth-token'))[1]);const r=await fetch('http://localhost:54321/rest/v1/movimientos',{method:'POST',headers:{authorization:'Bearer '+s.access_token},body:JSON.stringify({descripcion:'TIENDA EJEMPLO',monto:150000,tipo:'gasto',fecha:'2027-01-11'})});if(!r.ok)throw 1}""")
    tab(b, "Ajustes"); tab(b, "Inicio"); b.get_by_role("button", name="1 por revisar").click(); expect(b.get_by_text("Posible duplicado")).to_be_visible(); b.screenshot(path=f"{D}/3-revisar.png")
    b.get_by_role("button", name="Solo mío", exact=True).click(); expect(b.get_by_text("Todo está revisado")).to_be_visible()
    # Correo y exportación
    tab(b, "Ajustes"); b.get_by_role("button", name=re.compile("Correos de BBVA")).click(); b.get_by_label("Tu nombre como sale").fill("ANA EJEMPLO"); b.get_by_role("button", name="Crear mi clave").click(); b.get_by_role("button", name="Copiar código").click(); expect(b.get_by_text("Código copiado")).to_be_visible()
    g = b.evaluate("navigator.clipboard.readText()"); assert "function configurar" in g and "function enviarMovimientos" in g and re.search(r'INGESTA_TOKEN: "[0-9a-f]{64}"', g); open(f"{D}/guion.js", "w").write(g)
    b.get_by_role("button", name="Cerrar").click(); b.evaluate("navigator.canShare=undefined")
    with b.expect_download() as d: b.get_by_role("button", name=re.compile("Exportar")).click()
    csv = open(d.value.path(), encoding="utf-8-sig").read(); assert "Mercado de la semana" in csv and "Regalo" not in csv
    # Copia de seguridad: activar, guardar y recuperar un movimiento borrado
    fila = b.get_by_role("button", name=re.compile("Copias de seguridad")); expect(fila).to_contain_text("Sin activar"); fila.click(); b.screenshot(path=f"{D}/16-copias.png"); b.get_by_role("button", name="Activar copia diaria").click(); b.get_by_role("button", name="Copiar código").click(); expect(b.get_by_text("Código copiado")).to_be_visible(); b.screenshot(path=f"{D}/17-codigo.png")
    g = b.evaluate("navigator.clipboard.readText()"); assert "function configurar" in g and "function guardarCopia" in g and "finanzas-copia" in g; clave = re.search(r'COPIA_TOKEN: "([0-9a-f]{64})"', g)[1]
    b.get_by_role("button", name="Cerrar").click(); expect(fila).to_contain_text("aún no hay ninguna copia")
    api = "http://localhost:54321/rest/v1"; llave = {"apikey": "clave-servicio"}
    copia = b.request.post(f"{api}/rpc/copia_de_clave", headers=llave, data={"p_clave": clave}).json(); assert b.request.post(f"{api}/rpc/confirmar_copia", headers=llave, data={"p_clave": clave}).json() is True
    mio = next(m for m in copia["movimientos"] if m["user_id"] == copia["yo"]); assert not any(m["es_privado"] and m["user_id"] != copia["yo"] for m in copia["movimientos"])
    assert b.request.delete(f"{api}/movimientos?id=eq.{mio['id']}", headers=llave).ok
    tab(b, "Inicio"); tab(b, "Ajustes"); expect(fila).to_contain_text("Última copia el"); fila.click()
    archivo = lambda t: b.locator("input[type=file]").set_input_files({"name": "finanzas.json", "mimeType": "application/json", "buffer": t.encode()})
    archivo("hola"); expect(b.get_by_text("no es una copia de esta app")).to_be_visible(); archivo(json.dumps(copia)); expect(b.get_by_text("Por recuperar: 1 movimiento.")).to_be_visible(); b.screenshot(path=f"{D}/18-recuperar.png")
    b.get_by_role("button", name="Recuperar", exact=True).click(); expect(b.get_by_text("Recuperado: 1 movimiento.")).to_be_visible(); archivo(json.dumps(copia)); expect(b.get_by_text("No falta nada")).to_be_visible(); b.get_by_role("button", name="Cerrar").click()
    # Día de pago
    a.context.clock.set_fixed_time("2027-01-26T15:00:00Z"); a.reload(); a.get_by_role("button", name="Me pagaron").click(); expect(a.get_by_text("de sobra")).to_be_visible()
    a.get_by_label("¿Cuánto te pagaron?").fill("4400000"); a.screenshot(path=f"{D}/4-pago.png"); a.get_by_role("button", name="Empezar periodo nuevo").click()
    expect(a.get_by_text("$4.400.000").first).to_be_visible(); a.get_by_role("button", name="Periodo anterior").click(); expect(a.get_by_text("Sobró")).to_be_visible(); expect(a.get_by_text("$300.000").first).to_be_visible()
    a.get_by_role("button", name="Periodo siguiente").click()
    # Gastos fijos: del hogar (los crea uno y los paga el otro) y propios (solo los ve su dueño)
    sub = lambda g, t: g.get_by_role("group", name="Qué ver").get_by_role("button", name=t).click()
    def fijo(g, nom, v, d):
        g.get_by_role("button", name=re.compile("^(Nuevo|Agregar) gasto fijo$")).click(); g.get_by_label("¿Qué se paga?").fill(nom); g.get_by_label("¿Cuánto por periodo?").fill(v); g.get_by_label("Día de pago").fill(d); g.get_by_role("combobox", name="Categoría").select_option(label="Otros"); g.get_by_role("button", name="Guardar gasto fijo").click(); expect(g.get_by_role("dialog")).to_have_count(0)
    sub(a, "Fijos hogar"); fijo(a, "Arriendo", "1200000", "28")
    b.context.clock.set_fixed_time("2027-01-26T15:00:00Z"); b.reload(); sub(b, "Fijos hogar"); expect(b.get_by_text("Arriendo")).to_be_visible(); fijo(b, "Internet", "90000", "")
    ver(b, "Mis gastos"); expect(b.get_by_role("button", name="Mis fijos")).to_have_attribute("aria-pressed", "true"); fijo(b, "Plan propio", "50000", "5"); expect(b.get_by_text("$695.000")).to_be_visible(); expect(b.get_by_text("Se paga el 5 feb")).to_be_visible(); ver(b, "Hogar")
    a.reload(); sub(a, "Fijos hogar"); expect(a.get_by_text("Internet")).to_be_visible(); expect(a.get_by_text("$645.000")).to_have_count(4)
    ver(a, "Mis gastos"); expect(a.get_by_text("Plan propio")).to_have_count(0); expect(a.get_by_text("Solo tú los ves")).to_be_visible(); fijo(a, "Curso privado", "110000", "26"); expect(a.get_by_text("$755.000")).to_be_visible(); expect(a.get_by_text("Vence hoy")).to_be_visible(); a.screenshot(path=f"{D}/9-mios.png", full_page=True)
    b.context.clock.set_fixed_time("2027-01-27T15:00:00Z"); b.reload(); expect(b.get_by_text("Faltan $1.290.000 de gastos fijos")).to_be_visible()
    sub(b, "Fijos hogar"); expect(b.get_by_text("Vence mañana")).to_be_visible(); expect(b.get_by_text("Curso privado")).to_have_count(0)
    expect(b.get_by_text("Lo que deben cubrir entre los dos")).to_be_visible(); expect(b.get_by_text("Le falta poner$645.000")).to_have_count(2)
    ver(b, "Mis gastos"); expect(b.get_by_text("Curso privado")).to_have_count(0); expect(b.get_by_text("Plan propio")).to_be_visible(); ver(b, "Hogar")
    b.get_by_role("button", name="Pagar Arriendo").click(); b.get_by_role("button", name="Guardar").click()
    expect(b.get_by_text("Pagado por Persona 2")).to_be_visible(); expect(b.get_by_text("Puso de más$555.000")).to_be_visible(); expect(b.get_by_text("Le falta poner$645.000")).to_have_count(1)
    # Un gasto compartido ya registrado se relaciona con su fijo, desde "Mis gastos" también
    nuevo(b, "88000", "Otros", desc="CABLE EJEMPLO"); nuevo(b, "40000", "Otros", desc="Bombillos"); ver(b, "Mis gastos"); sub(b, "Fijos hogar"); expect(b.get_by_text("¿Es este gasto?")).to_be_visible(); b.screenshot(path=f"{D}/16-relacionar.png", full_page=True)
    b.get_by_role("button", name=re.compile("¿Es este gasto")).click(); expect(b.get_by_text("Por pagar", exact=True)).to_have_count(0); b.get_by_role("button", name=re.compile("^Otros")).click(); expect(b.get_by_text("Le toca a Persona 1")).to_be_visible(); b.wait_for_timeout(900); b.screenshot(path=f"{D}/11-fijos.png", full_page=True)
    for d in ("CABLE EJEMPLO", "Bombillos"): tab(b, "Movimientos"); ver(b, "Hogar"); b.get_by_role("button", name=re.compile(d)).click(); b.get_by_role("button", name="Borrar movimiento").click(); expect(b.get_by_role("dialog")).to_have_count(0)
    tab(b, "Inicio")
    sub(b, "Resumen"); expect(b.get_by_text("quedarían $3.110.000")).to_be_visible(); b.screenshot(path=f"{D}/10-resumen.png", full_page=True)
    a.get_by_role("button", name="Pagar Curso privado").click(); expect(a.get_by_role("button", name="Solo mío")).to_have_attribute("aria-pressed", "true"); a.get_by_role("button", name="Guardar").click(); expect(a.get_by_role("heading", name="Pagados")).to_be_visible(); sub(a, "Resumen"); ver(a, "Hogar")
    # Un cobro del banco parecido se reconoce como gasto fijo
    b.evaluate("""async()=>{const s=JSON.parse(Object.entries(localStorage).find(([k])=>k.includes('auth-token'))[1]);const r=await fetch('http://localhost:54321/rest/v1/movimientos',{method:'POST',headers:{authorization:'Bearer '+s.access_token},body:JSON.stringify({descripcion:'OPERADOR EJEMPLO',monto:88000,tipo:'gasto',fecha:'2027-01-27'})});if(!r.ok)throw 1}""")
    b.reload(); b.get_by_role("button", name="1 por revisar").click(); b.get_by_role("button", name="Es el gasto fijo del hogar Internet").click(); expect(b.get_by_text("Todo está revisado")).to_be_visible(); tab(b, "Inicio"); expect(b.get_by_text("de gastos fijos")).to_have_count(0); expect(b.get_by_text("Curso privado")).to_have_count(0)
    tab(a, "Plan"); a.get_by_role("button", name="Nueva deuda").click(); a.get_by_label("Nombre").fill("Crédito"); a.get_by_label("Saldo actual").fill("2000000"); a.get_by_label("Tasa anual").fill("24,5"); a.get_by_role("button", name="Guardar deuda").click(); expect(a.get_by_text("24,5 % EA")).to_be_visible()
    a.get_by_role("button", name="Nueva meta").click(); a.get_by_label("¿Para qué?").fill("Vacaciones"); a.get_by_label("¿Cuánto necesitan?").fill("1000000"); a.get_by_role("button", name="Guardar meta").click(); expect(a.get_by_text("Vacaciones")).to_be_visible()
    nuevo(a, "250000", tipo="Ahorro"); a.get_by_role("button", name="Modo oscuro").click(); a.get_by_role("button", name="Ocultar montos").click(); tab(a, "Inicio"); expect(a.get_by_text("$ ••••••").first).to_be_visible(); a.get_by_role("button", name="Mostrar montos").click(); a.screenshot(path=f"{D}/5-oscuro.png", full_page=True); tab(a,"Ajustes"); a.screenshot(path=f"{D}/6-hogar.png", full_page=True)
    # Categorías: se eligen al revisar, se recuerdan por comercio y se ponen a todos los iguales
    cobro = """async([d,m])=>{const s=JSON.parse(Object.entries(localStorage).find(([k])=>k.includes('auth-token'))[1]);const r=await fetch('http://localhost:54321/rest/v1/movimientos',{method:'POST',headers:{authorization:'Bearer '+s.access_token},body:JSON.stringify({descripcion:d,monto:m,tipo:'gasto',fecha:'2027-01-27',fuente:'bbva',ref_externa:d+m})});if(!r.ok)throw 1}"""
    for d, m in (("CAFE UNO", 7001), ("CAFE DOS", 7002), ("CAFE DOS", 7003)): b.evaluate(cobro, [d, m])
    b.reload(); b.get_by_role("button", name="3 por revisar").click()
    b.get_by_label("Categoría de CAFE UNO").select_option(label="Comidas fuera"); b.screenshot(path=f"{D}/12-revisar.png")
    for k in (2, 1, 0): b.get_by_role("button", name="Solo mío", exact=True).first.click(); expect(b.get_by_role("button", name="Solo mío", exact=True)).to_have_count(k)
    b.get_by_role("button", name="Sin categoría").click(); expect(b.get_by_label("Categoría de CAFE DOS")).to_have_count(2); expect(b.get_by_label("Categoría de CAFE UNO")).to_have_count(0); b.screenshot(path=f"{D}/13-sin.png")
    b.get_by_label("Categoría de CAFE DOS").first.select_option(label="Mercado"); expect(b.get_by_text("2 gastos de CAFE DOS en Mercado")).to_be_visible(); expect(b.get_by_label("Categoría de CAFE DOS")).to_have_count(0)
    b.evaluate(cobro, ["CAFE DOS", 7004]); tab(b, "Inicio"); b.reload(); b.get_by_role("button", name="1 por revisar").click(); expect(b.get_by_label("Categoría de CAFE DOS").locator("option:checked")).to_have_text("Mercado"); b.get_by_role("button", name="Solo mío", exact=True).click(); expect(b.get_by_text("Todo está revisado")).to_be_visible()
    # Segundo sueldo: suma sin abrir periodo
    tab(b, "Inicio"); expect(b.get_by_text("no llega nada de BBVA")).to_be_visible(); antes = b.get_by_text("26 ene a próximo pago"); expect(antes).to_be_visible()
    b.get_by_role("button", name="Me pagaron").click(); expect(b.get_by_role("radio", name=re.compile("Sumar"))).to_have_attribute("aria-checked", "true"); b.get_by_label("¿Cuánto te pagaron?").fill("1000000"); b.screenshot(path=f"{D}/14-pago.png"); b.get_by_role("button", name="Sumar a este periodo").click()
    expect(b.get_by_text("$5.400.000")).to_be_visible(); expect(antes).to_be_visible(); b.screenshot(path=f"{D}/15-inicio.png")
    b.get_by_role("button", name=re.compile("no llega nada")).click(); expect(b.get_by_text(re.compile("Último movimiento recibido"))).to_be_visible()
    print("ancho", a.evaluate("document.documentElement.scrollWidth")); print("errores", errores); print("RECORRIDO OK")
