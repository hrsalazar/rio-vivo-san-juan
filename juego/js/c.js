// Versión C · Ábrele paso al río: trazas el camino en un valle, el agua baja de verdad, y lo que dejas le llega a alguien.
import { Partida, NIVELES, DT, SALIDA, VECINO } from "./cauce.js";
import { Valle } from "./valle.js";
import * as Arte from "./arte.js";
import { calidadAuto, calma } from "./escena.js";
import { $, nodo, dice, calla, ficha, cierraFicha, adivina, cargaDatos, sonido, llegada, pasar, abierta, portada, mano, sabeJugar, cuenta } from "./ui.js";
const PIXI = window.PIXI, gsap = window.gsap;

const recibido = llegada("c");
const entrada = recibido || { sucio: 0, aceite: 0, personas: 1, quien: 0, rio: (Math.random() * 0xffffff) | 0, frase: 0 };
const datos = cargaDatos(), lienzo = $("#escena");
const app = new PIXI.Application(), dpr = Math.min(window.devicePixelRatio || 1, 2);
try { await app.init({ resizeTo: lienzo, preference: "webgl", antialias: false, resolution: dpr, autoDensity: true, background: "#bfe6f5", powerPreference: "high-performance" }); } catch (e) {
  $("#de").textContent = "Este teléfono no pudo dibujar el río."; $("#frase").textContent = "Prueba con otro navegador u otro teléfono."; throw e;
}
app.canvas.setAttribute("aria-hidden", "true"); lienzo.append(app.canvas);
const mundo = new PIXI.Container(), cosas = new PIXI.Container(), aire = new PIXI.Container(), valle = new Valle(app);
cosas.sortableChildren = true;
mundo.addChild(valle.cielo, valle.terreno, cosas, aire); app.stage.addChild(mundo);
const esc = { t: 0 }, vigila = calidadAuto(app, esc, dpr);

const medir = () => { valle.tamano(app.screen.width, app.screen.height); acomoda(); };
// pone algo de pie en el valle: o.w = { x, y, h (altura), k (tamaño) }
function coloca(o, x = o.w.x, y = o.w.y, h = o.w.h) {
  Object.assign(o.w, { x, y, h }); const q = valle.ve(x, y, h), e = q.s * o.w.k;
  o.position.set(q.x, q.y); o.scale.set(e * (o.w.de || 1), e);
}

// ---- estado
let p, n = 0, jugando = false, terminado = false, empezado = false, agua = { sucio: entrada.sucio, aceite: entrada.aceite };
let arbol, lluvia = null, matas = [], peces = [], botella = null, guia = null, flecha = null, vida = 0, gente = null, globo = null, letreros = [], tarea = -1, celebra = 0, quieto = 0, previo = 0;

function monta(i) {
  mano.quita(); n = i; p = new Partida(i, i === 0 || NIVELES[i].llega ? agua : { sucio: 0, aceite: 0 }, (entrada.rio % 9973) + i);
  const N = p.nivel, t = p.tierra;
  terminado = false; calla(); vida = 0.2; guia = flecha = null; tarea = -1; celebra = 0; arbol = null;
  cosas.removeChildren().forEach((c) => c.destroy({ children: true })); aire.removeChildren().forEach((c) => { gsap.killTweensOf(c); c.destroy({ children: true }); });
  botella?.remove(); botella = null; peces = [];
  matas = []; lluvia = null;
  valle.u.uniforms.uLluvia = N.lluvia ? 1 : 0; valle.u.uniforms.uFuente = N.entra ? N.entra[0][0] : -900; valle.u.update();
  for (const [x0, y0, x1, y1] of N.entra || []) t.cerca(x0, y0, x1, y1, 50, (k) => { t.humeda[k] = agua.sucio > 0.35 && (N.llega || N.humedal) ? 0 : 0.6; });
  // ---- lo que está de pie en el valle
  const planta = (o, x, y, k = 1, h = 0) => { o.w = { x, y, h, k }; o.zIndex = y; o.eventMode = "none"; cosas.addChild(o); return o; };
  const pon = (tx, x, y, k = 1, ay = 0.9, h = 0) => planta(Arte.sprite(tx, 0.5, ay), x, y, k / 2, h); // los dibujos están al doble
  const r = Arte.azar(90 + i * 7);
  for (let k = 0; k < 18; k++) { const x = 60 + r() * r() * 900, o = Arte.arbol(1, k); planta(o, k % 2 ? 720 + x : -x, 330 + r() * 1050, 0.45 + r() * 0.3); }
  for (let k = 0; k < 46; k++) { const x = -420 + r() * 1560, y = 300 + r() * 1150; if (t.en(Math.max(0, Math.min(719, x)), y) > 0.95 && !N.piedras.some(([x0, y0, x1, y1, q]) => x > x0 - q && x < x1 + q && y > y0 - q && y < y1 + q + 20)) matas.push(pon(Arte.matita(k % 3), x, y, 0.8 + r() * 0.5)); }
  const a = N.arbol;
  if (a) { arbol = Arte.arbol(1, i + 2); arbol.dormir(); arbol.hojas.forEach((h) => h.scale.set(0)); planta(arbol, ...N.arbolEn); arbol.visto = 0; }
  const tubo = (pts, grueso, color, brillo) => {
    const g = new PIXI.Graphics(); g.zIndex = Math.min(...pts.map((q) => q[1])); g.eventMode = "none"; cosas.addChild(g);
    g.dibuja = () => { const q = pts.map(([x, y]) => valle.ve(x, y, 7)); g.clear(); for (const [w, col, dy] of [[grueso * 1.25, 0x2d3a44, 2], [grueso, color, 0], [grueso * 0.28, brillo, -grueso * 0.13]]) { g.moveTo(q[0].x, q[0].y + dy * q[0].s); for (const u of q.slice(1)) g.lineTo(u.x, u.y + dy * u.s); g.stroke({ width: w * q[1].s, color: col, cap: "round", join: "round" }); } };
  };
  if (N.pueblo) {
    tubo(N.tubo, 22, 0x7b8791, 0xd0d8de);
    N.casas.forEach(([x, y, k], j) => { const s = pon(Arte.cocina(), x, y, k * 1.05, 0.9); if (j % 2) s.tint = 0xd8ecff; });
    if (N.pueblo.aceite) {
      botella = nodo("button", { type: "button", className: "causa botella" }, nodo("img", { src: Arte.icono("botella"), alt: "" }));
      botella.setAttribute("aria-label", "Guardar el aceite usado en una botella");
      [botella.mx, botella.my] = N.botellaEn; botella.mh = 20;
      botella.onclick = () => { p.botella = true; botella.classList.add("resuelta"); botella.disabled = true; sonido.nota(); dice("Aceite en la botella, no en el fregadero. ¡Gracias!", 4.5); };
      $("#causas").append(botella);
    }
  }
  if (N.planta) { tubo(N.tuboLimpio, 22, 0x0b3cb4, 0x4f8dff); pon(Arte.planta(), ...N.plantaEn); }
  if (N.humedal) { const H = N.humedal; for (let k = 0; k < 9; k++) pon(Arte.juncos(k % 3), H.x + H.w * (0.14 + 0.72 * ((k * 0.37) % 1)), H.y + H.h * (0.28 + 0.075 * k), 0.62, 0.9, -26); }
  for (let k = 0; k < 5; k++) { const s = planta(Arte.nuevoPez(k, 1), 270, 1440, 0.8, -8); s.alpha = 0; s.f = k * 1.9; peces.push(s); }
  if (N.lluvia && !calma) { lluvia = new PIXI.Container(); lluvia.eventMode = "none"; for (let k = 0; k < 60; k++) { const g = new PIXI.Graphics().moveTo(0, 0).lineTo(-3, 17).stroke({ width: 1.6, color: 0xeaf6ff, alpha: 0.65 }); g.f = r(); g.g = r(); lluvia.addChild(g); } aire.addChild(lluvia); }
  // ---- quien vive río abajo, y el nombre de cada lugar
  gente = pon(Arte.persona(0), ...VECINO, 1.25, 0.955); gente.animo = 0;
  const L = $("#nombres"); L.replaceChildren(); letreros = [];
  const letrero = (texto, x, y, k = "", clase = "", h = 0) => { const e = nodo("span", { textContent: texto, className: clase }); e.mx = x; e.my = y; e.mh = h; e.k = k; L.append(e); letreros.push(e); return e; };
  letrero(N.nombre, N.charco[0] + N.charco[2] + 82, N.charco[1] + 45, "", N.llega || N.humedal ? "usada" : "");
  if (a) letrero("Ahuehuete", N.arbolEn[0] - 8, N.arbolEn[1] + 42, "arbol");
  if (N.pueblo) { const u = N.casas.at(-1); letrero("Pueblo", u[0] + 22, u[1] + 42, "pueblo"); letrero("Agua usada", N.pueblo.sale[0] + 118, N.pueblo.sale[1] + (n === 1 ? 20 : -42), "", "usada"); }
  if (N.planta) letrero("Planta que limpia el agua", N.plantaEn[0] - 10, N.plantaEn[1] + 55, "planta");
  if (N.humedal) letrero("Humedal", N.humedal.x + N.humedal.w + 22, N.humedal.y + 20, "humedal");
  letrero("Vive río abajo", VECINO[0], VECINO[1] + 34, "salida");
  globo = letrero("", VECINO[0] - 10, VECINO[1], "", "globo", 218);
  $("#pasos").replaceChildren(...N.pasos.map(() => nodo("span", {}, nodo("i")))); $("#haz").textContent = N.pasos[0].texto; $("#tarea").classList.remove("bien");
  $("#nivel").textContent = `Tramo ${i + 1} de 4`;
  valle.sube(t); t.cambio = false; acomoda();
}
function acomoda() {
  const pone = (e) => { const q = valle.ve(e.mx, e.my, e.mh); e.style.left = `${Math.max(46, Math.min(app.screen.width - 46, q.x))}px`; e.style.top = `${q.y}px`; };
  if (botella) pone(botella); letreros.forEach(pone);
  for (const o of cosas.children) if (o.w) coloca(o); else o.dibuja?.();
  if (flecha) coloca(flecha); if (cursor && !cursor.destroyed) coloca(cursor); guia?.children.forEach((o) => coloca(o));
}
function comienza() { jugando = true; document.body.classList.add("jugando"); quieto = esc.t - 9; pideTarea(); }

// ---- una tarea a la vez: la flecha dice dónde y los puntos enseñan un camino posible
function pideTarea() {
  const N = p.nivel, i = N.pasos.findIndex((q) => p.avance(q.k) < 1);
  if (i === tarea) return;
  const antes = tarea; tarea = i; quitaGuia(); mano.quita(); flecha?.destroy(); flecha = null;
  if (antes >= 0) { // celebra lo logrado y luego pide lo que sigue
    if (n === 0 && antes === 0) cuenta("c", "aprende"); // hizo su primer cauce
    $("#haz").textContent = "¡Listo!"; $("#tarea").classList.add("bien"); sonido.nota(); celebra = esc.t + 1.2;
  } else muestraTarea();
}
function muestraTarea() {
  celebra = 0; $("#tarea").classList.remove("bien"); if (tarea < 0) return;
  const q = p.nivel.pasos[tarea]; $("#haz").textContent = q.texto; quieto = esc.t - (tarea ? 3 : 9);
  for (const e of letreros) e.classList.toggle("aqui", e.k === q.k);
  flecha = Arte.flecha();
  flecha.w = { x: q.en[0], y: q.en[1], h: 60, k: 1.5 }; aire.addChild(flecha); coloca(flecha);
  if (q.k === "aceite") mano.toca(() => valle.ve(botella.mx, botella.my, botella.mh));
  else if (n === 0 && tarea === 0 && !sabeJugar("c")) { trazo = 0; mano.sigue(() => q.ruta.map(([x, y]) => valle.ve(x, y)), 2.6); }
}
let trazo = 0;
function ponGuia() {
  const r = p.nivel.pasos[tarea]?.ruta; if (!r || guia) return;
  guia = new PIXI.Container(); guia.eventMode = "none"; aire.addChildAt(guia, 0);
  let falta = 0;
  for (let i = 1; i < r.length; i++) { const [x0, y0] = r[i - 1], [x1, y1] = r[i], l = Math.hypot(x1 - x0, y1 - y0); let d = falta; for (; d < l; d += 34) guia.addChild(new PIXI.Graphics().ellipse(0, 0, 13, 10).fill({ color: 0xffffff }).stroke({ width: 4, color: 0x051d5e, alpha: 0.55 })).w = { x: x0 + ((x1 - x0) * d) / l, y: y0 + ((y1 - y0) * d) / l, h: 0, k: 1 }; falta = d - l; }
  guia.children.forEach((o) => coloca(o));
}
const quitaGuia = () => { guia?.destroy({ children: true }); guia = null; };

// ---- trazar el camino del río
const dedos = new Map(); let ultTierra = 0;
const punto = (e) => { const r = lienzo.getBoundingClientRect(), q = valle.toca(e.clientX - r.left, e.clientY - r.top); return { x: Math.max(16, Math.min(704, q.x)), y: Math.max(170, Math.min(1490, q.y)) }; };
function cava(a, b) {
  if (!jugando) return;
  const q = p.excava(a.x, a.y, b.x, b.y);
  if (q > 0.4) {
    trazo += Math.hypot(b.x - a.x, b.y - a.y);
    if (!mano.el || trazo > 110) { if (mano.el && tarea === 0) sabeJugar("c", true); if (p.nivel.pasos[tarea]?.k !== "aceite") mano.quita(); quitaGuia(); } // un toque suelto no basta: la mano sigue enseñando
    quieto = esc.t;
    if (esc.t - ultTierra > 0.09) { ultTierra = esc.t; sonido.toca("tierra", 0.85 + Math.random() * 0.4); if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(6); }
    for (let i = 0; i < Math.min(5, 1 + q * 0.4); i++) terron(b.x, b.y);
  }
  // el dedo también mueve el agua
  const f = p.fluido, dx = b.x - a.x, dy = b.y - a.y;
  for (let i = 0; i < f.n; i++) { const ux = f.x[i] - b.x, uy = f.y[i] - b.y, d = ux * ux + uy * uy; if (d < 3200) { const k = (1 - d / 3200) * 9; f.vx[i] += dx * k; f.vy[i] += dy * k; } }
}
function terron(x, y) {
  if (calma) return;
  const q = valle.ve(x, y), s = Arte.sprite(Arte.hoja()), y1 = q.y + 14 + Math.random() * 18; s.tint = [0xa8703f, 0x7a4a2a, 0xc99358][(Math.random() * 3) | 0]; s.scale.set((0.3 + Math.random() * 0.5) * q.s * 1.6); s.position.set(q.x + (Math.random() - 0.5) * 20, q.y); s.rotation = Math.random() * 6; aire.addChild(s);
  gsap.to(s, { x: s.x + (Math.random() - 0.5) * 60, duration: 0.6, ease: "none" }); gsap.to(s, { y: y1, duration: 0.6, ease: "back.in(2.2)" }); gsap.to(s, { alpha: 0, duration: 0.2, delay: 0.4, onComplete: () => { gsap.killTweensOf(s); s.destroy(); } });
}
lienzo.addEventListener("pointerdown", (e) => { lienzo.setPointerCapture?.(e.pointerId); const a = punto(e); if (!empezado) empieza(); dedos.set(e.pointerId, a); cava(a, a); });
lienzo.addEventListener("pointermove", (e) => { const a = dedos.get(e.pointerId); if (!a) return; for (const ev of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) { const b = punto(ev); cava(dedos.get(e.pointerId), b); dedos.set(e.pointerId, b); } });
for (const ev of ["pointerup", "pointercancel"]) lienzo.addEventListener(ev, (e) => dedos.delete(e.pointerId));
// con teclado: las flechas trazan; con Mayúsculas solo se mueven
let cursor = null;
lienzo.tabIndex = 0; lienzo.setAttribute("role", "application"); lienzo.setAttribute("aria-label", "Un valle visto desde río abajo. Con las flechas trazas un camino para el agua. Con Mayúsculas y flechas te mueves sin trazar.");
lienzo.addEventListener("keydown", (e) => {
  const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d || !jugando) return;
  e.preventDefault();
  if (!cursor || cursor.destroyed) { cursor = new PIXI.Graphics().ellipse(0, 0, 30, 24).stroke({ width: 7, color: 0xffffff }).ellipse(0, 0, 35, 29).stroke({ width: 3, color: 0x051d5e }); const c = p.nivel.charco; cursor.w = { x: c[0] + c[2] / 2, y: c[1] + c[3] - 20, h: 0, k: 1 }; aire.addChild(cursor); }
  const a = { x: cursor.w.x, y: cursor.w.y }, b = { x: Math.max(20, Math.min(700, a.x + d[0] * 18)), y: Math.max(180, Math.min(1480, a.y + d[1] * 18)) };
  if (!e.shiftKey) cava(a, b); coloca(cursor, b.x, b.y);
});
function chispas(x, y, color, k = 14, tx = Arte.luz(), tam = 0.2) {
  for (let i = 0; i < (calma ? 3 : k); i++) { const s = Arte.sprite(tx), a = Math.random() * 6.283, r = 25 + Math.random() * 55; s.position.set(x, y); s.tint = color; s.scale.set(tam * (0.6 + Math.random())); s.rotation = a; aire.addChild(s); gsap.to(s, { x: x + Math.cos(a) * r, y: y + Math.sin(a) * r, alpha: 0, duration: 0.9 + Math.random() * 0.6, ease: "power2.out", onComplete: () => s.destroy() }); }
}

// ---- lo que el río cuenta mientras pasa
const DICHOS = {
  arbolNo: ["El ahuehuete no puede beber agua sucia. Primero hay que limpiarla.", 5.5], humedal: ["Las raíces del humedal limpian el agua poco a poco.", 4.5],
};
function avisos() {
  while (p.avisos.length) {
    const q = p.avisos.shift(), N = p.nivel;
    if (q === "usada") dice(n === 1 ? "Cocinamos, nos bañamos, lavamos… y el agua sale usada." : "El pueblo la usó. Ahora sale sucia.", 6);
    else if (q === "planta") { dice("Entra sucia y sale limpia.", 4.5); const z = valle.ve(N.plantaEn[0], N.plantaEn[1], 60); chispas(z.x, z.y, 0x9ffff0); }
    else if (DICHOS[q]) dice(...DICHOS[q]);
    if (q === "arbol") { chispas(arbol.x, arbol.y - 40, 0xffffff, 16, Arte.hoja(), 0.5); }
  }
}

// ---- fin del tramo: un vaso con el agua que dejas
const palabra = (q) => (q > 0.72 ? "clara" : q > 0.42 ? "turbia" : "sucia");
function fin() {
  terminado = true; calla(); sonido.toca(p.calidad > 0.72 ? "garza" : "apagado");
  const q = p.calidad, w = palabra(q), titulo = nodo("h2", { textContent: "Así llega el agua río abajo", tabIndex: -1 }); titulo.dataset.foco = "1";
  const vaso = nodo("div", { className: `vaso ${w}` }, nodo("i"), nodo("b", { textContent: `Agua ${w}` }));
  const texto = [
    w === "clara" ? "Bebió el ahuehuete, y alcanzó para quien vive río abajo." : "Todavía no llega clara. Más abajo podrás ayudarla.",
    "El pueblo la usó. Como no pasó por una planta que la limpiara, llegó sucia.",
    w === "clara" ? "Llegó sucia, la planta la limpió y siguió su camino clara." : "Una parte siguió sucia. Para que llegue clara, primero tiene que pasar por la planta.",
    w === "clara" ? "El pueblo la usó, la planta la limpió, y río abajo llega clara." : "Una parte del agua usada siguió sucia. Primero tiene que pasar por la planta.",
  ][n];
  const sigue = nodo("button", { type: "button", className: "principal", textContent: n === 1 ? "Ponerme en su lugar" : n === 3 ? "Terminar" : "Seguir río abajo" });
  sigue.onclick = async () => { cierraFicha(); const d = await datos; if (n === 2) return adivina(d.planta, null, null, { texto: "Seguir río abajo", haz: baja }); if (n === 3) return adivina(d.aceite, null, null, { texto: "Pasar el río", haz: despide }); baja(); };
  const hijos = [titulo, nodo("div", { className: "resultado" }, nodo("img", { src: Arte.persona(w === "clara" ? 1 : 2).cv.toDataURL(), alt: "" }), vaso), nodo("p", { textContent: texto })];
  if (n >= 2 && w !== "clara") { const l = nodo("button", { type: "button", className: "principal", textContent: "Intentar otra vez" }); l.onclick = () => { cierraFicha(); monta(n); comienza(); }; sigue.className = "suave"; sigue.textContent = "Dejarla así"; hijos.push(l); }
  ficha(...hijos, sigue);
}
// la ola lleva tu agua al siguiente tramo
function baja() {
  jugando = false; agua = { sucio: p.mezcla.sucio, aceite: p.mezcla.aceite };
  const { width: w, height: h } = app.screen, g = new PIXI.Graphics(), c = agua.sucio > 0.3 || agua.aceite > 0.3 ? 0x6f6d2a : 0x0c7fc4;
  g.moveTo(0, 60); for (let x = 0; x <= w + 20; x += 12) g.lineTo(x, 30 + Math.sin(x * 0.03) * 14 + Math.sin(x * 0.011 + 1) * 12); g.lineTo(w + 20, h * 1.3).lineTo(0, h * 1.3).fill({ color: c }); g.x = -10; app.stage.addChild(g);
  const l = $("#tramo"); l.textContent = NIVELES[n + 1].titulo;
  const cambia = () => { monta(n + 1); l.classList.add("ve"); };
  gsap.timeline().fromTo(g, { y: h }, { y: -70, duration: calma ? 0.01 : 1, ease: "power2.inOut", onComplete: cambia }).to(g, { y: h * 1.02, duration: calma ? 0.4 : 1.1, delay: 1.5, ease: "power2.inOut", onStart: () => l.classList.remove("ve"), onComplete: () => { g.destroy(); comienza(); } });
}
function despide() {
  const { width, height } = app.screen, w = Math.min(width, height * 0.5); let foto = null;
  try { foto = app.renderer.extract.canvas({ target: app.stage, frame: new PIXI.Rectangle((width - w) / 2, height * 0.12, w, height * 0.86), resolution: 1 }); } catch { /* sin foto */ }
  const q = p.calidad;
  pasar({ juego: "c", valores: { sucio: p.mezcla.sucio, aceite: p.mezcla.aceite, oxi: q, caudal: 1 }, personas: entrada.personas, rio: entrada.rio, tramos: [], foto, resumen: [nodo("p", { textContent: `Le dejas agua ${palabra(q)} a quien vive río abajo.` })], repetir: () => { location.hash = ""; location.reload(); } });
}

// ---- cada cuadro
let reloj = 0, cuadro = 0;
app.ticker.add((tk) => {
  vigila(tk.elapsedMS);
  const dt = Math.min(0.034, tk.deltaMS / 1000); esc.t += dt; cuadro++;
  if (jugando && !abierta()) { reloj = Math.min(reloj + dt, DT * 5); while (reloj >= DT) { reloj -= DT; p.paso(); } }
  const f = p.fluido, t = p.tierra;
  for (let k = 0; k < 26 && f.n; k++) { // la vida nace donde pasa agua limpia
    const i = (Math.random() * f.n) | 0, s = f.sucio[i] + f.aceite[i];
    t.cerca(f.x[i], f.y[i], f.x[i], f.y[i], 24, (q, d) => { if (d < 30) t.humeda[q] = Math.max(0, Math.min(1, t.humeda[q] + (s < 0.35 ? 0.05 : -0.05))); });
  }
  if (t.cambio || cuadro % 8 === 0) { if (t.cambio) matas = matas.filter((m) => { if (t.en(Math.max(0, Math.min(719, m.w.x)), m.w.y) > 0.8) return true; m.destroy(); return false; }); valle.sube(t); t.cambio = false; }
  valle.dibuja(f, esc.t);
  lluvia?.children.forEach((g) => { const W = app.screen.width, H = app.screen.height; g.position.set(((g.f * 1.3 - esc.t * 0.12 * (1 + g.g)) % 1 + 1) % 1 * W, ((g.g * 3 + esc.t * (1.1 + g.f * 0.5)) % 1) * H); });
  // el árbol crece gota por gota
  const va = p.nivel.arbol ? p.arbol / p.nivel.arbol.meta : 0;
  if (arbol) {
    arbol.visto += (va - arbol.visto) * Math.min(1, dt * 4);
    arbol.hojas.forEach((h, i) => { const k = Math.max(0, Math.min(1, arbol.visto * 11 - i)); h.scale.set(h.k * k * (1 + 0.15 * Math.sin(k * 3.14))); });
    arbol.tr.tint = va > 0.1 ? 0xffffff : 0xb0a79f; arbol.mece(esc.t, calma ? 0.2 : 0.8);
  }
  const q = p.calidad;
  vida += ((p.lista && q > 0.6 ? 1 : 0.2 + va * 0.5) - vida) * Math.min(1, dt); valle.u.uniforms.uVida = vida; sonido.vida(vida * (q > 0.5 ? 1 : 0.3));
  peces.forEach((s, i) => { s.alpha += ((p.pozo > 110 + i * 14 && q > 0.6 ? 0.95 : 0) - s.alpha) * Math.min(1, dt * 1.5); const a = esc.t * 0.5 + s.f, d = Math.cos(a); s.w.de = d < 0 ? -1 : 1; coloca(s, 270 + Math.sin(a) * 125, 1440 + Math.sin(esc.t * 0.7 + s.f * 2) * 22, -8); s.al.rotation = Math.sin(esc.t * 9 + s.f) * 0.5; });
  // quien vive río abajo reacciona a lo que le llega
  const animo = p.pozo < 30 ? 0 : q > 0.72 ? 1 : 2;
  if (animo !== gente.animo) { gente.animo = animo; gente.texture = Arte.persona(animo); globo.textContent = ["", "¡Qué clara!", "¿Así me llega?"][animo]; globo.classList.toggle("ve", animo > 0); }
  gente.rotation = calma ? 0 : animo === 1 ? Math.sin(esc.t * 5) * 0.05 : 0;
  if (jugando) {
    if (celebra) { if (esc.t > celebra) muestraTarea(); } else if (!terminado) pideTarea();
    [...$("#pasos").children].forEach((e, i) => { const v = p.avance(p.nivel.pasos[i].k); if (cuadro % 4 === 0) { e.firstChild.style.transform = `scaleX(${v.toFixed(2)})`; e.classList.toggle("hecho", v >= 1); } });
    const suma = p.metas.reduce((x, m) => x + m[1], 0); if (suma > previo + 0.002 || suma < previo) quieto = Math.max(quieto, esc.t - 1); previo = suma;
    if (!guia && !celebra && tarea >= 0 && esc.t - quieto > 4.5) ponGuia();
    if (flecha) coloca(flecha, undefined, undefined, 60 + (calma ? 0 : Math.sin(esc.t * 5) * 14));
    guia?.children.forEach((g, i) => { const v = calma ? 0.9 : 0.35 + 0.65 * Math.max(0, Math.sin(esc.t * 5 - i * 0.55)); g.alpha = v; g.w.k = 0.75 + v * 0.35; coloca(g); });
  }
  if (jugando) avisos();
  if (jugando && !terminado && p.lista) { terminado = true; const esta = p; gsap.delayedCall(1.8, () => { if (esta === p) fin(); }); }
});
document.addEventListener("visibilitychange", () => { if (document.hidden) app.ticker.stop(); else app.ticker.start(); });

// ---- portada y controles
function empieza() { if (empezado) return; empezado = true; cuenta("c", "juega"); sonido.nota(); $("#portada").classList.add("fuera"); lienzo.focus({ preventScroll: true }); setTimeout(() => $("#portada").remove(), 900); comienza(); }
$("#empezar").onclick = empieza;
$("#deshacer").onclick = () => { if (!jugando || abierta()) return; monta(n); comienza(); };
portada(recibido);
monta(0); medir(); app.renderer.on("resize", medir); window.addEventListener("resize", () => requestAnimationFrame(medir));
sonido.inicia(); document.body.classList.add("lista"); document.body.classList.toggle("calma", calma);
window.addEventListener("hashchange", () => location.reload());
if (["localhost", "127.0.0.1"].includes(location.hostname)) window.juego = { cava: (pts) => { for (let i = 1; i < pts.length; i++) cava({ x: pts[i - 1][0], y: pts[i - 1][1] }, { x: pts[i][0], y: pts[i][1] }); }, ir: (i, a) => { if (a) agua = a; monta(i); comienza(); }, valle, ver: () => ({ n, t: p.t, gotas: p.fluido.n, metas: p.metas, mezcla: p.mezcla, calidad: esc.calidad() }), app, get p() { return p; } };
