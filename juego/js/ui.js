// La voz del río (escrita), las fichas con datos, el sonido y el pase. Igual en las dos versiones.
import { apodo, codificar, decodificar, FRASES } from "./enlace.js";
import { cuenta } from "./cuenta.js";
export { cuenta };
const gsap = window.gsap, Howl = window.Howl, Howler = window.Howler;
export const $ = (s) => document.querySelector(s);
export const nodo = (etiqueta, props = {}, ...hijos) => {
  const n = Object.assign(document.createElement(etiqueta), props);
  n.append(...hijos);
  return n;
};

// ---- voz del río
let reloj;
export function dice(texto, seg = 5) {
  const v = $("#voz");
  clearTimeout(reloj);
  v.textContent = texto;
  v.classList.add("ve");
  if (seg) reloj = setTimeout(() => v.classList.remove("ve"), seg * 1000);
}
export const calla = () => { clearTimeout(reloj); $("#voz").classList.remove("ve"); };

// ---- la portada: quien llega solo ve el juego; quien recibió el río ve quién se lo manda
export function portada(recibido) {
  if (!recibido) return;
  $("#de").textContent = `${apodo(recibido.quien)} te manda el río.`;
  $("#frase").textContent = `«${FRASES[recibido.frase]}»`;
  if (recibido.personas > 1) $("#cuantas").textContent = `Ya pasó por ${recibido.personas} personas.`;
}
export const pide = (texto) => { $("#haz").textContent = texto; };
// la guía del principio se muestra una vez; al volver a jugar en la misma pestaña, ya no
export const sabeJugar = (juego, ya) => { try { if (ya) sessionStorage.setItem(`sabe-${juego}`, "1"); return !!sessionStorage.getItem(`sabe-${juego}`); } catch { return false; } };

// ---- una mano enseña el gesto hasta que la persona lo hace
const quieta = matchMedia("(prefers-reduced-motion: reduce)").matches || new URLSearchParams(location.search).has("calma");
export const mano = {
  el: null, tw: null, baja: false, // baja: señala desde arriba, para no tapar el nombre de la pieza
  _pon(x, y, fuerza, visible) { // fuerza: 0 en el aire, 1 tocando
    this.el.style.transform = `translate(${x}px, ${y}px)`; this.el.style.opacity = visible;
    this.el.firstChild.style.transform = `translate(0, ${(1 - fuerza) * (this.baja ? -12 : 12)}px) rotate(${this.baja ? 180 : 0}deg) scale(${1.12 - fuerza * 0.12})`;
    this.el.lastChild.style.transform = `scale(${0.4 + fuerza * 0.9})`; this.el.lastChild.style.opacity = fuerza * 0.9;
  },
  _crea() {
    this.quita();
    this.el = nodo("div", { id: "mano" }); this.el.setAttribute("aria-hidden", "true");
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"), d = document.createElementNS("http://www.w3.org/2000/svg", "path");
    svg.setAttribute("viewBox", "0 0 72 78"); d.setAttribute("d", "M24 42V10a6 6 0 0 1 12 0v21c2-4 10-3 10 2 2-3 10-2 10 3 3-2 9 0 9 5v11c0 13-8 22-21 22h-4c-7 0-12-3-16-10L10 49c-3-6 5-11 9-6z");
    svg.append(d); this.el.append(svg, nodo("i")); $("#ficha").before(this.el);
  },
  toca(donde, baja = false) { // donde() → {x, y}: se pregunta en cada cuadro, por si cambia la pantalla
    this._crea(); this.baja = baja; const k = { v: 0 }, m = () => { const q = donde(); this._pon(q.x, q.y, quieta ? 1 : Math.sin(k.v * Math.PI) ** 2, 1); };
    m(); this.tw = gsap.to(k, { v: 1, duration: 1.1, repeat: -1, ease: "none", onUpdate: m });
  },
  sigue(ruta, seg = 2) { // ruta() → [{x, y}, …]: la mano recorre el camino arrastrando
    this._crea(); this.baja = false; const k = { v: 0 }, m = () => {
      const r = ruta(), largos = r.slice(1).map((q, i) => Math.hypot(q.x - r[i].x, q.y - r[i].y)), total = largos.reduce((a, b) => a + b, 0);
      const t = quieta ? 0.5 : Math.min(1, Math.max(0, (k.v - 0.15) / 0.7)); let d = t * total, i = 0;
      while (i < largos.length - 1 && d > largos[i]) d -= largos[i++];
      const f = largos[i] ? d / largos[i] : 0, x = r[i].x + (r[i + 1].x - r[i].x) * f, y = r[i].y + (r[i + 1].y - r[i].y) * f;
      this._pon(x, y, quieta ? 1 : Math.min(1, k.v / 0.12, (1 - k.v) / 0.12), quieta ? 1 : Math.min(1, k.v / 0.08, (1 - k.v) / 0.08));
    };
    m(); this.tw = gsap.to(k, { v: 1, duration: seg, repeat: -1, repeatDelay: 0.25, ease: "none", onUpdate: m });
  },
  quita() { this.tw?.kill(); this.el?.remove(); this.tw = this.el = null; },
};

// ---- fichas
let volverA = null;
export function ficha(...contenido) {
  const f = $("#ficha");
  if (f.hidden) volverA = document.activeElement;
  f.replaceChildren(...contenido);
  f.hidden = false; f.scrollTop = 0;
  gsap.fromTo(f, { y: 50, opacity: 0 }, { y: 0, opacity: 1, duration: 0.4, ease: "power3.out" });
  const foco = f.querySelector("[data-foco]") || f;
  foco.focus({ preventScroll: true });
}
export function cierraFicha() {
  const f = $("#ficha");
  if (f.hidden) return;
  f.hidden = true;
  volverA?.focus?.({ preventScroll: true });
}
export const abierta = () => !$("#ficha").hidden;

// Primero adivinas, luego el río te lo muestra, y al final, lo que lo despierta.
export function adivina(dato, accion, alResponder, cierre = { texto: "Seguir jugando" }) {
  const fin = nodo("div", { className: "respuesta", hidden: true });
  const ops = nodo("div", { className: "opciones" });
  const titulo = nodo("h2", { textContent: dato.pregunta, tabIndex: -1 });
  titulo.dataset.foco = "1";
  dato.opciones.forEach((o, i) => {
    const b = nodo("button", { type: "button", textContent: o });
    b.onclick = () => {
      [...ops.children].forEach((x, j) => { x.disabled = true; if (j === dato.correcta) x.classList.add("si"); });
      if (i !== dato.correcta) b.classList.add("no");
      const fuente = nodo("p", { className: "fuente" }, `${dato.fuente}, ${dato.anio}. `);
      if (!dato.aprobado) fuente.append(nodo("b", { textContent: "Dato en revisión." }));
      fin.replaceChildren(nodo("p", { textContent: (i === dato.correcta ? "¡Eso! " : "Casi. ") + dato.texto }), fuente, nodo("p", { className: "ayuda", textContent: dato.despierta }));
      if (accion) {
        const a = nodo("button", { type: "button", className: "principal", textContent: accion.texto });
        a.onclick = () => { cierraFicha(); accion.haz(); };
        fin.append(a);
      }
      const c = nodo("button", { type: "button", className: accion ? "suave" : "principal", textContent: cierre.texto });
      c.onclick = () => { cierraFicha(); cierre.haz?.(); };
      fin.append(c);
      fin.hidden = false;
      gsap.from(fin, { opacity: 0, y: 12, duration: 0.4 });
      fin.querySelector("button").focus({ preventScroll: true });
      alResponder?.(i === dato.correcta);
    };
    ops.append(b);
  });
  ficha(titulo, ops, fin);
}
export const cargaDatos = () => fetch("datos.json", { cache: "no-cache" }).then((r) => r.json());

// ---- sonido: apagado hasta que la persona lo activa
const CAPAS = { agua: [0.5, true], aves: [0, true], nota: [0.5, false], gota: [0.5, false], garza: [0.75, false], apagado: [0.35, false], tierra: [0.3, false] };
let sonidos = null, activo = false;
const TONOS = [1, 1.125, 1.25, 1.5, 1.6875, 2];
let iTono = 0;
export const sonido = {
  inicia() {
    const b = $("#sonido");
    b.onclick = () => {
      activo = !activo;
      b.setAttribute("aria-pressed", activo); b.setAttribute("aria-label", activo ? "Apagar el sonido" : "Encender el sonido");
      if (activo && !sonidos) {
        sonidos = {};
        for (const [k, [volume, loop]] of Object.entries(CAPAS)) sonidos[k] = new Howl({ src: [`audio/${k}.mp3`], volume, loop });
        sonidos.agua.play(); sonidos.aves.play();
      }
      Howler.mute(!activo);
    };
    document.addEventListener("visibilitychange", () => Howler.mute(document.hidden || !activo));
  },
  toca(k, rate = 1) { if (!activo || !sonidos) return; const id = sonidos[k].play(); sonidos[k].rate(rate, id); },
  nota() { this.toca("nota", TONOS[iTono++ % TONOS.length]); if (navigator.vibrate && navigator.userActivation?.hasBeenActive) try { navigator.vibrate(12); } catch { /* no pasa nada */ } },
  vida(v) { if (sonidos) sonidos.aves.volume(Math.min(0.45, Math.max(0, v - 0.2) * 0.7)); },
};

// ---- lo que llegó en el enlace
export function llegada(juego) {
  const r = decodificar(location.hash.slice(1)), ok = r && r.juego === juego;
  cuenta(juego, "abre"); if (ok) cuenta(juego, "llega");
  return ok ? r : null;
}

// ---- pasar el río
export function pasar({ juego, valores, personas, rio, tramos, foto, resumen, repetir }) {
  let quien = (Math.random() * 256) | 0, frase = 0, enlace = "";
  cuenta(juego, "termina");
  const titulo = nodo("h2", { textContent: "Pásale el río a alguien", tabIndex: -1 });
  titulo.dataset.foco = "1";
  const nombre = nodo("b"), aviso = nodo("p", { className: "aviso" });
  aviso.setAttribute("role", "status");
  const arma = () => {
    nombre.textContent = apodo(quien);
    enlace = `${location.origin}${location.pathname}#${codificar({ juego, ...valores, personas: personas + 1, quien, rio, frase, tramos })}`;
    ver.href = enlace;
  };
  const ver = nodo("a", { className: "suave boton", target: "_blank", rel: "noopener", textContent: "Ver cómo le llega" });
  const otro = nodo("button", { type: "button", className: "suave", textContent: "Cambiar" });
  otro.onclick = () => { quien = (Math.random() * 256) | 0; arma(); };
  const frases = nodo("fieldset", {}, nodo("legend", { textContent: "¿Qué le dices?" }));
  FRASES.forEach((t, i) => {
    const r = nodo("input", { type: "radio", name: "frase", checked: !i });
    r.onchange = () => { frase = i; arma(); };
    frases.append(nodo("label", {}, r, nodo("span", { textContent: t })));
  });
  const copiar = async () => {
    try { await navigator.clipboard.writeText(enlace); aviso.textContent = "Enlace copiado. Pégalo en un mensaje."; cuenta(juego, "pasa"); }
    catch { aviso.replaceChildren("Copia este enlace: ", nodo("input", { readOnly: true, value: enlace, onfocus() { this.select(); }, oncopy() { cuenta(juego, "pasa"); } })); }
  };
  const manda = nodo("button", { type: "button", className: "principal", textContent: "Pasar el río" });
  manda.onclick = async () => {
    if (!navigator.share) return copiar();
    try { await navigator.share({ title: "Yo soy Río", text: `${apodo(quien)} te manda el río. «${FRASES[frase]}»`, url: enlace }); aviso.textContent = "¡Ya va río abajo!"; cuenta(juego, "pasa"); }
    catch (e) { if (e.name !== "AbortError") copiar(); }
  };
  const copia = nodo("button", { type: "button", className: "suave", textContent: "Copiar enlace" });
  copia.onclick = copiar;
  const otra = nodo("button", { type: "button", className: "suave", textContent: "Jugar otra vez" });
  otra.onclick = repetir;
  if (foto) foto.className = "foto";
  ficha(titulo, nodo("div", { className: "pase" }, ...(foto ? [foto] : []), nodo("div", {}, ...resumen,
    nodo("p", { className: "personas" }, "Contigo, este río ya lleva ", nodo("b", { textContent: personas + 1 }), " personas."),
    nodo("p", { className: "quien" }, "Firmas como ", nombre, " ", otro))), frases, manda, aviso, nodo("div", { className: "fila" }, copia, ver, otra));
  arma();
}
