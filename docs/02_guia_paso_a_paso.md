# 2 · Guía paso a paso: constrúyelo tú

Regla de oro: **una fase a la vez y probar antes de seguir**. Los archivos de `web/` son la solución
completa; ábrelos como referencia (los números de línea son de `app.js` tal como se entrega).

## Fase 0 · Preparar el entorno (15 min)
1. Instala Python 3.12 y VS Code. Extensiones: *Python*, *Live Preview* (opcional), *ESLint* (opcional).
2. Crea carpeta `miproyecto/web/` y, dentro, `static/` y `ejemplos/`.
3. Terminal en `web/`:
   ```bash
   python -m venv .venv
   .venv\Scripts\activate        # Windows   (Linux/macOS: source .venv/bin/activate)
   pip install fastapi uvicorn httpx
   ```
4. Copia los 4 CSV a `ejemplos/`. ✔ Comprobación: `python --version` muestra 3.12.x.

## Fase 1 · Estructura HTML — `index.html` (45 min)
Escribe solo **estructura, sin estilos ni lógica**. Orden de arriba abajo:
1. `<head>`: `charset`, `viewport`, `title`, `<link rel="stylesheet" href="/static/estilos.css">`.
2. `<header class="hero">`: título, estado del modelo (`#pill`, `#dot`, `#pillTxt`) y los dos botones de modo (`#modoApi`, `#modoDemo`).
3. `<main>` con **3 secciones numeradas** (`<section class="card">`):
   - **1 Cargar datos:** zona `#drop`, `<input type="file" id="archivo" hidden>`, `<select id="selEjemplo">`, botones `#btnEjemplo`, enlace `#lnkEjemplo`; contenedores vacíos `#msgDatos`, `#kpisDatos`, `#gHist`.
   - **2 Pronóstico:** `<form id="formPron">` con `#fFecha`, `#fTemp`, `#fLluvia`, `#fFeriado`, `#btnPron`; contenedor `#resPron`.
   - **3 Retroprueba:** `<form id="formBack">` con `#nDias`, chips `data-n`, `#btnBack`, `#btnCsv`; contenedores `#progreso`, `#msgBack`, y `#resBack` (con `#veredicto`, `#kpisBack`, `#comparacion`, `#gBack`, `#tablaBack`).
4. Al final: `<script src="/static/app.js"></script>`.

Buenas prácticas que debes cumplir: un `id` por elemento que JS vaya a tocar; etiquetas `<label>`; `type="button"` en botones que no envían formularios; **cero `style=""` y cero `onclick=""`** (la CSP los bloquearía).
✔ Comprobación: ábrelo con Live Preview; se ve feo pero todos los elementos están.

## Fase 2 · Diseño CSS — `static/estilos.css` (1 h)
Construye en capas, mirando el navegador tras cada una:
1. **Variables** `:root` (colores, radio, sombra) → cambias la paleta en un solo sitio.
2. **Base:** `box-sizing`, fuente del sistema, `[hidden]{display:none!important}`.
3. **Cabecera** (degradado) y `main` con margen negativo para que las tarjetas "suban".
4. **Tarjetas** `.card`, `.card-cab`, `.num`.
5. **Formularios y botones** (`.sec` = botón secundario, `:disabled`, `:focus-visible` para accesibilidad).
6. **Mensajes** `.ok .err .info .warn`, **KPIs** `.kpi`, **veredicto**, **barras** `.cmp`.
7. **Gráficos y tabla** (`.grafico` con alto fijo, `thead th{position:sticky}`).
8. **Responsive** `@media (max-width:640px)` y `prefers-reduced-motion`.
✔ Comprobación: reduce la ventana a ~390 px; nada se corta.

## Fase 3 · Servidor — `servidor_web.py` (1 h)
Hazlo en 3 vueltas:
1. **Versión mínima (10 líneas):** `FastAPI()`, una ruta `GET /` que devuelve `FileResponse("index.html")`, `uvicorn.run(...)`. Ya ves la página en `http://127.0.0.1:8080`.
2. **Archivos públicos con lista cerrada:** diccionario `PUBLICOS = {ruta: (archivo, tipo)}`. Todo lo que no esté → 404. *(Así evitas `../` y que alguien lea tu código.)*
3. **Puente al modelo + seguridad:**
   - `RUTAS_API` con las 3 permitidas; otra cosa → 404/405.
   - Tamaño máximo (413), `Content-Type` JSON (415), error de conexión → 502.
   - Middleware: validar `Host` (solo localhost) y añadir cabeceras (CSP, `nosniff`, `X-Frame-Options`).
   - `httpx.AsyncClient` con `timeout` y `follow_redirects=False`.
✔ Comprobación: `python tests/probar_seguridad.py` (Fase 5).

## Fase 4 · Lógica JavaScript — `static/app.js` (3–4 h)
Se escribe en **8 bloques**, cada uno probable por separado en la consola del navegador (F12).
| # | Bloque | Líneas ref. | Qué escribir | Cómo probarlo |
|---|---|---|---|---|
| 1 | Utilidades | 15–43 | `h()` crea elementos con `textContent`; `fmt` números es-PE; `parseFecha` estricta (rechaza `2025-13-45`) | `parseFecha('2025-02-30')` → `null` |
| 2 | CSV | 45–103 | `parseCsv` (separador `,` o `;`, columnas, rangos, duplicados, reindexar a días seguidos) y `limpiar` (interpolación lineal, detección de cortes < 0,8×mediana 15 d) | Cargar `ejemplo_3`: 3 huecos y 5 cortes |
| 3 | Carga y KPIs | 105–150 | `usarDatos`, `leerArchivo` (valida nombre/tamaño), `cargarEjemplo` | Subir un `.txt` → error claro |
| 4 | Gráficos SVG | 319–372 | `escalaNice`, `grafico` (ejes, líneas, decimación por cubos, tooltip) | Pasar el mouse: aparece el valor |
| 5 | Red | 152–192 | `conTimeout` (AbortController), `post`, `salud`, `cambiarModo` | Apagar el modelo: pastilla roja |
| 6 | Pronóstico | 194–242 | `predictorDemo`, `predecirLote` (lotes de 256), `pronosticar` | Fecha = último día + 1 |
| 7 | Retroprueba | 244–317 | `retroprueba`, `metricas`, `mostrarResultados`, `descargarCsv` | N=90: veredicto + CSV de 90 filas |
| 8 | Eventos | 374–400 | `addEventListener` de todo; `salud()` al final | Botones se habilitan al cargar datos |

Reglas que aplicas en todo el archivo (anótalas, son lo que evalúa un revisor):
- **Nunca** `innerHTML` con datos que vengan de fuera → `textContent`/`h()`.
- Todo `fetch` con **tiempo de espera** y todo resultado del modelo se **valida** (número finito ≥ 0).
- Toda entrada del usuario se valida **antes** de usarla (rangos, fechas reales).
- Un solo objeto de estado (`estado`), funciones pequeñas con un propósito.

## Fase 5 · Pruebas (30 min)
1. `python tests/probar_seguridad.py` → debe terminar con `TODO OK`.
2. Pruebas manuales (marca cada una):
   - [ ] Ejemplos 1–4 cargan sin error.
   - [ ] CSV con fecha `2025-13-45` → mensaje con número de línea.
   - [ ] Archivo `.txt` → "Solo se aceptan archivos .csv".
   - [ ] N = 5000 → se ajusta al máximo y lo avisa.
   - [ ] Modelo apagado → banner + Modo demostración funciona.
   - [ ] Descargar CSV y abrirlo en Excel (acentos y columnas bien).
   - [ ] Ventana de 390 px (móvil).
3. Consola F12 sin errores en rojo.

## Cómo entregarlo / mostrarlo
Captura de la página con el modelo real conectado (pastilla verde), la retroprueba y `TODO OK` del test.
En el informe cita límites: ver `03_analisis_y_mejoras.md`.
