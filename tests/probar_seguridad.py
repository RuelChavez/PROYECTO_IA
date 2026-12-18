"""Pruebas del servidor web. Con la página corriendo en http://127.0.0.1:8080:
    python tests/probar_seguridad.py [--url http://127.0.0.1:8080]
No necesita el modelo (las pruebas con el modelo se marcan como 'info')."""
import argparse, sys
import httpx

ap = argparse.ArgumentParser(); ap.add_argument("--url", default="http://127.0.0.1:8080")
URL = ap.parse_args().url.rstrip("/")
cli = httpx.Client(timeout=10)
fallos = []

def prueba(nombre, ok, detalle=""):
    print(("✔" if ok else "✘"), nombre, detalle)
    if not ok: fallos.append(nombre)

def code(m, ruta, **kw): return cli.request(m, URL + ruta, **kw).status_code

prueba("GET / → 200", code("GET", "/") == 200)
for r in ("/static/app.js", "/static/estilos.css", "/ejemplos/ejemplo_2_ultimos_180_dias.csv"):
    prueba(f"GET {r} → 200", code("GET", r) == 200)
prueba("código fuente del servidor no expuesto", code("GET", "/servidor_web.py") == 404)
prueba("recorrido de carpetas bloqueado", cli.get(URL + "/ejemplos/..%2fservidor_web.py").status_code == 404)
prueba("/docs y /openapi.json cerrados", code("GET", "/docs") == 404 and code("GET", "/openapi.json") == 404)
prueba("ruta de API no permitida → 404", code("GET", "/api/nada") == 404)
prueba("método no permitido → 405", code("GET", "/api/predecir") == 405)
prueba("sin JSON → 415", code("POST", "/api/predecir", content="x") == 415)
prueba("cuerpo > 2 MB → 413", code("POST", "/api/predecir", content=b"0" * 3_000_000, headers={"content-type": "application/json"}) == 413)
prueba("Host ajeno → 400", code("GET", "/", headers={"Host": "evil.example"}) == 400)
h = cli.get(URL + "/").headers
prueba("cabecera CSP", "script-src 'self'" in h.get("content-security-policy", ""))
prueba("cabecera nosniff", h.get("x-content-type-options") == "nosniff")
prueba("cabecera X-Frame-Options", h.get("x-frame-options") == "DENY")
s = code("GET", "/api/salud")
print("ℹ /api/salud →", s, "(200 = modelo conectado; 502 = modelo apagado)")
print("\nTODO OK" if not fallos else f"\nFALLARON {len(fallos)}: {fallos}")
sys.exit(1 if fallos else 0)
