/* Página del equipo: borradores cifrados (AES-256-GCM, clave derivada de la contraseña compartida con PBKDF2).
   Lee los borradores de datos/*.bin y guarda las decisiones en el repositorio con la API de GitHub,
   usando la llave de GitHub que también viene cifrada (datos/llave.bin). Aprobar = crear posts/<fecha>-<slug>/,
   que la cola de publicación sube a Instagram a su hora. */
(() => {
  "use strict";
  const OWNER = "hrsalazar", REPO = "rio-vivo-san-juan", BRANCH = "main";
  const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const API = (LOCAL && new URLSearchParams(location.search).get("api")) || "https://api.github.com";
  const R = `/repos/${OWNER}/${REPO}`;
  const DEC_PATH = "equipo/datos/decisiones.bin";
  const CHECK = "rio-vivo-equipo";
  const ESTADOS = { pendiente: "Pendiente", aprobado: "Aprobado", publicado: "Publicado", en_espera: "En espera", rechazado: "Rechazado", error: "Error al publicar" };
  const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

  const $ = (q) => document.querySelector(q);
  const te = new TextEncoder(), td = new TextDecoder();
  const b64d = (s) => Uint8Array.from(atob(s.replace(/\s/g, "")), (c) => c.charCodeAt(0));
  const b64e = (u8) => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
  const pad = (n) => String(n).padStart(2, "0");
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  let KEY = null, TOKEN = null, INDEX = [], DEC = { drafts: {} }, POSTS = {}, cur = null, filtro = "todos", VOCES = null, HIST = null, BOL = null, volverA = "#app";
  const imgCache = new Map(); // folder -> [{url, bytes}]

  /* ---------- cifrado ---------- */
  async function derive(pass, salt, iter) {
    const base = await crypto.subtle.importKey("raw", te.encode(pass), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations: iter }, base, { name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
  }
  async function dec(buf) {
    const u = new Uint8Array(buf);
    return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: u.slice(0, 12) }, KEY, u.slice(12)));
  }
  async function enc(u8) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, KEY, u8));
    const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12); return out;
  }
  async function getBin(path) {
    const r = await fetch("datos/" + path, { cache: "no-cache" });
    if (!r.ok) { const e = new Error(`${path}: ${r.status}`); e.status = r.status; throw e; }
    return dec(await r.arrayBuffer());
  }
  async function salt() { return (await fetch("datos/sal.json", { cache: "no-cache" })).json(); }
  async function verify(s) {
    try { return td.decode(await dec(b64d(s.check))) === CHECK; } catch { return false; }
  }

  /* ---------- GitHub ---------- */
  async function gh(path, opts = {}) {
    const headers = { Authorization: "Bearer " + TOKEN, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", ...(opts.headers || {}) };
    if (opts.body) headers["Content-Type"] = "application/json";
    const r = await fetch(API + path, { ...opts, headers, cache: "no-store" });
    if (r.status === 404) return null;
    if (!r.ok) {
      const e = new Error(r.status === 401 ? "La llave de GitHub venció o no es válida. Hay que renovarla." : `GitHub respondió ${r.status}.`);
      e.status = r.status; throw e;
    }
    return r.status === 204 ? {} : r.json();
  }
  async function loadDecisions() {
    if (!TOKEN) {
      try { return JSON.parse(td.decode(await getBin("decisiones.bin"))); } catch { return { drafts: {} }; }
    }
    const meta = await gh(`${R}/contents/${DEC_PATH}?ref=${BRANCH}`);
    if (!meta) return { drafts: {} };
    const raw = meta.content ? b64d(meta.content) : b64d((await gh(`${R}/git/blobs/${meta.sha}`)).content);
    return JSON.parse(td.decode(await dec(raw)));
  }
  async function loadPosts() {
    POSTS = {};
    if (!TOKEN) return;
    const list = await gh(`${R}/contents/posts?ref=${BRANCH}`);
    if (!list) return;
    const slugs = new Set(INDEX.map((d) => d.slug));
    await Promise.all(list.filter((x) => x.type === "dir" && slugs.has(x.name.slice(11))).map(async (x) => {
      const p = await gh(`${R}/contents/posts/${x.name}/post.json?ref=${BRANCH}`, { headers: { Accept: "application/vnd.github.raw+json" } });
      if (!p) return;
      const slug = x.name.slice(11), prev = POSTS[slug];
      if (!prev || prev.status === "published" || x.name > prev.folder) POSTS[slug] = { folder: x.name, status: p.status, error: p.last_error, permalink: p.permalink, publish_at: p.publish_at };
    }));
  }
  async function folderFiles(folder) {
    const list = await gh(`${R}/contents/posts/${folder}?ref=${BRANCH}`);
    return (list || []).filter((x) => x.type === "file").map((x) => x.path);
  }
  /* Un solo commit con varios archivos. build() se vuelve a llamar si alguien más cambió el repositorio. */
  async function commit(message, build) {
    for (let attempt = 0; attempt < 4; attempt++) {
      const ref = await gh(`${R}/git/ref/heads/${BRANCH}`);
      const head = ref.object.sha;
      const base = await gh(`${R}/git/commits/${head}`);
      DEC = await loadDecisions();
      await loadPosts();
      const { files, del } = await build();
      const tree = [];
      for (const f of files) {
        const b = await gh(`${R}/git/blobs`, { method: "POST", body: JSON.stringify({ content: f.b64, encoding: "base64" }) });
        tree.push({ path: f.path, mode: "100644", type: "blob", sha: b.sha });
      }
      for (const p of del) if (!files.some((f) => f.path === p)) tree.push({ path: p, mode: "100644", type: "blob", sha: null });
      const t = await gh(`${R}/git/trees`, { method: "POST", body: JSON.stringify({ base_tree: base.tree.sha, tree }) });
      const c = await gh(`${R}/git/commits`, { method: "POST", body: JSON.stringify({ message, tree: t.sha, parents: [head] }) });
      try {
        await gh(`${R}/git/refs/heads/${BRANCH}`, { method: "PATCH", body: JSON.stringify({ sha: c.sha, force: false }) });
        return;
      } catch (e) { if (e.status !== 422 && e.status !== 409) throw e; }
    }
    throw new Error("El repositorio cambió mientras guardabas. Intenta otra vez.");
  }

  /* ---------- datos ---------- */
  const decOf = (d) => DEC.drafts[d.id] || {};
  function estado(d) {
    const p = POSTS[d.slug];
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
  async function images(d) {
    if (imgCache.has(d.folder)) return imgCache.get(d.folder);
    const list = await Promise.all(Array.from({ length: d.n }, async (_, i) => {
      const bytes = await getBin(`${d.folder}/${pad(i + 1)}.bin`);
      return { bytes, url: URL.createObjectURL(new Blob([bytes], { type: "image/jpeg" })) };
    }));
    imgCache.set(d.folder, list);
    return list;
  }

  const isReel = (d) => d.kind === "reel";
  async function video(d) {
    const k = d.folder + "/v";
    if (imgCache.has(k)) return imgCache.get(k);
    const bytes = await getBin(`${d.folder}/v.bin`);
    const v = { bytes, url: URL.createObjectURL(new Blob([bytes], { type: "video/mp4" })) };
    imgCache.set(k, v);
    return v;
  }

  /* ---------- entrada ---------- */
  async function start() {
    const s = await salt();
    const saved = sessionStorage.getItem("rvsj-k");
    if (saved) {
      try { KEY = await crypto.subtle.importKey("raw", b64d(saved), "AES-GCM", true, ["encrypt", "decrypt"]); } catch { KEY = null; }
      if (KEY && await verify(s)) return open();
      sessionStorage.removeItem("rvsj-k"); KEY = null;
    }
    $("#login").hidden = false;
    $("#pass").focus();
  }
  $("#login-form").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const btn = $("#login-btn"), msg = $("#login-msg");
    btn.disabled = true; msg.className = "msg"; msg.textContent = "Abriendo…";
    try {
      const s = await salt();
      KEY = await derive($("#pass").value.trim(), b64d(s.salt), s.iter);
      if (!await verify(s)) { KEY = null; msg.className = "msg err"; msg.textContent = "Contraseña incorrecta."; return; }
      sessionStorage.setItem("rvsj-k", b64e(new Uint8Array(await crypto.subtle.exportKey("raw", KEY))));
      $("#pass").value = "";
      await open();
    } catch (e) {
      msg.className = "msg err"; msg.textContent = "No se pudo abrir: " + e.message;
    } finally { btn.disabled = false; }
  });
  $("#logout").addEventListener("click", () => { sessionStorage.removeItem("rvsj-k"); location.reload(); });

  async function open() {
    $("#login").hidden = true;
    $("#app").hidden = false;
    $("#who").value = localStorage.getItem("rvsj-nombre") || "";
    try { TOKEN = td.decode(await getBin("llave.bin")); } catch { TOKEN = null; }
    const banner = $("#banner");
    banner.hidden = !!TOKEN;
    banner.textContent = TOKEN ? "" : "Modo solo lectura: falta la llave de GitHub, así que no se pueden guardar cambios ni aprobar.";
    INDEX = JSON.parse(td.decode(await getBin("indice.bin"))).drafts;
    try { VOCES = JSON.parse(td.decode(await getBin("voces.bin"))); } catch { VOCES = null; }
    $("#voices-btn").hidden = $("#voices-banner").hidden = !VOCES;
    try { HIST = JSON.parse(td.decode(await getBin("historias.bin"))); } catch { HIST = null; }
    $("#stories-btn").hidden = $("#stories-banner").hidden = !HIST;
    try { BOL = JSON.parse(td.decode(await getBin("boletin.bin"))); } catch { BOL = null; }
    $("#news-btn").hidden = $("#news-banner").hidden = !BOL || !BOL.numeros.length;
    await refresh();
    if (VOCES && location.hash === "#voces") openVoices();
    if (HIST && location.hash === "#historias") openStories();
    if (BOL && location.hash === "#boletin") openNews();
  }
  $("#who").addEventListener("change", (e) => localStorage.setItem("rvsj-nombre", e.target.value.trim()));
  const quien = () => $("#who").value.trim() || "Alguien del equipo";

  async function refresh() {
    try {
      DEC = await loadDecisions();
      await loadPosts();
    } catch (e) {
      const b = $("#banner"); b.hidden = false; b.textContent = e.message;
    }
    renderList();
  }
  $("#refresh").addEventListener("click", refresh);

  /* ---------- aprendizaje ---------- */
  // El reporte lo cifra GitHub cada mañana con la llave pública del equipo (ECDH P-256 + HKDF + AES-GCM).
  // La llave privada viaja cifrada con la contraseña del equipo: solo se abre aquí adentro.
  async function reporte() {
    const der = await getBin("aprendizaje-llave.bin"); // ya viene descifrada con la clave del equipo
    const priv = await crypto.subtle.importKey("pkcs8", der, { name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]);
    const r = await fetch("datos/aprendizaje.bin", { cache: "no-cache" });
    if (!r.ok) { const e = new Error(`aprendizaje.bin: ${r.status}`); e.status = r.status; throw e; }
    const blob = new Uint8Array(await r.arrayBuffer());
    const eph = await crypto.subtle.importKey("raw", blob.slice(0, 65), { name: "ECDH", namedCurve: "P-256" }, false, []);
    const bits = await crypto.subtle.deriveBits({ name: "ECDH", public: eph }, priv, 256);
    const hk = await crypto.subtle.importKey("raw", bits, "HKDF", false, ["deriveKey"]);
    const k = await crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: te.encode("rvsj-aprendizaje"), info: te.encode("v1") },
      hk, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
    return JSON.parse(td.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: blob.slice(65, 77) }, k, blob.slice(77))));
  }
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
    $("#app").hidden = true; $("#learn").hidden = false; window.scrollTo(0, 0);
    const box = $("#learn-body"); box.textContent = "Abriendo el reporte…";
    try { renderLearn(await reporte()); }
    catch (e) { box.textContent = e.status === 404 ? "Todavía no hay reporte: GitHub lo genera cada mañana." : "No se pudo abrir el reporte (" + e.message + ")."; }
  }
  $("#learn-btn").addEventListener("click", openLearn);
  $("#learn-back").addEventListener("click", () => { $("#learn").hidden = true; $("#app").hidden = false; });

  /* ---------- voces ---------- */
  // Votación de la voz de los Reels. Los votos viven en decisiones.bin (DEC.voz.votos), cifrados como todo lo demás.
  const votos = () => (DEC.voz && DEC.voz.votos) || [];
  const mismo = (a, b) => a.trim().toLocaleLowerCase("es") === b.trim().toLocaleLowerCase("es");
  const miVoto = (n) => votos().find((v) => mismo(v.quien, n));
  const elegidas = new Set();
  function pintaElegidas() {
    const n = elegidas.size;
    $("#voices-picked").textContent = n ? "Elegiste: " + VOCES.voces.filter((v) => elegidas.has(v.id)).map((v) => `${v.n}. ${v.nombre}`).join(" · ") : "Todavía no marcas ninguna voz.";
    document.querySelectorAll("#voices-body input").forEach((i) => { i.checked = elegidas.has(i.value); i.disabled = !i.checked && n >= 3; });
    $("#voices-save").disabled = !TOKEN || !n;
  }
  function vmsg(t, cls) { const m = $("#voices-msg"); m.className = "msg " + (cls || ""); m.textContent = t; }
  function resultados() {
    const s = $("#voices-results"), listo = !!miVoto($("#voices-who").value);
    s.hidden = !listo; s.textContent = "";
    if (!listo) return;
    s.append(el("h2", null, "Cómo va la votación"), el("p", "fine", `${votos().length} ${votos().length === 1 ? "persona ha votado" : "personas han votado"}. Puedes cambiar tu voto: guárdalo otra vez con el mismo nombre.`));
    const ol = el("ol", "lposts");
    VOCES.voces.map((v) => ({ v, q: votos().filter((x) => x.voces.includes(v.id)) })).filter((x) => x.q.length)
      .sort((a, b) => b.q.length - a.q.length || a.v.n - b.v.n)
      .forEach(({ v, q }) => { const li = el("li"); li.append(el("b", null, `${v.n}. ${v.nombre}: ${q.length} `), el("span", "fine", q.map((x) => x.quien).join(", "))); ol.append(li); });
    s.append(ol);
    const notas = votos().filter((x) => x.comentario);
    if (notas.length) { const ul = el("ul", "lposts"); notas.forEach((x) => { const li = el("li"); li.append(el("b", null, x.quien + ": "), el("span", null, x.comentario)); ul.append(li); }); s.append(el("h3", null, "Comentarios"), ul); }
  }
  function openVoices() {
    $("#app").hidden = true; $("#voices").hidden = false; window.scrollTo(0, 0);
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
    $("#voices-who").value = $("#who").value;
    const mio = miVoto($("#voices-who").value);
    elegidas.clear(); (mio ? mio.voces : []).forEach((x) => elegidas.add(x));
    $("#voices-note").value = mio ? mio.comentario || "" : "";
    vmsg(TOKEN ? "" : "Solo lectura: falta la llave de GitHub, así que no se pueden guardar votos.");
    pintaElegidas(); resultados();
  }
  async function votar() {
    const n = $("#voices-who").value.trim();
    if (!n) { vmsg("Escribe tu nombre para guardar tu voto.", "err"); $("#voices-who").focus(); return; }
    const voto = { quien: n, voces: [...elegidas], comentario: $("#voices-note").value.trim(), fecha: new Date().toISOString() };
    $("#voices-save").disabled = true; vmsg("Guardando…");
    try {
      await commit("Equipo: Vota por la voz de los Reels", async () => {
        DEC.voz = { ...(DEC.voz || {}), votos: [...votos().filter((v) => !mismo(v.quien, n)), voto] };
        return { files: [{ path: DEC_PATH, b64: b64e(await enc(te.encode(JSON.stringify(DEC)))) }], del: [] };
      });
      $("#who").value = n; localStorage.setItem("rvsj-nombre", n);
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
  // Un número por mes (datos/boletin.bin: la plantilla y los números). Lo que el equipo cambia, comenta y aprueba vive en
  // decisiones.bin (DEC.boletin[id]). Se aprueba con dos nombres distintos; un cambio guardado borra las aprobaciones.
  // La segunda aprobación escribe boletin/<id>/ (versión web, versión para el correo y numero.json, sin nombres).
  // El número de prueba nunca escribe nada público.
  const GRUPOS = [
    ["Bandeja de entrada", [["asunto", "Asunto (máx. 45 caracteres)", 1, 45], ["previa", "Línea de vista previa (máx. 90)", 1, 90], ["numero", "Número", 1], ["mes", "Mes", 1]]],
    ["Carta", [["carta_titulo", "Título", 1], ["carta", "Carta (unas 150 palabras)", 10], ["foto", "Foto (dirección https)", 1], ["foto_alt", "Descripción de la foto", 2], ["foto_credito", "Crédito de la foto (opcional)", 1]]],
    ["Lo que logramos juntos", [["c1_n", "Cifra 1", 1], ["c1_t", "Qué cuenta la cifra 1", 1], ["c2_n", "Cifra 2", 1], ["c2_t", "Qué cuenta la cifra 2", 1], ["c3_n", "Cifra 3", 1], ["c3_t", "Qué cuenta la cifra 3", 1], ["gracias", "Gracias", 3], ["del_grupo", "Lo que salió del grupo", 3]]],
    ["Pásala", [["wa_texto", "Mensaje de WhatsApp (el enlace se agrega solo)", 3]]],
    ["El agua en las noticias", [["local_titulo", "Noticia local: título", 1], ["local_texto", "Noticia local: texto", 6], ["local_que_hacer", "Qué puedes hacer", 3], ["local_url", "Fuente (dirección)", 1], ["local_fuente", "Fuente (nombre)", 1], ["esperanza_titulo", "Noticia de esperanza: título", 1], ["esperanza_texto", "Noticia de esperanza: texto", 5], ["esperanza_url", "Fuente (dirección)", 1], ["esperanza_fuente", "Fuente (nombre)", 1]]],
    ["Nos vemos en el río", [["jornada_fecha", "Fecha", 1], ["jornada_hora", "Hora", 1], ["jornada_lugar", "Lugar", 1], ["jornada_llevar", "Qué llevar", 2]]],
    ["Cierre", [["rio_dice", "El río dice…", 3], ["ingles", "In English (2 líneas)", 3]]]
  ];
  const CLAVES = GRUPOS.flatMap(([, fs]) => fs.map((f) => f[0]));
  const OBLIGA = ["asunto", "previa", "numero", "mes", "carta_titulo", "carta", "c1_n", "c1_t", "c2_n", "c2_t", "c3_n", "c3_t", "wa_texto", "jornada_fecha", "jornada_hora", "jornada_lugar"];
  const ENLACES = new Set(["foto", "web_url", "wa_url", "local_url", "esperanza_url", "baja_url"]);
  const NOMBRE_CAMPO = Object.fromEntries(GRUPOS.flatMap(([, fs]) => fs.map((f) => [f[0], f[1].replace(/ \(.*\)$/, "")])));
  let nid = null, compu = false, tPinta = 0;
  // Vista previa en un iframe sin scripts. Hereda la política de seguridad de esta página, que no permite estilos en línea:
  // por eso, al cargar, esta página aplica los estilos con CSSOM (permitido) y las fotos del sitio se piden a este mismo dominio.
  function mandaVista(html) {
    const f = $("#news-frame");
    f.onload = () => {
      const d = f.contentDocument; if (!d) return;
      d.querySelectorAll("[style]").forEach((e) => { e.style.cssText = e.getAttribute("style"); });
      const css = [...d.querySelectorAll("style")].map((x) => x.textContent).join("\n");
      try { const sh = new f.contentWindow.CSSStyleSheet(); sh.replaceSync(css); d.adoptedStyleSheets = [sh]; } catch { /* sin estilos responsivos */ }
    };
    f.srcdoc = html.replace(/(src|href)="https:\/\/riovivosanjuan\.org\/(img\/[^"]+)"/g, '$1="../$2"').replace(/<a href=/g, '<a target="_blank" rel="noopener" href=');
  }
  const decB = (id) => (DEC.boletin && DEC.boletin[id]) || {};
  const numeroDe = (id) => BOL.numeros.find((n) => n.id === id);
  const guardados = (n) => ({ ...n.campos, ...(decB(n.id).campos || {}) });
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const webUrl = (id) => `https://riovivosanjuan.org/boletin/${id}/`;
  // modo: "correo" (lo que se envía), "web" (boletin/<id>/) o "vista" (la vista previa de aquí)
  function pinta(c, id, modo) {
    const v = { ...c, web_url: webUrl(id), wa_url: "https://wa.me/?text=" + encodeURIComponent(`${(c.wa_texto || "").trim()} ${webUrl(id)}`), baja_url: modo === "correo" ? "[[BAJA_URL]]" : "#" };
    const si = (k) => k === "email" ? modo !== "web" : k === "web" ? modo === "web" : !!String(v[k] ?? "").trim();
    let h = BOL.plantilla.replace(/^<!DOCTYPE html>\s*<!--[\s\S]*?-->/, "<!DOCTYPE html>"), antes;
    do { antes = h; h = h.replace(/<!--si:(\w+)-->([\s\S]*?)<!--\/si:\1-->/g, (_, k, cuerpo) => si(k) ? cuerpo : ""); } while (h !== antes);
    h = h.replace(/\{\{(\w+)\}\}/g, (_, k) => ENLACES.has(k) ? esc(v[k]) : esc(v[k]).replace(/\r?\n/g, "<br>"));
    return h;
  }
  function leeCampos() {
    const out = {};
    CLAVES.forEach((k) => { out[k] = $("#nf-" + k).value; });
    return out;
  }
  function cambios(n, c) { // solo lo que difiere del borrador original
    const x = {};
    CLAVES.forEach((k) => { if ((c[k] ?? "") !== (n.campos[k] ?? "")) x[k] = c[k]; });
    return x;
  }
  const sucio = (n) => JSON.stringify(cambios(n, leeCampos())) !== JSON.stringify(decB(n.id).campos || {});
  function revisa(c, id) {
    const out = [];
    OBLIGA.filter((k) => !String(c[k] || "").trim()).forEach((k) => out.push(`Falta: ${NOMBRE_CAMPO[k]}.`));
    if ((c.asunto || "").length > 45) out.push(`El asunto tiene ${c.asunto.length} caracteres; el máximo es 45 para que se lea completo en el teléfono.`);
    if ((c.previa || "").length > 90) out.push("La línea de vista previa pasa de 90 caracteres.");
    const todo = CLAVES.map((k) => c[k] || "").join(" ");
    if (/_{3,}|\[X\]|\[ *\]|\{\{|por verificar/i.test(todo)) out.push("Todavía hay espacios por llenar (___, [X] o «por verificar»).");
    ["foto", "local_url", "esperanza_url"].forEach((k) => { if (c[k] && !/^https?:\/\/[^\s"'<>]+$/.test(c[k].trim())) out.push(`${NOMBRE_CAMPO[k]}: la dirección debe empezar con https://.`); });
    if (c.local_url && !c.local_fuente) out.push("Falta el nombre de la fuente de la noticia local.");
    if (c.esperanza_url && !c.esperanza_fuente) out.push("Falta el nombre de la fuente de la noticia de esperanza.");
    const kb = te.encode(pinta(c, id, "correo")).length / 1024;
    if (kb > 95) out.push(`El correo pesa ${kb.toFixed(0)} KB; Gmail lo corta arriba de 100 KB. Acorta el texto.`);
    return out;
  }
  function estadoNews(n) {
    const x = decB(n.id), a = (x.aprobaciones || []).length;
    if (a >= 2) return n.prueba ? ["Aprobado (prueba: no se envía)", "aprobado"] : x.envio === "enviado" ? ["Enviado", "publicado"] : ["Aprobado: listo para enviar", "aprobado"];
    return a === 1 ? ["Falta 1 aprobación", "en_espera"] : ["Por revisar", "pendiente"];
  }
  function nmsg(t, cls) { const m = $("#news-msg"); m.className = "msg " + (cls || ""); m.textContent = t; }
  function vistaPrevia() {
    const n = numeroDe(nid), c = leeCampos();
    mandaVista(pinta(c, nid, "vista"));
    $("#news-inbox").textContent = `Asunto: ${c.asunto || "(vacío)"} · ${c.previa || ""}`;
    const kb = te.encode(pinta(c, nid, "correo")).length / 1024;
    $("#news-size").textContent = `Peso del correo: ${kb.toFixed(0)} KB de 100. Vista previa con datos de ${n.prueba ? "prueba" : "este mes"}; el botón de darse de baja funciona solo en el correo real.`;
    GRUPOS.forEach(([, fs]) => fs.forEach(([k, , , max]) => {
      if (!max) return;
      const cnt = $("#nc-" + k), len = c[k].length;
      cnt.textContent = `${len} / ${max}`; cnt.className = "counter" + (len > max ? " over" : "");
    }));
  }
  function fillNews() {
    const n = numeroDe(nid), x = decB(nid), c = guardados(n);
    CLAVES.forEach((k) => { $("#nf-" + k).value = c[k] ?? ""; });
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
    const listo = (x.aprobaciones || []).length >= 2;
    $("#news-approve").disabled = !TOKEN || listo;
    $("#news-save").disabled = !TOKEN || x.envio === "enviado";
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
    document.querySelectorAll("#app, #detail, #voices, #learn, #stories").forEach((x) => { x.hidden = true; });
    $("#news").hidden = false; window.scrollTo(0, 0);
    const nums = BOL.numeros.slice().sort((a, b) => b.id.localeCompare(a.id));
    if (!nid || !numeroDe(nid)) nid = nums[0].id;
    const pick = $("#news-pick"); pick.textContent = "";
    nums.forEach((n) => { const o = el("option", null, `${n.campos.mes || n.id}${n.prueba ? " (prueba)" : ""}`); o.value = n.id; pick.append(o); });
    pick.value = nid; $("#news-pick-l").hidden = nums.length < 2;
    if (!$("#news-fields").childElementCount) armaCampos();
    $("#news-who").value = $("#who").value;
    nmsg(TOKEN ? "" : "Solo lectura: falta la llave de GitHub, así que no se pueden guardar cambios ni aprobar.");
    fillNews();
  }
  function marcaVista(c) { compu = c; $("#news-frame").classList.toggle("compu", c); $("#news-movil").setAttribute("aria-pressed", String(!c)); $("#news-compu").setAttribute("aria-pressed", String(c)); }
  async function actNews(kind) {
    const n = numeroDe(nid), c = leeCampos(), texto = $("#news-comment").value.trim();
    const who = $("#news-who").value.trim();
    if (!who) { nmsg("Escribe tu nombre: así sabemos quién aprobó o comentó.", "err"); $("#news-who").focus(); return; }
    if (kind === "guardar" && !sucio(n) && !texto) { nmsg("No hay cambios que guardar.", ""); return; }
    if (kind === "aprobar") {
      if (sucio(n)) { nmsg("Primero guarda tus cambios; luego apruebas.", "err"); return; }
      const probs = revisa(c, nid);
      if (probs.length) { nmsg(probs.join(" "), "err"); return; }
      if ((decB(nid).aprobaciones || []).some((a) => mismo(a.quien, who))) { nmsg("Ya aprobaste este número. Falta que lo apruebe otra persona.", "err"); return; }
      const segunda = (decB(nid).aprobaciones || []).length === 1;
      if (!confirm(n.prueba ? "Es el número de prueba: tu aprobación queda registrada, pero no se envía. ¿Aprobar?"
        : segunda ? "Eres la segunda aprobación: el boletín queda listo para enviarse el miércoles. ¿Aprobar?" : "¿Aprobar este boletín? Falta una segunda persona.")) return;
    }
    const now = new Date().toISOString();
    $("#who").value = who; localStorage.setItem("rvsj-nombre", who);
    nmsg("Guardando…");
    $("#news-approve").disabled = $("#news-save").disabled = true;
    try {
      let borradas = false;
      await commit(kind === "aprobar" ? `Equipo: Aprueba el boletín ${nid}` : `Equipo: Guarda cambios en el boletín ${nid}`, async () => {
        DEC.boletin = DEC.boletin || {};
        const x = DEC.boletin[nid] || (DEC.boletin[nid] = {});
        x.aprobaciones = x.aprobaciones || []; x.comentarios = x.comentarios || []; x.historial = x.historial || [];
        if (x.envio === "enviado") throw new Error("Este boletín ya se envió; no se puede cambiar.");
        const nuevos = cambios(n, c), files = [], del = [];
        borradas = false;
        if (JSON.stringify(nuevos) !== JSON.stringify(x.campos || {})) {
          x.campos = nuevos;
          if (x.aprobaciones.length) { x.aprobaciones = []; borradas = true; }
          x.historial.push({ accion: "guardó cambios" + (borradas ? " (se borraron las aprobaciones)" : ""), quien: who, fecha: now });
          if (!n.prueba && x.publicado) { del.push(...(await gh(`${R}/contents/boletin/${nid}?ref=${BRANCH}`) || []).filter((f) => f.type === "file").map((f) => f.path)); delete x.publicado; }
        }
        if (texto) x.comentarios.push({ quien: who, texto, fecha: now });
        if (kind === "aprobar") {
          if (x.aprobaciones.some((a) => mismo(a.quien, who))) throw new Error("Ya aprobaste este número.");
          x.aprobaciones.push({ quien: who, fecha: now });
          x.historial.push({ accion: "aprobó", quien: who, fecha: now });
          if (x.aprobaciones.length >= 2 && !n.prueba) {
            const fin = { ...n.campos, ...x.campos }, dir = `boletin/${nid}`;
            files.push({ path: `${dir}/index.html`, b64: b64e(te.encode(pinta(fin, nid, "web"))) });
            files.push({ path: `${dir}/correo.html`, b64: b64e(te.encode(pinta(fin, nid, "correo"))) });
            files.push({ path: `${dir}/numero.json`, b64: b64e(te.encode(JSON.stringify({ id: nid, asunto: fin.asunto, previa: fin.previa, aprobado_en: now, envio: "pendiente" }, null, 2) + "\n")) });
            x.publicado = now;
          }
        }
        x.actualizado = now;
        files.unshift({ path: DEC_PATH, b64: b64e(await enc(te.encode(JSON.stringify(DEC)))) });
        return { files, del };
      });
      $("#news-comment").value = "";
      fillNews();
      const a = (decB(nid).aprobaciones || []).length;
      nmsg(kind === "aprobar"
        ? (a >= 2 ? (n.prueba ? "¡Aprobado por dos personas! Es de prueba: no se envía." : "¡Aprobado por dos personas! Quedó listo para enviarse.") : "Aprobado. Falta una segunda persona.")
        : borradas ? "Cambios guardados. Como el texto cambió, las aprobaciones se borraron: hay que volver a aprobar." : "Guardado.", "ok");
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
  // Votación de la historia de la serie. Una historia por persona; los votos viven en decisiones.bin (DEC.serie.votos).
  const votosSerie = () => (DEC.serie && DEC.serie.votos) || [];
  const miVotoSerie = (n) => votosSerie().find((v) => mismo(v.quien, n));
  let elegida = "";
  const draftDe = (id) => INDEX.find((d) => d.id === id);
  function smsg(t, cls) { const m = $("#stories-msg"); m.className = "msg " + (cls || ""); m.textContent = t; }
  function pintaElegida() {
    const h = HIST.historias.find((x) => x.id === elegida);
    $("#stories-picked").textContent = h ? `Elegiste: ${h.n}. ${h.titulo}` : "Todavía no eliges una historia.";
    document.querySelectorAll("#stories-body input").forEach((i) => { i.checked = i.value === elegida; });
    $("#stories-save").disabled = !TOKEN || !elegida;
  }
  function resultadosSerie() {
    const s = $("#stories-results"), listo = !!miVotoSerie($("#stories-who").value);
    s.hidden = !listo; s.textContent = "";
    if (!listo) return;
    const vs = votosSerie();
    s.append(el("h2", null, "Cómo va la votación"), el("p", "fine", `${vs.length} ${vs.length === 1 ? "persona ha votado" : "personas han votado"}. Puedes cambiar tu voto: guárdalo otra vez con el mismo nombre.`));
    const ol = el("ol", "lposts");
    HIST.historias.map((h) => ({ h, q: vs.filter((v) => v.historia === h.id) })).sort((a, b) => b.q.length - a.q.length || a.h.n - b.h.n)
      .forEach(({ h, q }) => { const li = el("li"); li.append(el("b", null, `${h.n}. ${h.titulo}: ${q.length} `), el("span", "fine", q.map((x) => x.quien).join(", "))); ol.append(li); });
    s.append(ol);
    const notas = vs.filter((x) => x.comentario);
    if (notas.length) { const ul = el("ul", "lposts"); notas.forEach((x) => { const li = el("li"); li.append(el("b", null, x.quien + ": "), el("span", null, x.comentario)); ul.append(li); }); s.append(el("h3", null, "Comentarios"), ul); }
  }
  function openStories() {
    document.querySelectorAll("#app, #detail, #voices, #learn").forEach((x) => { x.hidden = true; });
    $("#stories").hidden = false; window.scrollTo(0, 0);
    $("#stories-until").textContent = HIST.hasta ? `Vota a más tardar el ${HIST.hasta}.` : "";
    const ul = $("#stories-body"); ul.textContent = "";
    HIST.historias.forEach((h) => {
      const d = draftDe(h.id), li = el("li"), lab = el("label", "vpick"), i = el("input");
      li.append(el("h3", null, `${h.n}. ${h.titulo}`), el("p", "fine", `Narra: ${h.voz} (voz de IA)`), el("p", null, h.idea));
      if (d) {
        const v = el("video"); v.controls = true; v.playsInline = true; v.preload = "none"; v.setAttribute("aria-label", `Tráiler de ${h.titulo}`);
        getBin(`${d.folder}/t.bin`).then((u) => { v.poster = URL.createObjectURL(new Blob([u], { type: "image/jpeg" })); }).catch(() => {});
        let cargado = false;
        v.addEventListener("play", async () => {
          document.querySelectorAll("#stories-body video").forEach((o) => { if (o !== v) o.pause(); });
          if (cargado) return;
          cargado = true; v.pause();
          try { v.src = (await video(d)).url; v.play().catch(() => {}); } catch (e) { cargado = false; li.append(el("p", "down", "No se pudo cargar el tráiler: " + e.message)); }
        });
        const b = el("button", "btn btn-ghost", "Leer el guion completo y las notas"); b.type = "button";
        b.addEventListener("click", () => { v.pause(); volverA = "#stories"; openDetail(d); });
        li.append(v, b);
      } else li.append(el("p", "down", "Falta el tráiler de esta historia."));
      i.type = "radio"; i.name = "historia"; i.value = h.id;
      i.addEventListener("change", () => { elegida = h.id; smsg(""); pintaElegida(); });
      lab.append(i, el("span", null, "Elijo esta historia"));
      li.append(lab); ul.append(li);
    });
    if (!$("#stories-who").value) $("#stories-who").value = $("#who").value;
    const mio = miVotoSerie($("#stories-who").value);
    elegida = mio ? mio.historia : "";
    $("#stories-note").value = mio ? mio.comentario || "" : "";
    smsg(TOKEN ? "" : "Solo lectura: falta la llave de GitHub, así que no se pueden guardar votos.");
    pintaElegida(); resultadosSerie();
  }
  async function votarSerie() {
    const n = $("#stories-who").value.trim();
    if (!n) { smsg("Escribe tu nombre para guardar tu voto.", "err"); $("#stories-who").focus(); return; }
    const voto = { quien: n, historia: elegida, comentario: $("#stories-note").value.trim(), fecha: new Date().toISOString() };
    $("#stories-save").disabled = true; smsg("Guardando…");
    try {
      await commit("Equipo: Vota por la historia de la serie", async () => {
        DEC.serie = { ...(DEC.serie || {}), votos: [...votosSerie().filter((v) => !mismo(v.quien, n)), voto] };
        return { files: [{ path: DEC_PATH, b64: b64e(await enc(te.encode(JSON.stringify(DEC)))) }], del: [] };
      });
      $("#who").value = n; localStorage.setItem("rvsj-nombre", n);
      smsg("¡Gracias! Tu voto quedó guardado.", "ok");
      resultadosSerie();
    } catch (e) { smsg("No se guardó: " + e.message, "err"); }
    pintaElegida();
  }
  $("#stories-btn").addEventListener("click", openStories);
  $("#stories-go").addEventListener("click", openStories);
  $("#stories-save").addEventListener("click", votarSerie);
  $("#stories-who").addEventListener("change", () => { const mio = miVotoSerie($("#stories-who").value); if (mio) { elegida = mio.historia; $("#stories-note").value = mio.comentario || ""; } pintaElegida(); resultadosSerie(); });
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
    for (const k of ["todos", "pendiente", "aprobado", "en_espera", "rechazado", "publicado", "error"]) {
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
        const img = el("img", "thumb"); img.alt = "";
        getBin(`${d.folder}/t.bin`).then((u) => { img.src = URL.createObjectURL(new Blob([u], { type: "image/jpeg" })); }).catch(() => {});
        const body = el("div", "body");
        const e = estado(d);
        const tags = el("div", "tags");
        tags.append(el("span", `badge b-${e}`, ESTADOS[e]));
        if (isReel(d)) tags.append(el("span", "badge b-reel", "Reel"));
        body.append(el("time", null, fmt(val(d, "publish_at"))), el("h3", null, titleOf(d)), tags);
        card.append(img, body);
        card.addEventListener("click", () => openDetail(d));
        g.append(card);
      });
  }

  /* ---------- detalle ---------- */
  async function openDetail(d) {
    cur = d;
    $("#app").hidden = true; $("#stories").hidden = true; $("#detail").hidden = false; scrollTo(0, 0);
    $("#d-msg").textContent = ""; $("#f-comment").value = "";
    fillDetail();
    const box = $("#slides"); box.textContent = "";
    const reel = isReel(d);
    $("#viewer-nav").hidden = reel;
    $("#viewer-hint").textContent = reel ? "Para cambiar la narración o una escena, déjalo en un comentario: se vuelve a generar el video." : "Para cambiar el texto de una lámina, déjalo en un comentario: se vuelve a generar la imagen.";
    const list = await images(d);
    if (cur !== d) return;
    if (reel) {
      const v = el("video"); v.controls = true; v.playsInline = true; v.preload = "metadata"; v.poster = list[0].url;
      v.setAttribute("aria-label", "Video del Reel");
      box.append(v);
      try { const vv = await video(d); if (cur === d) v.src = vv.url; } catch (e) { msg("No se pudo cargar el video: " + e.message, "err"); }
      return;
    }
    list.forEach((im, i) => { const img = el("img"); img.src = im.url; img.alt = (val(d, "alt") || [])[i] || `Lámina ${i + 1}`; box.append(img); });
    updatePos();
  }
  function fillDetail() {
    const d = cur, x = decOf(d), e = estado(d), p = POSTS[d.slug];
    $("#d-title").textContent = titleOf(d);
    const badge = $("#d-badge"); badge.className = `badge b-${e}`; badge.textContent = ESTADOS[e];
    $("#d-meta").textContent = [d.pillar, d.goal].filter(Boolean).join(" · ");
    if (p && p.permalink) {
      const a = el("a", null, " Ver en Instagram"); a.href = p.permalink; a.target = "_blank"; a.rel = "noopener";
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
    const locked = !TOKEN || e === "publicado";
    ["#a-approve", "#a-save", "#a-hold", "#a-reject"].forEach((q) => { $(q).disabled = locked; });
    ["#f-when", "#f-caption", "#f-collab"].forEach((q) => { $(q).disabled = e === "publicado"; });
    // una propuesta de serie no se aprueba ni se programa: solo se comenta
    ["#a-approve", "#a-hold", "#a-reject"].forEach((q) => { $(q).hidden = prop; });
    ["#d-badge", "#f-when", 'label[for="f-when"]'].forEach((q) => { $(q).hidden = prop; });
    ["#f-when", "#f-collab"].forEach((q) => { $(q).disabled = $(q).disabled || prop; });
    $("#a-approve").textContent = e === "aprobado" ? "Guardar y mantener aprobado" : "Aprobar y programar";
    if (e === "publicado") msg("Esta publicación ya salió en Instagram: ya no se puede cambiar desde aquí.", "");
    else if (!TOKEN) msg("Solo lectura: falta la llave de GitHub.", "");
    else if (e === "error") msg("No se pudo publicar. " + (POSTS[d.slug].error || "") + " Corrige y vuelve a aprobar.", "err");
    count();
  }
  const ACCION = { guardar: "Guardó cambios", aprobar: "Aprobó", espera: "Puso en espera", rechazar: "Rechazó", comentar: "Comentó" };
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

  async function act(kind) {
    const d = cur, f = readForm();
    if (d.propuesta && !["guardar", "comentar"].includes(kind)) return;
    if (kind === "comentar" && !f.comment) return;
    // guardar algo ya aprobado cambia lo que se va a publicar: se revisa igual que al aprobar
    const enCola = ["aprobado", "error"].includes(estado(d));
    const probs = problems(f, kind === "aprobar" || (kind === "guardar" && enCola));
    if (probs.length) return msg(probs.join(" "), "err");
    if (kind === "aprobar") {
      const late = f.publish_at <= nowQro();
      if (!confirm(late ? "La hora ya pasó: se publicará en Instagram en unos minutos. ¿Aprobar?" : `Se publicará en Instagram el ${fmt(f.publish_at)} (hora de Querétaro). ¿Aprobar?`)) return;
    }
    if (kind === "rechazar" && !confirm("¿Rechazar esta publicación? No se publicará.")) return;
    const who = quien(), now = new Date().toISOString();
    msg("Guardando…", "");
    ["#a-approve", "#a-save", "#a-hold", "#a-reject"].forEach((q) => { $(q).disabled = true; });
    try {
      const needMedia = kind === "aprobar" || (kind === "guardar" && enCola);
      const imgs = needMedia ? await images(d) : null;
      const vid = needMedia && isReel(d) ? await video(d) : null;
      const verbo = { guardar: "Guarda cambios en", aprobar: "Aprueba", espera: "Pone en espera", rechazar: "Rechaza", comentar: "Comenta" }[kind];
      await commit(`Equipo: ${verbo} ${d.id}`, async () => {
        const x = DEC.drafts[d.id] || (DEC.drafts[d.id] = {});
        x.comentarios = x.comentarios || []; x.historial = x.historial || [];
        if (kind !== "comentar") {
          for (const k of ["caption", "publish_at", "collaborators", "alt"]) {
            const same = JSON.stringify(f[k]) === JSON.stringify(d[k] ?? (k === "collaborators" || k === "alt" ? [] : ""));
            if (same) delete x[k]; else x[k] = f[k];
          }
        }
        if (kind === "aprobar") x.estado = "aprobado";
        if (kind === "espera") x.estado = "en_espera";
        if (kind === "rechazar") x.estado = "rechazado";
        if (f.comment) x.comentarios.push({ quien: who, texto: f.comment, fecha: now });
        x.historial.push({ accion: kind, quien: who, fecha: now });
        x.actualizado = now;

        const files = [{ path: DEC_PATH, b64: b64e(await enc(te.encode(JSON.stringify(DEC)))) }];
        const del = [];
        const p = POSTS[d.slug];
        if (p && p.status === "published" && kind !== "comentar") throw new Error("Ya se publicó en Instagram; no se puede cambiar.");
        const queued = p && p.status !== "published";
        const writePost = kind === "aprobar" || (kind === "guardar" && queued);
        if ((writePost || kind === "espera" || kind === "rechazar") && queued) del.push(...await folderFiles(p.folder));
        if (writePost) {
          const folder = `${f.publish_at.slice(0, 10)}-${d.slug}`;
          let post;
          if (vid) {
            files.push({ path: `posts/${folder}/video.mp4`, b64: b64e(vid.bytes) });
            files.push({ path: `posts/${folder}/portada.jpg`, b64: b64e(imgs[0].bytes) });
            post = {
              publish_at: f.publish_at, type: "reel", caption: f.caption, video: "video.mp4", cover: "portada.jpg",
              images: [], alt: [], collaborators: f.collaborators, share_to_feed: true,
              status: "scheduled", aprobado_en: now, borrador: d.id
            };
          } else {
            const names = imgs.map((_, i) => `slide-${pad(i + 1)}.jpg`);
            imgs.forEach((im, i) => files.push({ path: `posts/${folder}/${names[i]}`, b64: b64e(im.bytes) }));
            post = {
              publish_at: f.publish_at, type: names.length === 1 ? "image" : "carousel", caption: f.caption,
              alt: f.alt.slice(0, names.length), images: names, collaborators: f.collaborators,
              status: "scheduled", aprobado_en: now, borrador: d.id
            };
          }
          files.push({ path: `posts/${folder}/post.json`, b64: b64e(te.encode(JSON.stringify(post, null, 2) + "\n")) });
        }
        return { files, del };
      });
      $("#f-comment").value = "";
      await loadPosts().catch(() => {});
      fillDetail();
      msg({ guardar: "Cambios guardados.", aprobar: `Aprobado: se publicará el ${fmt(f.publish_at)}.`, espera: "Puesto en espera: no se publicará hasta que alguien lo apruebe.", rechazar: "Rechazado: no se publicará.", comentar: "Comentario guardado." }[kind], "ok");
    } catch (e) {
      msg("No se guardó: " + e.message, "err");
      fillDetail();
    }
  }
  $("#a-approve").addEventListener("click", () => act("aprobar"));
  $("#a-save").addEventListener("click", () => act(readForm().comment && !dirty() ? "comentar" : "guardar"));
  $("#a-hold").addEventListener("click", () => act("espera"));
  $("#a-reject").addEventListener("click", () => act("rechazar"));
  function dirty() {
    const f = readForm(), d = cur;
    return ["caption", "publish_at", "collaborators", "alt"].some((k) => JSON.stringify(f[k]) !== JSON.stringify(val(d, k) ?? (k === "collaborators" || k === "alt" ? [] : "")));
  }

  start().catch((e) => { $("#login").hidden = false; $("#login-msg").textContent = "No se pudo cargar: " + e.message; });
})();
