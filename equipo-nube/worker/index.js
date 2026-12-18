// API del equipo. Toda petición a /api/* pasa por persona(): JWT de Access validado + persona activa en D1.
import { persona, exige, Rechazo } from "./auth.js";
import { permisosDe, rolesValidos } from "./roles.js";
import { json, ahora, parse, problemas } from "./util.js";
import { estadoPosts, despachar, carpetasBoletin, numeroEnRepo } from "./github.js";
import { cambios, mismosCambios, revisa, limpiaCampos } from "../web/boletin.js";
import { agregarCorreo, quitarCorreo, cerrarSesiones } from "./acceso.js";
import { reporte } from "./aprendizaje.js";
import { revisar } from "./revisar.js";

const MIME = { jpg: "image/jpeg", mp4: "video/mp4" };

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
    try {
      if (!["GET", "HEAD"].includes(request.method)) {
        // Defensa contra peticiones hechas desde otras páginas con la sesión de la persona.
        const o = request.headers.get("Origin");
        if (request.headers.get("X-RVSJ") !== "1" || (o && o !== url.origin)) throw new Rechazo(403, "Petición no permitida.");
      }
      return await api(request, env, url);
    } catch (e) {
      if (e instanceof Rechazo) return json({ error: e.message }, e.status);
      console.error("error", e && e.stack || e);
      const propio = e && typeof e.status === "number" && e.message; // errores con mensaje pensado para el equipo (GitHub, repositorio)
      return json({ error: propio ? e.message : "No se pudo completar. Intenta otra vez en un momento." }, propio ? (e.status >= 500 || e.status === 401 || e.status === 403 ? 502 : e.status) : 500);
    }
  },
};

async function api(request, env, url) {
  const p = await persona(request, env);
  const ruta = url.pathname.slice(5).split("/").map(decodeURIComponent);
  const m = request.method;
  const [a, b, c] = ruta;

  if (a === "yo" && m === "GET") return json({ email: p.email, nombre: p.nombre, roles: p.roles, permisos: p.permisos });
  exige(p, "ver");
  if (a === "todo" && m === "GET") return json(await todo(env, p));
  if (a === "media" && m === "GET" && b && c) return media(request, env, b, c);
  if (a === "config" && m === "GET" && b) return config(env, b);
  if (a === "boletin" && b && c === "accion" && m === "POST") return accionBoletin(request, env, p, b);
  if (a === "aprendizaje" && m === "GET") return json(await reporte(env));
  if (a === "borradores" && b && c === "accion" && m === "POST") return accion(request, env, p, b);
  if (a === "borradores" && b && c === "revisar" && m === "POST") return revisar(env, p, b);
  if (a === "votos" && b && m === "PUT") return votar(request, env, p, b);
  if (a === "actividad" && m === "GET") { exige(p, "personas"); return actividad(env); }
  if (a === "personas") { exige(p, "personas"); return personas(request, env, p, m, b); }
  throw new Rechazo(404, "No existe.");
}

/* ---------- lectura ---------- */
function borrador(r) {
  const o = { id: r.id, slug: r.slug, folder: r.id, n: r.n, publish_at: r.publish_at || "", pillar: r.pillar || "", goal: r.goal || "", caption: r.caption || "",
    alt: parse(r.alt, []), notes: r.notes || "", collaborators: parse(r.collaborators, []), kind: r.kind, guion: parse(r.guion, []) };
  if (r.propuesta) Object.assign(o, { propuesta: true, titulo: r.titulo, voz: r.voz, episodio: parse(r.episodio, null) });
  return o;
}

async function decisiones(env) {
  const [dec, com, his] = await Promise.all([
    env.DB.prepare("SELECT * FROM decisiones").all(),
    env.DB.prepare("SELECT draft_id, nombre, texto, fecha FROM comentarios WHERE draft_id NOT LIKE 'boletin:%' ORDER BY id").all(),
    env.DB.prepare("SELECT draft_id, accion, nombre, fecha FROM historial WHERE draft_id IS NOT NULL AND draft_id NOT LIKE 'boletin:%' ORDER BY id").all(),
  ]);
  const out = {};
  const x = (id) => (out[id] ||= { comentarios: [], historial: [] });
  for (const r of dec.results) {
    const d = x(r.draft_id);
    if (r.estado) d.estado = r.estado;
    for (const k of ["caption", "publish_at"]) if (r[k] != null) d[k] = r[k];
    for (const k of ["collaborators", "alt"]) if (r[k] != null) d[k] = parse(r[k], []);
    if (r.verificado_por) d.datos_verificados = { quien: r.verificado_por, fecha: r.verificado_en };
    d.actualizado = r.actualizado_en;
  }
  for (const r of com.results) x(r.draft_id).comentarios.push({ quien: r.nombre, texto: r.texto, fecha: r.fecha });
  for (const r of his.results) x(r.draft_id).historial.push({ accion: r.accion, quien: r.nombre, fecha: r.fecha });
  return out;
}

/** Boletín: un registro por número (lo que el equipo cambió, quién aprobó, comentarios e historial). Vive aparte de los borradores. */
async function boletines(env) {
  const [bol, apr, com, his] = await Promise.all([
    env.DB.prepare("SELECT * FROM boletin").all(),
    env.DB.prepare("SELECT id, nombre, fecha FROM boletin_aprobaciones ORDER BY fecha").all(),
    env.DB.prepare("SELECT draft_id, nombre, texto, fecha FROM comentarios WHERE draft_id LIKE 'boletin:%' ORDER BY id").all(),
    env.DB.prepare("SELECT draft_id, accion, nombre, fecha FROM historial WHERE draft_id LIKE 'boletin:%' ORDER BY id").all(),
  ]);
  const out = {};
  const x = (id) => (out[id] ||= { aprobaciones: [], comentarios: [], historial: [] });
  for (const r of bol.results) {
    const d = x(r.id);
    if (r.campos) d.campos = parse(r.campos, {});
    if (r.envio) d.envio = r.envio;
    if (r.publicado) d.publicado = r.publicado;
    d.actualizado = r.actualizado_en;
  }
  for (const r of apr.results) x(r.id).aprobaciones.push({ quien: r.nombre, fecha: r.fecha });
  for (const r of com.results) x(r.draft_id.slice(8)).comentarios.push({ quien: r.nombre, texto: r.texto, fecha: r.fecha });
  for (const r of his.results) x(r.draft_id.slice(8)).historial.push({ accion: r.accion, quien: r.nombre, fecha: r.fecha });
  return out;
}

// Aprobar y quitar de la cola lo hace un flujo de GitHub que tarda ~1 minuto. Mientras la decisión ya está en D1 pero el
// repositorio no la refleja, el estado es "pendiente"; si pasan 10 minutos, "falla" (y la página lo dice, para que nadie crea
// que algo está en espera cuando en realidad se va a publicar, o al revés).
const VENTANA = 10 * 60e3;
// Estados que NO deben estar en la cola automática. "a_mano": aprobado, pero alguien lo publica desde la app de Instagram
// (para ponerle audio de moda, ubicación, etc.); "publicado_mano": ya se publicó así.
const FUERA_DE_COLA = ["en_espera", "rechazado", "a_mano", "publicado_mano"];
const SOLO_A_MANO = /^[^-]+-ugc-/;
const DECIDE = ["aprobar", "a_mano", "ya_publicado", "espera", "rechazar"];
const ESTADO_DE = { aprobar: "aprobado", a_mano: "a_mano", ya_publicado: "publicado_mano", espera: "en_espera", rechazar: "rechazado" };
export function sincronia(slug, x, posts) {
  if (!x || !x.estado) return undefined;
  const post = posts[slug], enCola = !!post && post.status !== "published", edad = Date.now() - Date.parse(x.actualizado || 0);
  const desfase = (x.estado === "aprobado" && !post) || (FUERA_DE_COLA.includes(x.estado) && enCola);
  return desfase ? (edad < VENTANA ? "pendiente" : "falla") : undefined;
}

async function votosDe(env, p, encuesta) {
  const { results } = await env.DB.prepare("SELECT email, nombre, eleccion, comentario, fecha FROM votos WHERE encuesta = ? ORDER BY fecha").bind(encuesta).all();
  return results.map((r) => {
    const e = parse(r.eleccion, {});
    return { quien: r.nombre, ...(encuesta === "voz" ? { voces: e.voces || [] } : { historia: e.historia || "" }), comentario: r.comentario || "", fecha: r.fecha, mio: r.email === p.email };
  });
}

async function todo(env, p) {
  const [bs, dec, posts, voz, serie, voces, historias, boletin, bol] = await Promise.all([
    env.DB.prepare("SELECT * FROM borradores ORDER BY id").all(), decisiones(env), estadoPosts(env).catch((e) => ({ _error: e.message })),
    votosDe(env, p, "voz"), votosDe(env, p, "serie"), env.MEDIA.head("config/voces.json"), env.MEDIA.head("config/historias.json"),
    env.MEDIA.head("config/boletin.json"), boletines(env),
  ]);
  const cfgBoletin = boletin ? parse(await (await env.MEDIA.get("config/boletin.json")).text(), null) : null;
  const aviso = posts._error; delete posts._error;
  if (boletin && cfgBoletin) await Promise.all(cfgBoletin.numeros.map((n) => conSync(env, n.id, n, bol[n.id])));
  if (!aviso) for (const r of bs.results) { const s = sincronia(r.slug, dec[r.id], posts); if (s) dec[r.id].sync = s; }
  return { borradores: bs.results.map(borrador), dec: { drafts: dec, voz: { votos: voz }, serie: { votos: serie }, boletin: bol }, posts, aviso,
    config: { voces: !!voces, historias: !!historias, boletin: !!boletin, revisarIA: !!env.OPENROUTER_API_KEY } };
}

async function config(env, nombre) {
  if (!["voces", "historias", "boletin"].includes(nombre)) throw new Rechazo(404, "No existe.");
  const o = await env.MEDIA.get(`config/${nombre}.json`);
  if (!o) throw new Rechazo(404, "No existe.");
  return new Response(o.body, { headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "private, max-age=300" } });
}

async function media(request, env, id, file) {
  if (!/^[A-Za-z0-9._-]{1,80}$/.test(id) || !/^(\d\d\.jpg|t\.jpg|v\.mp4)$/.test(file)) throw new Rechazo(404, "No existe.");
  const o = await env.MEDIA.get(`media/${id}/${file}`, request.headers.get("Range") ? { range: request.headers } : undefined);
  if (!o) throw new Rechazo(404, "No existe.");
  const h = new Headers({ "Content-Type": MIME[file.split(".").pop()], "Accept-Ranges": "bytes", "Cache-Control": "private, max-age=3600", ETag: o.httpEtag });
  let status = 200;
  if (o.range && request.headers.get("Range")) {
    const off = o.range.offset ?? 0, len = o.range.length ?? o.size - off;
    status = 206; h.set("Content-Range", `bytes ${off}-${off + len - 1}/${o.size}`); h.set("Content-Length", String(len));
  } else h.set("Content-Length", String(o.size));
  return new Response(o.body, { status, headers: h });
}

/* ---------- acciones sobre un borrador ---------- */
const VERBO = { guardar: "Guarda cambios en", aprobar: "Aprueba", espera: "Pone en espera", rechazar: "Rechaza", a_mano: "Aprueba para publicar a mano", ya_publicado: "Marca como publicada a mano", comentar: "Comenta", verificar: "Verifica los datos de", quitar_verificacion: "Quita la verificación de datos de" };
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);

async function accion(request, env, p, id) {
  const b = await request.json().catch(() => null);
  if (!b || !VERBO[b.accion]) throw new Rechazo(400, "Petición no válida.");
  const kind = b.accion;
  const d = await env.DB.prepare("SELECT * FROM borradores WHERE id = ?").bind(id).first();
  if (!d) throw new Rechazo(404, "No existe ese borrador.");
  const orig = borrador(d);
  const x = (await env.DB.prepare("SELECT * FROM decisiones WHERE draft_id = ?").bind(id).first()) || { draft_id: id };
  // Se compara todo "limpio" (sin espacios de más, alt completo): así una persona que solo comenta
  // no cambia nada por accidente solo porque el formulario normaliza el texto.
  const limpio = (v) => ({
    publish_at: v.publish_at || "", caption: String(v.caption || "").replace(/\r\n/g, "\n").trim(),
    collaborators: (v.collaborators || []).map((s) => String(s).replace(/^@/, "").trim()).filter(Boolean),
    alt: Array.from({ length: d.n }, (_, i) => String((v.alt || [])[i] ?? "").trim()),
  });
  const efectivo = limpio({
    publish_at: x.publish_at ?? orig.publish_at, caption: x.caption ?? orig.caption,
    collaborators: x.collaborators != null ? parse(x.collaborators, []) : orig.collaborators, alt: x.alt != null ? parse(x.alt, []) : orig.alt,
  });
  const tiene = (k) => b[k] !== undefined && b[k] !== null;
  const f = limpio({
    publish_at: tiene("publish_at") ? String(b.publish_at) : efectivo.publish_at, caption: tiene("caption") ? b.caption : efectivo.caption,
    collaborators: tiene("collaborators") ? [].concat(b.collaborators) : efectivo.collaborators, alt: tiene("alt") ? [].concat(b.alt) : efectivo.alt,
  });
  const base = limpio(orig);
  const comentario = typeof b.comentario === "string" ? b.comentario.trim().slice(0, 2000) : "";

  // permisos: cada cosa que se cambia pide el suyo
  if (comentario) exige(p, "comentar");
  if (kind === "comentar") { exige(p, "comentar"); if (!comentario) throw new Rechazo(400, "El comentario está vacío."); }
  if (kind === "verificar" || kind === "quitar_verificacion") exige(p, "verificar_datos");
  if (DECIDE.includes(kind)) exige(p, "programar");
  if (kind === "guardar" && !p.permisos.includes("editar_texto") && !p.permisos.includes("programar")) throw new Rechazo(403, "Tu rol no permite hacer esto.");
  const textoCambia = !igual(f.caption, efectivo.caption) || !igual(f.alt, efectivo.alt);
  const planCambia = !igual(f.publish_at, efectivo.publish_at) || !igual(f.collaborators, efectivo.collaborators);
  if (["guardar", ...DECIDE].includes(kind)) {
    if (textoCambia) exige(p, "editar_texto");
    if (planCambia) exige(p, "programar");
  } else if (textoCambia || planCambia) {
    // comentar / verificar no cambian el texto ni el plan: se ignora lo que venga en el formulario
    Object.assign(f, efectivo);
  }
  // Los Reels "hechos con el celular" (NN-ugc-…) llevan audio de moda, que solo se pone desde la app: nunca van a la cola automática.
  if (SOLO_A_MANO.test(id) && kind === "aprobar") throw new Rechazo(400, "Este Reel se publica solo a mano desde la app de Instagram: usa «Aprobar para publicar a mano».");
  if (d.propuesta && !["guardar", "comentar", "verificar", "quitar_verificacion"].includes(kind)) throw new Rechazo(400, "Una propuesta de serie no se aprueba ni se programa.");

  // Comentar o revisar datos no toca la cola: funciona aunque GitHub no conteste. Lo demás necesita el estado al momento.
  const afectaCola = ["guardar", ...DECIDE].includes(kind);
  const posts = afectaCola ? await estadoPosts(env, { fresco: true }) : await estadoPosts(env).catch(() => ({}));
  const post = posts[d.slug];
  if (post && post.status === "published" && !["comentar"].includes(kind)) throw new Rechazo(409, "Ya se publicó en Instagram; no se puede cambiar.");
  const enCola = !!post && post.status !== "published";
  const editando = ["guardar", ...DECIDE].includes(kind);
  if (editando && !d.propuesta) {
    const probs = problemas(f, ["aprobar", "a_mano"].includes(kind) || (kind === "guardar" && enCola));
    if (probs.length) throw new Rechazo(400, probs.join(" "));
  }

  // 1) Pedirle a GitHub que escriba o quite la carpeta en posts/ (si falla, no se guarda ninguna decisión a medias).
  //    El flujo tarda ~1 minuto; mientras tanto la página muestra "Programando…" (ver estadoSync).
  const escribe = !d.propuesta && (kind === "aprobar" || (kind === "guardar" && enCola));
  if (escribe || (enCola && DECIDE.includes(kind) && kind !== "aprobar")) {
    await despachar(env, { op: escribe ? "aprobar" : "quitar", id, slug: d.slug, kind: d.kind, n: d.n, publish_at: f.publish_at, caption: f.caption, alt: f.alt, collaborators: f.collaborators });
  }

  // 2) Decisión, comentario e historial en D1
  const t = ahora();
  const nuevo = {
    estado: ESTADO_DE[kind] ?? x.estado ?? null,
    caption: igual(f.caption, base.caption) ? null : f.caption, publish_at: igual(f.publish_at, base.publish_at) ? null : f.publish_at,
    collaborators: igual(f.collaborators, base.collaborators) ? null : JSON.stringify(f.collaborators), alt: igual(f.alt, base.alt) ? null : JSON.stringify(f.alt),
    verificado_por: x.verificado_por ?? null, verificado_en: x.verificado_en ?? null,
  };
  let nota = "";
  if (kind === "verificar") { nuevo.verificado_por = p.nombre; nuevo.verificado_en = t; }
  if (kind === "quitar_verificacion") { nuevo.verificado_por = null; nuevo.verificado_en = null; }
  if (textoCambia && nuevo.verificado_por) { nuevo.verificado_por = null; nuevo.verificado_en = null; nota = "texto cambiado: hay que volver a revisar los datos"; }
  const sql = [
    env.DB.prepare(`INSERT INTO decisiones (draft_id, estado, caption, publish_at, collaborators, alt, verificado_por, verificado_en, actualizado_en) VALUES (?,?,?,?,?,?,?,?,?)
      ON CONFLICT(draft_id) DO UPDATE SET estado=excluded.estado, caption=excluded.caption, publish_at=excluded.publish_at, collaborators=excluded.collaborators, alt=excluded.alt,
      verificado_por=excluded.verificado_por, verificado_en=excluded.verificado_en, actualizado_en=excluded.actualizado_en`)
      .bind(id, nuevo.estado, nuevo.caption, nuevo.publish_at, nuevo.collaborators, nuevo.alt, nuevo.verificado_por, nuevo.verificado_en, t),
    env.DB.prepare("INSERT INTO historial (draft_id, accion, email, nombre, fecha, detalle) VALUES (?,?,?,?,?,?)").bind(id, kind === "quitar_verificacion" ? "desverificar" : kind, p.email, p.nombre, t, nota || null),
  ];
  if (comentario) sql.push(env.DB.prepare("INSERT INTO comentarios (draft_id, email, nombre, texto, fecha) VALUES (?,?,?,?,?)").bind(id, p.email, p.nombre, comentario, t));
  if (nota) sql.push(env.DB.prepare("INSERT INTO historial (draft_id, accion, email, nombre, fecha, detalle) VALUES (?,?,?,?,?,?)").bind(id, "desverificar", p.email, p.nombre, t, nota));
  await env.DB.batch(sql);
  const dec = await decisiones(env), nuevosPosts = await estadoPosts(env, { fresco: afectaCola }).catch(() => posts);
  const mio = dec[id] || { comentarios: [], historial: [] }, sync = sincronia(d.slug, mio, nuevosPosts);
  if (sync) mio.sync = sync;
  return json({ ok: true, dec: mio, posts: nuevosPosts, nota });
}

/* ---------- boletín ---------- */
// Un número por mes. Se guarda con "editar_texto" y se aprueba con "programar", con DOS personas distintas; un cambio guardado
// borra las aprobaciones. La segunda aprobación pide al flujo de GitHub que escriba boletin/<mes>/ (no con nombres: solo el contenido).
// El número de prueba (prueba: true) registra aprobaciones pero nunca escribe nada. Lo ya enviado no se toca.
const SIN_ESCRIBIR = new Set(["comentar"]);
async function accionBoletin(request, env, p, id) {
  const b = await request.json().catch(() => null);
  if (!b || !["guardar", "comentar", "aprobar"].includes(b.accion) || !/^\d{4}-\d{2}$/.test(id)) throw new Rechazo(400, "Petición no válida.");
  const kind = b.accion;
  const o = await env.MEDIA.get("config/boletin.json");
  const cfg = o && parse(await o.text(), null);
  const n = cfg && (cfg.numeros || []).find((x) => x.id === id);
  if (!n) throw new Rechazo(404, "No existe ese número del boletín.");
  const comentario = typeof b.comentario === "string" ? b.comentario.trim().slice(0, 2000) : "";
  if (comentario || kind === "comentar") exige(p, "comentar");
  if (kind === "comentar" && !comentario) throw new Rechazo(400, "El comentario está vacío.");
  if (kind === "guardar") exige(p, "editar_texto");
  if (kind === "aprobar") exige(p, "programar");

  const actual = (await boletines(env))[id] || { aprobaciones: [], comentarios: [], historial: [] };
  const guardados = { ...n.campos, ...(actual.campos || {}) };
  let final = guardados, nuevos = actual.campos || {};
  if (kind === "guardar") {
    const c = limpiaCampos({ ...guardados, ...(b.campos && typeof b.campos === "object" ? b.campos : {}) });
    if (!c) throw new Rechazo(400, "Algún campo no es válido o es demasiado largo.");
    final = c; nuevos = cambios(n, c);
  }
  if (!SIN_ESCRIBIR.has(kind) && actual.envio === "enviado") throw new Rechazo(409, "Este boletín ya se envió; no se puede cambiar.");
  const t = ahora(), cambio = kind === "guardar" && !mismosCambios(nuevos, actual.campos || {});
  if (kind === "guardar" && !cambio && !comentario) throw new Rechazo(400, "No hay cambios que guardar.");

  const sql = [], hist = (accion) => env.DB.prepare("INSERT INTO historial (draft_id, accion, email, nombre, fecha, detalle) VALUES (?,?,?,?,?,NULL)").bind("boletin:" + id, accion, p.email, p.nombre, t);
  let borradas = false, escribir = null, quitar = false, publicado = actual.publicado || null;
  const nuevaAprob = actual.aprobaciones.slice();

  if (cambio) {
    borradas = actual.aprobaciones.length > 0;
    if (borradas) { sql.push(env.DB.prepare("DELETE FROM boletin_aprobaciones WHERE id = ?").bind(id)); nuevaAprob.length = 0; }
    sql.push(hist("guardó cambios" + (borradas ? " (se borraron las aprobaciones)" : "")));
    if (!n.prueba && (actual.publicado)) { quitar = true; publicado = null; }
  }
  if (kind === "aprobar") {
    const probs = revisa(cfg.plantilla, final, id);
    if (probs.length) throw new Rechazo(400, probs.join(" "));
    const yo = p.nombre.trim().toLowerCase();
    if (actual.aprobaciones.some((a) => String(a.quien).trim().toLowerCase() === yo) || await env.DB.prepare("SELECT 1 FROM boletin_aprobaciones WHERE id = ? AND email = ?").bind(id, p.email).first()) throw new Rechazo(409, "Ya aprobaste este número. Falta que lo apruebe otra persona.");
    if (actual.aprobaciones.length >= 2) throw new Rechazo(409, "Este número ya tiene sus dos aprobaciones.");
    sql.push(env.DB.prepare("INSERT INTO boletin_aprobaciones (id, email, nombre, fecha) VALUES (?,?,?,?)").bind(id, p.email, p.nombre, t), hist("aprobó"));
    nuevaAprob.push({ quien: p.nombre, fecha: t });
    if (nuevaAprob.length >= 2 && !n.prueba) { escribir = true; publicado = t; }
  }

  // GitHub: primero se pide el cambio al repositorio; si falla, no queda ninguna decisión a medias.
  if (!n.prueba && (escribir || quitar)) {
    const enRepo = await numeroEnRepo(env, id);
    if (enRepo && enRepo.envio && enRepo.envio !== "pendiente") throw new Rechazo(409, "Este boletín ya se envió; no se puede cambiar.");
    const carga = escribir ? { op: "boletin_publicar", id, campos: final, aprobado_en: t } : { op: "boletin_quitar", id };
    if (JSON.stringify(carga).length > 60000) throw new Rechazo(400, "El texto es demasiado largo para aprobarse. Acórtalo un poco.");
    await despachar(env, carga);
  }
  sql.push(env.DB.prepare(`INSERT INTO boletin (id, campos, envio, publicado, actualizado_en) VALUES (?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET campos=excluded.campos, publicado=excluded.publicado, actualizado_en=excluded.actualizado_en`)
    .bind(id, Object.keys(nuevos).length ? JSON.stringify(nuevos) : null, actual.envio || null, publicado, t));
  if (comentario) sql.push(env.DB.prepare("INSERT INTO comentarios (draft_id, email, nombre, texto, fecha) VALUES (?,?,?,?,?)").bind("boletin:" + id, p.email, p.nombre, comentario, t));
  await env.DB.batch(sql);
  const dec = (await boletines(env))[id];
  return json({ ok: true, dec: await conSync(env, id, n, dec), borradas });
}

/** ¿El repositorio ya refleja lo aprobado? Igual que sincronia() de los borradores. */
async function conSync(env, id, n, x) {
  if (!x || n.prueba) return x;
  const carpetas = await carpetasBoletin(env).catch(() => null);
  if (!carpetas) return x;
  const hay = carpetas.includes(id), edad = Date.now() - Date.parse(x.actualizado || 0);
  const desfase = (x.publicado && !hay) || (!x.publicado && hay && x.aprobaciones.length < 2 && x.historial.length && edad < VENTANA);
  if (desfase) x.sync = edad < VENTANA ? "pendiente" : "falla";
  return x;
}

/* ---------- votos ---------- */
async function votar(request, env, p, encuesta) {
  exige(p, "votar");
  if (!["voz", "serie"].includes(encuesta)) throw new Rechazo(404, "No existe.");
  const b = await request.json().catch(() => null);
  if (!b) throw new Rechazo(400, "Petición no válida.");
  const cfg = await env.MEDIA.get(`config/${encuesta === "voz" ? "voces" : "historias"}.json`);
  if (!cfg) throw new Rechazo(409, "Esta votación no está abierta.");
  const lista = parse(await cfg.text(), {});
  let eleccion;
  if (encuesta === "voz") {
    const ids = new Set((lista.voces || []).map((v) => v.id)), elegidas = [...new Set([].concat(b.voces || []))];
    if (!elegidas.length || elegidas.length > 3 || !elegidas.every((v) => ids.has(v))) throw new Rechazo(400, "Elige de 1 a 3 voces.");
    eleccion = { voces: elegidas };
  } else {
    if (!(lista.historias || []).some((h) => h.id === b.historia)) throw new Rechazo(400, "Elige una historia.");
    eleccion = { historia: b.historia };
  }
  const t = ahora(), nota = typeof b.comentario === "string" ? b.comentario.trim().slice(0, 500) : "";
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO votos (encuesta, email, nombre, eleccion, comentario, fecha) VALUES (?,?,?,?,?,?)
      ON CONFLICT(encuesta, email) DO UPDATE SET nombre=excluded.nombre, eleccion=excluded.eleccion, comentario=excluded.comentario, fecha=excluded.fecha`)
      .bind(encuesta, p.email, p.nombre, JSON.stringify(eleccion), nota, t),
    env.DB.prepare("INSERT INTO historial (draft_id, accion, email, nombre, fecha, detalle) VALUES (NULL,?,?,?,?,?)").bind("votar", p.email, p.nombre, t, encuesta),
  ]);
  return json({ ok: true, votos: await votosDe(env, p, encuesta) });
}

/* ---------- personas ---------- */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
async function coordinaciones(env) {
  const { results } = await env.DB.prepare("SELECT email, roles FROM personas WHERE activo = 1").all();
  return results.filter((r) => parse(r.roles, []).includes("coordinacion")).map((r) => r.email);
}
const lista = async (env) => (await env.DB.prepare("SELECT email, nombre, roles, activo, creado_en, quitado_en FROM personas ORDER BY activo DESC, nombre").all()).results
  .map((r) => ({ ...r, roles: parse(r.roles, []), activo: !!r.activo }));

async function personas(request, env, p, m, emailRuta) {
  const t = ahora();
  const reg = (accion, detalle) => env.DB.prepare("INSERT INTO historial (draft_id, accion, email, nombre, fecha, detalle) VALUES (NULL,?,?,?,?,?)").bind(accion, p.email, p.nombre, t, JSON.stringify(detalle));
  if (m === "GET" && !emailRuta) return json({ personas: await lista(env) });
  const sinc = async (fn) => { try { await fn(); return ""; } catch (e) { console.error("acceso", e.message); return "Se guardó aquí, pero no se pudo actualizar la lista de Cloudflare Access. Avisa a quien administra Cloudflare."; } };

  if (m === "POST" && !emailRuta) {
    const b = await request.json().catch(() => null) || {};
    const email = String(b.email || "").trim().toLowerCase(), nombre = String(b.nombre || "").trim().slice(0, 40);
    if (!EMAIL.test(email)) throw new Rechazo(400, "Escribe un correo válido.");
    if (!nombre) throw new Rechazo(400, "Escribe el nombre de la persona.");
    if (!rolesValidos(b.roles)) throw new Rechazo(400, "Elige al menos un rol.");
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO personas (email, nombre, roles, activo, creado_en, creado_por) VALUES (?,?,?,1,?,?)
        ON CONFLICT(email) DO UPDATE SET nombre=excluded.nombre, roles=excluded.roles, activo=1, quitado_en=NULL`).bind(email, nombre, JSON.stringify(b.roles), t, p.email),
      // lo que esta persona hizo en la página anterior (solo se conocía su nombre) pasa a ser suyo
      env.DB.prepare("UPDATE OR IGNORE votos SET email = ? WHERE email = ?").bind(email, "heredado:" + nombre.toLowerCase()),
      env.DB.prepare("UPDATE OR IGNORE boletin_aprobaciones SET email = ? WHERE email = ?").bind(email, "heredado:" + nombre.toLowerCase()),
      env.DB.prepare("UPDATE comentarios SET email = ? WHERE email IS NULL AND lower(nombre) = lower(?)").bind(email, nombre),
      reg("invitar", { email, roles: b.roles }),
    ]);
    const aviso = await sinc(() => agregarCorreo(env, email));
    return json({ ok: true, aviso, personas: await lista(env) });
  }

  const email = String(emailRuta || "").toLowerCase();
  const fila = await env.DB.prepare("SELECT * FROM personas WHERE email = ?").bind(email).first();
  if (!fila) throw new Rechazo(404, "No existe esa persona.");
  const coords = await coordinaciones(env);
  const ultima = coords.length === 1 && coords[0] === email;

  if (m === "PATCH") {
    const b = await request.json().catch(() => null) || {};
    const roles = b.roles === undefined ? parse(fila.roles, []) : b.roles;
    if (!rolesValidos(roles)) throw new Rechazo(400, "Elige al menos un rol.");
    if (ultima && !roles.includes("coordinacion")) throw new Rechazo(400, "Tiene que quedar al menos una persona en coordinación.");
    const nombre = b.nombre === undefined ? fila.nombre : String(b.nombre).trim().slice(0, 40);
    if (!nombre) throw new Rechazo(400, "Escribe el nombre de la persona.");
    await env.DB.batch([env.DB.prepare("UPDATE personas SET nombre = ?, roles = ? WHERE email = ?").bind(nombre, JSON.stringify(roles), email), reg("cambiar_roles", { email, roles })]);
    return json({ ok: true, personas: await lista(env) });
  }
  if (m === "DELETE") {
    if (email === p.email) throw new Rechazo(400, "No puedes quitarte a ti misma. Pídelo a otra persona de coordinación.");
    if (ultima) throw new Rechazo(400, "Tiene que quedar al menos una persona en coordinación.");
    // 1) deja de entrar a la API al instante; 2) sale de la lista de Access; 3) se cierran sus sesiones abiertas
    await env.DB.batch([env.DB.prepare("UPDATE personas SET activo = 0, quitado_en = ? WHERE email = ?").bind(t, email), reg("quitar", { email })]);
    let aviso = await sinc(() => quitarCorreo(env, email));
    aviso = aviso || await sinc(() => cerrarSesiones(env, email));
    return json({ ok: true, aviso, personas: await lista(env) });
  }
  throw new Rechazo(404, "No existe.");
}

async function actividad(env) {
  const { results } = await env.DB.prepare("SELECT draft_id, accion, nombre, fecha, detalle FROM historial ORDER BY id DESC LIMIT 200").all();
  return json({ actividad: results });
}
