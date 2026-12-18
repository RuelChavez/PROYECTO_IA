/* AquaForecast AI Pro v2 — Ejemplos al azar, Supabase automático, AquaBot interactivo con voz */
(() => {
  "use strict";

  const AVATARS = ["🤖", "💧", "🛸", "🧠"];
  const EJEMPLOS = [
    "ejemplos/ejemplo_1_sectorB_completo_2021_2025.csv",
    "ejemplos/ejemplo_2_ultimos_180_dias.csv",
    "ejemplos/ejemplo_3_con_huecos_y_cortes.csv",
    "ejemplos/ejemplo_4_punto_y_coma.csv",
  ];

  const state = {
    datos: [],
    huecos: 0,
    backRes: [],
    ultimoPron: null,
    apiUrl: localStorage.getItem("aq_api_url") || "demo",
    supaUrl: localStorage.getItem("aq_supa_url") || "",
    supaKey: localStorage.getItem("aq_supa_key") || "",
    theme: localStorage.getItem("aq_theme") || "dark",
    avatarIdx: parseInt(localStorage.getItem("aq_avatar") || "0", 10) % AVATARS.length,
  };

  const $ = (id) => document.getElementById(id);

  function setAlert(id, msg, type = "info") {
    const el = $(id);
    if (!el) return;
    if (!msg) { el.hidden = true; el.textContent = ""; return; }
    el.hidden = false;
    el.className = "alert " + type;
    el.textContent = msg;
  }

  function fmt(n, d = 0) {
    return Number(n).toLocaleString("es-PE", { minimumFractionDigits: d, maximumFractionDigits: d });
  }

  function goTab(tabName) {
    document.querySelectorAll(".nav-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === tabName));
    document.querySelectorAll(".tab-panel").forEach((p) => p.classList.toggle("active", p.id === "tab-" + tabName));
  }

  function updateStatusBadges() {
    const stM = $("statusModelo");
    const chip = $("modeChip");
    const badge = $("pronMotorBadge");
    if (state.apiUrl === "demo") {
      stM.innerHTML = '<i class="dot"></i><span>Modo Demo</span>';
      chip.textContent = "Motor Demo Inteligente (sin errores 405)";
      badge.textContent = "Motor: Demo Inteligente";
    } else {
      stM.innerHTML = '<i class="dot"></i><span>API Custom</span>';
      chip.textContent = "API: " + state.apiUrl;
      badge.textContent = "Motor: " + state.apiUrl;
    }
    const stS = $("statusSupa");
    if (state.supaUrl && state.supaKey) {
      stS.innerHTML = '<i class="dot"></i><span>Conectado</span>';
    } else {
      stS.innerHTML = '<i class="dot off"></i><span>Sin configurar</span>';
    }
  }

  function applyTheme(t) {
    state.theme = t;
    document.documentElement.setAttribute("data-theme", t);
    $("btnTheme").textContent = t === "dark" ? "☀️ Modo Claro" : "🌙 Modo Oscuro";
    localStorage.setItem("aq_theme", t);
  }

  function applyAvatar(idx) {
    state.avatarIdx = idx % AVATARS.length;
    localStorage.setItem("aq_avatar", String(state.avatarIdx));
    $("botAvatarBtn").textContent = AVATARS[state.avatarIdx];
    $("botFabIcon").textContent = AVATARS[state.avatarIdx];
  }

  document.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.addEventListener("click", () => goTab(btn.dataset.tab));
  });

  function generarEjemploLocal(dias = 1826, seedInit = 42) {
    const out = [];
    const start = new Date("2025-12-31T00:00:00Z");
    start.setUTCDate(start.getUTCDate() - (dias - 1));
    let seed = seedInit;
    const rand = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
    for (let i = 0; i < dias; i++) {
      const dt = new Date(start.getTime() + i * 86400000);
      const fecha = dt.toISOString().slice(0, 10);
      const mes = dt.getUTCMonth() + 1;
      const dow = dt.getUTCDay();
      const temp = +(11.5 + 3.2 * Math.sin((mes - 10) * Math.PI / 6) + (rand() - 0.5) * 3.2).toFixed(1);
      const lluvia = (mes >= 11 || mes <= 3) && rand() > 0.55 ? +(rand() * 14).toFixed(1) : +(rand() < 0.1 ? rand() * 3 : 0).toFixed(1);
      const feriado = (fecha.endsWith("-01-01") || fecha.endsWith("-07-28") || fecha.endsWith("-12-25")) ? 1 : 0;
      const corte = rand() < 0.015 ? 0.52 : 1.0;
      const demanda = Math.max(1200, Math.round((4010 + (temp - 11.5) * 58 - lluvia * 18 + (dow === 0 ? 120 : 0) + (feriado ? 180 : 0) + (rand() - 0.5) * 320) * corte));
      out.push({ fecha, demanda_m3: demanda, temp_c: temp, lluvia_mm: lluvia, feriado });
    }
    return out;
  }

  function parseCSV(text) {
    const lines = text.replace(/\r/g, "").split("\n").map((l) => l.trim()).filter(Boolean);
    if (lines.length < 30) throw new Error("El archivo debe tener encabezado y al menos 29 filas.");
    const sep = (lines[0].split(";").length > lines[0].split(",").length) ? ";" : ",";
    const headers = lines[0].split(sep).map((h) => h.trim().toLowerCase().replace(/^"|"$/g, ""));
    const idx = {
      fecha: headers.indexOf("fecha"),
      demanda_m3: headers.indexOf("demanda_m3"),
      temp_c: headers.indexOf("temp_c"),
      lluvia_mm: headers.indexOf("lluvia_mm"),
      feriado: headers.indexOf("feriado"),
    };
    if (Object.values(idx).some((i) => i < 0)) {
      throw new Error("Faltan columnas requeridas: fecha, demanda_m3, temp_c, lluvia_mm, feriado");
    }
    const toNum = (v) => {
      const s = String(v ?? "").trim().replace(/"/g, "").replace(",", ".");
      const n = Number(s);
      return Number.isFinite(n) ? n : NaN;
    };
    const rows = [];
    let huecos = 0;
    for (let i = 1; i < lines.length; i++) {
      const c = lines[i].split(sep);
      const fecha = (c[idx.fecha] || "").trim().replace(/"/g, "");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) continue;
      let d = toNum(c[idx.demanda_m3]);
      let t = toNum(c[idx.temp_c]);
      let l = toNum(c[idx.lluvia_mm]);
      let f = Math.round(toNum(c[idx.feriado]) || 0);
      if (!Number.isFinite(d)) { d = NaN; huecos++; }
      if (!Number.isFinite(t)) t = 12;
      if (!Number.isFinite(l)) l = 0;
      rows.push({ fecha, demanda_m3: d, temp_c: t, lluvia_mm: l, feriado: f ? 1 : 0 });
    }
    rows.sort((a, b) => a.fecha.localeCompare(b.fecha));
    const validos = rows.filter((r) => Number.isFinite(r.demanda_m3)).map((r) => r.demanda_m3);
    const media = validos.reduce((a, b) => a + b, 0) / (validos.length || 1);
    for (let i = 0; i < rows.length; i++) {
      if (!Number.isFinite(rows[i].demanda_m3)) {
        let prev = null, next = null;
        for (let p = i - 1; p >= 0; p--) if (Number.isFinite(rows[p].demanda_m3)) { prev = rows[p].demanda_m3; break; }
        for (let n = i + 1; n < rows.length; n++) if (Number.isFinite(rows[n].demanda_m3)) { next = rows[n].demanda_m3; break; }
        rows[i].demanda_m3 = Math.round(prev !== null && next !== null ? (prev + next) / 2 : (prev ?? next ?? media));
      }
    }
    return { rows, huecos };
  }

  function cargarDatosEnUI(rows, huecos = 0, origen = "archivo") {
    state.datos = rows;
    state.huecos = huecos;
    $("panelDatos").hidden = false;
    setAlert("alertDatos", `Base cargada correctamente (${origen}): ${fmt(rows.length)} días listos.`, "ok");

    const demandas = rows.map((r) => r.demanda_m3);
    const media = demandas.reduce((a, b) => a + b, 0) / demandas.length;
    const maxD = Math.max(...demandas);

    $("kpisDatos").innerHTML = [
      ["Días registrados", fmt(rows.length)],
      ["Desde", rows[0].fecha],
      ["Hasta", rows[rows.length - 1].fecha],
      ["Demanda media (m³)", fmt(media)],
      ["Máxima (m³)", fmt(maxD)],
      ["Huecos interpolados", fmt(huecos)],
    ].map(([k, v]) => `<div class="kpi"><span>${k}</span><strong>${v}</strong></div>`).join("");

    const last = new Date(rows[rows.length - 1].fecha + "T00:00:00Z");
    last.setUTCDate(last.getUTCDate() + 1);
    $("fFecha").value = last.toISOString().slice(0, 10);

    const ma30 = rows.map((_, i) => {
      const s = Math.max(0, i - 29);
      const slice = demandas.slice(s, i + 1);
      return slice.reduce((a, b) => a + b, 0) / slice.length;
    });
    renderLineChart("chartHist", rows.map((r) => r.fecha), [
      { data: demandas, color: "#38bdf8", width: 1.6 },
      { data: ma30, color: "#f59e0b", width: 2 },
    ]);

    $("tablaPreview").innerHTML = `<table><thead><tr><th>Fecha</th><th>Demanda (m³)</th><th>Temp (°C)</th><th>Lluvia (mm)</th><th>Feriado</th></tr></thead><tbody>` +
      rows.slice(0, 50).map((r) => `<tr><td>${r.fecha}</td><td>${fmt(r.demanda_m3)}</td><td>${r.temp_c}</td><td>${r.lluvia_mm}</td><td>${r.feriado ? "Sí" : "No"}</td></tr>`).join("") +
      `</tbody></table>`;
  }

  function renderLineChart(containerId, labels, series) {
    const el = $(containerId);
    const W = 900, H = 270, P = { l: 54, r: 16, t: 16, b: 30 };
    const all = series.flatMap((s) => s.data).filter(Number.isFinite);
    const min = Math.min(...all) * 0.96;
    const max = Math.max(...all) * 1.03 || 1;
    const n = labels.length;
    const x = (i) => P.l + (i / Math.max(1, n - 1)) * (W - P.l - P.r);
    const y = (v) => P.t + (1 - (v - min) / (max - min || 1)) * (H - P.t - P.b);

    let grid = "";
    for (let k = 0; k <= 4; k++) {
      const val = min + ((max - min) * k) / 4;
      const yy = y(val).toFixed(1);
      grid += `<line x1="${P.l}" y1="${yy}" x2="${W - P.r}" y2="${yy}" stroke="rgba(148,163,184,0.18)" stroke-dasharray="3 3"/>`;
      grid += `<text x="${P.l - 8}" y="${+yy + 4}" text-anchor="end" fill="#94a3b8" font-size="11">${fmt(val)}</text>`;
    }
    const step = Math.max(1, Math.floor(n / 6));
    let xLabels = "";
    for (let i = 0; i < n; i += step) {
      xLabels += `<text x="${x(i).toFixed(1)}" y="${H - 8}" text-anchor="middle" fill="#94a3b8" font-size="10">${labels[i]}</text>`;
    }
    const paths = series.map((s) => {
      const d = s.data.map((v, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
      return `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="${s.width || 2}" stroke-linejoin="round"/>`;
    }).join("");
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${grid}${xLabels}${paths}</svg>`;
  }

  function predecirLocal(ventana, fecha, temp, lluvia, feriado) {
    const t = Number.isFinite(+temp) ? +temp : 12;
    const l = Math.max(0, Number.isFinite(+lluvia) ? +lluvia : 0);
    const f = +feriado ? 1 : 0;
    const ult = ventana.slice(-28);
    const prom28 = ult.reduce((a, r) => a + r.demanda_m3, 0) / ult.length;
    const prom7 = ventana.slice(-7).reduce((a, r) => a + r.demanda_m3, 0) / Math.min(7, ventana.length);
    const base = 0.6 * prom7 + 0.4 * prom28;
    const tempProm = ult.reduce((a, r) => a + r.temp_c, 0) / ult.length;
    const dow = new Date(fecha + "T00:00:00Z").getUTCDay();
    const efectoClima = (t - tempProm) * 52 - l * 15 + (f ? 165 : 0) + (dow === 0 ? 95 : 0);
    const pred = Math.max(500, Math.round(base + efectoClima));
    return { pred, inf: Math.round(pred * 0.94), sup: Math.round(pred * 1.06), motor: "Demo Inteligente (local)", base: Math.round(base), efectoClima: Math.round(efectoClima) };
  }

  async function cargarEjemploRuta(ruta) {
    try {
      const r = await fetch(ruta);
      if (!r.ok) throw new Error("fallback");
      const { rows, huecos } = parseCSV(await r.text());
      cargarDatosEnUI(rows, huecos, ruta.split("/").pop());
      return rows;
    } catch {
      const seed = Math.floor(Math.random() * 9000) + 100;
      const rows = generarEjemploLocal(1826, seed);
      cargarDatosEnUI(rows, 0, "dataset sintético generado");
      return rows;
    }
  }

  $("inputCsv").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const { rows, huecos } = parseCSV(reader.result);
        cargarDatosEnUI(rows, huecos, file.name);
      } catch (err) { setAlert("alertDatos", err.message, "err"); }
    };
    reader.readAsText(file, "utf-8");
  });

  const dz = $("dropZone");
  dz.addEventListener("dragover", (e) => { e.preventDefault(); dz.classList.add("dragover"); });
  dz.addEventListener("dragleave", () => dz.classList.remove("dragover"));
  dz.addEventListener("drop", (e) => {
    e.preventDefault(); dz.classList.remove("dragover");
    const file = e.dataTransfer.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const { rows, huecos } = parseCSV(reader.result);
        cargarDatosEnUI(rows, huecos, file.name);
      } catch (err) { setAlert("alertDatos", err.message, "err"); }
    };
    reader.readAsText(file, "utf-8");
  });

  $("btnUsarEjemplo").addEventListener("click", () => cargarEjemploRuta($("selEjemplo").value));
  $("btnEjemploAzar").addEventListener("click", () => {
    const pick = EJEMPLOS[Math.floor(Math.random() * EJEMPLOS.length)];
    $("selEjemplo").value = pick;
    cargarEjemploRuta(pick);
  });

  function descargar(texto, nombre) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([texto], { type: "text/csv;charset=utf-8" }));
    a.download = nombre;
    a.click();
  }

  $("btnExportLimpio").addEventListener("click", () => {
    if (!state.datos.length) return;
    descargar("fecha,demanda_m3,temp_c,lluvia_mm,feriado\n" + state.datos.map((r) => `${r.fecha},${r.demanda_m3},${r.temp_c},${r.lluvia_mm},${r.feriado}`).join("\n"), "sectorB_limpio.csv");
  });

  $("formPron").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (state.datos.length < 29) {
      setAlert("alertPron", "Primero carga una base de datos (mínimo 29 días) en Base de Datos.", "err");
      return;
    }
    const fecha = $("fFecha").value || "2026-01-01";
    const temp = $("fTemp").value === "" ? 12 : Number($("fTemp").value);
    const lluvia = $("fLluvia").value === "" ? 0 : Math.max(0, Number($("fLluvia").value));
    const feriado = Number($("fFeriado").value) || 0;
    setAlert("alertPron", "", "info");

    let res;
    if (state.apiUrl === "demo") {
      res = predecirLocal(state.datos, fecha, temp, lluvia, feriado);
    } else {
      try {
        const resp = await fetch(state.apiUrl.replace(/\/$/, "") + "/predecir", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ historia: state.datos.slice(-28), fecha, temp_c: temp, lluvia_mm: lluvia, feriado }),
        });
        if (!resp.ok) throw new Error("HTTP " + resp.status);
        const data = await resp.json();
        const pred = Math.round(data.demanda_pred_m3 ?? data.prediccion ?? data.y_pred);
        res = { pred, inf: Math.round(pred * 0.95), sup: Math.round(pred * 1.05), motor: "API Real", base: pred, efectoClima: 0 };
      } catch {
        res = predecirLocal(state.datos, fecha, temp, lluvia, feriado);
        setAlert("alertPron", "API no disponible: se usó el Motor Demo Inteligente automáticamente sin errores.", "info");
      }
    }
    state.ultimoPron = { fecha, temp_c: temp, lluvia_mm: lluvia, feriado, ...res };
    $("resPronCard").hidden = false;
    $("pronValor").textContent = `${fmt(res.pred)} m³`;
    $("pronDetalle").textContent = `Para el ${fecha} (${temp}°C, ${lluvia} mm lluvia, ${feriado ? "feriado" : "laboral"}) · Rango: ${fmt(res.inf)} – ${fmt(res.sup)} m³`;
    $("pronStats").innerHTML = `
      <div class="stat-mini"><span>Base móvil (28d/7d)</span><strong>${fmt(res.base)} m³</strong></div>
      <div class="stat-mini"><span>Ajuste clima/feriado</span><strong>${res.efectoClima >= 0 ? "+" : ""}${fmt(res.efectoClima)} m³</strong></div>
      <div class="stat-mini"><span>Motor utilizado</span><strong>${res.motor}</strong></div>
      <div class="stat-mini"><span>Estado</span><strong style="color:#34d399">Cálculo OK</strong></div>`;
  });

  $("btnBack").addEventListener("click", () => {
    if (state.datos.length < 36) { setAlert("alertBack", "Carga al menos 36 días en Base de Datos.", "err"); return; }
    const N = Math.max(7, Math.min(state.datos.length - 29, parseInt($("nDias").value, 10) || 90));
    $("nDias").value = N;
    setAlert("alertBack", "", "info");
    $("progBack").hidden = false; $("barBack").style.width = "40%";
    setTimeout(() => {
      const res = [];
      let sumIA = 0, sumP = 0, pctIA = 0, pctP = 0;
      const start = state.datos.length - N;
      for (let i = start; i < state.datos.length; i++) {
        const real = state.datos[i];
        const ayer = state.datos[i - 1].demanda_m3;
        const p = predecirLocal(state.datos.slice(0, i), real.fecha, real.temp_c, real.lluvia_mm, real.feriado);
        const eIA = Math.abs(real.demanda_m3 - p.pred), eP = Math.abs(real.demanda_m3 - ayer);
        sumIA += eIA; sumP += eP;
        pctIA += real.demanda_m3 ? eIA / real.demanda_m3 : 0;
        pctP += real.demanda_m3 ? eP / real.demanda_m3 : 0;
        res.push({ fecha: real.fecha, real: real.demanda_m3, pred: p.pred, pers: ayer, errIA: Math.round(eIA) });
      }
      state.backRes = res;
      $("barBack").style.width = "100%";
      setTimeout(() => { $("progBack").hidden = true; }, 220);
      const maeIA = sumIA / N, maeP = sumP / N, mejora = maeP > 0 ? ((maeP - maeIA) / maeP) * 100 : 0;
      $("panelBack").hidden = false; $("btnExportBack").disabled = false;
      $("veredictoBack").textContent = mejora >= 0
        ? `✅ El modelo supera a la persistencia en un ${fmt(mejora, 1)}% (MAE ${fmt(maeIA, 1)} vs ${fmt(maeP, 1)} m³).`
        : `ℹ️ En este tramo la persistencia tuvo menor MAE (${fmt(maeP, 1)} vs ${fmt(maeIA, 1)} m³).`;
      $("kpisBack").innerHTML = [
        ["Días evaluados", fmt(N)],
        ["MAE Modelo IA", fmt(maeIA, 1) + " m³"],
        ["MAPE Modelo IA", fmt((pctIA / N) * 100, 2) + "%"],
        ["MAE Persistencia", fmt(maeP, 1) + " m³"],
        ["MAPE Persistencia", fmt((pctP / N) * 100, 2) + "%"],
      ].map(([k, v]) => `<div class="kpi"><span>${k}</span><strong>${v}</strong></div>`).join("");
      renderLineChart("chartBack", res.map((r) => r.fecha), [
        { data: res.map((r) => r.real), color: "#38bdf8", width: 2 },
        { data: res.map((r) => r.pred), color: "#10b981", width: 2 },
        { data: res.map((r) => r.pers), color: "#f59e0b", width: 1.4 },
      ]);
      $("tablaBack").innerHTML = `<table><thead><tr><th>Fecha</th><th>Real (m³)</th><th>Pronóstico IA (m³)</th><th>Persistencia (m³)</th><th>Error abs. (m³)</th></tr></thead><tbody>` +
        res.slice().reverse().map((r) => `<tr><td>${r.fecha}</td><td>${fmt(r.real)}</td><td>${fmt(r.pred)}</td><td>${fmt(r.pers)}</td><td>${fmt(r.errIA)}</td></tr>`).join("") + `</tbody></table>`;
    }, 100);
  });

  $("btnExportBack").addEventListener("click", () => {
    if (!state.backRes.length) return;
    descargar("fecha,real_m3,pronostico_ia_m3,persistencia_m3,error_abs_m3\n" + state.backRes.map((r) => `${r.fecha},${r.real},${r.pred},${r.pers},${r.errIA}`).join("\n"), "retroprueba_sectorB.csv");
  });

  // --- Supabase ---
  function supaHeaders() {
    return { apikey: state.supaKey, Authorization: "Bearer " + state.supaKey, "Content-Type": "application/json" };
  }
  async function testSupa() {
    if (!state.supaUrl || !state.supaKey) return false;
    try {
      const r = await fetch(`${state.supaUrl}/rest/v1/pronosticos?select=id&limit=1`, { headers: supaHeaders() });
      if (r.ok) { setAlert("alertSupa", "✅ Conexión directa con Supabase activa.", "ok"); return true; }
      setAlert("alertSupa", `URL guardada (HTTP ${r.status}). Verifica que las tablas existan usando el SQL.`, "info");
      return false;
    } catch (e) { setAlert("alertSupa", "Error de red con Supabase: " + e.message, "err"); return false; }
  }
  $("btnConectarSupa").addEventListener("click", async () => {
    const url = $("supaUrl").value.trim().replace(/\/$/, "");
    const key = $("supaKey").value.trim();
    if (!url || !key) { setAlert("alertSupa", "Ingresa tu Project URL y tu Anon Public Key.", "err"); return; }
    state.supaUrl = url; state.supaKey = key;
    localStorage.setItem("aq_supa_url", url); localStorage.setItem("aq_supa_key", key);
    updateStatusBadges();
    await testSupa();
  });
  $("btnCopiarSql").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText($("sqlCode").textContent); setAlert("alertSupa", "📋 SQL copiado al portapapeles.", "ok"); } catch { setAlert("alertSupa", "Selecciona y copia el SQL manualmente.", "info"); }
  });
  $("btnVerHistorialSupa").addEventListener("click", async () => {
    if (!state.supaUrl || !state.supaKey) { setAlert("alertSupa", "Primero conecta Supabase.", "err"); return; }
    try {
      const r = await fetch(`${state.supaUrl}/rest/v1/pronosticos?select=*&order=creado_en.desc&limit=20`, { headers: supaHeaders() });
      if (!r.ok) throw new Error("HTTP " + r.status);
      const rows = await r.json();
      $("historialSupaWrap").innerHTML = rows.length
        ? `<div class="table-wrap"><table><thead><tr><th>Fecha</th><th>Predicción (m³)</th><th>Temp</th><th>Lluvia</th><th>Motor</th></tr></thead><tbody>` + rows.map((x) => `<tr><td>${x.fecha}</td><td>${fmt(x.demanda_pred_m3)}</td><td>${x.temp_c ?? "-"}</td><td>${x.lluvia_mm ?? "-"}</td><td>${x.motor ?? "-"}</td></tr>`).join("") + `</tbody></table></div>`
        : `<div class="empty-box">No hay pronósticos guardados aún.</div>`;
    } catch (e) { setAlert("alertSupa", "Error leyendo historial: " + e.message, "err"); }
  });
  $("btnGuardarPronSupa").addEventListener("click", async () => {
    if (!state.supaUrl || !state.supaKey) { setAlert("alertPron", "Configura Supabase primero en Supabase Cloud.", "err"); return; }
    if (!state.ultimoPron) return;
    try {
      const r = await fetch(`${state.supaUrl}/rest/v1/pronosticos`, {
        method: "POST", headers: { ...supaHeaders(), Prefer: "return=minimal" },
        body: JSON.stringify({ fecha: state.ultimoPron.fecha, demanda_pred_m3: state.ultimoPron.pred, temp_c: state.ultimoPron.temp_c, lluvia_mm: state.ultimoPron.lluvia_mm, feriado: state.ultimoPron.feriado, motor: state.ultimoPron.motor }),
      });
      if (!r.ok) throw new Error("HTTP " + r.status);
      setAlert("alertPron", "✅ Pronóstico guardado en Supabase.", "ok");
    } catch (e) { setAlert("alertPron", "Error guardando en Supabase: " + e.message, "err"); }
  });
  $("btnCargarSupa").addEventListener("click", async () => {
    if (!state.supaUrl || !state.supaKey) { setAlert("alertDatos", 'Configura primero Supabase en "Supabase Cloud".', "err"); return; }
    try {
      const r = await fetch(`${state.supaUrl}/rest/v1/demanda_agua?select=*&order=fecha.asc`, { headers: supaHeaders() });
      if (!r.ok) throw new Error("HTTP " + r.status);
      const rows = await r.json();
      if (rows.length < 29) throw new Error("La tabla demanda_agua debe tener al menos 29 filas.");
      cargarDatosEnUI(rows.map((x) => ({ fecha: x.fecha, demanda_m3: +x.demanda_m3, temp_c: +x.temp_c, lluvia_mm: +x.lluvia_mm, feriado: +x.feriado || 0 })), 0, "Supabase Cloud");
    } catch (e) { setAlert("alertDatos", "Error cargando desde Supabase: " + e.message, "err"); }
  });
  $("btnGuardarBaseSupa").addEventListener("click", async () => {
    if (!state.supaUrl || !state.supaKey) { setAlert("alertDatos", 'Configura primero Supabase en "Supabase Cloud".', "err"); return; }
    try {
      const lote = state.datos.slice(-365);
      const r = await fetch(`${state.supaUrl}/rest/v1/demanda_agua`, { method: "POST", headers: { ...supaHeaders(), Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(lote) });
      if (!r.ok) throw new Error("HTTP " + r.status);
      setAlert("alertDatos", `✅ Últimos ${lote.length} días guardados en Supabase.`, "ok");
    } catch (e) { setAlert("alertDatos", "Error guardando en Supabase: " + e.message, "err"); }
  });

  // --- Configuración Presets ---
  document.querySelectorAll(".preset-api").forEach((b) => {
    b.addEventListener("click", () => {
      $("apiUrl").value = b.dataset.url;
      state.apiUrl = b.dataset.url;
      localStorage.setItem("aq_api_url", b.dataset.url);
      updateStatusBadges();
      setAlert("alertConfig", `Preset aplicado: ${b.dataset.url}`, "ok");
    });
  });
  $("btnGuardarApi").addEventListener("click", () => {
    const val = $("apiUrl").value.trim() || "demo";
    state.apiUrl = val; localStorage.setItem("aq_api_url", val); updateStatusBadges();
    setAlert("alertConfig", `URL aplicada: ${val}`, "ok");
  });
  $("btnVerificar").addEventListener("click", () => { updateStatusBadges(); if (state.supaUrl && state.supaKey) testSupa(); });
  $("btnTheme").addEventListener("click", () => applyTheme(state.theme === "dark" ? "light" : "dark"));

  // --- AquaBot (Voz + control + cierre corregido) ---
  function hablar(texto) {
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(texto);
    u.lang = "es-PE"; u.rate = 1.03;
    window.speechSynthesis.speak(u);
  }
  function addBotMsg(texto, who = "bot") {
    const div = document.createElement("div");
    div.className = "msg " + who; div.textContent = texto;
    $("botMessages").appendChild(div);
    $("botMessages").scrollTop = $("botMessages").scrollHeight;
  }
  function responderBot(pregunta) {
    const q = pregunta.toLowerCase();
    let resp = "";
    if (q.includes("tema") || q.includes("claro") || q.includes("oscuro")) {
      applyTheme(state.theme === "dark" ? "light" : "dark");
      resp = `Listo, cambié a modo ${state.theme === "dark" ? "oscuro" : "claro"}.`;
    } else if (q.includes("avatar") || q.includes("robot") || q.includes("estilo")) {
      applyAvatar(state.avatarIdx + 1);
      resp = `¡Avatar actualizado a ${AVATARS[state.avatarIdx]}!`;
    } else if (q.includes("azar") || q.includes("aleator")) {
      const pick = EJEMPLOS[Math.floor(Math.random() * EJEMPLOS.length)];
      $("selEjemplo").value = pick;
      goTab("datos");
      cargarEjemploRuta(pick);
      resp = `Cargando un ejemplo al azar: ${pick.split("/").pop()}.`;
    } else if (q.includes("resumen") || q.includes("dato")) {
      resp = state.datos.length
        ? `Tienes ${state.datos.length} días cargados desde ${state.datos[0].fecha} hasta ${state.datos[state.datos.length - 1].fecha}. La demanda media es ${fmt(state.datos.reduce((a, r) => a + r.demanda_m3, 0) / state.datos.length)} metros cúbicos.`
        : "Aún no has cargado datos. Pídeme 'ejemplo al azar' o súbelo en Base de Datos.";
    } else if (q.includes("pronost") || q.includes("mañana")) {
      goTab("pronostico");
      resp = state.ultimoPron
        ? `El último pronóstico para el ${state.ultimoPron.fecha} es de ${fmt(state.ultimoPron.pred)} metros cúbicos.`
        : "Ya te llevé a Pronóstico IA. Presiona Generar Pronóstico para calcular.";
    } else if (q.includes("retro")) {
      goTab("retroprueba");
      resp = state.backRes.length ? `La última retroprueba evaluó ${state.backRes.length} días.` : "Te llevé a Retroprueba. Presiona Ejecutar para evaluar.";
    } else if (q.includes("supabase") || q.includes("nube")) {
      goTab("supabase");
      resp = (state.supaUrl && state.supaKey) ? "Supabase está conectado y listo para guardar o leer." : "Te abrí Supabase Cloud para que pegues tu Project URL y Anon Key.";
    } else {
      resp = "Puedo darte el resumen de datos, cargar un ejemplo al azar, cambiar el tema, cambiar mi avatar o abrir Supabase.";
    }
    addBotMsg(resp, "bot");
    hablar(resp);
  }

  $("botFab").addEventListener("click", () => { $("botPanel").hidden = !$("botPanel").hidden; });
  $("botClose").addEventListener("click", () => { $("botPanel").hidden = true; });
  $("botAvatarBtn").addEventListener("click", () => { applyAvatar(state.avatarIdx + 1); });
  $("botForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const txt = $("botInput").value.trim();
    if (!txt) return;
    addBotMsg(txt, "user"); $("botInput").value = ""; responderBot(txt);
  });
  document.querySelectorAll(".bot-chips .chip").forEach((c) => {
    c.addEventListener("click", () => { addBotMsg(c.textContent, "user"); responderBot(c.dataset.q); });
  });
  $("btnHablarPron").addEventListener("click", () => {
    if (!state.ultimoPron) return;
    hablar(`Para el ${state.ultimoPron.fecha} se pronostica ${state.ultimoPron.pred} metros cúbicos, entre ${state.ultimoPron.inf} y ${state.ultimoPron.sup}.`);
  });
  $("botMic").addEventListener("click", () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { addBotMsg("Tu navegador no soporta micrófono por voz.", "bot"); return; }
    const rec = new SR(); rec.lang = "es-PE";
    rec.onresult = (ev) => { const txt = ev.results[0][0].transcript; addBotMsg(txt, "user"); responderBot(txt); };
    rec.start();
  });

  // Init
  applyTheme(state.theme);
  applyAvatar(state.avatarIdx);
  $("apiUrl").value = state.apiUrl;
  $("supaUrl").value = state.supaUrl;
  $("supaKey").value = state.supaKey;
  updateStatusBadges();
  if (state.supaUrl && state.supaKey) testSupa();
})();
