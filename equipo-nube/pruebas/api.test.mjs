import { test, describe, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { crearEntorno, claims, TOKEN_SECRETO, CF_SECRETO } from "./ayuda.mjs";

let t;
beforeEach(async () => { t = await crearEntorno(); });
afterEach(() => t.restaurar());

describe("identidad", () => {
  test("sin sesión, con firma falsa, vencida, otra aplicación u otro emisor: rechazado", async () => {
    assert.equal((await t.pedir("", "/api/yo", { sinAuth: true })).status, 401);
    const otra = await (await import("./ayuda.mjs")).crearFirmador();
    assert.equal((await t.pedir("", "/api/yo", { jwt: await otra.firmar(claims("ana@x.org")) })).status, 401, "firma de otra llave");
    assert.equal((await t.pedir("", "/api/yo", { jwt: await t.f.firmar(claims("ana@x.org", { exp: 1 })) })).status, 401, "vencida");
    assert.equal((await t.pedir("", "/api/yo", { jwt: await t.f.firmar(claims("ana@x.org", { aud: ["otra"] })) })).status, 401, "aud");
    assert.equal((await t.pedir("", "/api/yo", { jwt: await t.f.firmar(claims("ana@x.org", { iss: "https://malo.cloudflareaccess.com" })) })).status, 401, "iss");
    assert.equal((await t.pedir("", "/api/yo", { jwt: "a.b.c" })).status, 401);
    const sinCorreo = claims("x"); delete sinCorreo.email;
    assert.equal((await t.pedir("", "/api/yo", { jwt: await t.f.firmar(sinCorreo) })).status, 403, "token de servicio");
  });
  test("correo desconocido o quitado: 403 aunque la sesión sea válida", async () => {
    assert.equal((await t.pedir("nadie@x.org", "/api/yo")).status, 403);
    assert.equal((await t.pedir("ex@x.org", "/api/todo")).status, 403);
  });
  test("el correo no distingue mayúsculas", async () => {
    assert.equal((await t.pedir("ANA@X.ORG", "/api/yo")).datos.nombre, "Ana");
  });
  test("/api/yo da permisos según el rol", async () => {
    assert.deepEqual((await t.pedir("lola@x.org", "/api/yo")).datos.permisos, ["ver"]);
    assert.ok((await t.pedir("ana@x.org", "/api/yo")).datos.permisos.includes("programar"));
    assert.ok(!(await t.pedir("ana@x.org", "/api/yo")).datos.permisos.includes("verificar_datos"));
  });
  test("peticiones que cambian algo sin X-RVSJ o desde otro origen: rechazadas", async () => {
    const c = { accion: "comentar", comentario: "hola" };
    assert.equal((await t.pedir("ana@x.org", "/api/borradores/01-carrusel/accion", { metodo: "POST", cuerpo: c, cabeceras: { "X-RVSJ": "0" } })).status, 403);
    assert.equal((await t.pedir("ana@x.org", "/api/borradores/01-carrusel/accion", { metodo: "POST", cuerpo: c, cabeceras: { Origin: "https://malo.example" } })).status, 403);
    assert.equal((await t.pedir("ana@x.org", "/api/borradores/01-carrusel/accion", { metodo: "POST", cuerpo: c, cabeceras: { Origin: "https://equipo.riovivosanjuan.org" } })).status, 200);
  });
});

describe("roles", () => {
  const acc = (email, id, cuerpo) => t.pedir(email, `/api/borradores/${id}/accion`, { metodo: "POST", cuerpo });
  const MATRIZ = [
    // acción, cuerpo, [lectura, revision, especialista, coordinacion] → estado esperado
    ["comentar", { accion: "comentar", comentario: "hola" }, [403, 200, 200, 200]],
    ["editar texto", { accion: "guardar", caption: "Otro texto #RíoVivo" }, [403, 200, 403, 200]],
    ["cambiar fecha", { accion: "guardar", publish_at: "2026-12-22T10:00" }, [403, 403, 403, 200]],
    ["cambiar collab", { accion: "guardar", collaborators: ["wwf_mexico"] }, [403, 403, 403, 200]],
    ["verificar datos", { accion: "verificar" }, [403, 403, 200, 403]],
    ["aprobar", { accion: "aprobar" }, [403, 403, 403, 200]],
    ["en espera", { accion: "espera" }, [403, 403, 403, 200]],
    ["rechazar", { accion: "rechazar" }, [403, 403, 403, 200]],
    ["aprobar a mano", { accion: "a_mano" }, [403, 403, 403, 200]],
    ["marcar publicado a mano", { accion: "ya_publicado" }, [403, 403, 403, 200]],
  ];
  for (const [nombre, cuerpo, esperado] of MATRIZ) {
    test(nombre, async () => {
      for (const [i, email] of ["lola@x.org", "beto@x.org", "esp@x.org", "ana@x.org"].entries()) {
        await t.restaurar(); t = await crearEntorno();
        const r = await acc(email, "01-carrusel", cuerpo);
        assert.equal(r.status, esperado[i], `${email}: ${JSON.stringify(r.datos).slice(0, 150)}`);
      }
    });
  }
  test("votar: solo revisión y coordinación; ver personas y actividad: solo coordinación", async () => {
    const v = { historia: "S1-historia" };
    for (const [email, st] of [["lola@x.org", 403], ["esp@x.org", 403], ["beto@x.org", 200], ["ana@x.org", 200]]) assert.equal((await t.pedir(email, "/api/votos/serie", { metodo: "PUT", cuerpo: v })).status, st, email);
    for (const [email, st] of [["lola@x.org", 403], ["beto@x.org", 403], ["esp@x.org", 403], ["ana@x.org", 200]]) {
      assert.equal((await t.pedir(email, "/api/personas")).status, st, email);
      assert.equal((await t.pedir(email, "/api/actividad")).status, st, email);
    }
  });
  test("todos pueden leer", async () => {
    for (const e of ["lola@x.org", "beto@x.org", "esp@x.org", "ana@x.org"]) {
      const r = await t.pedir(e, "/api/todo"); assert.equal(r.status, 200); assert.equal(r.datos.borradores.length, 4);
    }
  });
  test("una persona con dos roles suma permisos", async () => {
    t.env.DB.raw.prepare("UPDATE personas SET roles = ? WHERE email = 'esp@x.org'").run(JSON.stringify(["especialista", "revision"]));
    assert.equal((await acc("esp@x.org", "01-carrusel", { accion: "guardar", caption: "Nuevo #RíoVivo" })).status, 200);
    assert.equal((await acc("esp@x.org", "01-carrusel", { accion: "verificar" })).status, 200);
  });
  test("el formulario completo de un revisor no cambia lo que no le toca", async () => {
    // la página manda todos los campos; si fecha y collab no cambian, no hay problema
    const r = await acc("beto@x.org", "01-carrusel", { accion: "guardar", caption: "Cambio #RíoVivo", publish_at: "2026-12-20T12:00", collaborators: [], alt: ["alt", "alt"] });
    assert.equal(r.status, 200);
  });
});

describe("aprobar y programar", () => {
  const acc = (c, email = "ana@x.org", id = "01-carrusel") => t.pedir(email, `/api/borradores/${id}/accion`, { metodo: "POST", cuerpo: c });
  const post = (carpeta) => JSON.parse(Buffer.from(t.mundo.files.get(`posts/${carpeta}/post.json`)).toString());

  test("carrusel: el Worker pide el flujo y el flujo escribe posts/<fecha>-<slug>/ como espera el publicador", async () => {
    const r = await acc({ accion: "aprobar", publish_at: "2026-12-24T09:30", collaborators: ["wwf_mexico"], comentario: "Va" });
    assert.equal(r.status, 200, r.texto);
    assert.equal(t.mundo.despachos.length, 1);
    assert.deepEqual(Object.keys(t.mundo.despachos[0]).sort(), ["alt", "caption", "collaborators", "id", "kind", "n", "op", "publish_at", "slug"]);
    assert.equal(t.mundo.corridas[0].status, 0, t.mundo.corridas[0].salida);
    const f = t.mundo.files, pj = post("2026-12-24-carrusel");
    assert.ok(f.has("posts/2026-12-24-carrusel/slide-01.jpg") && f.has("posts/2026-12-24-carrusel/slide-02.jpg"));
    assert.equal(pj.type, "carousel"); assert.equal(pj.status, "scheduled"); assert.equal(pj.borrador, "01-carrusel");
    assert.equal(pj.publish_at, "2026-12-24T09:30"); assert.deepEqual(pj.collaborators, ["wwf_mexico"]); assert.deepEqual(pj.images, ["slide-01.jpg", "slide-02.jpg"]);
    assert.equal(Buffer.from(f.get("posts/2026-12-24-carrusel/slide-02.jpg")).toString(), "jpg2");
    assert.match(pj.aprobado_en, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
    // nada de personas en el repositorio público: ni en la carga, ni en el post, ni en el mensaje del commit
    const publico = JSON.stringify(t.mundo.despachos) + JSON.stringify(pj) + t.mundo.commits.join();
    assert.ok(!/Ana|ana@x\.org/.test(publico));
    assert.equal(t.mundo.commits[0], "Equipo: Aprueba 01-carrusel");
    const dec = r.datos.dec;
    assert.equal(dec.estado, "aprobado"); assert.equal(dec.publish_at, "2026-12-24T09:30"); assert.equal(dec.sync, undefined);
    assert.equal(dec.comentarios[0].quien, "Ana"); assert.equal(dec.historial[0].quien, "Ana"); assert.equal(dec.historial[0].accion, "aprobar");
    assert.equal(r.datos.posts["carrusel"].status, "scheduled");
  });
  test("Reel: video.mp4 y portada.jpg", async () => {
    const r = await acc({ accion: "aprobar" }, "ana@x.org", "02-reel");
    assert.equal(r.status, 200, r.texto);
    const pj = post("2026-12-20-reel");
    assert.equal(pj.type, "reel"); assert.equal(pj.video, "video.mp4"); assert.equal(pj.cover, "portada.jpg"); assert.equal(pj.share_to_feed, true);
    assert.equal(Buffer.from(t.mundo.files.get("posts/2026-12-20-reel/video.mp4")).length, 1000);
  });
  test("mientras el flujo no termina se ve \"pendiente\"; si pasan 10 minutos, \"falla\"", async () => {
    t.mundo.simular = false;
    let r = await acc({ accion: "aprobar" });
    assert.equal(r.status, 200); assert.equal(r.datos.dec.sync, "pendiente"); assert.equal(t.mundo.despachos.length, 1);
    r = await t.pedir("lola@x.org", "/api/todo"); assert.equal(r.datos.dec.drafts["01-carrusel"].sync, "pendiente");
    t.env.DB.raw.prepare("UPDATE decisiones SET actualizado_en = ?").run(new Date(Date.now() - 11 * 60e3).toISOString());
    r = await t.pedir("lola@x.org", "/api/todo"); assert.equal(r.datos.dec.drafts["01-carrusel"].sync, "falla");
    // el flujo por fin termina
    t.mundo.correr(JSON.stringify(t.mundo.despachos[0])); await t.env.DB.prepare("DELETE FROM cache").run();
    r = await t.pedir("lola@x.org", "/api/todo"); assert.equal(r.datos.dec.drafts["01-carrusel"].sync, undefined);
  });
  test("las reglas de Instagram se repiten en el servidor", async () => {
    const aprobar = (c) => acc({ accion: "aprobar", ...c });
    let r = await aprobar({ caption: "a #1 #2 #3 #4 #5 #6" }); assert.equal(r.status, 400); assert.match(r.datos.error, /hashtags/);
    r = await aprobar({ caption: "Falta [X] aquí" }); assert.equal(r.status, 400); assert.match(r.datos.error, /\[X\]/);
    r = await aprobar({ caption: "x".repeat(2201) }); assert.equal(r.status, 400);
    r = await aprobar({ publish_at: "" }); assert.equal(r.status, 400);
    r = await aprobar({ collaborators: ["a", "b", "c", "d"] }); assert.equal(r.status, 400);
    assert.equal(t.mundo.despachos.length, 0, "no se pidió nada");
  });
  test("poner en espera o rechazar saca de la cola; guardar un aprobado reescribe la carpeta", async () => {
    await acc({ accion: "aprobar" });
    assert.ok(t.mundo.files.has("posts/2026-12-20-carrusel/post.json"));
    await acc({ accion: "guardar", publish_at: "2026-12-21T10:00" });
    assert.ok(!t.mundo.files.has("posts/2026-12-20-carrusel/post.json") && t.mundo.files.has("posts/2026-12-21-carrusel/post.json"));
    const r = await acc({ accion: "espera" });
    assert.equal(r.status, 200); assert.equal(r.datos.dec.estado, "en_espera"); assert.equal(r.datos.dec.sync, undefined);
    assert.ok(![...t.mundo.files.keys()].some((p) => p.startsWith("posts/")), "la carpeta salió de la cola");
    assert.equal(t.mundo.commits.at(-1), "Equipo: Saca de la cola 01-carrusel");
  });
  test("aprobar a mano no escribe en la cola y saca lo que estaba programado; luego se marca como publicado", async () => {
    let r = await acc({ accion: "a_mano" });
    assert.equal(r.status, 200); assert.equal(r.datos.dec.estado, "a_mano"); assert.equal(r.datos.dec.sync, undefined);
    assert.ok(![...t.mundo.files.keys()].some((p) => p.startsWith("posts/")), "a mano no entra a la cola");
    await acc({ accion: "guardar", caption: "Otro texto #RíoVivo" });
    assert.ok(![...t.mundo.files.keys()].some((p) => p.startsWith("posts/")), "guardar un 'a mano' tampoco la programa");
    await acc({ accion: "aprobar" });
    assert.ok([...t.mundo.files.keys()].some((p) => p.startsWith("posts/")));
    r = await acc({ accion: "a_mano" });
    assert.equal(r.datos.dec.estado, "a_mano"); assert.equal(r.datos.dec.sync, undefined);
    assert.ok(![...t.mundo.files.keys()].some((p) => p.startsWith("posts/")), "pasar a mano saca la carpeta de la cola");
    r = await acc({ accion: "ya_publicado" });
    assert.equal(r.status, 200); assert.equal(r.datos.dec.estado, "publicado_mano");
    assert.deepEqual(r.datos.dec.historial.map((h) => h.accion).slice(-2), ["a_mano", "ya_publicado"]);
  });
  test("un Reel hecho con el celular (NN-ugc-…) no entra a la cola: solo se aprueba a mano", async () => {
    const r = await acc({ accion: "aprobar" }, "ana@x.org", "03-ugc-perrito");
    assert.equal(r.status, 400); assert.match(r.datos.error, /a mano/);
    assert.ok(![...t.mundo.files.keys()].some((p) => p.startsWith("posts/")));
    assert.equal((await acc({ accion: "a_mano" }, "ana@x.org", "03-ugc-perrito")).datos.dec.estado, "a_mano");
  });
  test("aprobar a mano revisa el texto igual que aprobar", async () => {
    const r = await acc({ accion: "a_mano", caption: "a #1 #2 #3 #4 #5 #6" });
    assert.equal(r.status, 400); assert.match(r.datos.error, /hashtags/);
  });
  test("una propuesta de serie no se aprueba a mano", async () => {
    assert.equal((await acc({ accion: "a_mano" }, "ana@x.org", "S1-historia")).status, 400);
  });
  test("si la sacada de la cola no ocurre, la página lo dice en vez de aparentar que está en espera", async () => {
    await acc({ accion: "aprobar" });
    t.mundo.simular = false;
    await acc({ accion: "rechazar" });
    t.env.DB.raw.prepare("UPDATE decisiones SET actualizado_en = ?").run(new Date(Date.now() - 11 * 60e3).toISOString());
    const r = await t.pedir("lola@x.org", "/api/todo");
    assert.equal(r.datos.dec.drafts["01-carrusel"].estado, "rechazado"); assert.equal(r.datos.dec.drafts["01-carrusel"].sync, "falla");
  });
  test("lo ya publicado no se toca (ni el flujo lo permite)", async () => {
    t.mundo.poner("posts/2026-12-15-carrusel/post.json", JSON.stringify({ status: "published", permalink: "https://www.instagram.com/p/x/" }));
    const r = await acc({ accion: "aprobar" });
    assert.equal(r.status, 409);
    const c = await acc({ accion: "comentar", comentario: "gracias" }, "beto@x.org");
    assert.equal(c.status, 200, "comentar sí");
    t.mundo.correr(JSON.stringify({ op: "aprobar", id: "01-carrusel", slug: "carrusel", kind: "carrusel", n: 2, publish_at: "2026-12-30T10:00", caption: "x", alt: [], collaborators: [] }));
    assert.notEqual(t.mundo.corridas.at(-1).status, 0, "el flujo se niega aunque el Worker se equivoque");
    assert.ok(t.mundo.files.has("posts/2026-12-15-carrusel/post.json"));
  });
  test("una propuesta de serie no se aprueba", async () => {
    assert.equal((await acc({ accion: "aprobar" }, "ana@x.org", "S1-historia")).status, 400);
  });
  test("si GitHub no responde no queda ninguna decisión a medias", async () => {
    for (const falla of ["gh", "despacho"]) {
      await t.restaurar(); t = await crearEntorno();
      t.mundo.falla = falla;
      const r = await acc({ accion: "aprobar", comentario: "va" });
      assert.ok(r.status >= 400, falla);
      assert.equal(t.env.DB.raw.prepare("SELECT count(*) n FROM decisiones").get().n, 0);
      assert.equal(t.env.DB.raw.prepare("SELECT count(*) n FROM comentarios").get().n, 0);
    }
  });
  test("comentar y revisar datos funcionan aunque GitHub no conteste", async () => {
    t.mundo.falla = "gh";
    assert.equal((await acc({ accion: "comentar", comentario: "hola" }, "beto@x.org")).status, 200);
    assert.equal((await acc({ accion: "verificar" }, "esp@x.org")).status, 200);
    assert.ok((await acc({ accion: "aprobar" })).status >= 400, "aprobar sí necesita a GitHub");
  });
  test("si el flujo no existe en la rama, se avisa", async () => {
    t.mundo.sinFlujo = true;
    const r = await acc({ accion: "aprobar" });
    assert.equal(r.status, 409); assert.match(r.datos.error, /flujo de aprobación/);
  });
  test("nombres de borrador raros no llegan a GitHub", async () => {
    t.env.DB.raw.prepare("UPDATE borradores SET slug = '../../.github/workflows/x' WHERE id = '01-carrusel'").run();
    const r = await acc({ accion: "aprobar" });
    assert.ok(r.status >= 400); assert.equal(t.mundo.despachos.length, 0);
  });
});

describe("datos verificados", () => {
  test("la especialista verifica; si después cambia el texto, hay que volver a verificar", async () => {
    const acc = (e, c) => t.pedir(e, "/api/borradores/01-carrusel/accion", { metodo: "POST", cuerpo: c });
    let r = await acc("esp@x.org", { accion: "verificar" });
    assert.equal(r.datos.dec.datos_verificados.quien, "Elena");
    r = await acc("beto@x.org", { accion: "guardar", caption: "Texto cambiado #RíoVivo" });
    assert.equal(r.datos.dec.datos_verificados, undefined);
    assert.match(r.datos.nota, /volver a revisar/);
    r = await acc("esp@x.org", { accion: "verificar" });
    r = await acc("esp@x.org", { accion: "quitar_verificacion" });
    assert.equal(r.datos.dec.datos_verificados, undefined);
  });
  test("coordinación puede aprobar sin verificación (la página solo avisa)", async () => {
    assert.equal((await t.pedir("ana@x.org", "/api/borradores/01-carrusel/accion", { metodo: "POST", cuerpo: { accion: "aprobar" } })).status, 200);
  });
});

describe("votos", () => {
  test("voz: de 1 a 3 voces válidas; cambiar el voto lo reemplaza", async () => {
    const v = (cuerpo) => t.pedir("beto@x.org", "/api/votos/voz", { metodo: "PUT", cuerpo });
    assert.equal((await v({ voces: [] })).status, 400);
    assert.equal((await v({ voces: ["v1", "v2", "v3", "v4"] })).status, 400);
    assert.equal((await v({ voces: ["nada"] })).status, 400);
    assert.equal((await v({ voces: ["v1", "v2"], comentario: "me gustan" })).status, 200);
    const r = await v({ voces: ["v3"] });
    assert.equal(r.datos.votos.length, 1); assert.deepEqual(r.datos.votos[0].voces, ["v3"]); assert.equal(r.datos.votos[0].mio, true); assert.equal(r.datos.votos[0].quien, "Beto");
  });
  test("serie: una historia por persona; las demás personas ven quién votó pero no correos", async () => {
    await t.pedir("beto@x.org", "/api/votos/serie", { metodo: "PUT", cuerpo: { historia: "S2-otra", comentario: "esta" } });
    await t.pedir("ana@x.org", "/api/votos/serie", { metodo: "PUT", cuerpo: { historia: "S1-historia" } });
    assert.equal((await t.pedir("ana@x.org", "/api/votos/serie", { metodo: "PUT", cuerpo: { historia: "no-existe" } })).status, 400);
    const r = await t.pedir("lola@x.org", "/api/todo");
    const vs = r.datos.dec.serie.votos;
    assert.equal(vs.length, 2); assert.ok(vs.every((x) => !x.mio)); assert.ok(!r.texto.includes("@x.org"), "no se envían correos al navegador");
  });
});

describe("personas", () => {
  const inv = (cuerpo) => t.pedir("ana@x.org", "/api/personas", { metodo: "POST", cuerpo });
  test("invitar: entra a la API, queda en la lista de Access y en el historial", async () => {
    assert.equal((await t.pedir("nueva@x.org", "/api/yo")).status, 403);
    const r = await inv({ email: " Nueva@X.org ", nombre: "Nina", roles: ["revision"] });
    assert.equal(r.status, 200, r.texto); assert.equal(r.datos.aviso, "");
    assert.ok(t.mundo.cf.correos.includes("nueva@x.org"));
    assert.equal((await t.pedir("nueva@x.org", "/api/yo")).datos.nombre, "Nina");
    const act = await t.pedir("ana@x.org", "/api/actividad");
    assert.ok(act.datos.actividad.some((a) => a.accion === "invitar" && a.nombre === "Ana"));
  });
  test("datos no válidos", async () => {
    assert.equal((await inv({ email: "sinarroba", nombre: "N", roles: ["lectura"] })).status, 400);
    assert.equal((await inv({ email: "a@b.co", nombre: "", roles: ["lectura"] })).status, 400);
    assert.equal((await inv({ email: "a@b.co", nombre: "N", roles: [] })).status, 400);
    assert.equal((await inv({ email: "a@b.co", nombre: "N", roles: ["jefa"] })).status, 400);
  });
  test("quitar: pierde el acceso al instante, sale de Access y se cierran sus sesiones", async () => {
    await inv({ email: "nueva@x.org", nombre: "Nina", roles: ["revision"] });
    assert.equal((await t.pedir("nueva@x.org", "/api/todo")).status, 200);
    const r = await t.pedir("ana@x.org", "/api/personas/nueva%40x.org", { metodo: "DELETE" });
    assert.equal(r.status, 200, r.texto);
    assert.equal((await t.pedir("nueva@x.org", "/api/todo")).status, 403, "con una sesión que aún no vence");
    assert.ok(!t.mundo.cf.correos.includes("nueva@x.org")); assert.deepEqual(t.mundo.cf.revocados, ["nueva@x.org"]);
  });
  test("si Cloudflare falla, igual pierde el acceso a la API y se avisa", async () => {
    t.mundo.falla = "cf";
    const r = await t.pedir("ana@x.org", "/api/personas/beto%40x.org", { metodo: "DELETE" });
    assert.equal(r.status, 200); assert.match(r.datos.aviso, /Cloudflare/);
    assert.equal((await t.pedir("beto@x.org", "/api/todo")).status, 403);
  });
  test("no se puede quitar a la última coordinación ni uno a sí mismo", async () => {
    assert.equal((await t.pedir("ana@x.org", "/api/personas/ana%40x.org", { metodo: "DELETE" })).status, 400);
    assert.equal((await t.pedir("ana@x.org", "/api/personas/ana%40x.org", { metodo: "PATCH", cuerpo: { roles: ["revision"] } })).status, 400);
  });
  test("cambiar roles", async () => {
    await t.pedir("ana@x.org", "/api/personas/lola%40x.org", { metodo: "PATCH", cuerpo: { roles: ["revision"] } });
    assert.equal((await t.pedir("lola@x.org", "/api/borradores/01-carrusel/accion", { metodo: "POST", cuerpo: { accion: "comentar", comentario: "ya puedo" } })).status, 200);
  });
  test("lo que alguien hizo antes con su nombre escrito a mano pasa a ser suyo al invitarla", async () => {
    const db = t.env.DB.raw;
    db.prepare("INSERT INTO votos VALUES ('serie','heredado:mario','Mario','{\"historia\":\"S2-otra\"}','', '2026-12-10T00:00:00Z')").run();
    db.prepare("INSERT INTO comentarios (draft_id,email,nombre,texto,fecha) VALUES ('01-carrusel',NULL,'Mario','viejo','2026-12-10T00:00:00Z')").run();
    await inv({ email: "mario@x.org", nombre: "Mario", roles: ["revision"] });
    assert.equal(db.prepare("SELECT email FROM votos WHERE nombre='Mario'").get().email, "mario@x.org");
    assert.equal(db.prepare("SELECT email FROM comentarios WHERE nombre='Mario'").get().email, "mario@x.org");
    assert.equal((await t.pedir("mario@x.org", "/api/todo")).datos.dec.serie.votos[0].mio, true);
  });
});

describe("archivos", () => {
  test("media: rango para el video, rutas raras no", async () => {
    let r = await t.pedir("lola@x.org", "/api/media/02-reel/v.mp4", { cabeceras: { Range: "bytes=10-19" } });
    assert.equal(r.status, 206); assert.equal(r.headers.get("Content-Range"), "bytes 10-19/1000"); assert.equal(r.texto, "0123456789");
    r = await t.pedir("lola@x.org", "/api/media/01-carrusel/01.jpg"); assert.equal(r.status, 200); assert.equal(r.headers.get("Content-Type"), "image/jpeg");
    assert.equal((await t.pedir("lola@x.org", "/api/media/..%2Fconfig/voces.json")).status, 404);
    assert.equal((await t.pedir("lola@x.org", "/api/media/01-carrusel/..")).status, 404);
    assert.equal((await t.pedir("lola@x.org", "/api/media/01-carrusel/otro.txt")).status, 404);
    assert.equal((await t.pedir("", "/api/media/01-carrusel/01.jpg", { sinAuth: true })).status, 401);
  });
  test("las llaves nunca salen del Worker", async () => {
    await t.pedir("ana@x.org", "/api/borradores/01-carrusel/accion", { metodo: "POST", cuerpo: { accion: "aprobar" } });
    for (const [email, ruta] of [["ana@x.org", "/api/yo"], ["ana@x.org", "/api/todo"], ["ana@x.org", "/api/personas"], ["ana@x.org", "/api/actividad"], ["ana@x.org", "/api/config/voces"], ["ana@x.org", "/api/config/historias"]]) {
      const r = await t.pedir(email, ruta);
      assert.ok(!r.texto.includes(TOKEN_SECRETO) && !r.texto.includes(CF_SECRETO) && !/github_pat_/.test(r.texto), ruta);
    }
    t.mundo.falla = "despacho";
    const e = await t.pedir("ana@x.org", "/api/borradores/02-reel/accion", { metodo: "POST", cuerpo: { accion: "aprobar" } });
    assert.ok(!e.texto.includes(TOKEN_SECRETO), "ni en los errores");
  });
  test("fuera de /api se sirve la página", async () => {
    const worker = (await import("../worker/index.js")).default;
    assert.equal(await (await worker.fetch(new Request("https://equipo.riovivosanjuan.org/"), t.env)).text(), "pagina");
  });
});

describe("reporte de aprendizaje", () => {
  test("se abre en el Worker con la llave privada y llega ya descifrado", async () => {
    const { webcrypto: c } = await import("node:crypto");
    const par = await c.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
    const eph = await c.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
    const bits = await c.subtle.deriveBits({ name: "ECDH", public: par.publicKey }, eph.privateKey, 256);
    const hk = await c.subtle.importKey("raw", bits, "HKDF", false, ["deriveKey"]);
    const te = new TextEncoder();
    const k = await c.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: te.encode("rvsj-aprendizaje"), info: te.encode("v1") }, hk, { name: "AES-GCM", length: 256 }, false, ["encrypt"]);
    const iv = c.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await c.subtle.encrypt({ name: "AES-GCM", iv }, k, te.encode(JSON.stringify({ generado: "2026-12-15 07:20", posts_analizados: 3 }))));
    const epub = new Uint8Array(await c.subtle.exportKey("raw", eph.publicKey));
    t.mundo.raw = Buffer.concat([epub, iv, ct]);
    t.env.APRENDIZAJE_PRIVADA = Buffer.from(await c.subtle.exportKey("pkcs8", par.privateKey)).toString("base64");
    const r = await t.pedir("lola@x.org", "/api/aprendizaje");
    assert.equal(r.status, 200, r.texto); assert.equal(r.datos.posts_analizados, 3);
    t.env.APRENDIZAJE_PRIVADA = Buffer.from(await c.subtle.exportKey("pkcs8", (await c.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])).privateKey)).toString("base64");
    assert.equal((await t.pedir("lola@x.org", "/api/aprendizaje")).status, 409, "con otra llave: mensaje claro");
    t.mundo.raw = null;
    assert.equal((await t.pedir("lola@x.org", "/api/aprendizaje")).status, 404);
  });
});

describe("el formulario completo", () => {
  test("quien solo puede comentar no cambia nada aunque la página mande los campos limpiados", async () => {
    t.env.DB.raw.prepare("UPDATE borradores SET caption = ?, alt = ? WHERE id = '01-carrusel'").run("Texto con espacios \n\n", JSON.stringify(["a "]));
    const r = await t.pedir("esp@x.org", "/api/borradores/01-carrusel/accion", {
      metodo: "POST", cuerpo: { accion: "comentar", comentario: "Los datos están bien", caption: "Texto con espacios", alt: ["a", ""], publish_at: "2026-12-20T12:00", collaborators: [] } });
    assert.equal(r.status, 200, r.texto);
    assert.equal(r.datos.dec.caption, undefined, "sin cambios guardados");
  });
  test("lectura no puede guardar, ni siquiera sin cambios (no deja huella en el historial)", async () => {
    const r = await t.pedir("lola@x.org", "/api/borradores/01-carrusel/accion", { metodo: "POST", cuerpo: { accion: "guardar", caption: "Texto bueno #RíoVivo", alt: ["alt", "alt"], publish_at: "2026-12-20T12:00", collaborators: [] } });
    assert.equal(r.status, 403);
    assert.equal(t.env.DB.raw.prepare("SELECT count(*) n FROM historial").get().n, 0);
  });
});
