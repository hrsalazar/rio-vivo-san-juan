// GitHub: la llave (env.GITHUB_TOKEN) vive solo aquí, en el Worker. Nunca llega al navegador.
// Con esa llave el Worker solo puede encender el flujo que escribe en posts/ (donde la cola de publicación busca lo aprobado).
import { Rechazo } from "./auth.js";
import { parse } from "./util.js";

const API = (env) => env.GITHUB_API || "https://api.github.com";
const repo = (env) => `/repos/${env.GITHUB_OWNER}/${env.GITHUB_REPO}`;

async function gh(env, path, opts = {}) {
  if (!env.GITHUB_TOKEN) throw new Rechazo(503, "Falta la llave de GitHub en el servidor. Avisa a coordinación.");
  const headers = {
    Authorization: "Bearer " + env.GITHUB_TOKEN, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "rvsj-equipo-worker", ...(opts.headers || {}),
  };
  if (opts.body) headers["Content-Type"] = "application/json";
  const r = await fetch(API(env) + path, { ...opts, headers });
  if (r.status === 404) return null;
  if (!r.ok) {
    const e = new Error(r.status === 401 ? "La llave de GitHub venció o no es válida. Hay que renovarla." : `GitHub respondió ${r.status}.`);
    e.status = r.status; throw e;
  }
  return r.status === 204 ? {} : r.json();
}

/** Estado de lo que está en la cola: { slug: { folder, status, error, permalink, publish_at } }. Se guarda 60 s. */
export async function estadoPosts(env, { fresco = false } = {}) {
  if (!fresco) {
    const c = await env.DB.prepare("SELECT valor FROM cache WHERE clave = 'posts' AND expira > ?").bind(Date.now()).first();
    if (c) return JSON.parse(c.valor);
  }
  const out = {};
  const lista = (await gh(env, `${repo(env)}/contents/posts?ref=${encodeURIComponent(env.GITHUB_BRANCH)}`)) || [];
  const dirs = lista.filter((x) => x.type === "dir" && /^\d{4}-\d{2}-\d{2}-/.test(x.name)).map((x) => x.name);
  if (dirs.length) {
    const campos = dirs.map((n, i) => `p${i}: object(expression: ${JSON.stringify(`${env.GITHUB_BRANCH}:posts/${n}/post.json`)}) { ... on Blob { text } }`).join("\n");
    const q = `query { repository(owner: ${JSON.stringify(env.GITHUB_OWNER)}, name: ${JSON.stringify(env.GITHUB_REPO)}) { ${campos} } }`;
    const g = await gh(env, "/graphql", { method: "POST", body: JSON.stringify({ query: q }) }).catch(() => null);
    dirs.forEach((name, i) => {
      const p = parse(g && g.data && g.data.repository && g.data.repository[`p${i}`] && g.data.repository[`p${i}`].text, null);
      if (!p) return;
      const slug = name.slice(11), prev = out[slug];
      if (!prev || prev.status === "published" || name > prev.folder) {
        out[slug] = { folder: name, status: p.status, error: p.last_error, permalink: p.permalink, publish_at: p.publish_at };
      }
    });
  }
  await env.DB.prepare("INSERT INTO cache (clave, valor, expira) VALUES ('posts', ?, ?) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor, expira = excluded.expira")
    .bind(JSON.stringify(out), Date.now() + 60e3).run();
  return out;
}

/** Números del boletín ya escritos en el repositorio (carpetas de boletin/). Se guarda 60 s. */
export async function carpetasBoletin(env) {
  const c = await env.DB.prepare("SELECT valor FROM cache WHERE clave = 'boletin' AND expira > ?").bind(Date.now()).first();
  if (c) return JSON.parse(c.valor);
  const lista = (await gh(env, `${repo(env)}/contents/boletin?ref=${encodeURIComponent(env.GITHUB_BRANCH)}`)) || [];
  const out = lista.filter((x) => x.type === "dir").map((x) => x.name);
  await env.DB.prepare("INSERT INTO cache (clave, valor, expira) VALUES ('boletin', ?, ?) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor, expira = excluded.expira")
    .bind(JSON.stringify(out), Date.now() + 60e3).run();
  return out;
}

/** numero.json de un número del boletín ya escrito en el repositorio (null si no existe). */
export async function numeroEnRepo(env, id) {
  const r = await gh(env, `${repo(env)}/contents/boletin/${encodeURIComponent(id)}/numero.json?ref=${encodeURIComponent(env.GITHUB_BRANCH)}`);
  if (!r || !r.content) return null;
  return parse(new TextDecoder().decode(Uint8Array.from(atob(r.content.replace(/\s/g, "")), (c) => c.charCodeAt(0))), null);
}

/** Pide al flujo de trabajo "Equipo: aprobar" (.github/workflows/equipo-aprobar.yml) que escriba o quite una carpeta de posts/.
 *  El Worker NO escribe en el repositorio: su llave solo puede encender ese flujo (permiso "Actions"), y lo que el flujo
 *  hace está fijo en el repositorio (scripts/equipo_aprobar.py), que vuelve a validar todo. */
export async function despachar(env, carga) {
  const esBoletin = String(carga.op).startsWith("boletin");
  if (esBoletin ? !/^\d{4}-\d{2}$/.test(carga.id || "") : !/^[a-z0-9][a-z0-9-]{0,80}$/.test(carga.slug || "") || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(carga.id || "")) throw new Rechazo(409, "El nombre de este borrador no es válido.");
  const r = await gh(env, `${repo(env)}/actions/workflows/equipo-aprobar.yml/dispatches`, {
    method: "POST", body: JSON.stringify({ ref: env.GITHUB_BRANCH, inputs: { carga: JSON.stringify(carga) } }),
  });
  if (r === null) throw new Rechazo(409, `GitHub no encontró el flujo de aprobación en la rama ${env.GITHUB_BRANCH}. Avisa a quien administra la página.`);
  await env.DB.prepare("DELETE FROM cache WHERE clave IN ('posts', 'boletin')").run();
}
