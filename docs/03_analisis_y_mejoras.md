# 3 · Análisis profesional y mejoras

## Lo que está bien resuelto
- **Separación de responsabilidades:** HTML (estructura) / CSS (diseño) / JS (lógica) / servidor (entrega y puente).
- **Sin dependencias externas** en el navegador (sin CDN): menos superficie de ataque y funciona sin internet.
- **CSP estricta** (`script-src 'self'`, sin estilos ni scripts en línea).
- **Datos del usuario tratados como texto**, nunca como HTML (probado con un nombre de archivo malicioso).
- **Validación defensiva** del CSV y de la respuesta del modelo; **tiempos de espera**; lista cerrada de rutas.
- **Modo demostración** para desarrollar la interfaz sin depender del modelo.

## Límites conocidos (decláralos en el informe)
| Tema | Detalle | Impacto |
|---|---|---|
| Parser CSV propio | No soporta campos entre comillas que contengan `,` o `;` | Bajo (el formato es numérico) |
| Clima observado | La retroprueba usa temperatura/lluvia **reales** del día; en operación serían pronósticos con error | Métrica optimista |
| Fuga temporal | v2 entrenó hasta 2025-12-31: evaluar sobre 2025 no mide generalización | La retroprueba **no es la nota** |
| Cortes de suministro | Se detectan y avisan, pero entran en la métrica (el modelo no los predice) | RMSE inflado |
| Sin autenticación | Pensado para uso local (127.0.0.1) | No exponer a internet tal cual |
| Predictor demo | Solo para probar la interfaz | No usarlo para conclusiones |
| Sin pruebas de JS | Solo se probó el servidor automáticamente | Ver mejoras |

## Mejoras sugeridas (de más a menos prioridad)
1. **Pruebas automáticas del front:** extraer `parseCsv`/`metricas` a `static/logica.js` (módulo) y probarlas con Vitest o `node --test`.
2. **Partir `app.js` en módulos ES** (`csv.js`, `api.js`, `graficos.js`, `main.js`) cuando supere ~500 líneas (`<script type="module">` funciona con la misma CSP).
3. **Docker para la página** (`Dockerfile` + `docker-compose.yml` con modelo y web) y variable `--modelo` por entorno.
4. **Límite de peticiones** y registro (`logging`) en el servidor.
5. **Autenticación** (clave API o login) si se sale de localhost; HTTPS con proxy inverso.
6. Soportar **horizontes > 1 día** y **intervalos de incertidumbre** (bootstrap) en la retroprueba, como en el informe.
7. Subir el CSV al **servidor** para validar también allí (defensa en profundidad), si el modelo lo requiere.
8. Escaneo de dependencias (`pip-audit`) y versiones fijas en `requirements_web.txt`.

## Lista de revisión de seguridad (para el informe)
- [x] Sin `innerHTML` con datos externos  - [x] CSP sin `unsafe-inline`  - [x] Lista cerrada de archivos
- [x] Lista cerrada de rutas del modelo  - [x] Límite de tamaño (413)  - [x] Solo localhost  - [x] Tiempos de espera
- [ ] Autenticación  - [ ] Límite de peticiones  - [ ] Escaneo de dependencias
