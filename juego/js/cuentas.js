// La página del equipo para comparar los tres juegos con los totales del contador.
import { SERVICIO, JUEGOS } from "./cuenta.js";
const $ = (s) => document.querySelector(s);
const NOMBRES = { a: "Río vivo", b: "Sé la gota", c: "Ábrele paso al río" };
const pct = (x, de) => (de ? `${Math.round((100 * x) / de)} %` : "—");
// cada fila: qué se cuenta, y de qué total sale el porcentaje
const FILAS = [
  ["Abrieron el juego", (t) => t.abre, () => ""],
  ["Tocaron «Jugar»", (t) => t.juega, (t) => pct(t.juega, t.abre)],
  ["Entendieron el principio (terminaron la guía)", (t) => t.aprende, (t) => pct(t.aprende, t.juega)],
  ["Llegaron al final", (t) => t.termina, (t) => pct(t.termina, t.juega)],
  ["Pasaron el río a alguien", (t) => t.pasa, (t) => pct(t.pasa, t.termina)],
  ["Llegaron por un río que les mandaron", (t) => t.llega, (t) => (t.juega ? `${(10 * t.llega / t.juega).toFixed(1)} por cada 10 que juegan` : "—")],
];
const td = (texto, clase = "") => Object.assign(document.createElement("td"), { textContent: texto, className: clase });

async function carga() {
  const caja = $("#tabla");
  if (!SERVICIO) return void (caja.innerHTML = "<p>El contador todavía no está encendido.</p>");
  const dias = Number($("#desde").value);
  const desde = dias ? new Date(Date.now() - dias * 864e5).toISOString().slice(0, 10) : "";
  try {
    const r = await fetch(`${SERVICIO}/totales${desde ? `?desde=${desde}` : ""}`, { cache: "no-store" });
    const { totales } = await r.json();
    const tabla = document.createElement("table"), cab = tabla.createTHead().insertRow();
    cab.append(Object.assign(document.createElement("th"), { textContent: "" }));
    for (const j of JUEGOS) cab.append(Object.assign(document.createElement("th"), { textContent: NOMBRES[j], scope: "col" }));
    const cuerpo = tabla.createTBody();
    for (const [nombre, cuantos, cuanto] of FILAS) {
      const f = cuerpo.insertRow();
      f.append(Object.assign(document.createElement("th"), { textContent: nombre, scope: "row" }));
      for (const j of JUEGOS) { const c = td(String(cuantos(totales[j]))); const p = cuanto(totales[j]); if (p) c.append(Object.assign(document.createElement("small"), { textContent: p })); f.append(c); }
    }
    caja.replaceChildren(tabla);
  } catch { caja.innerHTML = "<p>No se pudo leer el contador. Prueba más tarde.</p>"; }
}
$("#desde").onchange = carga;
carga();
