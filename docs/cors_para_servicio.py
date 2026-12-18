"""Pegar en servicio/servicio.py (después de crear `app = FastAPI(...)`) SOLO si quieres que la página
alojada en GitHub Pages use tu modelo real que corre en tu PC (http://127.0.0.1:8000).
Cambia USUARIO por tu usuario de GitHub. Luego reconstruye la imagen de Docker."""
from fastapi.middleware.cors import CORSMiddleware
from starlette.middleware.base import BaseHTTPMiddleware

ORIGENES = ["https://USUARIO.github.io",          # página en GitHub Pages
            "http://127.0.0.1:8080", "http://localhost:8080",   # servidor_web.py
            "http://127.0.0.1:5500", "http://localhost:5500"]   # extensión Live Server de VS Code

app.add_middleware(CORSMiddleware, allow_origins=ORIGENES, allow_methods=["GET", "POST"],
                   allow_headers=["Content-Type"], allow_credentials=False)

class PermitirRedLocal(BaseHTTPMiddleware):
    """Chrome pide este permiso cuando una página https llama a 127.0.0.1."""
    async def dispatch(self, request, call_next):
        r = await call_next(request)
        if request.headers.get("access-control-request-private-network"):
            r.headers["Access-Control-Allow-Private-Network"] = "true"
        return r
app.add_middleware(PermitirRedLocal)
