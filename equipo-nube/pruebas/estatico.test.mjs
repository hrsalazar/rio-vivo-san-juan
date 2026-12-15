// Lo que recibe el navegador (la carpeta web/) no puede traer llaves, cifrado de la página anterior ni la API de GitHub.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const web = new URL("../web/", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const archivos = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? archivos(join(d, f)) : [join(d, f)]));
const texto = archivos(web).filter((f) => /\.(html|js|css|json|txt)$|_headers$/.test(f));

test("la carpeta web/ no contiene llaves ni acceso directo a GitHub", () => {
  assert.ok(texto.length >= 4);
  for (const f of texto) {
    const s = readFileSync(f, "utf8");
    for (const re of [/github_pat_/, /ghp_[A-Za-z0-9]/, /gho_[A-Za-z0-9]/, /api\.github\.com/, /Bearer\s/, /PBKDF2/i, /llave\.bin/, /datos\/.*\.bin/, /sessionStorage/, /localStorage/]) {
      assert.ok(!re.test(s), `${f} contiene ${re}`);
    }
  }
});
test("la política de contenido solo permite hablar con el propio servidor", () => {
  const h = readFileSync(join(web, "_headers"), "utf8");
  assert.match(h, /connect-src 'self';/);
  assert.match(h, /frame-ancestors 'none'/);
});
