'use strict';
/* Demanda de agua · Sector B Chilca — lógica de la página.
   Seguridad: sin librerías externas, sin innerHTML con datos del usuario (solo textContent / DOM),
   validación estricta del CSV y de las respuestas del modelo, tiempos de espera en toda petición. */
(() => {
  const CFG = { API: 'api', CANDIDATOS: ['api', 'http://127.0.0.1:8000', 'http://localhost:8000'], MAX_BYTES: 5 * 1024 * 1024, MAX_DIAS: 20000, MIN_DIAS: 29,
                VENTANA: 28, LOTE: 256, TIMEOUT_MS: 20000, MAX_FILAS_TABLA: 120 };
  const REQ = ['fecha', 'demanda_m3', 'temp_c', 'lluvia_mm', 'feriado'];
  const DIA = 86400000;
  const $ = (id) => document.getElementById(id);
  const NS = 'http://www.w3.org/2000/svg';

  const estado = { datos: [], resultados: [], modo: 'api', conectado: false, ocupado: false };

  /* ---------- utilidades ---------- */
  function h(tag, attrs, ...hijos) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else e.setAttribute(k, v);
    }
    for (const c of hijos) if (c != null) e.append(c.nodeType ? c : document.createTextNode(String(c)));
    return e;
  }
  function svg(tag, attrs) { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, v); return e; }
  const fmt = (x, n = 1) => Number.isFinite(x) ? x.toLocaleString('es-PE', { minimumFractionDigits: n, maximumFractionDigits: n }) : '—';
  const vaciar = (e) => { while (e.firstChild) e.removeChild(e.firstChild); };
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

  function mensaje(id, tipo, titulo, lista) {
    const c = $(id); vaciar(c);
    if (!titulo) return;
    const m = h('div', { class: 'msg ' + tipo }, titulo);
    if (lista && lista.length) m.append(h('ul', {}, ...lista.map((t) => h('li', { text: t }))));
    c.append(m);
  }
  function parseFecha(s) {                       // 'AAAA-MM-DD' estricta → ms UTC o null
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (!m) return null;
    const t = Date.UTC(+m[1], +m[2] - 1, +m[3]), d = new Date(t);
    return (d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3]) ? t : null;
  }
  const iso = (t) => new Date(t).toISOString().slice(0, 10);
  const mediana = (v) => { const s = v.filter(Number.isFinite).sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : NaN; };

  /* ---------- lectura y validación del CSV ---------- */
  function parseCsv(texto) {
    texto = texto.replace(/^\uFEFF/, '').trim();
    const lineas = texto.split(/\r?\n/).filter((l) => l.trim() !== '');
    if (lineas.length < 2) throw new Error('El archivo está vacío o solo tiene encabezado.');
    const sep = lineas[0].split(';').length > lineas[0].split(',').length ? ';' : ',';
    const cab = lineas[0].split(sep).map((s) => s.trim().replace(/^"|"$/g, '').toLowerCase());
    const falta = REQ.filter((c) => !cab.includes(c));
    if (falta.length) throw new Error('Faltan columnas: ' + falta.join(', ') + '. Se esperan: ' + REQ.join(', ') + '.');
    const ix = Object.fromEntries(REQ.map((c) => [c, cab.indexOf(c)]));
    const errores = [], mapa = new Map();
    const num = (s) => { s = (s ?? '').trim().replace(/^"|"$/g, ''); if (s === '') return NaN; if (!/^-?\d+([.,]\d+)?$/.test(s)) return null; return parseFloat(s.replace(',', '.')); };
    for (let i = 1; i < lineas.length; i++) {
      const p = lineas[i].split(sep), n = i + 1;
      const f = (p[ix.fecha] || '').trim().replace(/^"|"$/g, ''), t = parseFecha(f);
      if (t === null) { errores.push(`Línea ${n}: fecha inválida «${f.slice(0, 20)}» (use AAAA-MM-DD).`); continue; }
      const d = num(p[ix.demanda_m3]), tc = num(p[ix.temp_c]), ll = num(p[ix.lluvia_mm]), fe = num(p[ix.feriado]);
      if (d === null || tc === null || ll === null || fe === null) { errores.push(`Línea ${n}: hay un valor no numérico.`); continue; }
      if (d < 0 || d > 1e7) { errores.push(`Línea ${n}: demanda fuera de rango (0 a 10 000 000 m³).`); continue; }
      if (tc < -30 || tc > 60) { errores.push(`Línea ${n}: temperatura fuera de rango (−30 a 60 °C).`); continue; }
      if (ll < 0 || ll > 1000) { errores.push(`Línea ${n}: lluvia fuera de rango (0 a 1 000 mm).`); continue; }
      if (!(Number.isNaN(fe) || fe === 0 || fe === 1)) { errores.push(`Línea ${n}: feriado debe ser 0 o 1.`); continue; }
      if (mapa.has(t)) { errores.push(`Línea ${n}: la fecha ${f} está repetida.`); continue; }
      mapa.set(t, { t, d, tc, ll, fe });
    }
    if (errores.length) { const e = new Error(`Se encontraron ${errores.length} problema(s) en el archivo.`); e.detalles = errores.slice(0, 6); throw e; }
    if (mapa.size < CFG.MIN_DIAS) throw new Error(`Se necesitan al menos ${CFG.MIN_DIAS} días (28 de historial + 1 a evaluar); el archivo trae ${mapa.size}.`);
    const ts = [...mapa.keys()].sort((a, b) => a - b), t0 = ts[0], t1 = ts[ts.length - 1];
    const total = Math.round((t1 - t0) / DIA) + 1;
    if (total > CFG.MAX_DIAS) throw new Error('El rango de fechas es demasiado largo (máx. ' + CFG.MAX_DIAS + ' días).');
    // reindexar a días consecutivos
    const filas = []; let agregados = 0;
    for (let t = t0; t <= t1; t += DIA) {
      const r = mapa.get(t);
      if (r) filas.push({ fecha: iso(t), d: r.d, t: r.tc, l: r.ll, f: r.fe, imp: Number.isNaN(r.d) });
      else { agregados++; filas.push({ fecha: iso(t), d: NaN, t: NaN, l: 0, f: 0, imp: true }); }
    }
    return { filas, agregados, leidas: mapa.size };
  }
  function limpiar(filas) {
    const n = filas.length; let huecos = 0;
    for (let i = 0; i < n; i++) {
      if (!Number.isNaN(filas[i].d)) continue;
      huecos++;
      let a = i - 1; while (a >= 0 && Number.isNaN(filas[a].d)) a--;
      let b = i + 1; while (b < n && Number.isNaN(filas[b].d)) b++;
      if (a < 0 && b >= n) throw new Error('La columna demanda_m3 no tiene ningún valor.');
      filas[i].d = a < 0 ? filas[b].d : b >= n ? filas[a].d : filas[a].d + (filas[b].d - filas[a].d) * (i - a) / (b - a);
    }
    const mt = mediana(filas.map((r) => r.t)); const base = Number.isFinite(mt) ? mt : 12;
    filas.forEach((r) => { if (!Number.isFinite(r.t)) r.t = base; if (!Number.isFinite(r.f)) r.f = 0; });
    // posibles cortes: demanda < 0,80 × mediana centrada de 15 días
    let cortes = 0;
    for (let i = 0; i < n; i++) {
      const med = mediana(filas.slice(Math.max(0, i - 7), Math.min(n, i + 8)).map((r) => r.d));
      if (filas[i].d < 0.8 * med) cortes++;
    }
    return { huecos, cortes };
  }

  /* ---------- carga de datos ---------- */
  function usarDatos(texto, origen) {
    try {
      const { filas, agregados, leidas } = parseCsv(texto);
      const { huecos, cortes } = limpiar(filas);
      estado.datos = filas; estado.resultados = [];
      const dem = filas.map((r) => r.d), media = dem.reduce((a, b) => a + b, 0) / dem.length;
      const k = $('kpisDatos'); vaciar(k); k.hidden = false;
      [['Días', fmt(filas.length, 0)], ['Desde', filas[0].fecha], ['Hasta', filas[filas.length - 1].fecha],
       ['Demanda media (m³)', fmt(media, 0)], ['Huecos interpolados', fmt(huecos, 0)], ['Posibles cortes', fmt(cortes, 0)]]
        .forEach(([a, b]) => k.append(h('div', { class: 'kpi' }, h('b', { text: b }), h('span', { text: a }))));
      const avisos = [];
      if (agregados) avisos.push(`Se completaron ${agregados} día(s) faltantes en el calendario (interpolados).`);
      if (cortes) avisos.push(`${cortes} día(s) con caída brusca (posible corte de suministro): el modelo no los trata como demanda normal.`);
      mensaje('msgDatos', avisos.length ? 'warn' : 'ok', `Base cargada: ${origen} · ${fmt(leidas, 0)} filas leídas.`, avisos);
      $('boxHist').hidden = false;
      leyenda('legHist', [{ nombre: 'Demanda observada (m³)', color: '#1768ac' }]);
      grafico($('gHist'), filas.map((r) => r.fecha), [{ nombre: 'Demanda', color: '#1768ac', valores: dem }]);
      const ult = filas[filas.length - 1];
      $('fFecha').value = iso(parseFecha(ult.fecha) + DIA);
      $('fTemp').value = (Math.round(ult.t * 10) / 10).toString();
      $('fLluvia').value = '0';
      const maxN = Math.min(1000, filas.length - CFG.VENTANA);
      $('nDias').max = String(maxN); $('nDias').value = String(Math.min(90, maxN));
      $('resPron').replaceChildren(); $('resBack').hidden = true; mensaje('msgBack', 'info', '');
      $('btnCsv').disabled = true; refrescarBotones();
    } catch (e) { mensaje('msgDatos', 'err', e.message, e.detalles); }
  }
  function leerArchivo(f) {
    if (!f) return;
    if (!/\.csv$/i.test(f.name)) return mensaje('msgDatos', 'err', 'Solo se aceptan archivos .csv.');
    if (f.size > CFG.MAX_BYTES) return mensaje('msgDatos', 'err', 'El archivo supera los 5 MB.');
    if (f.size === 0) return mensaje('msgDatos', 'err', 'El archivo está vacío.');
    const rd = new FileReader();
    rd.onerror = () => mensaje('msgDatos', 'err', 'No se pudo leer el archivo.');
    rd.onload = () => usarDatos(String(rd.result), f.name.slice(0, 60));
    rd.readAsText(f);
  }
  async function cargarEjemplo() {
    const nombre = $('selEjemplo').value;
    try {
      const r = await conTimeout('ejemplos/' + encodeURIComponent(nombre));
      if (!r.ok) throw new Error('HTTP ' + r.status);
      usarDatos(await r.text(), nombre);
    } catch (e) { mensaje('msgDatos', 'err', 'No se pudo cargar el ejemplo. Abre la página con servidor_web.py (http://127.0.0.1:8080).'); }
  }

  /* ---------- red ---------- */
  async function conTimeout(url, opciones = {}) {
    const ac = new AbortController(), tm = setTimeout(() => ac.abort(), CFG.TIMEOUT_MS);
    try { return await fetch(url, { ...opciones, signal: ac.signal, credentials: 'omit' }); }
    catch (e) { throw new Error(e.name === 'AbortError' ? 'El servicio tardó demasiado en responder.' : 'No hay conexión con el servicio.'); }
    finally { clearTimeout(tm); }
  }
  async function post(ruta, cuerpo) {
    const r = await conTimeout(CFG.API + ruta, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) });
    let j = {}; try { j = await r.json(); } catch (_) { /* respuesta no JSON */ }
    if (!r.ok) throw new Error(`El modelo respondió HTTP ${r.status}` + (typeof j.detail === 'string' ? ': ' + j.detail.slice(0, 120) : ' (datos rechazados).'));
    return j;
  }
  async function salud() {
    const dot = $('dot'), txt = $('pillTxt');
    if (estado.modo === 'demo') { dot.className = 'dot demo'; txt.textContent = 'Modo demostración (no es la GRU)'; return; }
    dot.className = 'dot'; txt.textContent = 'Buscando el modelo…';
    estado.conectado = false;
    for (const c of (location.protocol === 'https:' ? CFG.CANDIDATOS.slice(1) : CFG.CANDIDATOS)) {                 // 1) puente del servidor (misma página)  2) modelo directo en tu PC
      try {
        const r = await conTimeout(c + '/salud'); if (!r.ok) continue;
        const j = await r.json(); CFG.API = c; estado.conectado = true;
        dot.className = 'dot ok';
        txt.textContent = 'Modelo conectado' + (typeof (j.version || j.modelo) === 'string' ? ' · ' + (j.version || j.modelo).slice(0, 12) : '') + (c === 'api' ? '' : ' (directo)');
        $('avisoModo').hidden = true; refrescarBotones(); return;
      } catch (_) { /* probar el siguiente */ }
    }
    dot.className = 'dot mal'; txt.textContent = 'Sin conexión con el modelo';
    if (location.protocol === 'https:') { cambiarModo('demo', true); return; }   // página alojada (GitHub Pages): demostración
    const a = $('avisoModo'); a.hidden = false; a.className = 'banner warn'; vaciar(a);
    a.append('El modelo no responde en el puerto 8000. Inicia el servicio (Docker o uvicorn) o prueba la página con el ', h('b', { text: 'modo demostración' }), '. ',
             h('button', { type: 'button', class: 'sec', id: 'btnIrDemo' }, 'Activar demostración'));
    $('btnIrDemo').addEventListener('click', () => cambiarModo('demo'));
    refrescarBotones();
  }
  function cambiarModo(m, auto) {
    estado.modo = m;
    $('modoApi').classList.toggle('activo', m === 'api'); $('modoDemo').classList.toggle('activo', m === 'demo');
    $('modoApi').setAttribute('aria-pressed', String(m === 'api')); $('modoDemo').setAttribute('aria-pressed', String(m === 'demo'));
    const a = $('avisoModo');
    if (m === 'demo') { a.hidden = false; a.className = 'banner info'; a.textContent = (auto ? 'Página alojada sin modelo conectado: se activó el modo demostración. ' : 'Modo demostración: ') + 'usa un predictor sencillo local (mezcla del mismo día de la semana y de ayer) para probar la página sin el modelo. No representa a la GRU. Para usar tu modelo real, corre el servicio en http://127.0.0.1:8000 con CORS activado (ver README) y pulsa «Modelo real (API)».'; }
    else a.hidden = true;
    salud();
  }

  /* ---------- predicción ---------- */
  function predictorDemo(c) {                        // historial[27] = día anterior a «fecha»
    const h = c.historial, mismo = (h[21] + h[14] + h[7] + h[0]) / 4;
    const v = 0.6 * mismo + 0.4 * h[27] * (c.feriado ? 1.03 : 1);
    return v;
  }
  async function predecirLote(casos, avance) {
    const out = [];
    for (let k = 0; k < casos.length; k += CFG.LOTE) {
      const trozo = casos.slice(k, k + CFG.LOTE);
      if (estado.modo === 'demo') trozo.forEach((c) => out.push(predictorDemo(c)));
      else {
        const j = await post('/predecir_lote', { casos: trozo });
        if (!j || !Array.isArray(j.resultados) || j.resultados.length !== trozo.length) throw new Error('Respuesta inesperada del modelo (lote).');
        j.resultados.forEach((x) => out.push(x && x.demanda_m3));
      }
      if (avance) avance(Math.min(1, (k + CFG.LOTE) / casos.length));
      await new Promise((r) => setTimeout(r, 0));    // cede el hilo: la barra se actualiza
    }
    if (!out.every((v) => typeof v === 'number' && Number.isFinite(v) && v >= 0)) throw new Error('El modelo devolvió valores no válidos.');
    return out;
  }
  const casoEn = (i) => { const d = estado.datos; return { fecha: d[i].fecha, historial: d.slice(i - CFG.VENTANA, i).map((r) => r.d), temp_c: d[i].t, lluvia_mm: d[i].l, feriado: d[i].f }; };

  async function pronosticar(ev) {
    ev.preventDefault();
    if (estado.ocupado || !estado.datos.length) return;
    const fecha = $('fFecha').value, t = parseFecha(fecha), tc = parseFloat($('fTemp').value), ll = parseFloat($('fLluvia').value), fe = parseInt($('fFeriado').value, 10);
    const errs = [];
    if (t === null) errs.push('Fecha inválida.');
    if (!Number.isFinite(tc) || tc < -20 || tc > 50) errs.push('La temperatura debe estar entre −20 y 50 °C.');
    if (!Number.isFinite(ll) || ll < 0 || ll > 500) errs.push('La lluvia debe estar entre 0 y 500 mm.');
    if (errs.length) return mensaje('resPron', 'err', 'Revisa los datos del formulario.', errs);
    const hist = estado.datos.slice(-CFG.VENTANA).map((r) => r.d);
    const caso = { fecha, historial: hist, temp_c: tc, lluvia_mm: ll, feriado: fe };
    estado.ocupado = true; refrescarBotones();
    try {
      let valor, modelo;
      if (estado.modo === 'demo') { valor = predictorDemo(caso); modelo = 'demo'; }
      else { const j = await post('/predecir', caso); valor = j.demanda_m3; modelo = typeof j.modelo === 'string' ? j.modelo.slice(0, 20) : '—'; }
      if (typeof valor !== 'number' || !Number.isFinite(valor) || valor < 0) throw new Error('El modelo devolvió un valor no válido.');
      const ayer = hist[hist.length - 1], dif = valor - ayer, caja = $('resPron'); vaciar(caja);
      caja.append(h('div', { class: 'pron' },
        h('div', {}, h('div', { class: 'gran', text: fmt(valor, 0) + ' m³' }), h('small', { text: `Demanda estimada para el ${fecha}` })),
        h('div', {}, h('b', { text: (dif >= 0 ? '+' : '') + fmt(dif, 0) + ' m³' }), h('small', { text: `frente al último día observado (${fmt(ayer, 0)} m³)` })),
        h('div', {}, h('b', { text: modelo }), h('small', { text: 'modelo utilizado' }))));
    } catch (e) { mensaje('resPron', 'err', e.message); }
    estado.ocupado = false; refrescarBotones();
  }

  /* ---------- retroprueba ---------- */
  async function retroprueba(ev) {
    ev.preventDefault();
    if (estado.ocupado || !estado.datos.length) return;
    const maxN = estado.datos.length - CFG.VENTANA;
    const bruto = parseInt($('nDias').value, 10);
    if (!Number.isFinite(bruto) || bruto < 1) return mensaje('msgBack', 'err', 'Indica un número de días mayor o igual a 1.');
    const N = clamp(bruto, 1, Math.min(1000, maxN));
    $('nDias').value = String(N);
    const idx = Array.from({ length: N }, (_, k) => estado.datos.length - N + k);
    const pb = $('progreso'), barra = $('barra');
    pb.hidden = false; barra.style.width = '0%'; mensaje('msgBack', 'info', 'Consultando al modelo…');
    estado.ocupado = true; refrescarBotones();
    try {
      const pred = await predecirLote(idx.map(casoEn), (p) => { barra.style.width = Math.round(p * 100) + '%'; });
      estado.resultados = idx.map((i, k) => ({ fecha: estado.datos[i].fecha, real: estado.datos[i].d, pred: pred[k], pers: estado.datos[i - 1].d, imp: estado.datos[i].imp }));
      mostrarResultados(N);
      const ajuste = bruto !== N ? ` (ajustado desde ${bruto}: el máximo para tu base es ${Math.min(1000, maxN)})` : '';
      mensaje('msgBack', 'ok', `Retroprueba de ${N} días completada con ${estado.modo === 'demo' ? 'el modo demostración' : 'el modelo real'}${ajuste}.`);
      $('btnCsv').disabled = false;
    } catch (e) { mensaje('msgBack', 'err', e.message); $('resBack').hidden = true; }
    pb.hidden = true; estado.ocupado = false; refrescarBotones();
  }
  function metricas(rs) {
    const em = rs.map((r) => r.real - r.pred), ep = rs.map((r) => r.real - r.pers);
    const rmse = (a) => Math.sqrt(a.reduce((s, e) => s + e * e, 0) / a.length), mae = (a) => a.reduce((s, e) => s + Math.abs(e), 0) / a.length;
    const mape = rs.reduce((s, r) => s + Math.abs(r.real - r.pred) / (r.real || 1), 0) / rs.length * 100;
    return { rmse: rmse(em), mae: mae(em), mape, rmseP: rmse(ep), maeP: mae(ep) };
  }
  function mostrarResultados(N) {
    const rs = estado.resultados, m = metricas(rs), razon = m.rmse / m.rmseP, mejora = (1 - razon) * 100;
    $('resBack').hidden = false;
    const v = $('veredicto'); vaciar(v);
    const tipo = razon < 0.97 ? 'bueno' : razon > 1.03 ? 'malo' : 'igual';
    v.className = 'veredicto ' + tipo;
    v.append(h('div', {},
      tipo === 'bueno' ? `El modelo supera a la persistencia: error ${fmt(mejora, 1)} % menor.` : tipo === 'malo' ? `El modelo es peor que la persistencia: error ${fmt(-mejora, 1)} % mayor.` : 'El modelo y la persistencia rinden casi igual.',
      h('small', { text: `Razón RMSE modelo / persistencia = ${fmt(razon, 3)} (menor que 1 es mejor) · evaluado en ${fmt(N, 0)} días.` })));
    const k = $('kpisBack'); vaciar(k);
    [['RMSE modelo (m³)', fmt(m.rmse), 'modelo'], ['MAE modelo (m³)', fmt(m.mae), 'modelo'], ['MAPE (%)', fmt(m.mape, 2), 'modelo'],
     ['RMSE persistencia (m³)', fmt(m.rmseP), ''], ['Razón RMSE', fmt(razon, 3), tipo === 'bueno' ? 'bueno' : tipo === 'malo' ? 'malo' : '']]
      .forEach(([a, b, c]) => k.append(h('div', { class: 'kpi ' + c }, h('b', { text: b }), h('span', { text: a }))));
    const c = $('comparacion'); vaciar(c);
    const mx = Math.max(m.rmse, m.rmseP);
    [['Modelo', m.rmse, '#e8821e'], ['Persistencia', m.rmseP, '#8fa3b3']].forEach(([n, val, col]) => {
      const r = h('div', { class: 'cmp' }, h('span', { text: n + ' (RMSE)' }), h('div', { class: 'pista' }, h('div', { class: 'rell' })), h('strong', { text: fmt(val) }));
      r.querySelector('.rell').style.width = Math.max(2, val / mx * 100) + '%'; r.querySelector('.rell').style.background = col; c.append(r);
    });
    leyenda('legBack', [{ nombre: 'Observada', color: '#1768ac' }, { nombre: 'Modelo', color: '#e8821e' }, { nombre: 'Persistencia (ayer)', color: '#8fa3b3', punteada: true }]);
    grafico($('gBack'), rs.map((r) => r.fecha), [
      { nombre: 'Observada', color: '#1768ac', valores: rs.map((r) => r.real) },
      { nombre: 'Modelo', color: '#e8821e', valores: rs.map((r) => r.pred) },
      { nombre: 'Persistencia', color: '#8fa3b3', valores: rs.map((r) => r.pers), punteada: true }]);
    // tabla (últimos días primero)
    const lim = Math.min(rs.length, CFG.MAX_FILAS_TABLA), cuerpo = h('tbody');
    const umbral = m.mae;
    rs.slice(-lim).reverse().forEach((r) => {
      const e = r.real - r.pred, a = Math.abs(e), cl = a < umbral ? 'e1' : a < 2 * umbral ? 'e2' : 'e3';
      cuerpo.append(h('tr', {}, h('td', { text: r.fecha + (r.imp ? ' *' : '') }), h('td', { text: fmt(r.real) }), h('td', { text: fmt(r.pred) }),
        h('td', { class: cl, text: (e >= 0 ? '+' : '') + fmt(e) }), h('td', { text: fmt(r.pers) })));
    });
    $('tablaBack').replaceChildren(h('table', {}, h('thead', {}, h('tr', {}, ...['Fecha', 'Real (m³)', 'Modelo (m³)', 'Error (m³)', 'Ayer (m³)'].map((t) => h('th', { text: t })))), cuerpo));
    $('notaTabla').textContent = (rs.length > lim ? `Se muestran los últimos ${lim} de ${rs.length} días; el CSV descargable incluye todos. ` : '') + '* día con valor interpolado (no observado). Error = real − modelo; color según el MAE.';
  }
  function descargarCsv() {
    if (!estado.resultados.length) return;
    const seguro = (s) => /^[=+\-@\t\r]/.test(s) ? "'" + s : s;       // anti inyección de fórmulas en Excel
    const f2 = (x) => x.toFixed(2);
    const filas = ['fecha,real_m3,modelo_m3,error_m3,persistencia_m3,dia_interpolado,modo'].concat(
      estado.resultados.map((r) => [seguro(r.fecha), f2(r.real), f2(r.pred), f2(r.real - r.pred), f2(r.pers), r.imp ? 1 : 0, estado.modo].join(',')));
    const blob = new Blob(['\uFEFF' + filas.join('\n') + '\n'], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob), a = h('a', { href: url, download: `resultados_retroprueba_${iso(Date.now())}.csv` });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  /* ---------- gráficos SVG propios ---------- */
  function leyenda(id, items) {
    const c = $(id); vaciar(c);
    items.forEach((it) => { const i = h('i', { class: it.punteada ? 'pun' : '' }); i.style.borderTopColor = it.color; c.append(h('span', {}, i, it.nombre)); });
  }
  function escalaNice(min, max, n = 5) {
    const span = max - min || 1, paso0 = span / n, mag = Math.pow(10, Math.floor(Math.log10(paso0))), r = paso0 / mag;
    const paso = (r < 1.5 ? 1 : r < 3 ? 2 : r < 7 ? 5 : 10) * mag, a = Math.floor(min / paso) * paso, b = Math.ceil(max / paso) * paso, ticks = [];
    for (let v = a; v <= b + 1e-9; v += paso) ticks.push(v);
    return { a, b, ticks };
  }
  function grafico(host, etiquetas, series) {
    host._args = [etiquetas, series]; vaciar(host);
    const W = Math.max(320, host.clientWidth || 800), H = host.clientHeight || 340, P = { l: 58, r: 14, t: 12, b: 28 };
    const pw = W - P.l - P.r, ph = H - P.t - P.b, n = etiquetas.length;
    let mn = Infinity, mx = -Infinity;
    series.forEach((s) => s.valores.forEach((v) => { if (v < mn) mn = v; if (v > mx) mx = v; }));
    const esc = escalaNice(mn - (mx - mn) * 0.04, mx + (mx - mn) * 0.04), X = (i) => P.l + (n === 1 ? pw / 2 : i / (n - 1) * pw), Y = (v) => P.t + ph - (v - esc.a) / (esc.b - esc.a) * ph;
    const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Gráfico de líneas de demanda' });
    esc.ticks.forEach((v) => {
      s.append(svg('line', { x1: P.l, x2: W - P.r, y1: Y(v), y2: Y(v), stroke: '#e4ecf3' }));
      const t = svg('text', { x: P.l - 8, y: Y(v) + 4, 'text-anchor': 'end' }); t.textContent = fmt(v, 0); s.append(t);
    });
    const nx = Math.min(6, n);
    for (let k = 0; k < nx; k++) {
      const i = nx === 1 ? 0 : Math.round(k / (nx - 1) * (n - 1)), t = svg('text', { x: X(i), y: H - 8, 'text-anchor': k === 0 ? 'start' : k === nx - 1 ? 'end' : 'middle' });
      t.textContent = etiquetas[i]; s.append(t);
    }
    const paso = Math.max(1, Math.ceil(n / (pw * 1.5)));            // decimación por cubos (mín. y máx.) para series largas
    series.forEach((se) => {
      let d = '';
      if (paso === 1) se.valores.forEach((v, i) => { d += (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(v).toFixed(1); });
      else for (let a = 0; a < n; a += paso) {
        const seg = se.valores.slice(a, a + paso); let imn = 0, imx = 0;
        seg.forEach((v, j) => { if (v < seg[imn]) imn = j; if (v > seg[imx]) imx = j; });
        [imn, imx].sort((p, q) => p - q).forEach((j) => { d += (d ? 'L' : 'M') + X(a + j).toFixed(1) + ' ' + Y(seg[j]).toFixed(1); });
      }
      const attrs = { d, fill: 'none', stroke: se.color, 'stroke-width': paso === 1 ? 2 : 1.3, 'stroke-linejoin': 'round' };
      if (se.punteada) attrs['stroke-dasharray'] = '5 4';
      s.append(svg('path', attrs));
    });
    const guia = svg('line', { y1: P.t, y2: P.t + ph, stroke: '#7f97aa', 'stroke-dasharray': '3 3', visibility: 'hidden' });
    s.append(guia); host.append(s);
    const tip = h('div', { class: 'tip' }); tip.hidden = true; host.append(tip);
    s.addEventListener('mousemove', (e) => {
      const r = s.getBoundingClientRect(), x = (e.clientX - r.left) * (W / r.width);
      const i = clamp(Math.round((x - P.l) / pw * (n - 1)), 0, n - 1);
      guia.setAttribute('x1', X(i)); guia.setAttribute('x2', X(i)); guia.setAttribute('visibility', 'visible');
      vaciar(tip); tip.append(h('b', { text: etiquetas[i] }));
      series.forEach((se) => { const dot = h('i'); dot.style.background = se.color; tip.append(h('div', {}, dot, `${se.nombre}: ${fmt(se.valores[i])} m³`)); });
      tip.hidden = false; tip.style.left = clamp(X(i) * r.width / W, 70, r.width - 70) + 'px'; tip.style.top = (Y(series[0].valores[i]) * r.height / H) + 'px';
    });
    s.addEventListener('mouseleave', () => { tip.hidden = true; guia.setAttribute('visibility', 'hidden'); });
  }

  /* ---------- eventos ---------- */
  function refrescarBotones() {
    const ok = estado.datos.length > 0 && !estado.ocupado && (estado.modo === 'demo' || estado.conectado);
    $('btnPron').disabled = !ok; $('btnBack').disabled = !ok;
    $('btnCsv').disabled = !estado.resultados.length || estado.ocupado;
    $('btnBack').textContent = estado.ocupado ? 'Procesando…' : 'Ejecutar retroprueba';
  }
  const drop = $('drop');
  $('btnElegir').addEventListener('click', (e) => { e.stopPropagation(); $('archivo').click(); });
  drop.addEventListener('click', () => $('archivo').click());
  drop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('archivo').click(); } });
  $('archivo').addEventListener('change', (e) => { leerArchivo(e.target.files[0]); e.target.value = ''; });
  ['dragenter', 'dragover'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add('sobre'); }));
  ['dragleave', 'drop'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove('sobre'); }));
  drop.addEventListener('drop', (e) => leerArchivo(e.dataTransfer.files[0]));
  window.addEventListener('dragover', (e) => e.preventDefault()); window.addEventListener('drop', (e) => e.preventDefault());
  $('btnEjemplo').addEventListener('click', cargarEjemplo);
  $('selEjemplo').addEventListener('change', () => { $('lnkEjemplo').href = 'ejemplos/' + encodeURIComponent($('selEjemplo').value); });
  $('formPron').addEventListener('submit', pronosticar);
  $('formBack').addEventListener('submit', retroprueba);
  $('btnCsv').addEventListener('click', descargarCsv);
  document.querySelectorAll('.chip').forEach((b) => b.addEventListener('click', () => { $('nDias').value = b.dataset.n; }));
  $('modoApi').addEventListener('click', () => cambiarModo('api'));
  $('modoDemo').addEventListener('click', () => cambiarModo('demo'));
  let rz; window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => ['gHist', 'gBack'].forEach((id) => { const g = $(id); if (g._args && !g.closest('[hidden]')) grafico(g, ...g._args); }), 150); });

  salud();
})();
