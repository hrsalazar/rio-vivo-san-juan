// El contador: el juego solo manda lo permitido, una vez por pestaña, y el servicio solo suma totales.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
globalThis.location ??= { hostname: "localhost" };
globalThis.sessionStorage ??= { getItem() {}, setItem() {} };
const { cuenta, debeContar, SERVICIO } = await import("../js/cuenta.js");
const servicio = (await import("../../contador/worker.js")).default;

const guarda = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
const nav = (gpc = false) => { const v = []; return { enviados: v, globalPrivacyControl: gpc, sendBeacon: (u) => (v.push(u), true) }; };
const S = "https://rio-cuenta.prueba.workers.dev";

test("apagado mientras no hay dirección del servicio", () => {
  assert.match(SERVICIO, /^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/); // la dirección real, sin diagonal final
  for (const f of ["a.html", "b.html", "c.html", "cuentas.html"]) assert.ok(readFileSync(new URL(`../${f}`, import.meta.url), "utf8").includes(`connect-src 'self' ${SERVICIO};`), f);
  const n = nav();
  assert.equal(cuenta("a", "abre", { servicio: "", host: "riovivosanjuan.org", nav: n, guarda: guarda() }), false);
  assert.equal(n.enviados.length, 0);
});

test("solo cuenta en el sitio real, con valores conocidos y sin la señal de privacidad", () => {
  const base = { servicio: S, host: "riovivosanjuan.org", nav: nav() };
  assert.ok(debeContar("b", "pasa", base));
  assert.ok(!debeContar("b", "pasa", { ...base, host: "localhost" }));
  assert.ok(!debeContar("b", "pasa", { ...base, nav: nav(true) }));
  assert.ok(!debeContar("d", "pasa", base));
  assert.ok(!debeContar("a", "nombre", base));
});

test("cada momento se manda una vez por pestaña y sin nada más que el juego y el momento", () => {
  const n = nav(), g = guarda(), op = { servicio: S, host: "riovivosanjuan.org", nav: n, guarda: g };
  cuenta("c", "juega", op); cuenta("c", "juega", op); cuenta("c", "pasa", op);
  assert.deepEqual(n.enviados, [`${S}/c?j=c&m=juega`, `${S}/c?j=c&m=pasa`]);
});

test("si el navegador no deja guardar ni mandar, el juego sigue", () => {
  const malo = { getItem() { throw new Error("no"); } };
  assert.equal(cuenta("a", "abre", { servicio: S, host: "riovivosanjuan.org", nav: nav(), guarda: malo }), false);
});

// una base D1 de mentira sobre SQLite, con la misma tabla
function base() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("../../contador/esquema.sql", import.meta.url), "utf8"));
  const sql = (q) => q.replace(/\?(\d)/g, "?");
  return { db, prepare: (q) => ({ bind: (...a) => ({ run: async () => db.prepare(sql(q)).run(...a), all: async () => ({ results: db.prepare(sql(q)).all(...a) }) }) }) };
}
const manda = (env, q, origen = "https://riovivosanjuan.org") => servicio.fetch(new Request(`https://x.dev/c?${q}`, { method: "POST", headers: { Origin: origen } }), env);

test("el servicio suma por juego y momento, e ignora lo ajeno", async () => {
  const DB = base(), env = { DB };
  for (const q of ["j=a&m=abre", "j=a&m=abre", "j=b&m=pasa", "j=z&m=abre", "j=a&m=correo"]) assert.equal((await manda(env, q)).status, 204);
  assert.equal((await manda(env, "j=c&m=abre", "https://otro.sitio")).status, 204);
  const r = await servicio.fetch(new Request("https://x.dev/totales"), env), t = await r.json();
  assert.equal(t.totales.a.abre, 2); assert.equal(t.totales.b.pasa, 1); assert.equal(t.totales.c.abre, 0);
  assert.equal(DB.db.prepare("SELECT COUNT(*) AS n FROM cuentas").get().n, 2);
  assert.deepEqual(Object.keys(DB.db.prepare("SELECT * FROM cuentas").get()), ["dia", "juego", "momento", "n"]); // nada más se guarda
  assert.equal(r.headers.get("access-control-allow-origin"), "https://riovivosanjuan.org");
});

test("los totales se pueden pedir desde una fecha, y lo demás no existe", async () => {
  const DB = base(), env = { DB };
  DB.db.exec("INSERT INTO cuentas VALUES ('2026-12-01','a','juega',5), ('2026-12-20','a','juega',3)");
  const t = await (await servicio.fetch(new Request("https://x.dev/totales?desde=2026-12-10"), env)).json();
  assert.equal(t.totales.a.juega, 3);
  const mal = await (await servicio.fetch(new Request("https://x.dev/totales?desde=1;DROP"), env)).json();
  assert.equal(mal.totales.a.juega, 8);
  assert.equal((await servicio.fetch(new Request("https://x.dev/otra"), env)).status, 404);
});
