# Página web · Demanda de agua Sector B Chilca (v2)

## Ejecutar en Visual Studio Code
1. Copia esta carpeta `web/` junto a tu carpeta `servicio/`.
2. Terminal 1 (modelo):  `docker run --rm -p 8000:8000 demanda-chilca:v2`
3. Terminal 2 (página):
   ```
   cd web
   pip install -r requirements_web.txt
   python servidor_web.py
   ```
4. Abre http://127.0.0.1:8080
   Sin el modelo puedes probar todo con el botón "Modo demostración" (no es la GRU).

## Contenido
- `index.html`, `static/estilos.css`, `static/app.js`: la página (sin librerías externas).
- `servidor_web.py`: servidor seguro (lista cerrada de archivos, 3 rutas del modelo, CSP, límite 2 MB, solo localhost).
- `ejemplos/`: 4 CSV de ejemplo gratuitos (datos sintéticos).

## Formato del CSV
`fecha,demanda_m3,temp_c,lluvia_mm,feriado` · fecha AAAA-MM-DD · separador , o ; · mínimo 29 días · máx. 5 MB.
