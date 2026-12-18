# AquaForecast AI Pro v2 · Sector B Chilca

## Estructura de carpetas
- `.nojekyll` — Evita que GitHub Pages ignore archivos estáticos.
- `index.html` — Panel principal con navegación, modo claro/oscuro y AquaBot flotante.
- `static/estilos.css` — Diseño moderno glass/elevado, animaciones, scrollbar personalizado y fix de cierre del robot (`[hidden]`).
- `static/app.js` — Motor demo inteligente (sin errores 405), selector de ejemplos al azar, conexión directa a Supabase y AquaBot con voz y control de la app.
- `ejemplos/` — 4 bases CSV listas para probar (incluye `ejemplo_1` completo, 180 días, huecos/cortes y formato Excel `;`).
- `docs/supabase_schema.sql` — SQL listo para crear las tablas `demanda_agua` y `pronosticos` en Supabase.

## Publicación en GitHub Pages
Sube **todo el contenido** de esta carpeta a la raíz de tu repositorio `PROYECTO_IA` y recarga con `Ctrl + Shift + R`.
