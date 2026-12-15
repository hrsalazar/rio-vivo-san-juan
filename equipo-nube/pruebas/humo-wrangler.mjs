// Prueba de humo con el motor real de Cloudflare (workerd), todo local: aplica las migraciones en un D1 local,
// arranca "wrangler dev" y pide la página, la API sin sesión y la API con una sesión de prueba.
//   node pruebas/humo-wrangler.mjs
import { spawn, spawnSync } from "node:child_process";
import { writeFileSync, rmSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { crearFirmador, claims, TEAM, AUD } from "./ayuda.mjs";

const aqui = join(dirname(fileURLToPath(import.meta.url)), "..");
const estado = mkdtempSync(join(tmpdir(), "rvsj-humo-"));
const wr = (args) => spawnSync(process.execPath, [join(aqui, "node_modules/wrangler/bin/wrangler.js"), ...args, "--persist-to", estado], { cwd: aqui, encoding: "utf8" });
const f = await crearFirmador();
writeFileSync(join(aqui, ".dev.vars"), [`ENTORNO=dev`, `JWKS_PRUEBA=${f.jwks}`, `ACCESS_TEAM=${TEAM}`, `ACCESS_AUD=${AUD}`].join("\n") + "\n");
let ok = true;
const dice = (b, m) => { console.log((b ? "✔ " : "✖ ") + m); if (!b) ok = false; };
let srv;
try {
  let r = wr(["d1", "migrations", "apply", "rvsj-equipo", "--local"]);
  dice(r.status === 0, "migraciones aplicadas en D1 local");
  r = wr(["d1", "execute", "rvsj-equipo", "--local", "--command",
    "INSERT INTO personas (email,nombre,roles,activo,creado_en) VALUES ('ana@x.org','Ana','[\"coordinacion\"]',1,'2026-12-01T00:00:00Z');" +
    "INSERT INTO borradores (id,slug,kind,n,caption,propuesta) VALUES ('01-uno','uno','carrusel',1,'Hola #a',0);"]);
  dice(r.status === 0, "datos de prueba en D1 local");
  srv = spawn(process.execPath, [join(aqui, "node_modules/wrangler/bin/wrangler.js"), "dev", "--local", "--port", "8792", "--persist-to", estado], { cwd: aqui, stdio: "ignore" });
  let vivo = false;
  for (let i = 0; i < 60 && !vivo; i++) { await new Promise((x) => setTimeout(x, 1000)); try { vivo = (await fetch("http://127.0.0.1:8792/")).status > 0; } catch {} }
  dice(vivo, "wrangler dev contesta");
  const raiz = await fetch("http://127.0.0.1:8792/");
  dice(raiz.status === 200 && (await raiz.text()).includes("Borradores"), "la página se sirve desde web/");
  dice((await fetch("http://127.0.0.1:8792/api/yo")).status === 401, "/api/yo sin sesión: 401");
  const jwt = await f.firmar(claims("ana@x.org"));
  const yo = await fetch("http://127.0.0.1:8792/api/yo", { headers: { "Cf-Access-Jwt-Assertion": jwt } });
  const yoj = await yo.json().catch(() => ({}));
  dice(yo.status === 200 && yoj.nombre === "Ana", "/api/yo con sesión: " + JSON.stringify(yoj));
  const todo = await fetch("http://127.0.0.1:8792/api/todo", { headers: { "Cf-Access-Jwt-Assertion": jwt } });
  const tj = await todo.json().catch(() => ({}));
  dice(todo.status === 200 && tj.borradores?.length === 1, "/api/todo lee D1 y R2 locales (" + todo.status + ")");
  const sin = await fetch("http://127.0.0.1:8792/api/borradores/01-uno/accion", { method: "POST", headers: { "Cf-Access-Jwt-Assertion": jwt, "Content-Type": "application/json" }, body: "{}" });
  dice(sin.status === 403, "POST sin la cabecera de seguridad: 403");
  const com = await fetch("http://127.0.0.1:8792/api/borradores/01-uno/accion", { method: "POST", headers: { "Cf-Access-Jwt-Assertion": jwt, "Content-Type": "application/json", "X-RVSJ": "1" }, body: JSON.stringify({ accion: "comentar", comentario: "hola" }) });
  const cj = await com.json().catch(() => ({}));
  dice(com.status === 200 && cj.dec?.comentarios?.[0]?.quien === "Ana", "comentar escribe en D1 local (" + com.status + " " + (cj.error || "") + ")");
} finally {
  if (srv) spawnSync("taskkill", ["/pid", String(srv.pid), "/T", "/F"]);
  rmSync(join(aqui, ".dev.vars"), { force: true });
  await new Promise((x) => setTimeout(x, 1500));
  try { rmSync(estado, { recursive: true, force: true }); } catch {}
}
process.exit(ok ? 0 : 1);
