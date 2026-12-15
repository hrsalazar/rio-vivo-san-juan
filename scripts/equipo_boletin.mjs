#!/usr/bin/env node
// Escribe o quita boletin/<mes>/ cuando dos personas aprueban un número en la página del equipo.
// Lo corre .github/workflows/equipo-aprobar.yml (la llave de GitHub de la página solo puede encender ese flujo).
// Vuelve a validar todo con la MISMA lógica que usa la página (equipo-nube/web/boletin.js): no confía en el Worker.
//
//   CARGA (JSON): {op: "boletin_publicar", id: "2026-12", campos: {...}, aprobado_en}  |  {op: "boletin_quitar", id}
//   --raiz <carpeta>    raíz del repositorio (por defecto, la de este archivo)
//   --mensaje <archivo> escribe ahí el mensaje del commit
// Un número ya enviado (numero.json con envio distinto de "pendiente") nunca se toca.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const AQUI = dirname(fileURLToPath(import.meta.url));
const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
const raiz = resolve(arg("--raiz") || join(AQUI, ".."));
const falla = (m) => { console.error("equipo_boletin: " + m); process.exit(1); };

let c;
try { c = JSON.parse(process.env.CARGA || ""); } catch { falla("falta la carga o no es JSON"); }
if (!c || !["boletin_publicar", "boletin_quitar"].includes(c.op)) falla("op no válida");
if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(c.id || "")) falla("id no válido");

// La lógica compartida sale del repositorio de esta misma ejecución (no de lo que mande el Worker).
const { limpiaCampos, revisa, pinta } = await import(pathToFileURL(join(AQUI, "..", "equipo-nube", "web", "boletin.js")).href);
const dir = join(raiz, "boletin", c.id), numero = join(dir, "numero.json");
if (existsSync(numero)) {
  let previo; try { previo = JSON.parse(readFileSync(numero, "utf8")); } catch { falla("numero.json existente no se pudo leer"); }
  if (previo.envio && previo.envio !== "pendiente") falla("ese boletín ya se envió; no se toca");
}

if (c.op === "boletin_quitar") {
  if (existsSync(dir)) rmSync(dir, { recursive: true, force: true });
  msg(`Equipo: Quita el boletín ${c.id}`);
} else {
  const campos = limpiaCampos(c.campos);
  if (!campos) falla("campos no válidos");
  const plantilla = readFileSync(join(raiz, "boletin", "plantilla.html"), "utf8");
  const probs = revisa(plantilla, campos, c.id);
  if (probs.length) falla("el número no pasa la revisión: " + probs.join(" "));
  const aprobado = new Date(c.aprobado_en);
  if (Number.isNaN(aprobado.getTime())) falla("aprobado_en no válido");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "index.html"), pinta(plantilla, campos, c.id, "web"), "utf8");
  writeFileSync(join(dir, "correo.html"), pinta(plantilla, campos, c.id, "correo"), "utf8");
  writeFileSync(numero, JSON.stringify({ id: c.id, asunto: campos.asunto, previa: campos.previa, aprobado_en: aprobado.toISOString(), envio: "pendiente" }, null, 2) + "\n", "utf8");
  msg(`Equipo: Aprueba el boletín ${c.id}`);
}

function msg(m) {
  const f = arg("--mensaje");
  if (f) writeFileSync(f, m + "\n", "utf8");
  console.log(m);
}
