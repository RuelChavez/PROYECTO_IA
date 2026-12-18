# 1 · Arquitectura

## Piezas y responsabilidades
| Pieza | Archivo | Responsabilidad | NO debe hacer |
|---|---|---|---|
| Estructura | `index.html` | Qué elementos existen (ids, secciones, formularios) | Lógica, estilos en línea |
| Diseño | `static/estilos.css` | Cómo se ve (colores, rejilla, responsive) | Lógica |
| Lógica | `static/app.js` | Leer CSV, validar, llamar al modelo, calcular métricas, dibujar | Guardar secretos, `innerHTML` con datos del usuario |
| Servidor web | `servidor_web.py` | Entregar la página y ser **puente seguro** hacia el modelo | Exponer carpetas o rutas no listadas |
| Modelo | `servicio/` (tu FastAPI) | Predecir | — |

## Flujo de datos
```
Navegador (app.js)                servidor_web.py :8080               modelo :8000
──────────────────                ────────────────────                ────────────
CSV ─► parseCsv ─► limpiar
         │
         ├─ "Pronosticar" ──POST /api/predecir ────► valida ruta/tamaño ──► POST /predecir
         │                  ◄──────── JSON ◄──────────────────────────────◄ {demanda_m3, modelo}
         │
         └─ "Retroprueba" ──POST /api/predecir_lote (lotes ≤ 256) ───────► POST /predecir_lote
                            ◄── {resultados:[…]} ◄────────────────────────◄
              métricas (RMSE, MAE, MAPE) + gráfico + tabla + CSV descargable
```
¿Por qué un puente y no llamar directo a `:8000`? El navegador bloquea llamadas a otro origen (CORS) y
el modelo no debería quedar expuesto. El puente sirve todo desde **un solo origen** y deja pasar solo 3 rutas.

## Contrato con el modelo (el mismo del verificador)
| Método y ruta | Entrada | Salida |
|---|---|---|
| `GET /salud` | — | 200 (+ versión) |
| `POST /predecir` | `{fecha, historial[28], temp_c, lluvia_mm≥0, feriado 0\|1}` | `{demanda_m3, modelo}` |
| `POST /predecir_lote` | `{casos:[1..256]}` | `{n, resultados:[{demanda_m3, modelo}]}` |

`historial[27]` es la demanda del **día anterior** a `fecha`; `historial[0]`, 28 días antes.

## Retroprueba: qué mide
Para cada uno de los últimos N días se arma un caso con sus 28 días previos reales, se predice y se compara con:
- lo observado → RMSE, MAE, MAPE;
- **persistencia** (demanda de ayer) → razón RMSE modelo/persistencia (<1 = el modelo mejora).

Advertencia: v2 ya entrenó hasta 2025-12-31, así que sobre 2025 la métrica es optimista. No es la nota.

## Seguridad por capas
1. **Navegador:** validación estricta del CSV, `textContent` en vez de `innerHTML`, tiempos de espera, validación de lo que devuelve el modelo.
2. **Servidor web:** lista cerrada de archivos, 3 rutas del modelo, 2 MB máx., solo localhost, cabeceras (CSP, nosniff, no-frame).
3. **Modelo:** Pydantic (422 en entradas inválidas) — ya lo verifica `autoverificar_contrato.py`.
