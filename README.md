# Demanda de agua · Sector B Chilca — Página web

Carga una base diaria (CSV), pronostica el día siguiente y evalúa el modelo con una retroprueba.
**Funciona de 3 maneras con los mismos archivos** (todas las rutas son relativas):

| Cómo la abres | Modelo | Qué necesitas |
|---|---|---|
| **A. GitHub Pages** (en línea) | Modo demostración automático; modelo real opcional | Solo subir el repositorio |
| **B. `servidor_web.py`** (recomendada en local) | Real, por puente seguro | Python + modelo en `:8000` |
| **C. Live Server de VS Code** | Real, directo a `:8000` | Modelo con CORS (ver `docs/cors_para_servicio.py`) |

## A · Publicar en GitHub Pages
1. Crea un repositorio y sube **todo el contenido de esta carpeta** (el `index.html` debe quedar en la raíz).
   ```bash
   git init && git add . && git commit -m "Página demanda de agua"
   git branch -M main && git remote add origin https://github.com/USUARIO/REPO.git && git push -u origin main
   ```
2. En GitHub: **Settings → Pages → Build and deployment → Source: Deploy from a branch → Branch: `main` / `(root)` → Save.**
3. Espera ~1 min y abre `https://USUARIO.github.io/REPO/`.
   - Sin modelo, la página entra sola en **modo demostración** (los 4 ejemplos, la retroprueba y la descarga funcionan).
   - Para usar tu **modelo real**: levanta el servicio en tu PC (`docker run --rm -p 8000:8000 demanda-chilca:v2`),
     activa CORS con `docs/cors_para_servicio.py` y pulsa **Modelo real (API)**. Chrome/Edge pueden pedir permiso
     para acceder a la red local; Safari bloquea esta conexión (usa la opción B).

Por qué antes "no enlazaba": el HTML usaba rutas que empiezan con `/` (`/static/app.js`). En GitHub Pages la página
vive en `/REPO/`, así que esas rutas apuntaban a la raíz del sitio y no encontraban el CSS ni el JS. Ahora son
relativas (`static/app.js`) y funcionan en cualquier carpeta.

## B · En local con el servidor seguro
```bash
# Terminal 1 — el modelo
docker run --rm -p 8000:8000 demanda-chilca:v2
# Terminal 2 — la página
pip install -r requirements_web.txt
python servidor_web.py            # → http://127.0.0.1:8080
python tests/probar_seguridad.py  # pruebas del servidor
```

## Estructura
```
index.html  static/{estilos.css,app.js}  ejemplos/*.csv      ← la página (lo que publica GitHub Pages)
servidor_web.py  requirements_web.txt  tests/                ← servidor local seguro y pruebas
docs/                                                        ← arquitectura, guía paso a paso, análisis, CORS
.nojekyll  .gitignore
```
## Formato del CSV
`fecha,demanda_m3,temp_c,lluvia_mm,feriado` · `AAAA-MM-DD` · `,` o `;` · ≥ 29 días · ≤ 5 MB.

> Datos sintéticos: no sirven para decisiones reales.
