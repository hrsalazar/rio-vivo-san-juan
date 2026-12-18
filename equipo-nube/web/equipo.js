/* Página del equipo (equipo.riovivosanjuan.org).
   Cloudflare Access ya validó quién eres antes de que se cargue esta página. Todo lo demás pasa por la API (/api/*),
   que vuelve a validar tu sesión y tu rol en cada petición. Aquí no hay llaves ni cifrado: la llave de GitHub vive
   solo en el servidor. Aprobar = el servidor crea posts/<fecha>-<slug>/ en el repositorio, y la cola de publicación
   lo sube a Instagram a su hora. */
import { GRUPOS, CLAVES, pinta, cambios, mismosCambios, revisa } from "./boletin.js";

(() => {
  "use strict";
  const ESTADOS = { pendiente: "Pendiente", actualizando: "Actualizando…", aprobado: "Aprobado", publicado: "Publicado", en_espera: "En espera", rechazado: "Rechazado", error: "Error al publicar", a_mano: "Aprobado · a mano", publicado_mano: "Publicado a mano" };
  const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const ROLES = { lectura: "Lectura", revision: "Revisión", especialista: "Especialista", coordinacion: "Coordinación" };
  const ROL_AYUDA = {
    lectura: "Solo ve.", revision: "Comenta, edita los textos y vota.",
    especialista: "Revisa que los datos sean correctos y comenta.", coordinacion: "Aprueba, programa y administra a las personas.",
  };
  const PANTALLAS = "#app, #detail, #voices, #stories, #news, #learn, #personas";

  const $ = (q) => document.querySelector(q);
  const pad = (n) => String(n).padStart(2, "0");
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  let REVISAR_IA = false, IA_PARA = null; // revisión de comentarios con IA: ¿está activada? ¿para qué borrador es la propuesta que se ve?
  let YO = null, INDEX = [], DEC = { drafts: {} }, POSTS = {}, cur = null, filtro = "todos", VOCES = null, HIST = null, BOL = null, volverA = "#app";
  const puede = (p) => !!YO && YO.permisos.includes(p);

  /* ---------- API ---------- */
  async function api(ruta, { metodo = "GET", cuerpo } = {}) {
    const h = { Accept: "application/json" };
    if (metodo !== "GET") h["X-RVSJ"] = "1";
    if (cuerpo !== undefined) h["Content-Type"] = "application/json";
    let r;
    try {
      r = await fetch("/api" + ruta, { method: metodo, headers: h, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo), cache: "no-store", credentials: "same-origin", redirect: "manual" });
    } catch { throw conError("No hay conexión con el servidor. Revisa tu internet e intenta otra vez."); }
    if (r.type === "opaqueredirect" || r.status === 0) throw conError("Tu sesión venció. Recarga la página para entrar de nuevo.", 401);
    const datos = await r.json().catch(() => ({}));
    if (!r.ok) throw conError(datos.error || `El servidor respondió ${r.status}.`, r.status);
    return datos;
  }
  function conError(m, status) { const e = new Error(m); e.status = status; return e; }

  /* ---------- datos ---------- */
  const decOf = (d) => DEC.drafts[d.id] || {};
  function estado(d) {
    const p = POSTS[d.slug], s = decOf(d).sync;
    // aprobar o sacar de la cola lo hace GitHub y tarda ~1 minuto: "pendiente" = en camino; "falla" = no ocurrió
    if (s === "pendiente") return "actualizando";
    if (s === "falla") return "error";
    if (p) return p.status === "published" ? "publicado" : p.status === "error" ? "error" : "aprobado";
    const e = decOf(d).estado;
    return e && e !== "aprobado" ? e : "pendiente";
  }
  const val = (d, k) => decOf(d)[k] ?? d[k];
  function fmt(at) {
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(at || "");
    return m ? `${+m[3]} ${MESES[+m[2] - 1]} ${m[1]} · ${m[4]}:${m[5]}` : "Sin fecha";
  }
  const nowQro = () => new Date(Date.now() - 6 * 3600e3).toISOString().slice(0, 16); // Querétaro, UTC-6 todo el año
  const titleOf = (d) => d.titulo || (val(d, "caption") || d.id).split("\n")[0].slice(0, 90);
  const media = (d, f) => `/api/media/${encodeURIComponent(d.id)}/${f}`;
  const isReel = (d) => d.kind === "reel";
  const soloAMano = (d) => /^[^-]+-ugc-/.test(d.id);  // Reels "hechos con el celular": se publican desde la app, con audio de moda
  const mismo = (a, b) => a.trim().toLocaleLowerCase("es") === b.trim().toLocaleLowerCase("es");

  /* ---------- entrada ---------- */
  async function start() {
    try { YO = await api("/yo"); }
    catch (e) {
      $("#sinacceso-msg").textContent = e.status === 403 ? e.message : "No se pudo abrir la página: " + e.message;
      $("#sinacceso").hidden = false; return;
    }
    $("#app").hidden = false;
    $("#who").textContent = `${YO.nombre} · ${YO.roles.map((r) => ROLES[r]).join(", ")}`;
    $("#personas-btn").hidden = !puede("personas");
    $("#logout").addEventListener("click", () => { location.href = "/cdn-cgi/access/logout"; });
    await refresh(true);
    if (VOCES && location.hash === "#voces") openVoices();
    if (HIST && location.hash === "#historias") openStories();
    if (BOL && location.hash === "#boletin") openNews();
  }

  function banner(t) { const b = $("#banner"); b.hidden = !t; b.textContent = t || ""; }
  async function cargarConfig() {
    try { VOCES = await api("/config/voces"); } catch { VOCES = null; }
    try { HIST = await api("/config/historias"); } catch { HIST = null; }
    $("#voices-btn").hidden = $("#voices-banner").hidden = !VOCES;
    $("#stories-btn").hidden = $("#stories-banner").hidden = !HIST;
    try { BOL = await api("/config/boletin"); } catch { BOL = null; }
    $("#news-btn").hidden = $("#news-banner").hidden = !BOL || !(BOL.numeros || []).length;
  }
  let sondeo = null;
  const pendientes = () => Object.values(DEC.drafts || {}).concat(Object.values(DEC.boletin || {})).some((x) => x.sync === "pendiente");
  async function refresh(primera) {
    clearTimeout(sondeo);
    try {
      const t = await api("/todo");
      INDEX = t.borradores; DEC = t.dec; POSTS = t.posts; REVISAR_IA = !!(t.config && t.config.revisarIA);
      banner(t.aviso ? "No se pudo ver en GitHub qué ya se publicó (" + t.aviso + "). Se muestra lo último que se sabe." : puede("comentar") ? "" : "Solo lectura: tu rol permite ver, no cambiar.");
      if (primera) await cargarConfig();
    } catch (e) { banner(e.message); }
    renderList();
    if (BOL && !$("#news").hidden && !sucioNews()) fillNews();
    if (cur && !$("#detail").hidden) { const e = estado(cur), b = $("#d-badge"); b.className = `badge b-${e}`; b.textContent = ESTADOS[e]; }
    if (pendientes()) sondeo = setTimeout(() => refresh(), 15000);  // mientras GitHub trabaja, se revisa solo
  }
  $("#refresh").addEventListener("click", () => refresh());
  const igLink = (url, text) => {
    const a = el("a", null, text);
    if (/^https:\/\/www\.instagram\.com\//.test(url || "")) { a.href = url; a.target = "_blank"; a.rel = "noopener noreferrer"; }
    return a;
  };
  const perfil = (u) => igLink(/^[\w.]{1,30}$/.test(u) ? `https://www.instagram.com/${u}/` : "", "@" + u);
  const NOMBRES = { formato: "Formato", temas: "Tema", dia: "Día", hora: "Horario", hashtags: "Hashtags", menciones: "Cuentas etiquetadas", largo: "Largo del texto", pregunta: "Primera línea con pregunta" };
  function seccion(box, titulo, nota) {
    const s = el("section", "lcard"); s.append(el("h2", null, titulo));
    if (nota) s.append(el("p", "fine", nota));
    box.append(s); return s;
  }
  function tablaEfectos(filas, max) {
    const t = el("table", "ltable");
    const head = el("tr"); ["", "Efecto", "Posts", ""].forEach((h) => head.append(el("th", null, h))); t.append(head);
    filas.slice(0, max).forEach((x) => {
      const tr = el("tr");
      const v = x.valor === "True" ? "sí" : x.valor === "False" ? "no" : x.valor;
      tr.append(el("td", null, v));
      const e = el("td", x.efecto >= 1.1 ? "up" : x.efecto <= 0.9 ? "down" : null, `×${x.efecto}`);
      tr.append(e, el("td", null, String(x.n)), el("td", "fine", x["señal"]));
      t.append(tr);
    });
    return t;
  }
  function listaPosts(sec, posts) {
    const ol = el("ol", "lposts");
    posts.forEach((p) => {
      const li = el("li");
      li.append(igLink(p.link, p.primera || "(sin texto)"));
      const seg = p.seguidores_48h == null ? "" : ` · ${p.seguidores_48h >= 0 ? "+" : ""}${p.seguidores_48h} seguidores en 48 h`;
      li.append(el("span", "fine", ` ${p.fecha} · ${p.formato} · ${p.interaccion} interacciones · ×${p.vs_normal} vs. lo normal${seg}`));
      ol.append(li);
    });
    sec.append(ol);
  }
  function renderLearn(r) {
    const box = $("#learn-body"); box.textContent = "";
    box.append(el("p", "fine", `Reporte del ${r.generado} (hora de Querétaro) · ${r.posts_analizados} publicaciones analizadas. Se actualiza solo cada mañana.`));
    const rt = r.ritmo || {};
    if (rt.seguidores != null) {
      const s = seccion(box, "Camino a 1,000 seguidores");
      const pct = Math.min(100, Math.round((rt.seguidores / rt.meta) * 100));
      const bar = el("div", "lbar"); const fill = el("div"); fill.style.width = pct + "%"; bar.append(fill);
      s.append(el("p", "lbig", `${rt.seguidores} de ${rt.meta}`), bar,
        el("p", null, `Esta semana: ${rt.ganados_7d == null ? "aún sin datos" : (rt.ganados_7d >= 0 ? "+" : "") + rt.ganados_7d} · hacen falta ${rt.necesarios_por_semana} por semana para llegar el ${rt.meta_fecha.split("-").reverse().join("/")}.`));
    }
    if ((r.recomendaciones || []).length) {
      const s = seccion(box, "Qué hacer ahora"); const ul = el("ul");
      r.recomendaciones.forEach((x) => ul.append(el("li", null, x))); s.append(ul);
    }
    if ((r.fechas || []).length) {
      const s = seccion(box, "Fechas que vienen", "Días locales, nacionales y globales para planear publicaciones con tiempo.");
      const ul = el("ul", "lposts");
      r.fechas.forEach((x) => {
        const dia = (t) => { const [, m, d] = t.split("-"); return `${+d} ${MESES[+m - 1]}`; };
        const li = el("li"); li.append(el("b", null, `${dia(x.fecha)}${x.hasta ? " al " + dia(x.hasta) : ""} · ${x.nombre}`),
          el("span", "fine", ` ${x.ambito}${x.confirmar ? " · confirmar la fecha" : ""}`), el("div", null, x.idea));
        ul.append(li);
      });
      s.append(ul);
    }
    const c = r.comunidad || {};
    if ((c.sin_responder || []).length) {
      const s = seccion(box, "Comentarios sin responder", "Responder pronto hace que Instagram muestre más la publicación.");
      const ul = el("ul", "lposts");
      c.sin_responder.forEach((x) => { const li = el("li"); li.append(perfil(x.usuario), el("span", null, ` «${x.texto}» `), igLink(x.link, "responder"), el("span", "fine", ` · ${x.fecha}`)); ul.append(li); });
      s.append(ul);
    }
    const ap = r.aprendido || {};
    const s1 = seccion(box, "Lo que funciona", "Cada publicación se compara con lo normal de la cuenta en ese momento. ×1.5 = 50 % más interacción. Con pocos posts el efecto se acerca a ×1 hasta que haya evidencia.");
    for (const k of ["formato", "temas", "dia", "hora", "largo", "pregunta"]) {
      if (!(ap[k] || []).length) continue;
      s1.append(el("h3", null, NOMBRES[k]), tablaEfectos(ap[k], 8));
    }
    const s2 = seccion(box, "Hashtags y cuentas etiquetadas");
    if ((ap.hashtags || []).length) s2.append(el("h3", null, "Hashtags: mejores"), tablaEfectos(ap.hashtags, 10), el("h3", null, "Hashtags: peores"), tablaEfectos(ap.hashtags.slice(-5).reverse(), 5));
    if ((ap.menciones || []).length) s2.append(el("h3", null, "Cuentas etiquetadas"), tablaEfectos(ap.menciones, 10));
    if ((r.mejores || []).length) listaPosts(seccion(box, "Las que mejor funcionaron"), r.mejores);
    if ((r.ultimos || []).length) listaPosts(seccion(box, "Últimas publicaciones"), r.ultimos);
    if ((r.estadisticas || []).length) {
      const s = seccion(box, "Alcance, guardados y compartidos (últimos 60 días)");
      const t = el("table", "ltable"); const h = el("tr"); ["Post", "Alcance", "Guardados", "Compartidos"].forEach((x) => h.append(el("th", null, x))); t.append(h);
      r.estadisticas.forEach((x) => { const tr = el("tr"); const td0 = el("td"); td0.append(igLink(x.link, "ver")); tr.append(td0, el("td", null, String(x.reach ?? "–")), el("td", null, String(x.saved ?? "–")), el("td", null, String(x.shares ?? "–"))); t.append(tr); });
      s.append(t);
    }
    const s3 = seccion(box, "Comunidad y cuentas nuevas", "Quién ya interactúa con nosotros y qué cuentas aparecen junto a nosotros. Son pistas para agradecer, invitar a un Collab o etiquetar.");
    if ((c.personas || []).length) {
      s3.append(el("h3", null, "Quién interactúa"));
      const ul = el("ul", "lchips"); c.personas.slice(0, 40).forEach((p) => { const li = el("li"); li.append(perfil(p.usuario), el("span", "fine", ` ${p.comentarios} com.${p.etiquetas ? ` · ${p.etiquetas} etiq.` : ""}`)); ul.append(li); }); s3.append(ul);
    }
    if ((c.cuentas_nuevas || []).length) {
      s3.append(el("h3", null, "Cuentas nuevas cerca de nosotros"));
      const ul = el("ul", "lchips"); c.cuentas_nuevas.forEach((n) => { const li = el("li"); li.append(perfil(n.cuenta.replace(/^@/, "")), el("span", "fine", ` ×${n.veces} · vía ${n.via.join(", ")}`)); ul.append(li); }); s3.append(ul);
    }
    if ((c.hashtags_comunidad || []).length) {
      s3.append(el("h3", null, "Hashtags que usa nuestra comunidad"));
      s3.append(el("p", null, c.hashtags_comunidad.map((h) => `${h.tag} (${h.n})`).join(" · ")));
    }
    const f = r.fuentes || {};
    const s4 = seccion(box, "De dónde aprende");
    const ul = el("ul");
    const nom = { perfil: "Perfil y seguidores", publicaciones: "Publicaciones", comentarios: "Comentarios", estadisticas: "Alcance, guardados y compartidos", etiquetas: "Publicaciones que nos etiquetan" };
    Object.entries(f).forEach(([k, v]) => ul.append(el("li", v === "ok" ? "up" : "down", `${nom[k] || k}: ${v === "ok" ? "sí" : "sin permiso todavía"}`)));
    s4.append(ul);
  }
  async function openLearn() {
    document.querySelectorAll(PANTALLAS).forEach((x) => { x.hidden = true; }); $("#learn").hidden = false; window.scrollTo(0, 0);
    const box = $("#learn-body"); box.textContent = "Abriendo el reporte…";
    try { renderLearn(await api("/aprendizaje")); }
    catch (e) { box.textContent = e.status === 404 ? "Todavía no hay reporte: GitHub lo genera cada mañana." : "No se pudo abrir el reporte (" + e.message + ")."; }
  }
  $("#learn-btn").addEventListener("click", openLearn);
  $("#learn-back").addEventListener("click", () => { $("#learn").hidden = true; $("#app").hidden = false; });

  /* ---------- voces ---------- */
  // Votación de la voz de los Reels. Un voto por persona (se toma de tu sesión, no de un nombre escrito).
  const votos = () => (DEC.voz && DEC.voz.votos) || [];
  const miVoto = () => votos().find((v) => v.mio);
  const elegidas = new Set();
  function pintaElegidas() {
    const n = elegidas.size;
    $("#voices-picked").textContent = n ? "Elegiste: " + VOCES.voces.filter((v) => elegidas.has(v.id)).map((v) => `${v.n}. ${v.nombre}`).join(" · ") : "Todavía no marcas ninguna voz.";
    document.querySelectorAll("#voices-body input").forEach((i) => { i.checked = elegidas.has(i.value); i.disabled = !puede("votar") || (!i.checked && n >= 3); });
    $("#voices-save").disabled = !puede("votar") || !n;
  }
  function vmsg(t, cls) { const m = $("#voices-msg"); m.className = "msg " + (cls || ""); m.textContent = t; }
  function resultados() {
    const s = $("#voices-results"), listo = !!miVoto();
    s.hidden = !listo; s.textContent = "";
    if (!listo) return;
    s.append(el("h2", null, "Cómo va la votación"), el("p", "fine", `${votos().length} ${votos().length === 1 ? "persona ha votado" : "personas han votado"}. Puedes cambiar tu voto: guárdalo otra vez.`));
    const ol = el("ol", "lposts");
    VOCES.voces.map((v) => ({ v, q: votos().filter((x) => x.voces.includes(v.id)) })).filter((x) => x.q.length)
      .sort((a, b) => b.q.length - a.q.length || a.v.n - b.v.n)
      .forEach(({ v, q }) => { const li = el("li"); li.append(el("b", null, `${v.n}. ${v.nombre}: ${q.length} `), el("span", "fine", q.map((x) => x.quien).join(", "))); ol.append(li); });
    s.append(ol);
    const notas = votos().filter((x) => x.comentario);
    if (notas.length) { const ul = el("ul", "lposts"); notas.forEach((x) => { const li = el("li"); li.append(el("b", null, x.quien + ": "), el("span", null, x.comentario)); ul.append(li); }); s.append(el("h3", null, "Comentarios"), ul); }
  }
  function openVoices() {
    document.querySelectorAll(PANTALLAS).forEach((x) => { x.hidden = true; });
    $("#voices").hidden = false; window.scrollTo(0, 0);
    $("#voices-until").textContent = VOCES.hasta ? `Vota a más tardar el ${VOCES.hasta}.` : "";
    const box = $("#voices-body"); box.textContent = "";
    for (const [g, titulo] of [["female", "Voces de mujer"], ["male", "Voces de hombre"]]) {
      const s = seccion(box, titulo); const ul = el("ul", "vlist"); s.append(ul);
      VOCES.voces.filter((v) => v.genero === g).forEach((v) => {
        const li = el("li"), a = el("audio"), lab = el("label", "vpick"), i = el("input");
        a.controls = true; a.preload = "none"; a.src = v.muestra; a.setAttribute("aria-label", `Muestra de ${v.nombre}`);
        a.addEventListener("play", () => document.querySelectorAll("#voices-body audio").forEach((o) => { if (o !== a) o.pause(); }));
        a.addEventListener("error", () => { if (!li.querySelector(".down")) li.append(el("p", "down", "No se pudo cargar esta muestra.")); });
        i.type = "checkbox"; i.value = v.id;
        i.addEventListener("change", () => { if (i.checked) elegidas.add(v.id); else elegidas.delete(v.id); vmsg(""); pintaElegidas(); });
        lab.append(i, el("span", null, "Es de mis favoritas"));
        li.append(el("h3", null, `${v.n}. ${v.nombre}`), el("p", null, v.como));
        if (v.ojo) li.append(el("p", "fine", v.ojo));
        li.append(a, lab); ul.append(li);
      });
    }
    const mio = miVoto();
    elegidas.clear(); (mio ? mio.voces : []).forEach((x) => elegidas.add(x));
    $("#voices-note").value = mio ? mio.comentario || "" : "";
    $("#voices-note").disabled = !puede("votar");
    vmsg(puede("votar") ? "" : "Tu rol permite ver la votación, no votar.");
    pintaElegidas(); resultados();
  }
  async function votar() {
    $("#voices-save").disabled = true; vmsg("Guardando…");
    try {
      const r = await api("/votos/voz", { metodo: "PUT", cuerpo: { voces: [...elegidas], comentario: $("#voices-note").value.trim() } });
      DEC.voz = { ...(DEC.voz || {}), votos: r.votos };
      vmsg("¡Gracias! Tu voto quedó guardado.", "ok");
      resultados();
    } catch (e) { vmsg("No se guardó: " + e.message, "err"); }
    pintaElegidas();
  }
  $("#voices-btn").addEventListener("click", openVoices);
  $("#voices-go").addEventListener("click", openVoices);
  $("#voices-save").addEventListener("click", votar);
  $("#voices-back").addEventListener("click", () => {
    document.querySelectorAll("#voices-body audio").forEach((a) => a.pause());
    if (location.hash) history.replaceState(null, "", location.pathname + location.search);
    $("#voices").hidden = true; $("#app").hidden = false;
  });

  /* ---------- boletín ---------- */
  // Un número por mes (config/boletin.json: la plantilla y los números). Lo que el equipo cambia, comenta y aprueba vive en el servidor
  // (DEC.boletin[id]). Se aprueba con dos personas distintas; un cambio guardado borra las aprobaciones. La segunda aprobación
  // pide a GitHub que escriba boletin/<mes>/ (versión web, versión para el correo y numero.json, sin nombres). El número de prueba
  // nunca escribe nada público. La lógica de revisión y de la vista previa está en boletin.js, la misma que usa el servidor.
  let nid = null, compu = false, tPinta = 0;
  const te = new TextEncoder();
  // Vista previa en un iframe sin scripts. Hereda la política de seguridad de esta página, que no permite estilos en línea:
  // por eso, al cargar, esta página aplica los estilos con CSSOM (permitido).
  function mandaVista(html) {
    const f = $("#news-frame");
    f.onload = () => {
      const d = f.contentDocument; if (!d) return;
      d.querySelectorAll("[style]").forEach((e) => { e.style.cssText = e.getAttribute("style"); });
      const css = [...d.querySelectorAll("style")].map((x) => x.textContent).join("\n");
      try { const sh = new f.contentWindow.CSSStyleSheet(); sh.replaceSync(css); d.adoptedStyleSheets = [sh]; } catch { /* sin estilos responsivos */ }
    };
    f.srcdoc = html.replace(/<a href=/g, '<a target="_blank" rel="noopener" href=');
  }
  const decB = (id) => (DEC.boletin && DEC.boletin[id]) || {};
  const numeroDe = (id) => BOL.numeros.find((n) => n.id === id);
  const guardados = (n) => ({ ...n.campos, ...(decB(n.id).campos || {}) });
  function leeCampos() {
    const out = {};
    CLAVES.forEach((k) => { out[k] = $("#nf-" + k).value; });
    return out;
  }
  const sucio = (n) => !mismosCambios(cambios(n, leeCampos()), decB(n.id).campos || {});
  const sucioNews = () => !!nid && !!BOL && !!numeroDe(nid) && sucio(numeroDe(nid));
  function estadoNews(n) {
    const x = decB(n.id), a = (x.aprobaciones || []).length;
    if (x.sync === "pendiente") return ["Actualizando…", "actualizando"];
    if (x.sync === "falla") return ["Error al actualizar el sitio", "error"];
    if (a >= 2) return n.prueba ? ["Aprobado (prueba: no se envía)", "aprobado"] : x.envio === "enviado" ? ["Enviado", "publicado"] : ["Aprobado: listo para enviar", "aprobado"];
    return a === 1 ? ["Falta 1 aprobación", "en_espera"] : ["Por revisar", "pendiente"];
  }
  function nmsg(t, cls) { const m = $("#news-msg"); m.className = "msg " + (cls || ""); m.textContent = t; }
  function vistaPrevia() {
    const n = numeroDe(nid), c = leeCampos();
    mandaVista(pinta(BOL.plantilla, c, nid, "vista"));
    $("#news-inbox").textContent = `Asunto: ${c.asunto || "(vacío)"} · ${c.previa || ""}`;
    const kb = te.encode(pinta(BOL.plantilla, c, nid, "correo")).length / 1024;
    $("#news-size").textContent = `Peso del correo: ${kb.toFixed(0)} KB de 100. Vista previa con datos de ${n.prueba ? "prueba" : "este mes"}; el botón de darse de baja funciona solo en el correo real.`;
    GRUPOS.forEach(([, fs]) => fs.forEach(([k, , , max]) => {
      if (!max) return;
      const cnt = $("#nc-" + k), len = c[k].length;
      cnt.textContent = `${len} / ${max}`; cnt.className = "counter" + (len > max ? " over" : "");
    }));
  }
  function fillNews() {
    const n = numeroDe(nid), x = decB(nid), c = guardados(n);
    CLAVES.forEach((k) => { const f = $("#nf-" + k); f.value = c[k] ?? ""; f.disabled = !puede("editar_texto") || x.envio === "enviado"; });
    const [t, cls] = estadoNews(n);
    const b = $("#news-badge"); b.textContent = t; b.className = "badge b-" + cls;
    $("#news-prueba").hidden = !n.prueba;
    $("#news-notes").textContent = n.notas || "Sin notas.";
    const ap = $("#news-approvals"); ap.textContent = "";
    (x.aprobaciones || []).forEach((a) => { const li = el("li"); li.append(el("b", "news-ok", "✓ " + a.quien), el("small", null, " · " + fmtDate(a.fecha))); ap.append(li); });
    if (!(x.aprobaciones || []).length) ap.append(el("li", "fine", "Nadie ha aprobado todavía."));
    const cm = $("#news-comments"); cm.textContent = "";
    (x.comentarios || []).forEach((k) => { const li = el("li"); li.append(el("b", null, k.quien), el("small", null, " · " + fmtDate(k.fecha)), el("p", null, k.texto)); cm.append(li); });
    const hi = $("#news-history"); hi.textContent = "";
    (x.historial || []).slice().reverse().forEach((h) => { const li = el("li"); li.append(el("b", null, h.quien), el("span", null, " " + h.accion), el("small", null, " · " + fmtDate(h.fecha))); hi.append(li); });
    const listo = (x.aprobaciones || []).length >= 2, enviado = x.envio === "enviado";
    $("#news-approve").hidden = !puede("programar");
    $("#news-approve").disabled = listo || enviado;
    $("#news-comment").disabled = !puede("comentar");
    $("#news-save").disabled = enviado || !(puede("editar_texto") || puede("comentar"));
    $("#news-save").textContent = puede("editar_texto") ? "Guardar cambios" : "Guardar comentario";
    if (x.sync === "pendiente") nmsg("GitHub está actualizando el sitio con este número (tarda cerca de un minuto).", "");
    else if (x.sync === "falla") nmsg("Han pasado más de 10 minutos y el sitio no refleja la última decisión. Avisa a quien administra la página.", "err");
    vistaPrevia();
  }
  function armaCampos() {
    const box = $("#news-fields"); box.textContent = "";
    GRUPOS.forEach(([titulo, fs]) => {
      const g = el("div", "news-group"); g.append(el("h3", null, titulo));
      fs.forEach(([k, label, rows, max]) => {
        const l = el("label", null, label); l.htmlFor = "nf-" + k;
        const f = rows > 1 ? el("textarea") : el("input");
        f.id = "nf-" + k; if (rows > 1) f.rows = rows; else f.type = "text";
        f.addEventListener("input", () => { clearTimeout(tPinta); tPinta = setTimeout(vistaPrevia, 250); });
        g.append(l, f);
        if (max) { const cnt = el("p", "counter"); cnt.id = "nc-" + k; g.append(cnt); }
      });
      box.append(g);
    });
  }
  function openNews() {
    document.querySelectorAll(PANTALLAS).forEach((x) => { x.hidden = true; });
    $("#news").hidden = false; window.scrollTo(0, 0);
    const nums = BOL.numeros.slice().sort((a, b) => b.id.localeCompare(a.id));
    if (!nid || !numeroDe(nid)) nid = nums[0].id;
    const pick = $("#news-pick"); pick.textContent = "";
    nums.forEach((n) => { const o = el("option", null, `${n.campos.mes || n.id}${n.prueba ? " (prueba)" : ""}`); o.value = n.id; pick.append(o); });
    pick.value = nid; $("#news-pick-l").hidden = nums.length < 2;
    if (!$("#news-fields").childElementCount) armaCampos();
    nmsg(puede("editar_texto") ? "" : puede("comentar") ? "Tu rol permite comentar, no cambiar el texto ni aprobar." : "Solo lectura: tu rol permite ver, no cambiar.");
    fillNews();
  }
  function marcaVista(c) { compu = c; $("#news-frame").classList.toggle("compu", c); $("#news-movil").setAttribute("aria-pressed", String(!c)); $("#news-compu").setAttribute("aria-pressed", String(c)); }
  async function actNews(kind) {
    const n = numeroDe(nid), c = leeCampos(), texto = $("#news-comment").value.trim(), x = decB(nid);
    if (kind === "guardar" && !sucio(n) && !texto) { nmsg("No hay cambios que guardar.", ""); return; }
    if (kind === "guardar" && sucio(n) && !puede("editar_texto")) { nmsg("Tu rol no permite cambiar el texto; puedes dejar un comentario.", "err"); return; }
    if (kind === "aprobar") {
      if (sucio(n)) { nmsg("Primero guarda tus cambios; luego apruebas.", "err"); return; }
      const probs = revisa(BOL.plantilla, c, nid);
      if (probs.length) { nmsg(probs.join(" "), "err"); return; }
      if ((x.aprobaciones || []).some((a) => mismo(a.quien, YO.nombre))) { nmsg("Ya aprobaste este número. Falta que lo apruebe otra persona.", "err"); return; }
      const segunda = (x.aprobaciones || []).length === 1;
      if (!confirm(n.prueba ? "Es el número de prueba: tu aprobación queda registrada, pero no se envía. ¿Aprobar?"
        : segunda ? "Eres la segunda aprobación: el boletín queda listo para enviarse el miércoles. ¿Aprobar?" : "¿Aprobar este boletín? Falta una segunda persona.")) return;
    }
    const accion = kind === "guardar" && !sucio(n) ? "comentar" : kind;
    nmsg("Guardando…");
    $("#news-approve").disabled = $("#news-save").disabled = true;
    try {
      const r = await api(`/boletin/${encodeURIComponent(nid)}/accion`, { metodo: "POST", cuerpo: { accion, ...(accion === "guardar" ? { campos: c } : {}), comentario: texto } });
      DEC.boletin = { ...(DEC.boletin || {}), [nid]: r.dec };
      $("#news-comment").value = "";
      fillNews();
      const a = (r.dec.aprobaciones || []).length;
      nmsg(kind === "aprobar"
        ? (a >= 2 ? (n.prueba ? "¡Aprobado por dos personas! Es de prueba: no se envía." : "¡Aprobado por dos personas! Se está dejando listo para enviarse (tarda cerca de un minuto).") : "Aprobado. Falta una segunda persona.")
        : r.borradas ? "Cambios guardados. Como el texto cambió, las aprobaciones se borraron: hay que volver a aprobar." : "Guardado.", "ok");
      if (pendientes()) { clearTimeout(sondeo); sondeo = setTimeout(() => refresh(), 15000); }
    } catch (e) {
      nmsg("No se guardó: " + e.message, "err");
      fillNews();
    }
  }
  $("#news-btn").addEventListener("click", openNews);
  $("#news-go").addEventListener("click", openNews);
  $("#news-pick").addEventListener("change", () => {
    if (sucio(numeroDe(nid)) && !confirm("Tienes cambios sin guardar. ¿Cambiar de número y perderlos?")) { $("#news-pick").value = nid; return; }
    nid = $("#news-pick").value; fillNews();
  });
  $("#news-movil").addEventListener("click", () => marcaVista(false));
  $("#news-compu").addEventListener("click", () => marcaVista(true));
  $("#news-save").addEventListener("click", () => actNews("guardar"));
  $("#news-approve").addEventListener("click", () => actNews("aprobar"));
  $("#news-back").addEventListener("click", () => {
    if (sucio(numeroDe(nid)) && !confirm("Tienes cambios sin guardar. ¿Salir y perderlos?")) return;
    if (location.hash) history.replaceState(null, "", location.pathname + location.search);
    $("#news").hidden = true; $("#app").hidden = false;
  });

  /* ---------- serie ¿Y si sí? ---------- */
  // Votación de la historia de la serie. Una historia por persona; los votos viven en D1 (DEC.serie.votos).
  const votosSerie = () => (DEC.serie && DEC.serie.votos) || [];
  const miVotoSerie = () => votosSerie().find((v) => v.mio);
  let elegida = "";
  const draftDe = (id) => INDEX.find((d) => d.id === id);
  function smsg(t, cls) { const m = $("#stories-msg"); m.className = "msg " + (cls || ""); m.textContent = t; }
  function pintaElegida() {
    const h = HIST.historias.find((x) => x.id === elegida);
    $("#stories-picked").textContent = h ? `Elegiste: ${h.n}. ${h.titulo}` : "Todavía no eliges una historia.";
    document.querySelectorAll("#stories-body input").forEach((i) => { i.checked = i.value === elegida; i.disabled = !puede("votar"); });
    $("#stories-save").disabled = !puede("votar") || !elegida;
  }
  function resultadosSerie() {
    const s = $("#stories-results"), listo = !!miVotoSerie();
    s.hidden = !listo; s.textContent = "";
    if (!listo) return;
    const vs = votosSerie();
    s.append(el("h2", null, "Cómo va la votación"), el("p", "fine", `${vs.length} ${vs.length === 1 ? "persona ha votado" : "personas han votado"}. Puedes cambiar tu voto: guárdalo otra vez.`));
    const ol = el("ol", "lposts");
    HIST.historias.map((h) => ({ h, q: vs.filter((v) => v.historia === h.id) })).sort((a, b) => b.q.length - a.q.length || a.h.n - b.h.n)
      .forEach(({ h, q }) => { const li = el("li"); li.append(el("b", null, `${h.n}. ${h.titulo}: ${q.length} `), el("span", "fine", q.map((x) => x.quien).join(", "))); ol.append(li); });
    s.append(ol);
    const notas = vs.filter((x) => x.comentario);
    if (notas.length) { const ul = el("ul", "lposts"); notas.forEach((x) => { const li = el("li"); li.append(el("b", null, x.quien + ": "), el("span", null, x.comentario)); ul.append(li); }); s.append(el("h3", null, "Comentarios"), ul); }
  }
  function openStories() {
    document.querySelectorAll(PANTALLAS).forEach((x) => { x.hidden = true; });
    $("#stories").hidden = false; window.scrollTo(0, 0);
    $("#stories-until").textContent = HIST.hasta ? `Vota a más tardar el ${HIST.hasta}.` : "";
    const ul = $("#stories-body"); ul.textContent = "";
    HIST.historias.forEach((h) => {
      const d = draftDe(h.id), li = el("li"), lab = el("label", "vpick"), i = el("input");
      li.append(el("h3", null, `${h.n}. ${h.titulo}`), el("p", "fine", `Narra: ${h.voz} (voz de IA)`), el("p", null, h.idea));
      if (d) {
        const v = el("video"); v.controls = true; v.playsInline = true; v.preload = "none"; v.setAttribute("aria-label", `Tráiler de ${h.titulo}`);
        v.poster = media(d, "t.jpg"); v.src = media(d, "v.mp4");
        v.addEventListener("play", () => document.querySelectorAll("#stories-body video").forEach((o) => { if (o !== v) o.pause(); }));
        v.addEventListener("error", () => { if (!li.querySelector(".down")) li.append(el("p", "down", "No se pudo cargar el tráiler.")); });
        const b = el("button", "btn btn-ghost", "Leer el guion completo y las notas"); b.type = "button";
        b.addEventListener("click", () => { v.pause(); volverA = "#stories"; openDetail(d); });
        li.append(v, b);
      } else li.append(el("p", "down", "Falta el tráiler de esta historia."));
      i.type = "radio"; i.name = "historia"; i.value = h.id;
      i.addEventListener("change", () => { elegida = h.id; smsg(""); pintaElegida(); });
      lab.append(i, el("span", null, "Elijo esta historia"));
      li.append(lab); ul.append(li);
    });
    const mio = miVotoSerie();
    elegida = mio ? mio.historia : "";
    $("#stories-note").value = mio ? mio.comentario || "" : "";
    $("#stories-note").disabled = !puede("votar");
    smsg(puede("votar") ? "" : "Tu rol permite ver la votación, no votar.");
    pintaElegida(); resultadosSerie();
  }
  async function votarSerie() {
    $("#stories-save").disabled = true; smsg("Guardando…");
    try {
      const r = await api("/votos/serie", { metodo: "PUT", cuerpo: { historia: elegida, comentario: $("#stories-note").value.trim() } });
      DEC.serie = { ...(DEC.serie || {}), votos: r.votos };
      smsg("¡Gracias! Tu voto quedó guardado.", "ok");
      resultadosSerie();
    } catch (e) { smsg("No se guardó: " + e.message, "err"); }
    pintaElegida();
  }
  $("#stories-btn").addEventListener("click", openStories);
  $("#stories-go").addEventListener("click", openStories);
  $("#stories-save").addEventListener("click", votarSerie);
  $("#stories-back").addEventListener("click", () => {
    document.querySelectorAll("#stories-body video").forEach((v) => v.pause());
    if (location.hash) history.replaceState(null, "", location.pathname + location.search);
    $("#stories").hidden = true; $("#app").hidden = false; volverA = "#app";
  });

  /* ---------- lista ---------- */
  function renderList() {
    const LISTA = INDEX.filter((d) => !d.propuesta);  // las propuestas de serie se ven en su propia sección
    const counts = { todos: LISTA.length };
    LISTA.forEach((d) => { const e = estado(d); counts[e] = (counts[e] || 0) + 1; });
    const f = $("#filters"); f.textContent = "";
    for (const k of ["todos", "pendiente", "actualizando", "aprobado", "a_mano", "en_espera", "rechazado", "publicado", "publicado_mano", "error"]) {
      if (k !== "todos" && !counts[k]) continue;
      const b = el("button", null, `${k === "todos" ? "Todos" : ESTADOS[k]} (${counts[k] || 0})`);
      b.type = "button"; b.setAttribute("aria-pressed", String(filtro === k));
      b.addEventListener("click", () => { filtro = k; renderList(); });
      f.append(b);
    }
    const g = $("#grid"); g.textContent = "";
    LISTA.filter((d) => filtro === "todos" || estado(d) === filtro)
      .sort((a, b) => (val(a, "publish_at") || "").localeCompare(val(b, "publish_at") || ""))
      .forEach((d) => {
        const card = el("button", "card"); card.type = "button";
        const img = el("img", "thumb"); img.alt = ""; img.loading = "lazy"; img.src = media(d, "t.jpg");
        const body = el("div", "body");
        const e = estado(d);
        const tags = el("div", "tags");
        tags.append(el("span", `badge b-${e}`, ESTADOS[e]));
        if (isReel(d)) tags.append(el("span", "badge b-reel", "Reel"));
        if (!decOf(d).datos_verificados) tags.append(el("span", "badge b-sinrevisar", "Datos sin revisar"));
        body.append(el("time", null, fmt(val(d, "publish_at"))), el("h3", null, titleOf(d)), tags);
        card.append(img, body);
        card.addEventListener("click", () => openDetail(d));
        g.append(card);
      });
  }

  /* ---------- detalle ---------- */
  function openDetail(d) {
    cur = d;
    document.querySelectorAll(PANTALLAS).forEach((x) => { x.hidden = true; });
    $("#detail").hidden = false; scrollTo(0, 0);
    $("#d-msg").textContent = ""; $("#f-comment").value = "";
    fillDetail();
    const box = $("#slides"); box.textContent = "";
    const reel = isReel(d);
    prepararArchivos(d);
    $("#viewer-nav").hidden = reel;
    $("#viewer-hint").textContent = reel ? "Para cambiar la narración o una escena, déjalo en un comentario: se vuelve a generar el video." : "Para cambiar el texto de una lámina, déjalo en un comentario: se vuelve a generar la imagen.";
    if (reel) {
      const v = el("video"); v.controls = true; v.playsInline = true; v.preload = "metadata"; v.poster = media(d, "01.jpg");
      v.setAttribute("aria-label", "Video del Reel"); v.src = media(d, "v.mp4");
      v.addEventListener("error", () => msg("No se pudo cargar el video.", "err"));
      box.append(v);
      return;
    }
    for (let i = 0; i < d.n; i++) { const img = el("img"); img.src = media(d, `${pad(i + 1)}.jpg`); img.alt = (val(d, "alt") || [])[i] || `Lámina ${i + 1}`; box.append(img); }
    updatePos();
  }
  const ACCION = { guardar: "Guardó cambios", aprobar: "Aprobó", a_mano: "Aprobó para publicar a mano", ya_publicado: "Marcó como publicado a mano", espera: "Puso en espera", rechazar: "Rechazó", comentar: "Comentó", verificar: "Revisó los datos", desverificar: "Quitó la revisión de datos", revisar_ia: "Pidió revisar los comentarios con IA" };
  function fillDetail() {
    const d = cur, x = decOf(d), e = estado(d), p = POSTS[d.slug];
    $("#d-title").textContent = titleOf(d);
    const badge = $("#d-badge"); badge.className = `badge b-${e}`; badge.textContent = ESTADOS[e];
    $("#d-meta").textContent = [d.pillar, d.goal].filter(Boolean).join(" · ");
    if (p && p.permalink && /^https:\/\/www\.instagram\.com\//.test(p.permalink)) {
      const a = el("a", null, " Ver en Instagram"); a.href = p.permalink; a.target = "_blank"; a.rel = "noopener noreferrer";
      $("#d-meta").append(a);
    }
    $("#f-when").value = (val(d, "publish_at") || "").slice(0, 16);
    $("#f-caption").value = val(d, "caption") || "";
    $("#f-collab").value = (val(d, "collaborators") || []).join(", ");
    const alt = $("#f-alt"); alt.textContent = "";
    for (let i = 0; i < d.n; i++) {
      const lab = el("label", null, `Lámina ${i + 1}`); const ta = el("textarea"); ta.rows = 2; ta.value = (val(d, "alt") || [])[i] || "";
      ta.dataset.i = i; lab.htmlFor = ta.id = `alt-${i}`; alt.append(lab, ta);
    }
    $("#d-notes").textContent = d.notes || "Sin notas.";
    const prop = !!d.propuesta, ep = d.episodio;
    $("#d-propuesta").hidden = !prop;
    $("#ep-box").hidden = !ep;
    $("#d-ep").textContent = "";
    if (ep) {
      $("#d-ep-ficha").textContent = [ep.titulo, ep.ficha].filter(Boolean).join(" · ");
      (ep.filas || []).forEach((r) => { const tr = el("tr"); tr.append(el("td", null, r.t), el("td", null, r.vemos), el("td", null, r.voz || "—")); $("#d-ep").append(tr); });
      $("#d-ep-notas").textContent = ep.notas || "";
    }
    $("#alt-box").hidden = isReel(d);
    $("#guion-box").hidden = !isReel(d);
    const gl = $("#d-guion"); gl.textContent = "";
    (d.guion || []).forEach((t) => gl.append(el("li", null, t)));
    const cl = $("#d-comments"); cl.textContent = "";
    (x.comentarios || []).forEach((c) => { const li = el("li"); li.append(el("b", null, c.quien + " "), el("small", null, fmtDate(c.fecha)), el("div", null, c.texto)); cl.append(li); });
    if (!cl.children.length) cl.append(el("li", null, "Sin comentarios todavía."));
    const hl = $("#d-history"); hl.textContent = "";
    (x.historial || []).slice().reverse().forEach((h) => { const li = el("li"); li.append(el("b", null, `${ACCION[h.accion] || h.accion} `), el("span", null, `por ${h.quien} `), el("small", null, fmtDate(h.fecha))); hl.append(li); });
    if (!hl.children.length) hl.append(el("li", null, "Sin cambios todavía."));

    // revisar comentarios con IA: solo coordinación, con comentarios y mientras no se haya publicado
    if (IA_PARA !== d.id) { IA_PARA = d.id; $("#ia-result").hidden = true; $("#ia-msg").textContent = ""; }
    $("#ia-box").hidden = !(REVISAR_IA && puede("programar") && !d.propuesta && e !== "publicado" && (x.comentarios || []).length);

    // revisión de datos (la hace una persona con rol de especialista)
    const v = x.datos_verificados, vb = $("#d-verif");
    vb.className = "verif " + (v ? "ok" : "falta");
    vb.textContent = v ? `Datos revisados por ${v.quien} (${fmtDate(v.fecha)}).` : "Nadie ha revisado los datos todavía (cifras, fechas, nombres, fuentes).";
    $("#a-verify").hidden = !puede("verificar_datos");
    $("#a-verify").textContent = v ? "Quitar la revisión de datos" : "Marcar los datos como revisados";

    // lo que cada rol puede tocar
    const publicado = e === "publicado";
    const editaTexto = puede("editar_texto") && !publicado, programa = puede("programar") && !publicado;
    $("#f-caption").disabled = !editaTexto; $("#f-restore").hidden = !editaTexto;
    document.querySelectorAll("#f-alt textarea").forEach((t) => { t.disabled = !editaTexto; });
    $("#f-when").disabled = !programa || prop; $("#f-collab").disabled = !programa || prop;
    $("#f-comment").disabled = !puede("comentar");
    $("#f-comment").placeholder = puede("comentar") ? "Escribe un comentario o pide un cambio" : "Tu rol permite leer, no comentar";
    $("#a-approve").disabled = $("#a-hold").disabled = $("#a-reject").disabled = $("#a-manual").disabled = $("#a-done").disabled = !programa;
    $("#a-save").disabled = publicado && !puede("comentar") || !(editaTexto || programa || puede("comentar"));
    $("#a-save").textContent = editaTexto || programa ? "Guardar cambios" : "Guardar comentario";
    $("#a-verify").disabled = publicado;
    // una propuesta de serie no se aprueba ni se programa: solo se comenta
    ["#a-approve", "#a-hold", "#a-reject", "#a-manual"].forEach((q) => { $(q).hidden = prop || !puede("programar"); });
    $("#a-approve").hidden ||= soloAMano(d);
    $("#a-done").hidden = prop || !puede("programar") || e !== "a_mano";
    $("#a-manual").textContent = e === "a_mano" ? "Guardar y mantener a mano" : "Aprobar para publicar a mano";
    $("#manual-box").hidden = prop;
    ["#d-badge", "#f-when", 'label[for="f-when"]'].forEach((q) => { $(q).hidden = prop; });
    $("#a-approve").textContent = e === "aprobado" ? "Guardar y mantener aprobado" : "Aprobar y programar";
    if (publicado) msg("Esta publicación ya salió en Instagram: ya no se puede cambiar desde aquí.", "");
    else if (x.sync === "falla") msg("GitHub no terminó de actualizar la cola de publicación. Lo que se ve aquí puede no ser lo que se va a publicar: intenta de nuevo; si se repite, avisa a quien administra la página.", "err");
    else if (x.sync === "pendiente") msg("Actualizando la cola de publicación en GitHub. Tarda cerca de un minuto; esta pantalla se actualiza sola.", "");
    else if (soloAMano(d) && e === "pendiente") msg("Este Reel se publica solo a mano (con audio de moda desde la app de Instagram): si te gusta, toca «Aprobar para publicar a mano».", "");
    else if (e === "a_mano") msg("Aprobado para publicar a mano: NO sale sola. Guarda el archivo en el celular, copia el texto, publícalo desde la app de Instagram y luego toca «Ya lo publiqué».", "");
    else if (e === "error") msg("No se pudo publicar. " + ((POSTS[d.slug] || {}).error || "") + " Corrige y vuelve a aprobar.", "err");
    count();
  }
  function fmtDate(iso) { const d = new Date(iso); return isNaN(d) ? "" : d.toLocaleString("es-MX", { dateStyle: "medium", timeStyle: "short" }); }
  function msg(t, cls) { const m = $("#d-msg"); m.className = "msg " + (cls || ""); m.textContent = t; }
  const MAX_TAGS = 5; // límite de Instagram desde diciembre de 2025; el publicador rechaza más
  const hashtags = (t) => new Set((t.match(/#[\p{L}\p{N}_]+/gu) || []).map((h) => h.toLowerCase())).size;
  function count() {
    const t = $("#f-caption").value, tags = hashtags(t);
    const c = $("#f-count"); c.textContent = `${t.length} / 2,200 caracteres · ${tags} / ${MAX_TAGS} hashtags`;
    c.classList.toggle("over", t.length > 2200 || tags > MAX_TAGS);
  }
  $("#f-caption").addEventListener("input", count);
  $("#f-restore").addEventListener("click", () => { $("#f-caption").value = cur.caption; count(); });
  $("#back").addEventListener("click", () => {
    $("#detail").hidden = true; cur = null;
    if (volverA === "#stories" && HIST) { openStories(); return; }
    $("#app").hidden = false; renderList();
  });

  function updatePos() {
    const box = $("#slides"), n = box.children.length;
    const i = n ? Math.round(box.scrollLeft / box.clientWidth) : 0;
    $("#pos").textContent = n ? `${i + 1} / ${n}` : "";
  }
  $("#slides").addEventListener("scroll", () => requestAnimationFrame(updatePos), { passive: true });
  const go = (k) => { const b = $("#slides"); b.scrollBy({ left: k * b.clientWidth, behavior: "smooth" }); };
  $("#prev").addEventListener("click", () => go(-1));
  $("#next").addEventListener("click", () => go(1));
  $("#slides").addEventListener("keydown", (e) => { if (e.key === "ArrowLeft") go(-1); if (e.key === "ArrowRight") go(1); });

  function readForm() {
    return {
      publish_at: $("#f-when").value,
      caption: $("#f-caption").value.replace(/\r\n/g, "\n").trim(),
      alt: [...document.querySelectorAll("#f-alt textarea")].map((t) => t.value.trim()),
      collaborators: $("#f-collab").value.split(/[,\s]+/).map((s) => s.replace(/^@/, "").trim()).filter(Boolean),
      comment: $("#f-comment").value.trim()
    };
  }
  function problems(f, approving) {
    const out = [];
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(f.publish_at)) out.push("Falta la fecha y hora de publicación.");
    if (approving) {
      if (!f.caption) out.push("El texto está vacío.");
      if (f.caption.length > 2200) out.push("El texto pasa de 2,200 caracteres (límite de Instagram).");
      const n = hashtags(f.caption);
      if (n > MAX_TAGS) out.push(`Hay ${n} hashtags e Instagram acepta ${MAX_TAGS}. Quita ${n - MAX_TAGS}.`);
      if (/\[X\]|\[ *\]/.test(f.caption + f.alt.join(" "))) out.push("Todavía hay espacios por llenar [X].");
      if (f.collaborators.length > 3) out.push("Instagram permite máximo 3 colaboradores.");
    }
    return out;
  }
  const DECIDE = ["aprobar", "a_mano", "ya_publicado", "espera", "rechazar"];
  const botones = () => ["#a-approve", "#a-manual", "#a-done", "#a-save", "#a-hold", "#a-reject", "#a-verify"];

  async function act(kind) {
    const d = cur, f = readForm();
    if (d.propuesta && !["guardar", "comentar", "verificar", "quitar_verificacion"].includes(kind)) return;
    if (kind === "comentar" && !f.comment) return;
    if (["guardar", ...DECIDE].includes(kind) && !d.propuesta) {
      // guardar algo ya aprobado cambia lo que se va a publicar: se revisa igual que al aprobar
      const enCola = ["aprobado", "error"].includes(estado(d));
      const probs = problems(f, ["aprobar", "a_mano"].includes(kind) || (kind === "guardar" && enCola));
      if (probs.length) return msg(probs.join(" "), "err");
    }
    if (kind === "a_mano" && !confirm("No se publicará sola: alguien del equipo la sube desde la app de Instagram (con audio de moda, ubicación y Collab). Si estaba programada, se quita de la cola. ¿Seguir?")) return;
    if (kind === "ya_publicado" && !confirm("¿Ya salió en Instagram? Se marca como publicada a mano.")) return;
    if (kind === "aprobar") {
      const late = f.publish_at <= nowQro();
      const sin = decOf(d).datos_verificados ? "" : "\n\nOjo: nadie ha revisado los datos de esta publicación.";
      if (!confirm((late ? "La hora ya pasó: se publicará en Instagram en unos minutos. ¿Aprobar?" : `Se publicará en Instagram el ${fmt(f.publish_at)} (hora de Querétaro). ¿Aprobar?`) + sin)) return;
    }
    if (kind === "rechazar" && !confirm("¿Rechazar esta publicación? No se publicará.")) return;
    msg("Guardando…", "");
    botones().forEach((q) => { $(q).disabled = true; });
    try {
      const r = await api(`/borradores/${encodeURIComponent(d.id)}/accion`, { metodo: "POST", cuerpo: { accion: kind, publish_at: f.publish_at, caption: f.caption, alt: f.alt, collaborators: f.collaborators, comentario: f.comment } });
      DEC.drafts[d.id] = r.dec; POSTS = r.posts;
      if (pendientes()) { clearTimeout(sondeo); sondeo = setTimeout(() => refresh(), 15000); }
      $("#f-comment").value = "";
      fillDetail();
      msg(({ guardar: "Cambios guardados.", aprobar: `Aprobado: se publicará el ${fmt(f.publish_at)}.`, espera: "Puesto en espera: no se publicará hasta que alguien lo apruebe.", a_mano: "Aprobado para publicar a mano: no saldrá sola.", ya_publicado: "Marcado como publicado a mano. ¡Gracias!", rechazar: "Rechazado: no se publicará.", comentar: "Comentario guardado.", verificar: "Listo: los datos quedaron marcados como revisados.", quitar_verificacion: "Se quitó la revisión de datos." })[kind] + (r.nota ? " Ojo: " + r.nota + "." : ""), "ok");
    } catch (e) {
      fillDetail();
      msg("No se guardó: " + e.message, "err");
    }
  }
  $("#a-approve").addEventListener("click", () => act("aprobar"));
  $("#a-save").addEventListener("click", () => act(readForm().comment && !dirty() ? "comentar" : "guardar"));
  $("#a-hold").addEventListener("click", () => act("espera"));
  $("#a-manual").addEventListener("click", () => act("a_mano"));
  $("#a-done").addEventListener("click", () => act("ya_publicado"));

  /* ---------- publicar a mano: guardar en el celular y copiar el texto ---------- */
  // Los archivos se bajan al abrir el detalle: así, al tocar el botón, el menú de compartir del celular se abre
  // de inmediato (iPhone no lo permite si antes hay que esperar una descarga).
  let ARCH = null;
  const nombreArchivo = (d, f) => `riovivo-${d.slug}${f === "v.mp4" ? ".mp4" : "-" + f}`;
  function prepararArchivos(d) {
    const fs = isReel(d) ? ["v.mp4"] : Array.from({ length: d.n }, (_, i) => `${pad(i + 1)}.jpg`);
    const yo = ARCH = { d, fs, files: null };
    $("#m-share").textContent = isReel(d) ? "Guardar el video en el celular" : `Guardar las ${d.n} imágenes en el celular`;
    if (!(navigator.canShare && navigator.share)) return;
    Promise.all(fs.map(async (f) => {
      const r = await fetch(media(d, f), { credentials: "same-origin" });
      if (!r.ok) throw new Error(r.status);
      const b = await r.blob();
      return new File([b], nombreArchivo(d, f), { type: f.endsWith(".mp4") ? "video/mp4" : "image/jpeg" });
    })).then((files) => { if (ARCH === yo && navigator.canShare({ files })) yo.files = files; }).catch(() => {});
  }
  function bajar(d, fs) {
    for (const f of fs) { const a = el("a"); a.href = media(d, f); a.download = nombreArchivo(d, f); document.body.append(a); a.click(); a.remove(); }
  }
  $("#m-share").addEventListener("click", async () => {
    const a = ARCH; if (!a) return;
    if (a.files) {
      try { await navigator.share({ files: a.files }); return; }
      catch (e) { if (e && e.name === "AbortError") return; }
    }
    bajar(a.d, a.fs);
    msg(isReel(a.d) ? "Descargando el video." : "Descargando las imágenes.", "ok");
  });
  $("#m-copy").addEventListener("click", async () => {
    const t = $("#f-caption").value.trim(), c = readForm().collaborators;
    try { await navigator.clipboard.writeText(t); }
    catch { const ta = $("#f-caption"); ta.focus(); ta.select(); document.execCommand("copy"); }
    msg("Texto copiado: pégalo en Instagram." + (c.length ? ` Invita como Collab a: ${c.map((x) => "@" + x).join(", ")}.` : ""), "ok");
  });
  $("#a-reject").addEventListener("click", () => act("rechazar"));
  $("#a-verify").addEventListener("click", () => act(decOf(cur).datos_verificados ? "quitar_verificacion" : "verificar"));
  /* ---------- revisar los comentarios con IA (solo coordinación) ---------- */
  // La IA solo propone: el texto sugerido pasa al cuadro de texto y se guarda con «Guardar cambios», con las mismas reglas de siempre.
  function iaMsg(t, cls) { const m = $("#ia-msg"); m.className = "msg " + (cls || ""); m.textContent = t; }
  let iaTexto = "";
  $("#ia-go").addEventListener("click", async () => {
    const d = cur; if (!d) return;
    const b = $("#ia-go"); b.disabled = true; $("#ia-result").hidden = true; iaMsg("Leyendo los comentarios… tarda unos segundos.", "");
    try {
      const { revision: r } = await api(`/borradores/${encodeURIComponent(d.id)}/revisar`, { metodo: "POST", cuerpo: {} });
      if (!cur || cur.id !== d.id) return;
      iaTexto = r.texto || "";
      $("#ia-resumen").textContent = r.resumen;
      $("#ia-texto-box").hidden = !r.texto; $("#ia-texto").textContent = r.texto || "";
      const av = $("#ia-avisos"); av.textContent = ""; (r.avisos || []).forEach((a) => av.append(el("li", null, a)));
      $("#ia-pend-box").hidden = !(r.pendientes || []).length;
      const pl = $("#ia-pend"); pl.textContent = ""; (r.pendientes || []).forEach((a) => pl.append(el("li", null, a)));
      $("#ia-usar").disabled = $("#f-caption").disabled;
      $("#ia-pie").textContent = `Hecho con IA (${r.modelo}) leyendo ${r.comentarios} comentario${r.comentarios === 1 ? "" : "s"}. Puede equivocarse: revisa antes de guardar. Te quedan ${Math.max(r.quedan, 0)} revisiones hoy.`;
      $("#ia-result").hidden = false; iaMsg("", "");
      if (!r.texto && !(r.pendientes || []).length) iaMsg("La IA no encontró cambios que hacer en el texto.", "ok");
    } catch (e) { iaMsg(e.message, "err"); }
    finally { b.disabled = false; }
  });
  $("#ia-usar").addEventListener("click", () => {
    if (!iaTexto || $("#f-caption").disabled) return;
    $("#f-caption").value = iaTexto; count(); $("#f-caption").scrollIntoView({ block: "center" }); $("#f-caption").focus();
    iaMsg("Texto sugerido puesto en el cuadro «Texto de la publicación». Revísalo y toca «Guardar cambios».", "ok");
  });
  $("#ia-descartar").addEventListener("click", () => { $("#ia-result").hidden = true; iaTexto = ""; iaMsg("", ""); });
  function dirty() {
    const f = readForm(), d = cur;
    return ["caption", "publish_at", "collaborators", "alt"].some((k) => JSON.stringify(f[k]) !== JSON.stringify(val(d, k) ?? (k === "collaborators" || k === "alt" ? [] : "")));
  }

  /* ---------- personas (solo coordinación) ---------- */
  const ACCION_ACT = { ...ACCION, votar: "Votó", invitar: "Invitó a", quitar: "Quitó a", cambiar_roles: "Cambió los roles de" };
  function pmsg(t, cls) { const m = $("#personas-msg"); m.className = "msg " + (cls || ""); m.textContent = t; }
  function rolesChecks(sel, nombreGrupo) {
    const box = el("div", "rolbox");
    Object.entries(ROLES).forEach(([k, n]) => {
      const lab = el("label", "vpick"), i = el("input"); i.type = "checkbox"; i.value = k; i.checked = sel.includes(k); i.name = nombreGrupo;
      const s = el("span", null, n + " "); s.append(el("span", "fine", "· " + ROL_AYUDA[k]));
      lab.append(i, s); box.append(lab);
    });
    return box;
  }
  const rolesDe = (box) => [...box.querySelectorAll("input:checked")].map((i) => i.value);
  function pintaPersonas(lista) {
    const ul = $("#personas-lista"); ul.textContent = "";
    const activas = lista.filter((p) => p.activo), fuera = lista.filter((p) => !p.activo);
    activas.forEach((p) => {
      const li = el("li");
      li.append(el("h3", null, p.nombre), el("p", "fine", p.email));
      const box = rolesChecks(p.roles, "r-" + p.email); li.append(box);
      const acc = el("div", "actions");
      const g = el("button", "btn btn-ghost", "Guardar roles"); g.type = "button";
      g.addEventListener("click", async () => {
        const roles = rolesDe(box); if (!roles.length) return pmsg("Elige al menos un rol.", "err");
        try { const r = await api("/personas/" + encodeURIComponent(p.email), { metodo: "PATCH", cuerpo: { roles } }); pintaPersonas(r.personas); pmsg(`Roles de ${p.nombre} guardados.`, "ok"); cargaActividad(); }
        catch (e) { pmsg(e.message, "err"); }
      });
      const q = el("button", "btn btn-danger", "Quitar acceso"); q.type = "button";
      q.addEventListener("click", async () => {
        if (!confirm(`¿Quitar el acceso a ${p.nombre}? Dejará de poder entrar a la página.`)) return;
        try { const r = await api("/personas/" + encodeURIComponent(p.email), { metodo: "DELETE" }); pintaPersonas(r.personas); pmsg(r.aviso || `${p.nombre} ya no tiene acceso.`, r.aviso ? "err" : "ok"); cargaActividad(); }
        catch (e) { pmsg(e.message, "err"); }
      });
      acc.append(g, q); li.append(acc); ul.append(li);
    });
    $("#personas-fuera").textContent = fuera.length ? "Ya no tienen acceso: " + fuera.map((p) => `${p.nombre} (${p.email})`).join(", ") + ". Para devolverlo, invítala otra vez." : "";
  }
  async function cargaActividad() {
    try {
      const { actividad } = await api("/actividad");
      const ol = $("#actividad"); ol.textContent = "";
      actividad.forEach((a) => { const li = el("li"); const det = a.detalle ? (() => { try { const j = JSON.parse(a.detalle); return j.email ? ` ${j.email}` : ""; } catch { return ""; } })() : ""; li.append(el("b", null, `${a.nombre || "—"} `), el("span", null, `${ACCION_ACT[a.accion] || a.accion}${det}${a.draft_id ? " · " + a.draft_id : ""} `), el("small", null, fmtDate(a.fecha))); ol.append(li); });
      if (!ol.children.length) ol.append(el("li", null, "Todavía no hay actividad."));
    } catch (e) { $("#actividad").textContent = e.message; }
  }
  let invBox = null;
  async function openPersonas() {
    document.querySelectorAll(PANTALLAS).forEach((x) => { x.hidden = true; }); $("#personas").hidden = false; window.scrollTo(0, 0);
    pmsg("");
    if (!invBox) { invBox = rolesChecks(["revision"], "r-nueva"); $("#inv-roles").append(invBox); }
    try { pintaPersonas((await api("/personas")).personas); } catch (e) { pmsg(e.message, "err"); }
    cargaActividad();
  }
  $("#inv-form").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const roles = rolesDe(invBox); if (!roles.length) return pmsg("Elige al menos un rol.", "err");
    $("#inv-btn").disabled = true; pmsg("Invitando…");
    try {
      const r = await api("/personas", { metodo: "POST", cuerpo: { email: $("#inv-email").value, nombre: $("#inv-nombre").value, roles } });
      pintaPersonas(r.personas); $("#inv-email").value = ""; $("#inv-nombre").value = "";
      pmsg(r.aviso || "Listo. Avísale que entre a equipo.riovivosanjuan.org: le llegará un código a su correo.", r.aviso ? "err" : "ok"); cargaActividad();
    } catch (e) { pmsg(e.message, "err"); } finally { $("#inv-btn").disabled = false; }
  });
  $("#personas-btn").addEventListener("click", openPersonas);
  $("#personas-back").addEventListener("click", () => { $("#personas").hidden = true; $("#app").hidden = false; });

  start();
})();
