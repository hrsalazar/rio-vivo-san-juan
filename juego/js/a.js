// Versión A · Río vivo: le das forma a tu tramo, el agua reacciona y lo pasas.
import * as R from "./rio.js";
import { ALTO, centro, medio } from "./agua.js";
import * as Arte from "./arte.js";
import { crearEscena, Cardumen, calma } from "./escena.js";
import { MAX_TRAMOS } from "./enlace.js";
import { $, nodo, dice, calla, ficha, adivina, cierraFicha, abierta, cargaDatos, sonido, llegada, pasar, portada, pide, mano, sabeJugar, cuenta } from "./ui.js";
const gsap = window.gsap;

const NOMBRES = { arbol: "Ahue\u00adhuete", piedra: "Piedras", humedal: "Humedal", planta: "Tratar agua", botella: "Botella", huerto: "Tu huerto" };
const recibido = llegada("a");
const entrada = recibido || { ...R.ESPERA, personas: 1, quien: 0, rio: (Math.random() * 0xffffff) | 0, frase: 0, tramos: [] };
let piezas = [], riegos = 0, est = R.estadoInicial(entrada), efectos = R.efectos(piezas);
let elegida = null, terminado = false, conGarza = false, ultimaAccion = 0, historial = [], paso = 0; // paso de la guía: 1 el tubo, 2 el ahuehuete, 0 ya sabe
const vistas = new Map(); // pos → dibujo

const datos = cargaDatos();
const esc = await crearEscena($("#escena"), R.FILAS, R.COLS, { pie: (h) => Math.max(0, h + 14 - (h - 178 - 0.354 * Math.min(196, h * 0.25)) / 0.646) }); // en pantallas bajitas sube, para que los botones no tapen la última orilla
const { agua, cosas, bajo } = esc;
for (let i = 0; i < R.FILAS + 2; i++) R.paso(est, entrada, piezas, riegos, efectos);
agua.estado(est);
esc.matas(54);

// ---- lo que ya está en la orilla
const TAM = 1.22; // en perspectiva todo se ve más chico: se dibuja un poco más grande
const poner = (t, x, y, k = 1, ay = 0.9) => { const s = Arte.sprite(t, 0.5, ay); s.position.set(x, y); s.scale.set(s.scale.x * k * TAM); s.zIndex = y; cosas.addChild(s); return s; };
const yT = R.S_TUBO * ALTO, yC = R.S_COCINA * ALTO, yH = R.S_HUERTO * ALTO;
const xT = centro(yT) + medio(yT), xC = centro(yC) - medio(yC), xH = centro(yH) + medio(yH);
const tubo = poner(Arte.tubo(), xT + 52, yT + 30, 0.95);
poner(Arte.cocina(), xC - 104, yC + 10, 0.98);
const desague = poner(Arte.desague(), xC - 4, yC + 24, 0.9);
let matas = poner(Arte.huerto(0), xH + 104, yH + 40, 0.95);

const lugarXY = (tipo, pos) => {
  if (pos === R.POS_PLANTA) return { x: xT + 78, y: yT + 34 };
  if (pos === R.POS_BOTELLA) return { x: xC - 22, y: yC + 44 };
  const y = R.sDeFila(R.fila(pos)) * ALTO, c = R.col(pos), o = centro(y), m = medio(y);
  return { x: [o - m - 74, o - m + 22, o + ((R.fila(pos) * 47) % 60) - 30, o + m - 22, o + m + 74][c], y };
};

// ---- poner y quitar piezas
const quedan = () => R.GOTAS - R.gastadas(piezas, riegos);
function dibuja(tipo, pos) {
  const { x, y } = lugarXY(tipo, pos);
  let s;
  if (tipo === "arbol") {
    s = Arte.arbol(0.8 * TAM, pos); s.position.set(x, y + 26); s.zIndex = y + 26; cosas.addChild(s); s.crecer(calma);
    if (!calma) gsap.delayedCall(0.6, () => esc.chispas(Arte.hoja(), x, y - 110, { n: 16, radio: 130, dur: 1.5 }));
  } else {
    s = { piedra: () => Object.assign(poner(Arte.piedra(pos % 3), x, y, 1.05, 0.62), { alto: -14 }), humedal: () => poner(Arte.juncos(pos % 3), x, y + 30, 1.05), planta: () => poner(Arte.planta(), x, y, 0.84), botella: () => poner(Arte.botella(), x, y, 0.92) }[tipo]();
    const k = s.scale.x;
    if (calma) { s.alpha = 0; gsap.to(s, { alpha: 1, duration: 0.5 }); }
    else if (tipo === "piedra") gsap.from(s, { alto: 300, duration: 0.42, ease: "power2.in" });
    else gsap.fromTo(s.scale, { x: k * 0.3, y: 0 }, { x: k, y: k, duration: 0.9, ease: "elastic.out(1,0.55)" });
  }
  if (tipo === "planta") gsap.to(tubo, { alpha: 0, duration: 0.5 });
  if (tipo === "botella") gsap.to(desague, { alpha: 0, duration: 0.5 });
  const golpe = () => { agua.onda(x, y, tipo === "piedra" ? 1.5 : 0.7); esc.chispas(Arte.luz(), x, y, { n: 8, color: 0xd8fff8, radio: 80, sube: 40, tam: 0.14 }); piedras(); };
  if (tipo === "piedra" && !calma) gsap.delayedCall(0.42, golpe); else golpe();
  return s;
}
const piedras = () => agua.ponPiedras(piezas.filter((p) => p.tipo === "piedra").map((p) => ({ ...lugarXY("piedra", p.pos), r: 34 })));
function coloca(tipo, pos) {
  if (terminado || quedan() < R.COSTO[tipo] || piezas.some((p) => p.pos === pos) || !R.valida({ tipo, pos })) return false;
  piezas.push({ tipo, pos }); historial.push({ tipo, pos });
  vistas.set(pos, dibuja(tipo, pos));
  sonido.nota(); cambia();
  if (paso === 2 && tipo === "arbol") return terminaGuia();
  if (tipo === "planta" || tipo === "botella" || quedan() < R.COSTO[tipo]) elige(null);
  return true;
}
function riega() {
  if (terminado || riegos >= R.RIEGOS || quedan() < 1) return;
  riegos++; historial.push({ tipo: "huerto" });
  for (let i = 0; i < (calma ? 2 : 9); i++) {
    const g = Arte.sprite(Arte.gota()), x0 = xH - 30, y0 = yH + 10; g.scale.set(0.11 + Math.random() * 0.08); g.position.set(x0, y0); esc.aire.addChild(g);
    const x1 = xH + 60 + Math.random() * 90, y1 = yH - 10 + Math.random() * 40, k = { v: 0 };
    gsap.to(k, { v: 1, duration: 0.75, delay: i * 0.05, ease: "none", onUpdate() { g.position.set(x0 + (x1 - x0) * k.v, y0 + (y1 - y0) * k.v); g.alto = Math.sin(k.v * 3.14) * 130; }, onComplete: () => g.destroy() });
  }
  sonido.toca("gota"); cambia();
  if (riegos === 2) dice("Tu huerto bebe. A quien sigue le llegará un poco menos de agua.", 5);
}
function deshace() {
  const h = historial.pop();
  if (!h || terminado) return;
  if (h.tipo === "huerto") riegos--;
  else {
    piezas = piezas.filter((p) => p.pos !== h.pos);
    const s = vistas.get(h.pos); vistas.delete(h.pos);
    gsap.killTweensOf(s); gsap.killTweensOf(s.scale);
    gsap.to(s, { alpha: 0, duration: 0.25, onComplete: () => s.destroy({ children: true }) });
    if (h.tipo === "planta") gsap.to(tubo, { alpha: 1, duration: 0.4 });
    if (h.tipo === "botella") gsap.to(desague, { alpha: 1, duration: 0.4 });
    piedras();
  }
  cambia();
}
let nivelHuerto = 0;
function cambia() {
  ultimaAccion = esc.t;
  efectos = R.efectos(piezas);
  const n = R.aguaHuerto(piezas, riegos);
  if (n !== nivelHuerto) {
    nivelHuerto = n; matas.texture = Arte.huerto(n);
    if (!calma) gsap.fromTo(matas.scale, { y: 0.4 * TAM }, { y: 0.475 * TAM, duration: 0.7, ease: "elastic.out(1,0.4)" });
    if (n === 3) esc.chispas(Arte.luz(), matas.x, matas.y - 60, { n: 14, color: 0xffd23f, radio: 110, tam: 0.2, sube: 50 });
  }
  for (const m of marcas) m.b.classList.toggle("resuelta", piezas.some((p) => p.tipo === m.tipo));
  pintaBandeja(); pintaLugares();
}

// ---- botones
const bandeja = $("#bandeja"), botones = {};
for (const tipo of [...R.TIPOS, "huerto"]) {
  const c = R.COSTO[tipo] ?? 1, b = nodo("button", { type: "button", className: "pieza" }, nodo("img", { src: Arte.icono(tipo), alt: "" }), nodo("span", { textContent: NOMBRES[tipo] }), nodo("i", {}, $(".contador svg").cloneNode(true), `${c}`)); // la gota dice que el número es un costo
  b.setAttribute("aria-label", `${NOMBRES[tipo].replace("\u00ad", "")}, cuesta ${c} ${c > 1 ? "gotas" : "gota"}`);
  b.onclick = () => {
    if (tipo === "huerto") return riega();
    if (tipo === "planta") return coloca(tipo, R.POS_PLANTA);
    if (tipo === "botella") return coloca(tipo, R.POS_BOTELLA);
    elige(elegida === tipo ? null : tipo);
  };
  botones[tipo] = b; bandeja.append(b);
}
$("#deshacer").onclick = deshace;
function pintaBandeja() {
  const q = quedan();
  $("#gotas").textContent = q; $("#gotas").parentElement.setAttribute("aria-label", `Te quedan ${q} gotas de ${R.GOTAS}`);
  for (const [t, b] of Object.entries(botones)) {
    b.disabled = terminado || (paso && t !== "arbol") || q < (R.COSTO[t] ?? 1) || (t === "huerto" && riegos >= R.RIEGOS) || (t === "planta" && piezas.some((p) => p.tipo === "planta")) || (t === "botella" && piezas.some((p) => p.tipo === "botella"));
    b.setAttribute("aria-pressed", elegida === t);
  }
  $("#deshacer").disabled = conGarza || !historial.length;
  $("#pasar").disabled = !piezas.length && !riegos;
}
const capaLugares = $("#lugares");
function elige(t) {
  elegida = t; pintaBandeja(); pintaLugares();
  if (paso === 2) return pideArbol();
  if (t) dice({ arbol: "Toca una orilla para plantarlo.", piedra: "Toca el agua para poner piedras: hacen burbujas.", humedal: "Toca la orilla del agua: sus raíces me filtran." }[t], 4);
}
function pintaLugares() {
  capaLugares.replaceChildren();
  if (!elegida || terminado) return;
  for (const pos of R.lugares(elegida)) {
    if (piezas.some((p) => p.pos === pos)) continue;
    const m = lugarXY(elegida, pos), p = esc.aPantalla(m.x, m.y), c = R.col(pos);
    const b = nodo("button", { type: "button", className: "lugar" });
    b.setAttribute("aria-label", `${NOMBRES[elegida].replace("\u00ad", "")}: altura ${R.fila(pos) + 1}, ${["orilla izquierda", "borde izquierdo", "centro", "borde derecho", "orilla derecha"][c]}`);
    b.style.left = `${p.x}px`; b.style.top = `${p.y}px`; b.style.transform = `scale(${Math.min(1, 0.45 + p.s).toFixed(2)})`;
    b.onclick = () => { const t = elegida; if (coloca(t, pos)) (botones[t].disabled ? $("#pasar") : botones[t]).focus({ preventScroll: true }); };
    capaLugares.append(b);
  }
}

// ---- causas que se pueden tocar
const marcas = [["agua", xT - 34, yT - 12, "¿Qué pasa con esta agua?", "planta"], ["aceite", xC + 44, yC + 4, "¿Qué es esta mancha?", "botella"]].map(([id, x, y, texto, tipo]) => {
  const b = nodo("button", { type: "button", className: "causa", textContent: "?" });
  b.setAttribute("aria-label", texto);
  b.onclick = async () => {
    const d = (await datos)[id], puede = !piezas.some((p) => p.tipo === tipo) && quedan() >= R.COSTO[tipo];
    if (paso === 1) { // en la guía, saber y ayudar van juntos
      mano.quita(); b.classList.add("vista"); pide("¿Tú qué crees?");
      return adivina(d, null, null, { texto: "Limpiar el agua", haz: () => { coloca(tipo, R.POS_PLANTA); pide("¡Mira! Ahora sale más limpia."); setTimeout(() => guia(2), calma ? 1500 : 2800); } });
    }
    b.classList.add("vista"); elige(null); calla();
    adivina(d, puede && { texto: `${tipo === "planta" ? "Tratar el agua" : "Guardar el aceite"} (${R.COSTO[tipo]} ${R.COSTO[tipo] > 1 ? "gotas" : "gota"})`, haz: () => coloca(tipo, tipo === "planta" ? R.POS_PLANTA : R.POS_BOTELLA) });
  };
  $("#causas").append(b);
  return { b, x, y, tipo };
});
function acomoda() {
  for (const m of marcas) { const p = esc.aPantalla(m.x, m.y); m.b.style.left = `${p.x}px`; m.b.style.top = `${p.y}px`; }
  pintaLugares();
}
esc.alRedimensionar.push(acomoda); acomoda();

// ---- tocar el río
const lienzo = $("#escena");
const punto = (e) => { const r = lienzo.getBoundingClientRect(); return esc.aMundo(e.clientX - r.left, e.clientY - r.top); };
let ultimaOnda = 0;
lienzo.addEventListener("pointerdown", (e) => {
  const p = punto(e); esc.dedo = p; agua.onda(p.x, p.y, 1); sonido.toca("gota", 0.9 + Math.random() * 0.3);
  if (!esc.despierto) return empieza(p);
  if (!elegida) return;
  const libres = R.lugares(elegida).filter((q) => !piezas.some((z) => z.pos === q)).map((q) => { const m = lugarXY(elegida, q); return { q, d: Math.hypot(m.x - p.x, m.y - p.y) }; }).sort((a, b) => a.d - b.d)[0];
  if (libres && libres.d < 150) coloca(elegida, libres.q);
});
lienzo.addEventListener("pointermove", (e) => {
  if (!e.buttons && e.pointerType !== "mouse") return;
  const p = punto(e); esc.dedo = p;
  if (esc.despierto && e.buttons && esc.t - ultimaOnda > 0.13) { ultimaOnda = esc.t; agua.onda(p.x, p.y, 0.5); }
});
for (const ev of ["pointerup", "pointercancel", "pointerleave"]) lienzo.addEventListener(ev, () => { esc.dedo = null; });
$("#empezar").onclick = () => { const p = { x: centro(820), y: 820 }; agua.onda(p.x, p.y, 1.3); empieza(p); };

function empieza(p) {
  cuenta("a", "juega"); esc.despertar(p.x, p.y);
  $("#portada").classList.add("fuera");
  setTimeout(() => $("#portada").remove(), 900);
  sonido.nota();
  esc.chispas(Arte.luz(), p.x, p.y, { n: 18, color: 0x9ffff0, radio: 240, tam: 0.22, dur: 1.6 });
  ultimaAccion = esc.t;
  setTimeout(() => {
    document.body.classList.add("jugando"); acomoda();
    if (sabeJugar("a")) dice("Haz que vuelva la garza.", 5); else guia(1);
  }, calma ? 400 : 1700);
}

// ---- la guía del principio: una cosa a la vez
function guia(k) {
  paso = k; document.body.classList.toggle("guia", k > 0); document.body.dataset.paso = k;
  pintaBandeja();
  if (k === 1) { const m = marcas[0]; m.b.classList.add("aqui"); pide("Algo ensucia el agua. Toca el signo «?»"); mano.toca(() => esc.aPantalla(m.x, m.y)); }
  if (k === 2) pideArbol();
}
function pideArbol() {
  if (elegida) { pide("Toca un círculo para plantarlo."); mano.toca(() => { const m = lugarXY("arbol", 35); return esc.aPantalla(m.x, m.y); }); }
  else { pide("Toca el árbol para elegirlo."); mano.toca(() => { const r = botones.arbol.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height * 0.2 }; }, true); }
}
function terminaGuia() {
  mano.quita(); sabeJugar("a", true); cuenta("a", "aprende"); pide("¡Echó raíces! Da sombra y vida.");
  elegida = null; paso = 3; pintaBandeja(); pintaLugares();
  setTimeout(() => { guia(0); ultimaAccion = esc.t; dice(`Te quedan ${quedan()} gotas. Cada cosa que pones gasta algunas. ¡Haz que vuelva la garza!`, 7); }, calma ? 1500 : 2600);
  return true;
}

// ---- las cuatro señales
const senal = {};
for (const [k, n] of [["clara", "Clara"], ["respira", "Respira"], ["corre", "Corre"], ["vida", "Vida"]]) {
  const barra = nodo("i"), li = nodo("li", {}, nodo("span", { textContent: n }), nodo("b", {}, barra));
  $("#senales").append(li); senal[k] = { li, barra, v: -1, n };
}
function pintaSenales(s) {
  for (const [k, o] of Object.entries(senal)) {
    if (Math.abs(s[k] - o.v) < 0.012) continue;
    o.v = s[k]; o.barra.style.transform = `scaleX(${s[k].toFixed(3)})`;
    const nivel = s[k] < 0.4 ? "poco" : s[k] < 0.68 ? "a medias" : "bien";
    if (o.nivel !== nivel) { o.nivel = nivel; o.li.dataset.nivel = nivel; o.li.setAttribute("aria-label", `${o.n}: ${nivel}`); }
  }
}

// ---- cada cuadro
const peces = new Cardumen(esc, 11);
const libelulas = Array.from({ length: 4 }, (_, i) => { const s = Arte.sprite(Arte.libelula()); s.alpha = 0; s.f = i * 2.1; esc.aire.addChild(s); return s; });
const filaOxi = new Float32Array(R.FILAS);
const bueno = (y) => (esc.despierto ? filaOxi[Math.min(R.FILAS - 1, Math.max(0, Math.round((y / ALTO) * R.FILAS)))] : 0);
let reloj = 0, garzaS = null, dandoPistas = 0;
const total = () => agua.u.uniforms;
esc.cada((dt, t) => {
  reloj += dt;
  while (reloj > 0.1) { reloj -= 0.1; R.paso(est, entrada, piezas, riegos, efectos); } // el agua baja fila por fila
  agua.estado(est, Math.min(1, dt * 6));
  for (let f = 0; f < R.FILAS; f++) { let o = 0; for (let k = 0; k < R.COLS; k++) o += est.oxi[f * R.COLS + k] - est.aceite[f * R.COLS + k] * 0.4; filaOxi[f] = o / R.COLS; }
  const s = R.senales(est, entrada, piezas, riegos), u = total();
  pintaSenales(s); sonido.vida(s.vida);
  u.uVida += (s.vida - u.uVida) * Math.min(1, dt * 0.9);
  u.uCorre += (s.corre - u.uCorre) * Math.min(1, dt);
  peces.max = 3 + Math.round(s.respira * 9); peces.mueve(dt, t, bueno);
  for (const v of vistas.values()) v.mece?.(t, calma ? 0.2 : 1);
  libelulas.forEach((l, i) => {
    l.alpha += ((s.vida > 0.4 + i * 0.08 ? 0.95 : 0) - l.alpha) * Math.min(1, dt);
    const y = 520 + i * 190 + Math.sin(t * 0.9 + l.f) * 60, nx = centro(y) + Math.sin(t * 0.6 + l.f * 2) * 170 + Math.sin(t * 7 + l.f) * 4;
    l.rotation = Math.atan2(y - l.y, nx - l.x) * 0.6; l.position.set(nx, y); l.alto = 34 + Math.sin(t * 2 + l.f) * 12;
  });
  if (garzaS?.volando) garzaS.aletea(t);
  if (!paso && esc.despierto && !conGarza && !terminado && !abierta() && t - ultimaAccion > 2.4 && R.vuelveLaGarza(est, entrada, piezas, riegos)) vuelve();
  if (!paso && document.body.classList.contains("jugando") && !conGarza && !terminado && !abierta() && t - ultimaAccion > 9 && t - dandoPistas > 12) { dandoPistas = t; pista(); }
});
function pista() {
  const hay = (x) => piezas.some((p) => p.tipo === x), s = R.salida(est, entrada, riegos);
  if (!hay("planta") && !marcas[0].b.classList.contains("vista")) return dice("Algo me quita el aire. Toca el signo, río arriba.", 6);
  if (!hay("botella") && !marcas[1].b.classList.contains("vista")) return dice("Siento algo pegajoso junto a la cocina. Tócalo.", 6);
  if (!hay("arbol")) return dice("La garza necesita un árbol donde descansar.", 6);
  if (quedan() === 0) return dice("Ya usaste todas tus gotas. Puedes deshacer algo, o pasarlo así.", 7);
  if (s.oxi < 0.66) return dice("Las piedras me hacen burbujas. Así respiro mejor.", 6);
  dice("Un humedal me limpia despacito.", 6);
}
function vuelve() {
  conGarza = true; elige(null);
  const y = 0.74 * ALTO, x = centro(y) - medio(y) + 36;
  esc.rayos();
  sonido.toca("garza");
  garzaS = esc.llegaGarza(x, y, () => {
    dice("Ya desperté. Gracias.", 7);
    $("#pasar").classList.add("listo");
  });
}

// ---- pasarlo
$("#pasar").onclick = () => {
  if (abierta()) return;
  elige(null); calla();
  const fin = R.resolver(entrada, piezas, riegos).sal, valores = R.recibir(fin);
  const foto = retrato();
  pasar({
    juego: "a", valores, personas: entrada.personas, rio: entrada.rio, tramos: [...entrada.tramos, { piezas, riegos }].slice(-MAX_TRAMOS), foto,
    resumen: [nodo("p", { textContent: resumen(fin) })], repetir: () => location.reload(),
  });
  if (!conGarza) {
    const b = nodo("button", { type: "button", className: "suave", textContent: "Volver a mi tramo" }); b.onclick = cierraFicha; $("#ficha").append(b);
  }
};
function resumen(s) {
  const agua1 = conGarza ? "Volvió la garza. Dejas agua clara" : s.sucio < entrada.sucio ? "Dejas el agua mejor de como llegó" : "El agua sigue cansada, pero el río continúa";
  return `${agua1}${nivelHuerto === 3 ? ", y tu huerto floreció." : nivelHuerto ? ", y tu huerto bebió un poco." : "."}`;
}
function retrato() {
  try {
    const { width, height } = esc.app.screen, w = Math.min(width, height * 0.62);
    return esc.app.renderer.extract.canvas({ target: esc.app.stage, frame: new window.PIXI.Rectangle((width - w) / 2, height * 0.12, w, height * 0.74), resolution: 1 });
  } catch { return null; }
}

// ---- portada
portada(recibido);
sonido.inicia(); pintaBandeja();
document.body.classList.add("lista"); document.body.classList.toggle("calma", calma);
document.addEventListener("keydown", (e) => { if (e.key === "Escape") { if (abierta()) { cierraFicha(); if (paso === 1) guia(1); } else elige(null); } });
window.addEventListener("hashchange", () => location.reload());
if (["localhost", "127.0.0.1"].includes(location.hostname)) window.juego = { get paso() { return paso; }, R, esc, coloca, riega, deshace, ver: () => ({ s: R.senales(est, entrada, piezas, riegos), sal: R.salida(est, entrada, riegos), piezas, riegos, conGarza, quedan: quedan(), calidad: esc.calidad() }) };
