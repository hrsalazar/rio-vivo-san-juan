// Servidor LOCAL para ver y probar la página sin Cloudflare: el mismo Worker, con D1 en memoria,
// R2 en memoria y un GitHub de mentiras. Entra como cualquiera de las personas de prueba con
//   http://localhost:8790/dev/como?u=ana@x.org   (coordinación)   beto@x.org (revisión)
//   rosa@x.org (otra coordinación)   esp@x.org (especialista)   lola@x.org (lectura)
// Opcional: RVSJ_CONTENIDO=<carpeta con borradores> para ver imágenes y videos reales.
import http from "node:http";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { crearEntorno, claims } from "./ayuda.mjs";

const web = resolve(fileURLToPath(new URL("../web/", import.meta.url)));
const t = await crearEntorno();
t.env.DB.raw.prepare("INSERT INTO personas (email,nombre,roles,activo,creado_en) VALUES (?,?,?,1,?)").run("rosa@x.org", "Rosa", JSON.stringify(["coordinacion"]), "2026-12-01T00:00:00Z"); // segunda coordinación, para probar las dos aprobaciones del boletín
// --ia-falsa: activa «Revisar comentarios con IA» con un OpenRouter de mentiras (no sale nada a internet ni hace falta llave).
if (process.argv.includes("--ia-falsa")) {
  t.env.OPENROUTER_API_KEY = "sk-or-falsa-solo-para-probar";
  const base = globalThis.fetch;
  globalThis.fetch = async (u, i) => String(u).startsWith("https://openrouter.ai/")
    ? new Response(JSON.stringify({ model: "modelo-de-prueba", choices: [{ message: { content: JSON.stringify({
      resumen: "Alguien del equipo pide un tono más cálido y que se mencione la jornada del 31 de enero.",
      texto_sugerido: "Cada domingo, el río nos necesita 💙\n\nÚnete a la jornada del 31 de enero a las 9:00 y llévate 12 bolsas de esperanza.\n\n#RíoVivo #ParticipaciónCiudadana",
      pendientes: ["Cambiar la foto de la lámina 2 (lo hace una persona)"],
    }) } }] }), { status: 200 })
    : base(u, i);
}
const TIPOS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".png": "image/png" };
t.env.ASSETS = {
  async fetch(req) {
    let p = new URL(req.url).pathname; if (p === "/") p = "/index.html";
    const f = join(web, p);
    if (!f.startsWith(web + "\\") && !f.startsWith(web + "/") || !existsSync(f)) return new Response("no", { status: 404 });
    return new Response(readFileSync(f), { headers: { "Content-Type": TIPOS[extname(f)] || "application/octet-stream" } });
  },
};
const cont = process.env.RVSJ_CONTENIDO;
if (cont && existsSync(cont)) {
  const db = t.env.DB.raw;
  db.exec("DELETE FROM borradores");
  for (const id of readdirSync(cont).filter((d) => existsSync(join(cont, d, "post.json"))).slice(0, 8)) {
    const post = JSON.parse(readFileSync(join(cont, id, "post.json"), "utf8")), reel = post.type === "reel";
    const slides = readdirSync(join(cont, id)).filter((f) => /^(slide-.*\.png|foto-.*\.jpg|portada\.jpg)$/.test(f)).sort();
    if (!slides.length || (reel && !existsSync(join(cont, id, "video.mp4")))) continue;
    const n = reel ? 1 : slides.length;
    db.prepare("INSERT INTO borradores (id,slug,kind,n,publish_at,pillar,goal,caption,alt,notes,collaborators,guion,propuesta) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,0)")
      .run(id, id.split("-").slice(1).join("-"), reel ? "reel" : "carrusel", n, post.publish_at || "2026-12-30T12:00", post.pillar || "", post.goal || "", post.caption || "", JSON.stringify(post.alt || []), post.notes || "", JSON.stringify(post.collaborators || []), JSON.stringify((post.scenes || []).map((s) => s.subtitulo || s.voz || "")));
    for (let i = 0; i < n; i++) t.env.MEDIA.put(`media/${id}/${String(i + 1).padStart(2, "0")}.jpg`, readFileSync(join(cont, id, slides[i])));
    t.env.MEDIA.put(`media/${id}/t.jpg`, readFileSync(join(cont, id, slides[0])));
    if (reel) t.env.MEDIA.put(`media/${id}/v.mp4`, readFileSync(join(cont, id, "video.mp4")));
  }
}
const muestra = process.env.RVSJ_MUESTRA; // un JPEG cualquiera para que se vean imágenes en vez de cuadros vacíos
if (muestra && existsSync(muestra)) for (const [k] of [...t.env.MEDIA.m]) if (/\.jpg$/.test(k)) t.env.MEDIA.put(k, readFileSync(muestra));
const worker = (await import("../worker/index.js")).default;
http.createServer(async (rq, rs) => {
  const url = new URL(rq.url, "http://localhost:8790");
  if (url.pathname === "/dev/como") { rs.writeHead(302, { "Set-Cookie": `dev_user=${url.searchParams.get("u")}; Path=/`, Location: "/" }); return rs.end(); }
  if (url.pathname === "/cdn-cgi/access/logout") { rs.writeHead(200, { "Content-Type": "text/plain" }); return rs.end("(aquí Cloudflare cierra la sesión)"); }
  const user = /dev_user=([^;]+)/.exec(rq.headers.cookie || "")?.[1] || "ana@x.org";
  const chunks = []; for await (const c of rq) chunks.push(c);
  const h = new Headers(); for (const [k, v] of Object.entries(rq.headers)) if (v) h.set(k, [].concat(v).join(","));
  h.set("Cf-Access-Jwt-Assertion", await t.f.firmar(claims(decodeURIComponent(user))));
  const body = chunks.length && !["GET", "HEAD"].includes(rq.method) ? Buffer.concat(chunks) : undefined;
  const r = await worker.fetch(new Request(url, { method: rq.method, headers: h, body }), t.env);
  rs.writeHead(r.status, Object.fromEntries(r.headers)); rs.end(Buffer.from(await r.arrayBuffer()));
}).listen(8790, () => console.log("Página de prueba en http://localhost:8790"));
