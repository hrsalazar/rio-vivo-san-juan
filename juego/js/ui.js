// La voz del río (escrita), las fichas con datos, el sonido y el pase. Igual en las dos versiones.
import { apodo, codificar, decodificar, FRASES } from "./enlace.js";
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
  nota() { this.toca("nota", TONOS[iTono++ % TONOS.length]); if (navigator.vibrate) try { navigator.vibrate(12); } catch { /* no pasa nada */ } },
  vida(v) { if (sonidos) sonidos.aves.volume(Math.min(0.45, Math.max(0, v - 0.2) * 0.7)); },
};

// ---- lo que llegó en el enlace
export function llegada(juego) {
  const r = decodificar(location.hash.slice(1));
  return r && r.juego === juego ? r : null;
}

// ---- pasar el río
export function pasar({ juego, valores, personas, rio, tramos, foto, resumen, repetir }) {
  let quien = (Math.random() * 256) | 0, frase = 0, enlace = "";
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
    try { await navigator.clipboard.writeText(enlace); aviso.textContent = "Enlace copiado. Pégalo en un mensaje."; }
    catch { aviso.replaceChildren("Copia este enlace: ", nodo("input", { readOnly: true, value: enlace, onfocus() { this.select(); } })); }
  };
  const manda = nodo("button", { type: "button", className: "principal", textContent: "Pasar el río" });
  manda.onclick = async () => {
    if (!navigator.share) return copiar();
    try { await navigator.share({ title: "Yo soy Río", text: `${apodo(quien)} te manda el río. «${FRASES[frase]}»`, url: enlace }); aviso.textContent = "¡Ya va río abajo!"; }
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
