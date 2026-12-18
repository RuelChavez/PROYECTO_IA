"""Servidor seguro de la página web · Demanda de agua Sector B, Chilca.

- Sirve SOLO una lista cerrada de archivos (no hay recorrido de carpetas).
- Reenvía al modelo SOLO tres rutas: GET /salud, POST /predecir, POST /predecir_lote.
- Límite de tamaño de petición, cabeceras de seguridad (CSP, nosniff, no-frame), solo localhost.

Uso:
    python servidor_web.py                                  # modelo en http://127.0.0.1:8000
    python servidor_web.py --modelo http://127.0.0.1:8000 --puerto 8080
"""
import argparse
import pathlib
from urllib.parse import urlparse

import httpx
import uvicorn
from fastapi import FastAPI, Request, Response
from fastapi.responses import FileResponse, JSONResponse

MAX_CUERPO = 2 * 1024 * 1024            # 2 MB: 256 casos pesan ~0,2 MB
HOSTS_OK = {"127.0.0.1", "localhost"}
RUTAS_API = {("GET", "salud"), ("POST", "predecir"), ("POST", "predecir_lote")}

ap = argparse.ArgumentParser()
ap.add_argument("--modelo", default="http://127.0.0.1:8000")
ap.add_argument("--puerto", type=int, default=8080)
args = ap.parse_args()
AQUI = pathlib.Path(__file__).resolve().parent
_m = urlparse(args.modelo)
CSP = ("default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; "
       f"connect-src 'self' {_m.scheme}://{_m.netloc}; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")

# Lista cerrada de archivos públicos
PUBLICOS = {"/": (AQUI / "index.html", "text/html; charset=utf-8"),
            "/static/estilos.css": (AQUI / "static/estilos.css", "text/css; charset=utf-8"),
            "/static/app.js": (AQUI / "static/app.js", "text/javascript; charset=utf-8")}
for f in sorted((AQUI / "ejemplos").glob("*.csv")):
    PUBLICOS[f"/ejemplos/{f.name}"] = (f, "text/csv; charset=utf-8")

app = FastAPI(title="Página web · Demanda de agua Chilca", docs_url=None, redoc_url=None, openapi_url=None)
cli = httpx.AsyncClient(timeout=25, follow_redirects=False)


@app.middleware("http")
async def seguridad(req: Request, call_next):
    host = (req.headers.get("host") or "").split(":")[0].strip("[]")
    if host not in HOSTS_OK:
        return JSONResponse({"detail": "Host no permitido"}, status_code=400)
    r = await call_next(req)
    r.headers.update({"Content-Security-Policy": CSP, "X-Content-Type-Options": "nosniff",
                      "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer",
                      "Cache-Control": "no-store", "Cross-Origin-Resource-Policy": "same-origin"})
    return r


@app.get("/{ruta:path}", include_in_schema=False)
async def estaticos(ruta: str, req: Request):
    clave = "/" + ruta
    if clave.startswith("/api/"):
        return await proxy(clave[5:], req)
    if clave in PUBLICOS:
        archivo, tipo = PUBLICOS[clave]
        return FileResponse(archivo, media_type=tipo)
    return JSONResponse({"detail": "No encontrado"}, status_code=404)


@app.post("/api/{ruta:path}")
async def proxy(ruta: str, req: Request):
    ruta = ruta.strip("/")
    if (req.method, ruta) not in RUTAS_API:
        return JSONResponse({"detail": "Ruta no permitida"}, status_code=404 if not any(r == ruta for _, r in RUTAS_API) else 405)
    cuerpo = b""
    if req.method == "POST":
        if "application/json" not in req.headers.get("content-type", ""):
            return JSONResponse({"detail": "Se requiere application/json"}, status_code=415)
        if int(req.headers.get("content-length") or 0) > MAX_CUERPO:
            return JSONResponse({"detail": "Petición demasiado grande"}, status_code=413)
        cuerpo = await req.body()
        if len(cuerpo) > MAX_CUERPO:
            return JSONResponse({"detail": "Petición demasiado grande"}, status_code=413)
    try:
        r = await cli.request(req.method, f"{args.modelo.rstrip('/')}/{ruta}", content=cuerpo or None,
                              headers={"content-type": "application/json"} if cuerpo else None)
    except httpx.HTTPError as e:
        return JSONResponse({"detail": f"No se pudo conectar con el modelo ({type(e).__name__})"}, status_code=502)
    return Response(r.content, status_code=r.status_code, media_type="application/json")


if __name__ == "__main__":
    if urlparse(args.modelo).scheme not in ("http", "https"):
        raise SystemExit("--modelo debe empezar por http:// o https://")
    print(f"Página: http://127.0.0.1:{args.puerto}   ·   modelo: {args.modelo}   ·   ejemplos: {sum(k.startswith('/ejemplos/') for k in PUBLICOS)}")
    uvicorn.run(app, host="127.0.0.1", port=args.puerto, server_header=False)
