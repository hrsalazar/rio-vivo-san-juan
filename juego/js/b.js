// Versión B · Sé la gota: la cámara va detrás de ti, río abajo. Viajas con un dedo, esquivas el aceite y despiertas la vida.
import * as R from "./rio.js";
import { ALTO, centro, medio } from "./agua.js";
import * as Arte from "./arte.js";
import { crearEscena, Cardumen, calma } from "./escena.js";
import { $, nodo, dice, calla, adivina, cargaDatos, sonido, llegada, pasar, portada, pide, mano, sabeJugar, cuenta } from "./ui.js";
const gsap = window.gsap;

const FILAS = 40, COLS = 9, LARGO = 14400, YG = 1130, Y0 = ALTO - YG, META = 0.5; // YG: dónde se ve la gota (0 = horizonte, 1600 = cerca)
const recibido = llegada("b");
const entrada = recibido || { ...R.ESPERA, sucio: 0.8, personas: 1, quien: 0, rio: (Math.random() * 0xffffff) | 0, frase: 0, tramos: [] };
const datos = cargaDatos();
const esc = await crearEscena($("#escena"), FILAS, COLS, { mira: 1 });
const { agua, cosas, aire } = esc;
let off = 0;
const u = agua.u.uniforms, pant = (y) => ALTO - (y - off); // del recorrido a lo que se ve: lo que falta está al fondo
const base = Math.max(0.55, entrada.sucio);

// ---- el recorrido: sale del código del río, así que un mismo río siempre es igual
const r = Arte.azar(entrada.rio + 11), cosasRio = [];
const pon = (tipo, y, v) => cosasRio.push({ tipo, y, u: v, hecho: false });
let carril = 0;
for (let y = 1250, i = 0; y < LARGO - 500; y += 330 - Math.min(60, i * 1.8), i++) {
  const antes = carril;
  while (carril === antes) carril = ((r() * 5) | 0) - 2; // nunca dos veces en el mismo carril
  const v = carril * 0.36, tipo = i % 9 === 6 ? "humedal" : i % 3 === 2 ? "arbol" : "pez";
  pon(tipo, y, tipo === "pez" ? v : Math.sign(v || r() - 0.5));
  if (i > 4 && r() < 0.35 + i * 0.012) pon("aceite", y + (r() - 0.5) * 60, tipo === "pez" ? (v > 0 ? v - 0.95 : v + 0.95) * 0.85 : -Math.sign(v || 1) * 0.1);
}
const vivos = cosasRio.filter((c) => c.tipo === "pez" || c.tipo === "arbol"), manchas = cosasRio.filter((c) => c.tipo === "aceite");
for (const m of manchas) m.r = 92 + r() * 34;
const ancho = (y) => medio(y) - 36;
const xDe = (y, v) => centro(y) + v * ancho(y);
for (const c of cosasRio) {
  if (c.tipo === "aceite") continue;
  if (c.tipo === "pez") { c.s = Arte.nuevoPez((c.y | 0) % 4, 1.7); c.aro = Arte.sprite(Arte.aro()); c.aro.scale.set(0.95); c.aro.alto = -20; c.s.tint = 0x8c95a3; c.s.rotation = r() * 6; }
  if (c.tipo === "arbol") { c.s = Arte.arbol(0.78, c.y | 0); c.s.dormir(); }
  if (c.tipo === "humedal") { c.s = Arte.sprite(Arte.juncos((c.y | 0) % 3), 0.5, 0.8); c.s.scale.set(0.6); }
  c.x = c.tipo === "pez" ? xDe(c.y, c.u) : centro(c.y) + c.u * (medio(c.y) + (c.tipo === "arbol" ? 78 : -14));
  c.s.x = c.x; c.s.zIndex = c.y; c.s.visible = false;
  if (c.aro) { c.aro.x = c.x; c.aro.visible = false; esc.bajo.addChild(c.aro); } // un aro marca a quien duerme
  (c.tipo === "pez" ? esc.bajo : cosas).addChild(c.s);
}
const matas = esc.matas(260, LARGO + ALTO, entrada.rio % 97).map((s) => ({ s, y: s.y }));

// ---- la gota
const gota = Arte.sprite(Arte.gota(), 0.5, 0.6), brillo = Arte.sprite(Arte.luz());
brillo.tint = 0x7ffcff; brillo.alpha = 0; brillo.scale.set(1.15); brillo.blendMode = "add";
const flecha = Arte.flecha(); flecha.scale.set(1.5); flecha.visible = false;
aire.addChild(brillo, gota, flecha);
const cardumen = new Cardumen(esc, vivos.filter((v) => v.tipo === "pez").length, { capa: esc.bajo, tam: 1.45 });
for (const p of cardumen.peces) p.activo = false;
let vel = 0, pos = 0, meta = 0, sucia = 0, jugando = false, acabado = false, despiertos = 0, siguiente = 0, garzaS = null, golpes = 0, cam = centro(Y0) * 0.62;
let paso = 0, movido = 0, vioAceite = false; // la guía: 1 mover la gota, 2 despertar a alguien, 0 ya sabe
const rastro = [], limpias = []; // por dónde pasó y qué despertó
const est = { sucio: new Float32Array(FILAS * COLS).fill(base), aceite: new Float32Array(FILAS * COLS), oxi: new Float32Array(FILAS * COLS) };

function pintaAgua(t) {
  const visM = manchas.filter((m) => m.y > off - 200 && m.y < off + ALTO + 200), visL = limpias.filter((l) => l.y > off - 500 && l.y < off + ALTO + 500);
  for (let i = 0; i < FILAS; i++) {
    const y = off + ALTO - ((i + 0.5) / FILAS) * ALTO, m = medio(y), pasado = rastro[Math.floor(y / 60)];
    for (let k = 0; k < COLS; k++) {
      const v = ((k + 0.5) / COLS) * 2 - 1, x = v * m;
      let limpio = 0, aceite = 0;
      if (pasado !== undefined && y < off + Y0) limpio = 0.75 * Math.exp(-(((v - pasado) / 0.42) ** 2));
      for (const l of visL) { const rr = Math.min(1, (t - l.t) * 1.4) * l.r, d2 = (y - l.y) ** 2 + (x - l.x) ** 2; limpio = Math.max(limpio, Math.exp(-d2 / (rr * rr + 1))); }
      for (const a of visM) { const d = Math.hypot((y - a.y) * 0.8, x - a.u * m); aceite = Math.max(aceite, Math.min(1, Math.max(0, (a.r * 1.25 - d) / (a.r * 0.6)))); }
      const j = i * COLS + k;
      est.sucio[j] = base * (1 - limpio); est.aceite[j] = aceite; est.oxi[j] = limpio;
    }
  }
  agua.estado(est);
}

function despierta(c, t) {
  c.hecho = true; despiertos++;
  const y = pant(c.y);
  limpias.push({ y: c.y, x: c.x - centro(c.y), r: c.tipo === "arbol" ? 330 : 250, t });
  agua.onda(c.x, y, 1); sonido.nota();
  esc.chispas(Arte.luz(), c.x, y, { n: 12, color: 0x9ffff0, radio: 120, tam: 0.18 });
  if (c.tipo === "arbol") { c.s.despertar(calma); if (!calma) esc.chispas(Arte.hoja(), c.x, y - 100, { n: 12, radio: 110, dur: 1.2 }); }
  else {
    const p = cardumen.peces[siguiente++];
    Object.assign(p, { x: c.x, y, activo: true, vx: 0, vy: -200 }); p.s.alpha = 0.95; p.s.rotation = c.s.rotation; c.s.visible = false;
  }
  $("#cuenta").textContent = despiertos;
  if (paso === 2) { paso = 3; sabeJugar("b", true); cuenta("b", "aprende"); pide("¡Despertó! Pasa también junto a los árboles secos."); gsap.delayedCall(3.2, () => { paso = 0; document.body.classList.remove("guia"); }); }
}
function mancha(t) {
  sucia = 1; golpes++;
  sonido.toca("apagado"); agua.onda(gota.x, YG, 0.6);
  const suel = cardumen.peces.filter((p) => p.activo).slice(-2); // algunos peces se apartan; nada se pierde para siempre
  for (const p of suel) { p.vx += (Math.random() - 0.5) * 900; p.vy += 500; }
  if (golpes === 1) dice("El aceite se me pega y apago mi luz. Las plantas me limpian.", 4.5);
  else if (golpes === 3) dice("Esquiva las manchas oscuras. Yo te sigo.", 3.5);
}

esc.cada((dt, t) => {
  if (jugando && !acabado) {
    const av = off / LARGO, objetivo = paso === 1 ? 0 : paso === 2 ? 190 : 300 + av * 130; // la gota espera a que la muevas
    vel += (objetivo * (sucia > 0.5 ? 0.82 : 1) - vel) * Math.min(1, dt * 1.6);
    const teclas = (tecla.ArrowRight ? 1 : 0) - (tecla.ArrowLeft ? 1 : 0);
    if (teclas) mueve(Math.max(-1, Math.min(1, meta + teclas * dt * 2.4)));
  } else vel += (0 - vel) * Math.min(1, dt * 1.8);
  const dy = vel * dt; off += dy; agua.bajarOndas(-dy); u.uOff = off;

  // la gota sigue el dedo
  const yG = off + Y0, antes = pos;
  pos += (meta - pos) * Math.min(1, dt * 7.5);
  const lado = (pos - antes) / Math.max(dt, 0.001);
  gota.position.set(xDe(yG, pos), YG); gota.alto = Math.sin(t * 5) * 5 - 8; brillo.alto = gota.alto;
  cam += (gota.x * 0.62 - cam) * Math.min(1, dt * 3); agua.camara(cam); // la cámara acompaña las curvas
  gota.rotation += (lado * 0.16 - gota.rotation) * Math.min(1, dt * 10);
  gota.scale.set(0.64 * (1 + Math.sin(t * 6) * 0.03), 0.64 * (1 - Math.sin(t * 6) * 0.03));
  if (sucia > 0) sucia = Math.max(0, sucia - dt / 3.2);
  gota.tint = sucia > 0.02 ? 0x7c7468 : 0xffffff;
  brillo.position.copyFrom(gota.position); brillo.alpha += ((esc.despierto ? (sucia > 0.02 ? 0.05 : 0.55 + Math.sin(t * 3) * 0.08) : 0.2) - brillo.alpha) * Math.min(1, dt * 5);
  if (jugando) rastro[Math.floor(yG / 60)] = sucia > 0.02 ? 9 : pos;

  // lo que va encontrando
  for (const c of cosasRio) {
    const y = pant(c.y), dentro = y > -30 && y < ALTO + 200;
    if (c.s) { const v = dentro && !(c.tipo === "pez" && c.hecho); if (c.s.visible !== v) c.s.visible = v; if (c.aro) { c.aro.visible = v; c.aro.y = y; c.aro.alpha = 0.55 + Math.sin(t * 4 + c.y) * 0.3; } if (v) { c.s.y = y + (c.tipo === "pez" ? 0 : 24); if (c.tipo === "arbol" && c.hecho) c.s.mece(t, calma ? 0.2 : 1); } }
    if (!jugando || acabado || c.hecho || Math.abs(y - YG) > 130) continue;
    const dx = Math.abs(gota.x - (c.tipo === "aceite" ? xDe(c.y, c.u) : c.x)), d = Math.hypot(dx, y - YG);
    if (c.tipo === "aceite") { if (d < c.r * 0.72) { c.hecho = true; if (sucia <= 0.02) mancha(t); else sucia = 1; } }
    else if (c.tipo === "humedal") {
      if (dx < 170) { c.hecho = true; limpias.push({ y: c.y, x: c.x - centro(c.y), r: 420, t }); sonido.toca("gota", 1.3); agua.onda(c.x, y, 1.2); esc.chispas(Arte.luz(), gota.x, YG, { n: 14, color: 0xc9ffe9, radio: 100, tam: 0.16 }); if (sucia > 0) { sucia = 0; dice("¡Qué alivio! Las raíces me limpiaron.", 3); } }
    } else if (sucia <= 0.02 && (c.tipo === "pez" ? d < 92 : dx < 235)) despierta(c, t);
  }
  for (const m of matas) { const y = pant(m.y), v = y > -20 && y < ALTO + 120; if (m.s.visible !== v) m.s.visible = v; if (v) m.s.y = y; }
  // la flecha marca a quien sigue, y el aceite se anuncia antes de llegar
  const prox = paso === 2 && cosasRio.find((c) => c.tipo === "pez" && !c.hecho && pant(c.y) < YG - 20);
  flecha.visible = !!prox; if (prox) { flecha.position.set(prox.x, pant(prox.y)); flecha.alto = 44 + (calma ? 0 : Math.sin(t * 5) * 14); }
  if (!vioAceite && paso !== 1 && manchas.some((m) => !m.hecho && pant(m.y) > 560 && pant(m.y) < YG - 150)) { vioAceite = true; if (!golpes) dice("Lo oscuro es aceite. ¡Esquívalo!", 4); }
  cardumen.mueve(dt, t, () => 1, { x: gota.x, y: YG + 130 });
  const frac = despiertos / vivos.length;
  u.uVida += (Math.min(1, 0.08 + frac * 1.15) - u.uVida) * Math.min(1, dt * 1.2); sonido.vida(0.2 + frac);
  if (jugando) $("#avance").style.transform = `scaleX(${Math.min(1, off / LARGO).toFixed(3)})`;
  pintaAgua(t);
  if (garzaS?.volando) garzaS.aletea(t);
  if (jugando && !acabado && off >= LARGO) llega();
});

function llega() {
  acabado = true; calla();
  const frac = despiertos / vivos.length, logro = frac >= META;
  gsap.delayedCall(1.2, () => {
    if (!logro) { dice("Llegamos. Algunas partes siguen dormidas, y el río continúa.", 5); return gsap.delayedCall(3.5, () => final(frac, false)); }
    limpias.push({ y: off + 700, x: 0, r: 900, t: esc.t });
    esc.rayos(); sonido.toca("garza");
    const y = 960, q = agua.curso(y); garzaS = esc.llegaGarza(centro(q) - medio(q) + 36, y, () => { dice("Ya desperté. Gracias.", 5); gsap.delayedCall(3.2, () => final(frac, true)); });
  });
}
async function final(frac, garza) {
  const d = (await datos).aceite, sigue = () => {
    const valores = R.recibir({ sucio: base * (1 - frac * 0.85), aceite: entrada.aceite * (1 - frac * 0.5), oxi: 0.2 + frac * 0.75, caudal: 0.95 });
    let foto = null;
    try { const { width, height } = esc.app.screen, w = Math.min(width, height * 0.62); foto = esc.app.renderer.extract.canvas({ target: esc.app.stage, frame: new window.PIXI.Rectangle((width - w) / 2, height * 0.12, w, height * 0.74), resolution: 1 }); } catch { /* sin foto */ }
    pasar({ juego: "b", valores, personas: entrada.personas, rio: entrada.rio, tramos: [], foto, resumen: [nodo("p", { textContent: `Despertaste ${despiertos} de ${vivos.length} seres del río.${garza ? " Volvió la garza." : ""}` })], repetir: () => location.reload() });
  };
  adivina(d, null, null, { texto: "Pasar el río", haz: sigue });
}

// ---- controles
const lienzo = $("#escena"), tecla = {};
function mueve(v) { // la primera vez, mover la gota es aprender a jugar
  if (paso === 1) { movido += Math.abs(v - meta); if (movido > 0.7) { paso = 2; mano.quita(); sonido.nota(); pide("Pasa sobre los peces dormidos para despertarlos."); } }
  meta = v;
}
const sigueDedo = (e) => { const b = lienzo.getBoundingClientRect(), p = esc.aMundo(e.clientX - b.left, e.clientY - b.top), y = off + Y0, g = agua.ve(0, YG); mueve(Math.max(-1, Math.min(1, ((e.clientX - b.left - g.x) / g.s - centro(y)) / ancho(y)))); return p; };
lienzo.addEventListener("pointerdown", (e) => { lienzo.setPointerCapture?.(e.pointerId); const p = sigueDedo(e); agua.onda(p.x, p.y, 0.8); if (!esc.despierto) empieza(p); });
lienzo.addEventListener("pointermove", (e) => { if (e.buttons || e.pointerType === "mouse") sigueDedo(e); });
addEventListener("keydown", (e) => { tecla[e.key] = true; });
addEventListener("keyup", (e) => { tecla[e.key] = false; });
$("#empezar").onclick = () => { agua.onda(gota.x, YG, 1.3); empieza({ x: gota.x, y: YG }); };
function empieza(p) {
  if (esc.despierto) return;
  cuenta("b", "juega"); esc.despertar(p.x, p.y); sonido.nota();
  $("#portada").classList.add("fuera"); setTimeout(() => $("#portada").remove(), 900);
  esc.chispas(Arte.luz(), p.x, p.y, { n: 18, color: 0x9ffff0, radio: 240, tam: 0.22, dur: 1.6 });
  setTimeout(() => {
    document.body.classList.add("jugando"); jugando = true;
    if (sabeJugar("b")) return dice("Despierta a quienes duermen.", 4);
    document.body.classList.add("guia"); paso = 1;
    pide(matchMedia("(pointer: coarse)").matches ? "Desliza el dedo a los lados: la gota te sigue." : "Mueve el ratón a los lados: la gota te sigue.");
    mano.sigue(() => [-0.75, 0.75, -0.75].map((v) => agua.ve(xDe(off + Y0, v), YG + 60)), 3);
  }, calma ? 400 : 1500);
}

// ---- portada
portada(recibido);
sonido.inicia(); document.body.classList.add("lista"); document.body.classList.toggle("calma", calma);
window.addEventListener("hashchange", () => location.reload());
if (["localhost", "127.0.0.1"].includes(location.hostname)) window.juego = { get paso() { return paso; }, esc, cosasRio, mueve, salta: (y) => { off = y; }, ver: () => ({ off, vel, pos, sucia, golpes, despiertos, total: vivos.length, acabado, calidad: esc.calidad() }) };
