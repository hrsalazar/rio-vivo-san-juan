// Piezas para probar el Worker en Node, sin Cloudflare: D1 sobre node:sqlite, R2 en memoria,
// un firmador de Access de mentiras (con su propia llave) y un GitHub / Cloudflare de mentiras.
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { webcrypto as crypto } from "node:crypto";
import { CLAVES } from "../web/boletin.js";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readdirSync, statSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

const b64u = (u8) => Buffer.from(u8).toString("base64url");
const te = new TextEncoder();

/* ---- D1 ---- */
class Stmt {
  constructor(db, sql) { this.db = db; this.sql = sql; this.args = []; }
  bind(...a) { this.args = a.map((x) => (x === undefined ? null : x)); return this; }
  async first() { return this.db.prepare(this.sql).get(...this.args) ?? null; }
  async all() { return { results: this.db.prepare(this.sql).all(...this.args).map((r) => ({ ...r })) }; }
  async run() { const r = this.db.prepare(this.sql).run(...this.args); return { success: true, meta: { changes: r.changes } }; }
}
export function crearD1() {
  const db = new DatabaseSync(":memory:");
  for (const f of readdirSync(new URL("../migraciones/", import.meta.url)).sort()) db.exec(readFileSync(new URL("../migraciones/" + f, import.meta.url), "utf8"));
  return {
    raw: db,
    prepare: (sql) => new Stmt(db, sql),
    async batch(stmts) {
      db.exec("BEGIN");
      try { const out = []; for (const s of stmts) out.push(await s.run()); db.exec("COMMIT"); return out; } catch (e) { db.exec("ROLLBACK"); throw e; }
    },
  };
}

/* ---- R2 ---- */
export function crearR2() {
  const m = new Map();
  return {
    m,
    put(k, v) { m.set(k, typeof v === "string" ? te.encode(v) : new Uint8Array(v)); },
    async head(k) { return m.has(k) ? { size: m.get(k).length } : null; },
    async get(k, opts) {
      if (!m.has(k)) return null;
      const all = m.get(k);
      let body = all, range;
      const h = opts && opts.range && opts.range.get && opts.range.get("Range");
      if (h) {
        const [, a, z] = /bytes=(\d*)-(\d*)/.exec(h);
        const off = +a, end = z === "" ? all.length - 1 : Math.min(+z, all.length - 1);
        body = all.slice(off, end + 1); range = { offset: off, length: body.length };
      }
      return { body, size: all.length, range, httpEtag: '"x"', async arrayBuffer() { return body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength); }, async text() { return new TextDecoder().decode(body); } };
    },
  };
}

/* ---- Access de mentiras ---- */
export async function crearFirmador() {
  const par = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
  const jwk = { ...(await crypto.subtle.exportKey("jwk", par.publicKey)), kid: "k1", alg: "RS256", use: "sig" };
  async function firmar(claims, llave = par.privateKey, kid = "k1") {
    const h = b64u(te.encode(JSON.stringify({ alg: "RS256", kid, typ: "JWT" }))), p = b64u(te.encode(JSON.stringify(claims)));
    const s = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", llave, te.encode(h + "." + p)));
    return `${h}.${p}.${b64u(s)}`;
  }
  return { jwks: JSON.stringify({ keys: [jwk] }), firmar, par };
}
export const TEAM = "rvsj-prueba", AUD = "aud-de-prueba";
export const claims = (email, extra = {}) => ({ email, aud: [AUD], iss: `https://${TEAM}.cloudflareaccess.com`, exp: Math.floor(Date.now() / 1000) + 600, iat: Math.floor(Date.now() / 1000), ...extra });

/* ---- GitHub y Cloudflare de mentiras (reemplazan fetch) ---- */
export function crearMundo() {
  const mundo = { files: new Map(), commits: [], despachos: [], corridas: [], simular: true, media: null, cf: { correos: ["ana@x.org"], revocados: [], llamadas: [] }, falla: null, n: 0, raw: null };
  const sha = () => "s" + (++mundo.n).toString(16).padStart(8, "0");
  const dirs = () => [...new Set([...mundo.files.keys()].filter((p) => p.startsWith("posts/")).map((p) => p.split("/")[1]))];
  mundo.poner = (path, contenido) => mundo.files.set(path, typeof contenido === "string" ? te.encode(contenido) : contenido);
  /** Hace lo que haría el flujo de GitHub: corre scripts/equipo_aprobar.py con una copia de posts/ y los medios del borrador. */
  mundo.correr = (carga) => {
    const dir = mkdtempSync(join(tmpdir(), "rvsj-flujo-"));
    try {
      for (const [p, b] of mundo.files) { mkdirSync(dirname(join(dir, p)), { recursive: true }); writeFileSync(join(dir, p), b); }
      mkdirSync(join(dir, "posts"), { recursive: true });
      const id = JSON.parse(carga).id, esBoletin = JSON.parse(carga).op.startsWith("boletin");
      if (esBoletin) { mkdirSync(join(dir, "boletin"), { recursive: true }); writeFileSync(join(dir, "boletin", "plantilla.html"), readFileSync(join(RAIZ, "boletin", "plantilla.html"))); }
      for (const [k, v] of mundo.media.m) if (k.startsWith(`media/${id}/`)) { mkdirSync(join(dir, "medios", id), { recursive: true }); writeFileSync(join(dir, "medios", k.slice(6)), v); }
      const r = esBoletin
        ? spawnSync(process.execPath, [join(RAIZ, "scripts", "equipo_boletin.mjs"), "--raiz", dir, "--mensaje", join(dir, "mensaje.txt")], { env: { ...process.env, CARGA: carga }, encoding: "utf8" })
        : spawnSync("python", ["-I", join(RAIZ, "scripts", "equipo_aprobar.py"), "--raiz", dir, "--medios", join(dir, "medios"), "--mensaje", join(dir, "mensaje.txt")], { env: { ...process.env, CARGA: carga }, encoding: "utf8" });
      mundo.corridas.push({ status: r.status, salida: (r.stderr || "") + (r.stdout || "") });
      if (r.status !== 0) return;
      mundo.files.clear();
      rmSync(join(dir, "boletin", "plantilla.html"), { force: true });
      const leer = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) leer(p); else mundo.files.set(p.slice(dir.length + 1).replaceAll("\\", "/"), new Uint8Array(readFileSync(p))); } };
      leer(join(dir, "posts"));
      if (existsSync(join(dir, "boletin"))) leer(join(dir, "boletin"));
      mundo.commits.push(readFileSync(join(dir, "mensaje.txt"), "utf8").trim());
    } finally { rmSync(dir, { recursive: true, force: true }); }
  };
  mundo.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === "string" ? input : input.url), m = (init.method || "GET").toUpperCase();
    const body = init.body ? JSON.parse(init.body) : null;
    const R = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json" } });
    if (url.host === "raw.githubusercontent.com") return mundo.raw ? new Response(mundo.raw) : new Response("no", { status: 404 });
    if (url.host === "api.cloudflare.com") {
      mundo.cf.llamadas.push(`${m} ${url.pathname}`);
      if (mundo.falla === "cf") return R({ success: false }, 500);
      if (url.pathname.endsWith("/access/groups/grupo1")) {
        if (m === "GET") return R({ success: true, result: { name: "equipo", include: mundo.cf.correos.map((email) => ({ email: { email } })), exclude: [], require: [] } });
        mundo.cf.correos = body.include.map((x) => x.email.email); return R({ success: true, result: {} });
      }
      if (url.pathname.endsWith("/revoke_user")) { mundo.cf.revocados.push(body.email); return R({ success: true, result: true }); }
    }
    if (url.host === "api.github.com") {
      if (!/^Bearer github_pat_/.test(init.headers.Authorization || "")) return R({ message: "mala llave" }, 401);
      const ruta = url.pathname.replace(/^\/repos\/hrsalazar\/rio-vivo-san-juan/, "");
      if (mundo.falla === "gh") return R({}, 500);
      if (ruta === "/graphql") {
        const out = {}; for (const [, i, p] of body.query.matchAll(/p(\d+): object\(expression: "[^:]+:(posts\/[^"]+)"/g)) { const b = mundo.files.get(p); out["p" + i] = b ? { text: new TextDecoder().decode(b) } : null; }
        return R({ data: { repository: out } });
      }
      let mm;
      if (m === "GET" && ruta === "/contents/boletin") return R([...new Set([...mundo.files.keys()].filter((p) => p.startsWith("boletin/")).map((p) => p.split("/")[1]))].map((name) => ({ name, type: "dir" })));
      if (m === "GET" && (mm = /^\/contents\/boletin\/([^/]+)\/numero\.json$/.exec(ruta))) {
        const b = mundo.files.get(`boletin/${mm[1]}/numero.json`);
        return b ? R({ content: Buffer.from(b).toString("base64"), encoding: "base64" }) : R({}, 404);
      }
      if (m === "GET" && ruta === "/contents/posts") return R(dirs().map((name) => ({ name, type: "dir" })));
      if (m === "GET" && (mm = /^\/contents\/(posts\/[^/]+)$/.exec(ruta))) {
        const l = [...mundo.files.keys()].filter((p) => p.startsWith(mm[1] + "/")); return l.length ? R(l.map((path) => ({ path, type: "file" }))) : R({}, 404);
      }
      if (m === "POST" && ruta === "/actions/workflows/equipo-aprobar.yml/dispatches") {
        if (mundo.falla === "despacho") return R({}, 403);
        if (mundo.sinFlujo) return R({}, 404);
        mundo.despachos.push(JSON.parse(body.inputs.carga));
        if (mundo.simular) mundo.correr(body.inputs.carga);
        return new Response(null, { status: 204 });
      }
    }
    return new Response("sin simular: " + url, { status: 599 });
  };
  return mundo;
}

/** Campos de un número del boletín que pasan la revisión. */
export function camposBoletin(mes) {
  const c = Object.fromEntries(CLAVES.map((k) => [k, "Texto de " + k]));
  Object.assign(c, { asunto: "Un asunto corto", previa: "Una línea de vista previa", numero: "Número 1", mes, foto: "https://riovivosanjuan.org/img/rio-ahuehuetes.jpg",
    local_url: "https://ejemplo.org/noticia", local_fuente: "Ejemplo", esperanza_url: "https://ejemplo.org/esperanza", esperanza_fuente: "Ejemplo", foto_credito: "" });
  return c;
}

export const TOKEN_SECRETO = "github_pat_PRUEBA_" + "X".repeat(30);
export const CF_SECRETO = "cf-token-prueba-" + "Y".repeat(20);

/** Un entorno completo y limpio. */
export async function crearEntorno() {
  const f = await crearFirmador(), mundo = crearMundo(), DB = crearD1(), MEDIA = crearR2();
  mundo.media = MEDIA;
  const env = {
    DB, MEDIA, ASSETS: { fetch: async () => new Response("pagina") }, ENTORNO: "dev", JWKS_PRUEBA: f.jwks, ACCESS_TEAM: TEAM, ACCESS_AUD: AUD,
    ACCESS_GROUP_ID: "grupo1", CF_ACCOUNT_ID: "cuenta1", GITHUB_OWNER: "hrsalazar", GITHUB_REPO: "rio-vivo-san-juan", GITHUB_BRANCH: "main",
    GITHUB_TOKEN: TOKEN_SECRETO, CF_API_TOKEN: CF_SECRETO,
  };
  const t = "2026-12-01T00:00:00Z";
  const pers = [["ana@x.org", "Ana", ["coordinacion"]], ["beto@x.org", "Beto", ["revision"]], ["esp@x.org", "Elena", ["especialista"]], ["lola@x.org", "Lola", ["lectura"]], ["ex@x.org", "Exa", ["revision"], 0]];
  for (const [e, n, r, a = 1] of pers) DB.raw.prepare("INSERT INTO personas (email,nombre,roles,activo,creado_en) VALUES (?,?,?,?,?)").run(e, n, JSON.stringify(r), a, t);
  const bor = (id, kind, n, extra = {}) => DB.raw.prepare("INSERT INTO borradores (id,slug,kind,n,publish_at,caption,alt,notes,collaborators,guion,propuesta,titulo) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)")
    .run(id, id.split("-").slice(1).join("-"), kind, n, extra.at ?? "2026-12-20T12:00", extra.caption ?? "Texto bueno #RíoVivo", JSON.stringify(Array(n).fill("alt")), "notas", "[]", "[]", extra.propuesta ? 1 : 0, extra.titulo ?? null);
  bor("01-carrusel", "carrusel", 2); bor("02-reel", "reel", 1); bor("S1-historia", "reel", 1, { propuesta: true, titulo: "Historia 1" }); bor("03-ugc-perrito", "reel", 1);
  for (const id of ["01-carrusel", "02-reel", "S1-historia"]) {
    MEDIA.put(`media/${id}/01.jpg`, "jpg1-" + id); MEDIA.put(`media/${id}/t.jpg`, "t-" + id);
  }
  MEDIA.put("media/01-carrusel/02.jpg", "jpg2"); MEDIA.put("media/02-reel/v.mp4", "0123456789".repeat(100));
  MEDIA.put("config/voces.json", JSON.stringify({ hasta: "x", voces: [1, 2, 3, 4].map((n) => ({ n, id: "v" + n, nombre: "Voz " + n, genero: "female", como: "", muestra: "https://storage.googleapis.com/eleven-public-prod/x.mp3" })) }));
  MEDIA.put("config/historias.json", JSON.stringify({ hasta: "y", historias: [{ id: "S1-historia", n: 1, titulo: "Historia 1", voz: "Regina", idea: "i" }, { id: "S2-otra", n: 2, titulo: "Otra", voz: "Gabriela", idea: "j" }] }));
  MEDIA.put("config/boletin.json", JSON.stringify({ plantilla: readFileSync(join(RAIZ, "boletin", "plantilla.html"), "utf8"), numeros: [
    { id: "2026-12", prueba: true, notas: "prueba", campos: camposBoletin("Diciembre 2026") },
    { id: "2027-01", notas: "enero", campos: camposBoletin("Enero 2027") },
  ] }));
  const original = globalThis.fetch;
  globalThis.fetch = mundo.fetch;
  const pedir = async (email, ruta, { metodo = "GET", cuerpo, cabeceras = {}, jwt, sinAuth } = {}) => {
    const h = { "X-RVSJ": "1", ...cabeceras };
    if (!sinAuth) h["Cf-Access-Jwt-Assertion"] = jwt ?? await f.firmar(claims(email));
    if (cuerpo) h["Content-Type"] = "application/json";
    const worker = (await import("../worker/index.js")).default;
    const r = await worker.fetch(new Request("https://equipo.riovivosanjuan.org" + ruta, { method: metodo, headers: h, body: cuerpo ? JSON.stringify(cuerpo) : undefined }), env);
    const texto = await r.text();
    let datos; try { datos = JSON.parse(texto); } catch { datos = texto; }
    return { status: r.status, datos, texto, headers: r.headers };
  };
  return { env, mundo, f, pedir, restaurar: () => { globalThis.fetch = original; } };
}
