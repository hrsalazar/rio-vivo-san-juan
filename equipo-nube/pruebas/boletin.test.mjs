import { test, describe, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { crearEntorno, camposBoletin } from "./ayuda.mjs";
import { pinta, revisa, cambios, CLAVES } from "../web/boletin.js";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const PLANTILLA = readFileSync(join(RAIZ, "boletin", "plantilla.html"), "utf8");
let t;
beforeEach(async () => { t = await crearEntorno(); });
afterEach(() => t.restaurar());
const acc = (email, id, cuerpo) => t.pedir(email, `/api/boletin/${id}/accion`, { metodo: "POST", cuerpo });
const dec = async (email, id) => (await t.pedir(email, "/api/todo")).datos.dec.boletin[id] || {};
// Dos coordinaciones (la de la prueba es una sola), para poder aprobar con dos personas.
const ponCoordinacion = (email, nombre) => t.env.DB.raw.prepare("INSERT INTO personas (email,nombre,roles,activo,creado_en) VALUES (?,?,?,1,?)").run(email, nombre, JSON.stringify(["coordinacion"]), "2026-12-01T00:00:00Z");

describe("boletín: lógica compartida", () => {
  test("la plantilla real se llena y no deja marcas sin resolver", () => {
    const c = camposBoletin("Enero 2027");
    for (const modo of ["correo", "web", "vista"]) {
      const h = pinta(PLANTILLA, c, "2027-01", modo);
      assert.ok(!/\{\{|<!--si:|<!--\/si:/.test(h), "sin marcas en " + modo);
    }
    assert.ok(pinta(PLANTILLA, c, "2027-01", "correo").includes("[[BAJA_URL]]"));
    assert.ok(!pinta(PLANTILLA, c, "2027-01", "web").includes("[[BAJA_URL]]"));
  });
  test("el texto se escapa: no entra HTML ni scripts por los campos", () => {
    const c = { ...camposBoletin("x"), carta: '<script>alert(1)</script> "hola" & adiós\nsegunda línea' };
    const h = pinta(PLANTILLA, c, "2027-01", "web");
    assert.ok(!h.includes("<script>alert"));
    assert.ok(h.includes("&lt;script&gt;") && h.includes("<br>"));
  });
  test("la revisión pide lo mismo que la página vieja", () => {
    const bueno = camposBoletin("x");
    assert.deepEqual(revisa(PLANTILLA, bueno, "2027-01"), []);
    assert.ok(revisa(PLANTILLA, { ...bueno, asunto: "x".repeat(46) }, "2027-01").some((m) => /45/.test(m)));
    assert.ok(revisa(PLANTILLA, { ...bueno, carta: "" }, "2027-01").some((m) => /Falta: Carta/.test(m)));
    assert.ok(revisa(PLANTILLA, { ...bueno, gracias: "por verificar" }, "2027-01").length);
    assert.ok(revisa(PLANTILLA, { ...bueno, foto: "javascript:alert(1)" }, "2027-01").length);
    assert.ok(revisa(PLANTILLA, { ...bueno, local_fuente: "" }, "2027-01").length);
  });
  test("cambios() guarda solo lo distinto", () => {
    const n = { campos: camposBoletin("x") };
    assert.deepEqual(cambios(n, { ...n.campos, asunto: "Otro" }), { asunto: "Otro" });
  });
});

describe("boletín: API", () => {
  test("/api/todo trae el boletín y la configuración", async () => {
    const r = await t.pedir("lola@x.org", "/api/todo");
    assert.equal(r.datos.config.boletin, true);
    assert.deepEqual(r.datos.dec.boletin, {});
    const c = await t.pedir("lola@x.org", "/api/config/boletin");
    assert.equal(c.status, 200);
    assert.equal(c.datos.numeros.length, 2);
  });
  test("roles: lectura nada; revisión guarda y comenta pero no aprueba; especialista solo comenta; coordinación todo", async () => {
    const n = camposBoletin("Enero 2027");
    assert.equal((await acc("lola@x.org", "2027-01", { accion: "comentar", comentario: "hola" })).status, 403);
    assert.equal((await acc("lola@x.org", "2027-01", { accion: "guardar", campos: { ...n, asunto: "Nuevo" } })).status, 403);
    assert.equal((await acc("esp@x.org", "2027-01", { accion: "comentar", comentario: "los datos están bien" })).status, 200);
    assert.equal((await acc("esp@x.org", "2027-01", { accion: "guardar", campos: { ...n, asunto: "Nuevo" } })).status, 403);
    assert.equal((await acc("beto@x.org", "2027-01", { accion: "guardar", campos: { ...n, asunto: "Nuevo" } })).status, 200);
    assert.equal((await acc("beto@x.org", "2027-01", { accion: "aprobar" })).status, 403);
    assert.equal((await acc("ana@x.org", "2027-01", { accion: "aprobar" })).status, 200);
    assert.equal((await acc("ex@x.org", "2027-01", { accion: "comentar", comentario: "x" })).status, 403);
  });
  test("guardar: solo lo distinto, historial, y sin cambios no hace nada", async () => {
    const n = camposBoletin("Enero 2027");
    const r = await acc("beto@x.org", "2027-01", { accion: "guardar", campos: { ...n, asunto: "Nuevo asunto" }, comentario: "cambié el asunto" });
    assert.equal(r.status, 200);
    assert.deepEqual(r.datos.dec.campos, { asunto: "Nuevo asunto" });
    assert.equal(r.datos.dec.comentarios[0].quien, "Beto");
    assert.equal(r.datos.dec.historial[0].accion, "guardó cambios");
    assert.equal((await acc("beto@x.org", "2027-01", { accion: "guardar", campos: { ...n, asunto: "Nuevo asunto" } })).status, 400, "sin cambios");
    assert.equal((await acc("beto@x.org", "2027-01", { accion: "guardar", campos: { ...n, asunto: "x".repeat(9000) } })).status, 400, "demasiado largo");
    assert.equal((await acc("beto@x.org", "2027-01", { accion: "guardar", campos: { ...n, carta: 5 } })).status, 400, "no es texto");
    assert.equal((await acc("beto@x.org", "malo", { accion: "guardar", campos: n })).status, 400);
    assert.equal((await acc("beto@x.org", "2030-01", { accion: "guardar", campos: n })).status, 404);
  });
  test("aprobar exige que pase la revisión y no se puede aprobar dos veces la misma persona", async () => {
    await ponCoordinacion("rosa@x.org", "Rosa");
    const n = camposBoletin("Enero 2027");
    await acc("beto@x.org", "2027-01", { accion: "guardar", campos: { ...n, carta: "" } });
    const mala = await acc("ana@x.org", "2027-01", { accion: "aprobar" });
    assert.equal(mala.status, 400); assert.match(mala.datos.error, /Carta/);
    await acc("beto@x.org", "2027-01", { accion: "guardar", campos: n });
    assert.equal((await acc("ana@x.org", "2027-01", { accion: "aprobar" })).status, 200);
    assert.equal((await acc("ana@x.org", "2027-01", { accion: "aprobar" })).status, 409, "la misma persona");
    assert.equal(t.mundo.despachos.length, 0, "con una sola aprobación no se escribe nada");
    const r = await acc("rosa@x.org", "2027-01", { accion: "aprobar" });
    assert.equal(r.status, 200);
    assert.equal(r.datos.dec.aprobaciones.length, 2);
    assert.equal((await acc("ana@x.org", "2027-01", { accion: "aprobar" })).status, 409);
  });
  test("la segunda aprobación escribe boletin/<mes>/ con el flujo real y sin nombres ni correos", async () => {
    await ponCoordinacion("rosa@x.org", "Rosa");
    await acc("ana@x.org", "2027-01", { accion: "aprobar" });
    const r = await acc("rosa@x.org", "2027-01", { accion: "aprobar" });
    assert.equal(r.status, 200);
    assert.equal(t.mundo.despachos.length, 1);
    assert.equal(t.mundo.despachos[0].op, "boletin_publicar");
    assert.deepEqual(t.mundo.corridas.map((c) => c.status), [0], t.mundo.corridas[0].salida);
    const f = (k) => new TextDecoder().decode(t.mundo.files.get(k));
    assert.ok(f("boletin/2027-01/index.html").includes("Texto de carta"));
    assert.ok(f("boletin/2027-01/correo.html").includes("[[BAJA_URL]]"));
    const num = JSON.parse(f("boletin/2027-01/numero.json"));
    assert.deepEqual(Object.keys(num).sort(), ["aprobado_en", "asunto", "envio", "id", "previa"]);
    assert.equal(num.envio, "pendiente");
    assert.equal(t.mundo.commits[0], "Equipo: Aprueba el boletín 2027-01");
    for (const k of t.mundo.files.keys()) assert.ok(!/@x\.org|Ana|Rosa/.test(f(k)) || !k.startsWith("boletin/"), "sin nombres en " + k);
    assert.ok(!JSON.stringify(t.mundo.despachos).match(/ana@|rosa@|Ana|Rosa/), "ni en la carga");
  });
  test("el número de prueba registra aprobaciones pero no escribe nada", async () => {
    await ponCoordinacion("rosa@x.org", "Rosa");
    await acc("ana@x.org", "2026-12", { accion: "aprobar" });
    const r = await acc("rosa@x.org", "2026-12", { accion: "aprobar" });
    assert.equal(r.status, 200); assert.equal(r.datos.dec.aprobaciones.length, 2);
    assert.equal(t.mundo.despachos.length, 0);
    assert.equal([...t.mundo.files.keys()].filter((k) => k.startsWith("boletin/")).length, 0);
  });
  test("un cambio guardado borra las aprobaciones y quita lo ya escrito", async () => {
    await ponCoordinacion("rosa@x.org", "Rosa");
    await acc("ana@x.org", "2027-01", { accion: "aprobar" }); await acc("rosa@x.org", "2027-01", { accion: "aprobar" });
    assert.ok(t.mundo.files.has("boletin/2027-01/index.html"));
    const r = await acc("beto@x.org", "2027-01", { accion: "guardar", campos: { ...camposBoletin("Enero 2027"), asunto: "Otro asunto" } });
    assert.equal(r.status, 200); assert.equal(r.datos.borradas, true);
    assert.equal((await dec("ana@x.org", "2027-01")).aprobaciones.length, 0);
    assert.ok(![...t.mundo.files.keys()].some((k) => k.startsWith("boletin/")), "la carpeta se quitó");
    assert.equal(t.mundo.commits.at(-1), "Equipo: Quita el boletín 2027-01");
  });
  test("lo ya enviado no se toca (ni el Worker ni el flujo)", async () => {
    t.mundo.poner("boletin/2027-01/numero.json", JSON.stringify({ id: "2027-01", envio: "enviado" }));
    t.mundo.poner("boletin/2027-01/index.html", "<p>enviado</p>");
    await ponCoordinacion("rosa@x.org", "Rosa");
    await acc("ana@x.org", "2027-01", { accion: "aprobar" });
    const r = await acc("rosa@x.org", "2027-01", { accion: "aprobar" });
    assert.equal(r.status, 409); assert.match(r.datos.error, /ya se envió/);
    assert.equal(t.mundo.despachos.length, 0);
    assert.equal((await dec("ana@x.org", "2027-01")).aprobaciones.length, 1, "no quedó la segunda a medias");
    // y aunque el Worker se equivocara, el flujo se niega
    const d = mkdtempSync(join(tmpdir(), "rvsj-env-"));
    try {
      mkdirSync(join(d, "boletin", "2027-01"), { recursive: true });
      writeFileSync(join(d, "boletin", "plantilla.html"), PLANTILLA);
      writeFileSync(join(d, "boletin", "2027-01", "numero.json"), JSON.stringify({ envio: "enviado" }));
      for (const op of [{ op: "boletin_quitar", id: "2027-01" }, { op: "boletin_publicar", id: "2027-01", campos: camposBoletin("x"), aprobado_en: "2027-01-01T00:00:00Z" }]) {
        const s = spawnSync(process.execPath, [join(RAIZ, "scripts", "equipo_boletin.mjs"), "--raiz", d], { env: { ...process.env, CARGA: JSON.stringify(op) }, encoding: "utf8" });
        assert.notEqual(s.status, 0); assert.match(s.stderr, /ya se envió/);
      }
    } finally { rmSync(d, { recursive: true, force: true }); }
  });
  test("el flujo vuelve a revisar: campos malos, id raro u op desconocida se rechazan", () => {
    const d = mkdtempSync(join(tmpdir(), "rvsj-env-"));
    try {
      mkdirSync(join(d, "boletin"), { recursive: true }); writeFileSync(join(d, "boletin", "plantilla.html"), PLANTILLA);
      const corre = (c) => spawnSync(process.execPath, [join(RAIZ, "scripts", "equipo_boletin.mjs"), "--raiz", d], { env: { ...process.env, CARGA: JSON.stringify(c) }, encoding: "utf8" });
      const ok = { op: "boletin_publicar", id: "2027-01", campos: camposBoletin("x"), aprobado_en: "2027-01-01T00:00:00Z" };
      assert.notEqual(corre({ ...ok, id: "../posts" }).status, 0);
      assert.notEqual(corre({ ...ok, id: "2027-13" }).status, 0);
      assert.notEqual(corre({ ...ok, op: "borrar" }).status, 0);
      assert.notEqual(corre({ ...ok, campos: { ...ok.campos, carta: "" } }).status, 0);
      assert.notEqual(corre({ ...ok, campos: { ...ok.campos, carta: "x".repeat(9000) } }).status, 0);
      assert.notEqual(corre({ ...ok, aprobado_en: "ayer" }).status, 0);
      assert.equal(corre(ok).status, 0);
    } finally { rmSync(d, { recursive: true, force: true }); }
  });
  test("si GitHub no contesta, no queda una decisión a medias", async () => {
    await ponCoordinacion("rosa@x.org", "Rosa");
    await acc("ana@x.org", "2027-01", { accion: "aprobar" });
    t.mundo.falla = "despacho";
    const r = await acc("rosa@x.org", "2027-01", { accion: "aprobar" });
    assert.ok(r.status >= 400);
    assert.equal((await dec("ana@x.org", "2027-01")).aprobaciones.length, 1);
  });
  test("se ve \"pendiente\" mientras el flujo no termina, y \"falla\" pasados 10 minutos", async () => {
    t.mundo.simular = false;
    await ponCoordinacion("rosa@x.org", "Rosa");
    await acc("ana@x.org", "2027-01", { accion: "aprobar" }); await acc("rosa@x.org", "2027-01", { accion: "aprobar" });
    t.env.DB.raw.prepare("DELETE FROM cache").run();
    assert.equal((await dec("ana@x.org", "2027-01")).sync, "pendiente");
    t.env.DB.raw.prepare("UPDATE boletin SET actualizado_en = ? WHERE id = '2027-01'").run(new Date(Date.now() - 11 * 60e3).toISOString());
    assert.equal((await dec("ana@x.org", "2027-01")).sync, "falla");
  });
  test("una persona con el mismo nombre que un voto o aprobación heredada no aprueba dos veces", async () => {
    t.env.DB.raw.prepare("INSERT INTO boletin_aprobaciones (id,email,nombre,fecha) VALUES ('2027-01','heredado:ana','Ana','2026-12-02T00:00:00Z')").run();
    assert.equal((await acc("ana@x.org", "2027-01", { accion: "aprobar" })).status, 409);
  });
  test("los comentarios y el historial del boletín no se mezclan con los de los borradores", async () => {
    await acc("ana@x.org", "2027-01", { accion: "comentar", comentario: "hola boletín" });
    const r = (await t.pedir("ana@x.org", "/api/todo")).datos.dec;
    assert.equal(r.boletin["2027-01"].comentarios.length, 1);
    assert.ok(!Object.keys(r.drafts).some((k) => k.startsWith("boletin:")));
  });
  test("al invitar a alguien con el mismo nombre, sus aprobaciones heredadas pasan a ser suyas", async () => {
    t.env.DB.raw.prepare("INSERT INTO boletin_aprobaciones (id,email,nombre,fecha) VALUES ('2027-01','heredado:rosa','Rosa','2026-12-02T00:00:00Z')").run();
    assert.equal((await t.pedir("ana@x.org", "/api/personas", { metodo: "POST", cuerpo: { email: "rosa@x.org", nombre: "Rosa", roles: ["coordinacion"] } })).status, 200);
    assert.deepEqual(t.env.DB.raw.prepare("SELECT email FROM boletin_aprobaciones WHERE id = '2027-01'").all().map((r) => r.email), ["rosa@x.org"]);
    assert.equal((await acc("rosa@x.org", "2027-01", { accion: "aprobar" })).status, 409, "ya había aprobado");
  });
});
