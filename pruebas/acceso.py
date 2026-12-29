# Entra con contraseña y código de dos pasos, y mira la animación. Necesita lo mismo que recorrido.py. Uso: acceso.py carpeta
import os, sys
from playwright.sync_api import sync_playwright, expect
D = sys.argv[1]; URL = "http://localhost:3111"
with sync_playwright() as p:
    n = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-proxy-server", *os.environ.get("ARGS_CHROME", "--no-first-run").split("|")])
    errores = []
    def abrir(tema="light", ancho=440, alto=956, quieto=False, enlace=URL):
        c = n.new_context(viewport={"width": ancho, "height": alto}, device_scale_factor=2, is_mobile=ancho < 700, has_touch=ancho < 700, locale="es-CO", timezone_id="America/Bogota", color_scheme=tema, reduced_motion="reduce" if quieto else "no-preference")
        c.clock.set_fixed_time("2027-01-12T15:00:00Z"); g = c.new_page(); g.set_default_timeout(8000); g.on("pageerror", lambda e: errores.append(str(e))); g.goto(enlace); return g
    def clave(g, texto="clave-de-prueba-123"):
        g.get_by_label("Correo").fill("dospasos@ejemplo.com"); g.get_by_label("Contraseña").fill(texto); g.get_by_role("button", name="Entrar").click()
    cod = lambda g: g.get_by_role("textbox", name="Código")
    # Cuenta nueva: también pasa por el segundo paso y llega a crear el hogar.
    g = abrir(enlace=URL + "/#codigo=" + "0" * 32)
    g.get_by_label("Correo").fill("dospasos@ejemplo.com"); g.get_by_label("Contraseña").fill("clave-de-prueba-123"); g.get_by_role("button", name="Crear cuenta").click()
    cod(g).fill("123456"); g.get_by_label("Tu nombre").fill("Persona 1"); g.get_by_role("button", name="Crear hogar", exact=True).click()
    g.get_by_label("Empieza el").fill("2027-01-01"); g.get_by_label("Plata disponible").fill("800000"); g.get_by_role("button", name="Crear periodo").click(); expect(g.get_by_text("Queda del hogar")).to_be_visible()
    for tema, ancho, alto in (("dark", 440, 956), ("light", 440, 956), ("light", 360, 740), ("light", 1280, 800)):
        g = abrir(tema, ancho, alto); k = f"{D}/{tema}-{ancho}"
        expect(g.get_by_label("Correo")).to_be_visible(); g.wait_for_timeout(700)
        clave(g, "equivocada-000"); expect(g.get_by_role("alert").filter(has_text="no coinciden")).to_be_visible()
        g.get_by_role("button", name="Olvidé mi contraseña").click(); expect(g.get_by_text("Recuperar contraseña")).to_be_visible(); g.get_by_role("button", name="Volver").click()
        g.get_by_label("Contraseña").fill("clave-de-prueba-123"); g.wait_for_timeout(700); g.screenshot(path=f"{k}-1.png")
        antes = g.locator(".vidrio").bounding_box()
        g.get_by_role("button", name="Entrar").click(); expect(cod(g)).to_be_visible(); g.wait_for_timeout(450); g.screenshot(path=f"{k}-2.png")
        expect(g.locator("[data-partido=true]")).to_be_visible(); expect(cod(g)).to_be_focused()
        despues = g.locator(".vidrio").bounding_box(); print(k.split("/")[-1], "tarjeta", antes["y"], antes["height"], despues["y"], despues["height"])
        g.keyboard.type("999999", delay=30); expect(g.get_by_role("alert").filter(has_text="código no es correcto")).to_be_visible(); expect(cod(g)).to_have_value(""); expect(cod(g)).to_be_focused()
        g.keyboard.type("1234", delay=60); g.wait_for_timeout(300); g.screenshot(path=f"{k}-3.png")
        g.keyboard.type("56"); expect(g.get_by_text("Verificado")).to_be_visible(); g.wait_for_timeout(700); g.screenshot(path=f"{k}-4.png")
        expect(cod(g)).to_have_count(0); expect(g.get_by_text("Queda del hogar")).to_be_visible(); assert g.locator("[inert]").count() == 0
        assert g.evaluate("document.documentElement.scrollWidth") <= ancho
        g.screenshot(path=f"{k}-5.png"); g.get_by_role("button", name="Modo", exact=False).first.click(); expect(g.get_by_text("Queda del hogar")).to_be_visible()
        g.reload(); expect(g.get_by_text("Queda del hogar")).to_be_visible() # La sesión ya verificada no vuelve a pedir el código.
    # Recargar a mitad de camino: casillas ya separadas. "Salir" vuelve a la entrada.
    g = abrir(); clave(g); expect(cod(g)).to_be_visible(); g.reload(); expect(g.locator("[data-partido=true]")).to_be_visible(); g.get_by_role("button", name="Salir").click(); expect(g.get_by_role("button", name="Entrar")).to_be_visible()
    # El autocompletado del celular llena los campos sin avisarle a React: igual se envía lo que se ve.
    llenar = lambda g, etiqueta, v: g.get_by_label(etiqueta).evaluate("(c, v) => { c.value = v; }", v)
    g = abrir(); llenar(g, "Correo", "dospasos@ejemplo.com"); llenar(g, "Contraseña", "clave-de-prueba-123"); g.get_by_role("button", name="Entrar").click(); expect(cod(g)).to_be_visible()
    g = abrir(); pedidos = []; g.route("**/auth/v1/recover*", lambda r: (pedidos.append(r.request.post_data_json), r.fulfill(json={}, headers={"access-control-allow-origin": "*", "access-control-allow-headers": "*, authorization"})) if r.request.method == "POST" else r.continue_())
    llenar(g, "Correo", "dospasos@ejemplo.com"); g.get_by_role("button", name="Olvidé mi contraseña").click(); expect(g.get_by_label("Correo")).to_have_value("dospasos@ejemplo.com")
    llenar(g, "Correo", "otra@ejemplo.com"); g.get_by_role("button", name="Enviar enlace").click(); expect(g.get_by_text("Revisa tu correo")).to_be_visible(); assert pedidos[0]["email"] == "otra@ejemplo.com", pedidos
    # Con "reducir movimiento" todo funciona sin animación.
    g = abrir(quieto=True); clave(g); expect(g.locator("[data-partido=true]")).to_be_visible(); cod(g).fill("123 456"); expect(g.get_by_text("Queda del hogar")).to_be_visible()
    print("errores", errores); assert not errores; print("ACCESO OK")
