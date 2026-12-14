// Dibujos originales hechos en código. Cada uno se pinta una vez y se reutiliza.
const PIXI = window.PIXI;
const E = 2; // se dibujan al doble para verse nítidos
const memoria = new Map();

export function lienzo(w, h, f) {
  const c = document.createElement("canvas");
  c.width = w * E; c.height = h * E;
  const x = c.getContext("2d");
  x.scale(E, E); x.lineCap = x.lineJoin = "round";
  f(x, w, h);
  return c;
}
function tex(id, w, h, f) {
  if (!memoria.has(id)) {
    const cv = lienzo(w, h, f), t = PIXI.Texture.from(cv);
    t.cv = cv;
    memoria.set(id, t);
  }
  return memoria.get(id);
}
export function sprite(t, ax = 0.5, ay = 0.5) {
  const s = new PIXI.Sprite(t);
  s.anchor.set(ax, ay); s.scale.set(1 / E); s.eventMode = "none";
  return s;
}
export const azar = (s) => () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
const grad = (x, y0, y1, ...cs) => {
  const g = x.createLinearGradient(0, y0, 0, y1);
  cs.forEach((c, i) => g.addColorStop(i / (cs.length - 1), c));
  return g;
};
const elipse = (x, px, py, w, h, color, g = 0) => { x.fillStyle = color; x.beginPath(); x.ellipse(px, py, w, h, g, 0, 7); x.fill(); };
const suelo = (x, px, py, w, h) => elipse(x, px, py, w, h, "rgba(10,30,40,.24)");

// ---- ahuehuete: copa ancha de ramas colgantes, tronco enorme con raíces
const VERDES = [["#1d6f4c", "#2f9b5f", "#7fd07a"], ["#17624a", "#2a8c5c", "#62bf70"], ["#257a4a", "#43ad5d", "#a5dd7c"]];
const copa = (v) => tex("copa" + v, 130, 112, (x) => {
  const r = azar(90 + v * 31), [o, m, c] = VERDES[v % 3];
  for (const [tono, n, dy, k] of [[o, 60, 8, 1], [m, 64, 0, 0.94], [c, 40, -11, 0.74]]) for (let i = 0; i < n; i++) {
    const a = r() * 6.283, q = Math.sqrt(r()) * k, px = 65 + Math.cos(a) * q * 49, py = 50 + dy + Math.sin(a) * q * 30;
    x.globalAlpha = 0.78 + r() * 0.22;
    elipse(x, px, py, 5 + r() * 5, 10 + r() * 9, tono, (px - 65) * 0.006);
  }
});
const tronco = () => tex("tronco", 150, 190, (x) => {
  const g = x.createLinearGradient(30, 0, 120, 0);
  g.addColorStop(0, "#9b6c4b"); g.addColorStop(0.45, "#80553b"); g.addColorStop(1, "#55372a");
  x.strokeStyle = g;
  for (const [w, p] of [[17, [75, 120, 64, 70, 30, 34]], [17, [77, 120, 90, 66, 122, 38]], [20, [76, 125, 76, 70, 77, 14]], [9, [66, 92, 44, 78, 16, 72]], [9, [86, 92, 108, 82, 134, 78]]]) {
    x.lineWidth = w; x.beginPath(); x.moveTo(p[0], p[1]); x.quadraticCurveTo(p[2], p[3], p[4], p[5]); x.stroke();
  }
  x.fillStyle = g; x.beginPath(); x.moveTo(60, 92);
  x.bezierCurveTo(58, 130, 50, 158, 12, 180); x.bezierCurveTo(34, 178, 44, 176, 52, 186);
  x.bezierCurveTo(60, 176, 68, 178, 76, 188); x.bezierCurveTo(84, 178, 94, 178, 100, 186);
  x.bezierCurveTo(108, 176, 122, 178, 140, 180); x.bezierCurveTo(104, 160, 96, 128, 93, 92); x.fill();
  x.strokeStyle = "rgba(60,36,26,.45)"; x.lineWidth = 2.4;
  for (const a of [66, 74, 83]) { x.beginPath(); x.moveTo(a, 100); x.quadraticCurveTo(a + 1, 140, a + (a - 75) * 1.4, 174); x.stroke(); }
});
const sombra = () => tex("sombra", 160, 60, (x) => {
  x.translate(0, 30); x.scale(1, 0.375);
  const g = x.createRadialGradient(80, 0, 4, 80, 0, 78);
  g.addColorStop(0, "rgba(10,30,40,.45)"); g.addColorStop(1, "rgba(10,30,40,0)");
  x.fillStyle = g; x.fillRect(0, -80, 160, 160);
});
const COPAS = [[-66, -118, 0.82], [68, -112, 0.86], [-34, -100, 0.8], [34, -98, 0.8], [-40, -150, 0.98], [42, -146, 1], [0, -132, 1.05], [-22, -184, 0.9], [24, -182, 0.88], [1, -212, 0.74]];

export function arbol(escala = 1, semilla = 1) {
  const gsap = window.gsap, c = new PIXI.Container();
  c.scale.set(escala);
  const so = sprite(sombra()), tr = sprite(tronco(), 0.5, 0.975);
  so.scale.set(0.62, 0.58);
  const hojas = COPAS.map(([x, y, k], i) => {
    const s = sprite(copa((i + semilla) % 3), 0.5, 0.42);
    s.position.set(x, y); s.k = k / E; s.x0 = x; s.f = i * 1.7 + semilla;
    s.scale.set(s.k);
    return s;
  });
  c.addChild(so, tr, ...hojas);
  c.vivo = 1; c.tr = tr; c.hojas = hojas;
  // rama por rama
  c.crecer = (calma) => {
    if (calma) { c.alpha = 0; return gsap.to(c, { alpha: 1, duration: 0.6 }); }
    tr.scale.set(0.2 / E, 0); so.alpha = 0;
    hojas.forEach((h) => h.scale.set(0));
    const t = gsap.timeline();
    t.to(so, { alpha: 1, duration: 0.8 }, 0).to(tr.scale, { x: 1 / E, y: 1 / E, duration: 0.85, ease: "back.out(1.5)" }, 0);
    hojas.forEach((h, i) => t.to(h.scale, { x: h.k, y: h.k, duration: 0.8, ease: "elastic.out(1,0.55)" }, 0.34 + i * 0.075));
    return t;
  };
  c.dormir = () => { c.vivo = 0; hojas.forEach((h) => h.scale.set(0)); tr.tint = 0x9aa0a8; };
  c.despertar = (calma) => {
    if (c.vivo) return;
    c.vivo = 1; tr.tint = 0xffffff;
    hojas.forEach((h, i) => gsap.to(h.scale, { x: h.k, y: h.k, duration: calma ? 0.4 : 0.75, delay: calma ? 0 : i * 0.045, ease: calma ? "none" : "elastic.out(1,0.55)" }));
  };
  c.mece = (t, f = 1) => {
    for (const h of hojas) { h.rotation = Math.sin(t * 1.1 + h.f) * 0.045 * f; h.x = h.x0 + Math.sin(t * 0.8 + h.f) * 2.2 * f; }
  };
  return c;
}

export const piedra = (v = 0) => tex("piedra" + v, 96, 76, (x) => {
  const r = azar(7 + v * 13);
  elipse(x, 50, 52, 41, 19, "rgba(5,25,50,.28)");
  for (const [px, py, w, h] of [[34, 43, 26, 18], [61, 45, 25, 16], [48, 32, 25, 19]]) {
    const k = 0.9 + r() * 0.15;
    elipse(x, px, py, w * k, h * k, grad(x, py - h, py + h, "#d5dbd8", "#93a0a6", "#5f6f7b"), (r() - 0.5) * 0.3);
    elipse(x, px - w * 0.25, py - h * 0.42, w * 0.42, h * 0.24, "rgba(255,255,255,.4)", -0.2);
  }
  for (let i = 0; i < 9; i++) elipse(x, 34 + r() * 30, 22 + r() * 12, 3 + r() * 5, 2 + r() * 2.5, "rgba(87,160,86,.75)");
});

export const juncos = (v = 0) => tex("juncos" + v, 140, 130, (x) => {
  const r = azar(41 + v * 17);
  elipse(x, 70, 112, 60, 14, "rgba(20,90,70,.34)");
  for (let i = 0; i < 46; i++) {
    const b = 18 + r() * 104, a = 34 + r() * 62, dx = (b - 70) * 0.28 + (r() - 0.5) * 16;
    x.strokeStyle = ["#2c8f5c", "#47b468", "#86d37a", "#1f7552"][(r() * 4) | 0]; x.lineWidth = 2 + r() * 2.2;
    x.beginPath(); x.moveTo(b, 113 + r() * 6); x.quadraticCurveTo(b + dx * 0.3, 113 - a * 0.6, b + dx, 113 - a); x.stroke();
    if (i % 5 === 0) { x.strokeStyle = "#8a5a35"; x.lineWidth = 6.5; x.beginPath(); x.moveTo(b + dx, 113 - a); x.lineTo(b + dx * 1.06, 113 - a - 15); x.stroke(); }
  }
  for (let i = 0; i < 5; i++) {
    const px = 22 + i * 24 + r() * 8, py = 114 + r() * 6;
    x.fillStyle = "#4dbb72"; x.beginPath(); x.ellipse(px, py, 11, 4.6, 0, 0.35, 6.1); x.lineTo(px, py); x.fill();
    if (i % 2) {
      for (let k = 0; k < 5; k++) elipse(x, px + Math.cos(k * 1.26) * 3.4, py - 3 + Math.sin(k * 1.26) * 2, 3, 2, "#ffd1ee", k * 1.26);
      elipse(x, px, py - 3, 1.8, 1.8, "#ffd23f");
    }
  }
});

const PECES = [["#ff8a1f", "#ffd9a0"], ["#ff4f62", "#ffc2c6"], ["#ffd23f", "#fff3c0"], ["#e9f6ff", "#9fd6f5"]];
const pez = (v) => tex("pez" + v, 64, 28, (x) => {
  const [a, b] = PECES[v % 4];
  x.fillStyle = a; x.beginPath(); x.moveTo(60, 14); x.bezierCurveTo(50, 2, 30, 3, 16, 12); x.lineTo(16, 16); x.bezierCurveTo(30, 25, 50, 26, 60, 14); x.fill();
  elipse(x, 40, 13, 14, 3.2, b);
  x.fillStyle = a; x.globalAlpha = 0.75; x.beginPath(); x.moveTo(40, 5); x.lineTo(30, 0); x.lineTo(31, 7); x.moveTo(40, 23); x.lineTo(30, 28); x.lineTo(31, 21); x.fill();
  x.globalAlpha = 1;
  for (const y of [10, 18]) elipse(x, 53, y, 1.7, 1.7, "#12233f");
});
const aleta = (v) => tex("aleta" + v, 24, 26, (x) => {
  x.fillStyle = PECES[v % 4][0]; x.globalAlpha = 0.9;
  x.beginPath(); x.moveTo(24, 13); x.quadraticCurveTo(8, 6, 1, 1); x.quadraticCurveTo(8, 13, 1, 25); x.quadraticCurveTo(8, 20, 24, 13); x.fill();
});
export function nuevoPez(v, k = 1) {
  const c = new PIXI.Container(), so = sprite(pez(v)), al = sprite(aleta(v), 1, 0.5), cu = sprite(pez(v));
  so.tint = 0x0b3a5c; so.alpha = 0.22; so.position.set(4, 12); al.x = -15;
  c.addChild(so, al, cu); c.scale.set(k); c.al = al;
  return c;
}

export const libelula = () => tex("libelula", 60, 44, (x) => {
  for (const [a, l] of [[-0.5, 25], [0.5, 25], [-0.15, 22], [0.15, 22]]) for (const d of [-1, 1]) {
    x.save(); x.translate(36, 22); x.rotate(d * (1.57 + a * 0.6)); elipse(x, l * 0.5, 0, l * 0.5, 4, "rgba(200,245,255,.72)"); x.restore();
  }
  x.strokeStyle = "#0b7fb8"; x.lineWidth = 3.6; x.beginPath(); x.moveTo(6, 22); x.lineTo(38, 22); x.stroke();
  elipse(x, 42, 22, 4.6, 4.6, "#00c3f5");
});

// ---- la garza
const BLANCO = "#f8fcff", GRIS = "#b9cfe0", TINTA = "#1d3b63", PATA = "#e8a13a", PICO = "#ffb52e";
const garzaPie = () => tex("garzaPie", 150, 210, (x) => {
  x.strokeStyle = PATA; x.lineWidth = 4;
  for (const d of [0, 13]) {
    x.beginPath(); x.moveTo(70 + d, 130); x.lineTo(68 + d, 166); x.lineTo(73 + d, 202); x.lineTo(84 + d, 204);
    x.moveTo(73 + d, 202); x.lineTo(62 + d, 205); x.stroke();
  }
  x.strokeStyle = BLANCO; x.lineWidth = 13; x.beginPath(); x.moveTo(90, 96); x.bezierCurveTo(120, 82, 78, 62, 98, 38); x.stroke();
  x.strokeStyle = "rgba(150,180,205,.5)"; x.lineWidth = 3; x.beginPath(); x.moveTo(95, 98); x.bezierCurveTo(126, 84, 84, 62, 103, 42); x.stroke();
  x.fillStyle = BLANCO; x.beginPath(); x.moveTo(104, 92); x.bezierCurveTo(110, 128, 78, 146, 48, 140); x.bezierCurveTo(30, 138, 16, 146, 6, 154); x.bezierCurveTo(16, 118, 46, 82, 104, 92); x.fill();
  x.fillStyle = GRIS; x.beginPath(); x.moveTo(86, 98); x.bezierCurveTo(84, 124, 52, 134, 10, 150); x.bezierCurveTo(26, 118, 52, 98, 86, 98); x.fill();
  x.strokeStyle = BLANCO; x.lineWidth = 2;
  for (let i = 0; i < 4; i++) { x.beginPath(); x.moveTo(78 - i * 8, 102 + i * 5); x.quadraticCurveTo(56 - i * 5, 122 + i * 3, 26 - i * 2, 138 + i * 3); x.stroke(); }
  elipse(x, 103, 33, 14, 10, BLANCO, -0.15);
  x.fillStyle = PICO; x.beginPath(); x.moveTo(113, 27); x.lineTo(148, 36); x.lineTo(113, 39); x.fill();
  x.strokeStyle = TINTA; x.lineWidth = 3.4; x.beginPath(); x.moveTo(106, 26); x.quadraticCurveTo(88, 20, 72, 32); x.stroke();
  elipse(x, 108, 31, 2.3, 2.3, TINTA);
});
const garzaCuerpo = () => tex("garzaCuerpo", 220, 70, (x) => {
  x.strokeStyle = PATA; x.lineWidth = 4;
  for (const d of [0, 7]) { x.beginPath(); x.moveTo(78, 36 + d); x.lineTo(6, 46 + d); x.stroke(); }
  x.fillStyle = BLANCO; x.beginPath(); x.moveTo(60, 44); x.bezierCurveTo(84, 18, 130, 16, 150, 32); x.bezierCurveTo(142, 54, 96, 60, 60, 44); x.fill();
  x.strokeStyle = BLANCO; x.lineWidth = 12; x.beginPath(); x.moveTo(140, 36); x.bezierCurveTo(168, 50, 150, 20, 176, 25); x.stroke();
  elipse(x, 178, 25, 13, 9, BLANCO);
  x.fillStyle = PICO; x.beginPath(); x.moveTo(188, 20); x.lineTo(219, 28); x.lineTo(187, 31); x.fill();
  x.strokeStyle = TINTA; x.lineWidth = 3; x.beginPath(); x.moveTo(181, 18); x.quadraticCurveTo(166, 12, 152, 18); x.stroke();
  elipse(x, 183, 24, 2.1, 2.1, TINTA);
});
const garzaAla = () => tex("garzaAla", 120, 150, (x) => {
  x.fillStyle = GRIS; x.beginPath(); x.moveTo(88, 146); x.bezierCurveTo(96, 96, 78, 34, 20, 4); x.bezierCurveTo(8, 40, 14, 100, 46, 146); x.fill();
  x.fillStyle = BLANCO; x.beginPath(); x.moveTo(90, 148); x.bezierCurveTo(100, 108, 92, 56, 52, 24); x.bezierCurveTo(40, 66, 42, 116, 56, 148); x.fill();
  x.strokeStyle = TINTA; x.globalAlpha = 0.75; x.lineWidth = 5;
  for (let i = 0; i < 5; i++) { x.beginPath(); x.moveTo(22 + i * 2, 12 + i * 17); x.lineTo(14 + i * 4, 30 + i * 19); x.stroke(); }
});
export function garza() {
  const c = new PIXI.Container(), vuelo = new PIXI.Container(), cuerpo = sprite(garzaCuerpo()), a1 = sprite(garzaAla(), 0.6, 0.97), a2 = sprite(garzaAla(), 0.6, 0.97), pie = sprite(garzaPie(), 0.5, 0.97);
  a1.position.set(0, -4); a2.position.set(12, -2); a2.tint = 0xc9dcea;
  vuelo.addChild(a2, cuerpo, a1); pie.visible = false;
  c.addChild(vuelo, pie);
  c.aletea = (t) => {
    const k = Math.sin(t * 7.2);
    a1.scale.y = (0.25 + k * 0.85) / E; a2.scale.y = (0.2 + Math.sin(t * 7.2 - 0.35) * 0.8) / E; cuerpo.y = -k * 7;
  };
  c.posa = () => { vuelo.visible = false; pie.visible = true; };
  c.vuela = () => { vuelo.visible = true; pie.visible = false; };
  return c;
}

// ---- lo que hay en la orilla
export const tubo = () => tex("tubo", 150, 100, (x) => {
  suelo(x, 82, 84, 64, 12);
  x.fillStyle = grad(x, 26, 78, "#c6ccd0", "#8d979e", "#5f6b75"); x.beginPath(); x.roundRect(40, 28, 108, 48, 8); x.fill();
  x.fillStyle = "#aeb7bd"; x.beginPath(); x.roundRect(24, 20, 24, 64, 8); x.fill();
  elipse(x, 27, 52, 12, 25, "#39434d");
  x.fillStyle = "#6f7064"; x.beginPath(); x.moveTo(22, 50); x.quadraticCurveTo(8, 60, 4, 92); x.lineTo(30, 92); x.lineTo(34, 60); x.fill();
});
export const planta = () => tex("planta", 190, 130, (x) => { // tanques que limpian el agua usada
  suelo(x, 98, 112, 88, 14);
  for (const [px, c] of [[52, "#8a8f7c"], [98, "#5fae9b"], [144, "#31d3d0"]]) {
    elipse(x, px, 92, 26, 15, "#e9eef2"); x.fillRect(px - 26, 74, 52, 18);
    elipse(x, px, 74, 26, 13, "#c9d5de"); elipse(x, px, 74, 21, 9.5, c);
    x.strokeStyle = "rgba(255,255,255,.7)"; x.lineWidth = 2; x.beginPath(); x.ellipse(px - 3, 73, 10, 4, 0, 3.4, 6); x.stroke();
  }
  x.strokeStyle = "#0b3cb4"; x.lineWidth = 6; x.beginPath(); x.moveTo(73, 62); x.quadraticCurveTo(76, 46, 88, 62); x.moveTo(119, 62); x.quadraticCurveTo(122, 46, 134, 62); x.stroke();
  x.fillStyle = "#00c3f5"; x.beginPath(); x.moveTo(98, 8); x.bezierCurveTo(122, 36, 112, 52, 98, 52); x.bezierCurveTo(84, 52, 74, 36, 98, 8); x.fill();
  elipse(x, 91, 38, 4, 7, "rgba(255,255,255,.7)", 0.3);
});
// quien vive río abajo, con un vaso: 0 espera, 1 le llega clara, 2 le llega turbia o sucia
export const persona = (m = 0) => tex("persona" + m, 120, 150, (x) => {
  suelo(x, 60, 143, 36, 7);
  x.fillStyle = "#8f5532"; x.fillRect(46, 116, 10, 24); x.fillRect(64, 116, 10, 24);
  x.fillStyle = "#ffd23f"; x.beginPath(); x.roundRect(40, 136, 18, 8, 4); x.roundRect(62, 136, 18, 8, 4); x.fill();
  x.fillStyle = "#0b3cb4"; x.beginPath(); x.roundRect(41, 100, 38, 24, 6); x.fill();
  x.fillStyle = grad(x, 70, 112, "#ff7a82", "#f04357"); x.beginPath(); x.roundRect(37, 70, 46, 40, 13); x.fill();
  x.strokeStyle = "#8f5532"; x.lineWidth = 9; x.lineCap = "round";
  x.beginPath(); x.moveTo(40, 80); x.quadraticCurveTo(m === 1 ? 16 : 26, m === 1 ? 66 : 96, m === 1 ? 18 : 34, m === 1 ? 48 : 102); x.stroke();
  x.beginPath(); x.moveTo(80, 80); x.quadraticCurveTo(94, 92, 99, 84); x.stroke();
  x.fillStyle = "rgba(255,255,255,.85)"; x.beginPath(); x.roundRect(90, 58, 22, 30, 4); x.fill();
  if (m) { x.fillStyle = m === 1 ? "#1aa9f0" : "#83802f"; x.beginPath(); x.roundRect(93, 65, 16, 21, 3); x.fill(); }
  elipse(x, 60, 30, 31, 29, "#2b1a18"); elipse(x, 60, 42, 26, 26, "#b0703f"); elipse(x, 35, 44, 5, 7, "#b0703f"); elipse(x, 85, 44, 5, 7, "#b0703f");
  x.fillStyle = "#2b1a18"; x.beginPath(); x.moveTo(33, 36); x.quadraticCurveTo(38, 14, 60, 15); x.quadraticCurveTo(83, 14, 87, 36); x.quadraticCurveTo(74, 25, 62, 29); x.quadraticCurveTo(46, 25, 33, 36); x.fill();
  x.strokeStyle = "#2b1a18"; x.lineWidth = 3.4;
  if (m === 1) { for (const e of [50, 70]) { x.beginPath(); x.arc(e, 45, 4.5, 3.4, 6.1); x.stroke(); } x.fillStyle = "#fff"; x.beginPath(); x.arc(60, 53, 9, 0, 3.15); x.fill(); }
  else { for (const e of [50, 70]) elipse(x, e, 44, 3.4, 4.2, "#2b1a18"); x.beginPath(); if (m === 2) { x.arc(60, 62, 7, 3.6, 5.8); x.moveTo(43, 37); x.lineTo(52, 34); x.moveTo(77, 37); x.lineTo(68, 34); } else { x.moveTo(55, 56); x.lineTo(65, 56); } x.stroke(); }
  elipse(x, 41, 53, 5, 3, "rgba(255,90,90,.35)"); elipse(x, 79, 53, 5, 3, "rgba(255,90,90,.35)");
});
export const cocina = () => tex("cocina", 180, 170, (x) => {
  suelo(x, 90, 152, 82, 14);
  x.fillStyle = grad(x, 70, 152, "#fff3dc", "#f3d9b0"); x.fillRect(24, 70, 130, 82);
  x.fillStyle = "rgba(160,100,60,.14)"; x.fillRect(112, 70, 42, 82);
  x.fillStyle = "#b65a48"; x.fillRect(116, 8, 16, 24);
  x.fillStyle = grad(x, 22, 80, "#ff8a6a", "#d9503f"); x.beginPath(); x.moveTo(10, 78); x.lineTo(40, 26); x.lineTo(140, 26); x.lineTo(170, 78); x.fill();
  x.strokeStyle = "rgba(140,40,30,.35)"; x.lineWidth = 3;
  for (let i = 0; i < 7; i++) { x.beginPath(); x.moveTo(48 + i * 14, 28); x.lineTo(24 + i * 22, 76); x.stroke(); }
  x.fillStyle = "#12558f"; x.beginPath(); x.roundRect(38, 92, 42, 36, 5); x.fill(); x.fillStyle = "#ffe28a"; x.fillRect(42, 96, 34, 28);
  elipse(x, 59, 119, 13, 4, "#51423b"); x.fillRect(70, 116, 12, 3);
  x.fillStyle = "#0b7f86"; x.beginPath(); x.roundRect(98, 96, 32, 56, 5); x.fill(); elipse(x, 123, 126, 2.6, 2.6, "#ffd23f");
});
export const desague = () => tex("desague", 70, 40, (x) => {
  x.fillStyle = "#8d979e"; x.beginPath(); x.roundRect(0, 10, 48, 20, 6); x.fill();
  elipse(x, 47, 20, 7, 11, "#39434d");
  x.fillStyle = "#544638"; x.beginPath(); x.moveTo(48, 16); x.quadraticCurveTo(62, 22, 64, 38); x.lineTo(50, 38); x.fill();
});
export const botella = () => tex("botella", 60, 110, (x) => {
  suelo(x, 31, 102, 24, 7);
  x.fillStyle = "#e6f7ff"; x.beginPath(); x.roundRect(12, 36, 36, 66, 10); x.fill(); x.beginPath(); x.roundRect(22, 18, 16, 24, 4); x.fill();
  x.fillStyle = "#e9a52b"; x.beginPath(); x.roundRect(16, 56, 28, 42, 7); x.fill();
  x.fillStyle = "#ff4f62"; x.beginPath(); x.roundRect(19, 8, 22, 14, 4); x.fill();
  x.fillStyle = "rgba(255,255,255,.7)"; x.beginPath(); x.roundRect(18, 44, 5, 46, 3); x.fill();
});
export const huerto = (n) => tex("huerto" + n, 200, 140, (x) => {
  suelo(x, 100, 120, 92, 14);
  x.fillStyle = "#b98552"; x.beginPath(); x.roundRect(12, 46, 176, 78, 12); x.fill();
  x.fillStyle = n ? "#5b3a28" : "#a27d57"; x.beginPath(); x.roundRect(20, 53, 160, 63, 8); x.fill();
  const r = azar(5);
  for (let f = 0; f < 3; f++) for (let i = 0; i < 6; i++) {
    const px = 36 + i * 26, py = 70 + f * 20, h = [5, 12, 20, 27][n];
    x.strokeStyle = n ? "#3fae5a" : "#b7a15c"; x.lineWidth = 3.4; x.beginPath(); x.moveTo(px, py); x.lineTo(px, py - h); x.stroke();
    if (n) for (const d of [-1, 1]) elipse(x, px + d * 6, py - h * 0.7, 7, 3.6, ["", "#6fcf6a", "#4fbf62", "#3eb05c"][n], d * 0.5);
    if (n === 3) {
      elipse(x, px, py - h, 6, 6, ["#ff4f62", "#ffd23f", "#ff8a1f", "#d95fd8"][(r() * 4) | 0]);
      elipse(x, px - 2, py - h - 2, 2, 2, "rgba(255,255,255,.55)");
    }
  }
});
export const gota = () => tex("gota", 80, 100, (x) => {
  x.fillStyle = grad(x, 6, 94, "#b8fbff", "#22d8f0", "#0b6fe0");
  x.beginPath(); x.moveTo(40, 4); x.bezierCurveTo(60, 36, 74, 50, 74, 64); x.bezierCurveTo(74, 84, 58, 96, 40, 96); x.bezierCurveTo(22, 96, 6, 84, 6, 64); x.bezierCurveTo(6, 50, 20, 36, 40, 4); x.fill();
  elipse(x, 22, 56, 5, 11, "rgba(255,255,255,.85)", 0.35);
  for (const a of [33, 53]) { elipse(x, a, 66, 3.8, 5.2, "#06245e"); elipse(x, a + 1.4, 64, 1.5, 1.5, "#fff"); }
  x.strokeStyle = "#06245e"; x.lineWidth = 2.6; x.beginPath(); x.arc(43, 74, 5.5, 0.3, 2.84); x.stroke();
});
export const luz = () => tex("luz", 128, 128, (x) => {
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.35, "rgba(255,255,255,.42)"); g.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
});
export const rayo = () => tex("rayo", 120, 400, (x) => {
  // franjas superpuestas en vez de "blur", que no existe en todos los teléfonos
  for (let i = 0; i < 12; i++) {
    const k = i / 12;
    x.fillStyle = grad(x, 0, 400, "rgba(255,250,215,.13)", "rgba(255,245,190,.06)", "rgba(255,245,190,0)");
    x.beginPath(); x.moveTo(40 + k * 18, 0); x.lineTo(80 - k * 18, 0); x.lineTo(118 - k * 52, 400); x.lineTo(2 + k * 52, 400); x.fill();
  }
});
export const hoja = () => tex("hoja", 20, 12, (x) => elipse(x, 10, 6, 9, 4, "#8fdc7d"));
export const matita = (v) => tex("matita" + v, 50, 36, (x) => {
  const r = azar(v * 9 + 3);
  for (let i = 0; i < 13; i++) {
    const b = 12 + r() * 26;
    x.strokeStyle = ["#dfe8b8", "#c5d994", "#a9cc80"][i % 3]; x.lineWidth = 2;
    x.beginPath(); x.moveTo(b, 34); x.quadraticCurveTo(b, 22, b + (b - 25) * 0.7, 8 + r() * 14); x.stroke();
  }
});
export const aro = () => tex("aro", 110, 60, (x) => {
  x.strokeStyle = "rgba(255,255,255,.95)"; x.lineWidth = 4; x.setLineDash([11, 8]); x.fillStyle = "rgba(255,255,255,.22)";
  x.beginPath(); x.ellipse(55, 30, 48, 24, 0, 0, 7); x.fill(); x.stroke();
});

// Los mismos dibujos, para los botones de la página
export function icono(tipo) {
  if (tipo !== "arbol") return { piedra: piedra(), humedal: juncos(), planta: planta(), botella: botella(), huerto: huerto(3), gota: gota() }[tipo].cv.toDataURL();
  const tr = tronco().cv, cs = [0, 1, 2].map((v) => copa(v).cv);
  return lienzo(220, 262, (x) => {
    x.drawImage(tr, 35, 68, 150, 190);
    COPAS.forEach(([a, b, k], i) => x.drawImage(cs[(i + 1) % 3], 110 + a - 65 * k, 253 + b - 47 * k, 130 * k, 112 * k));
  }).toDataURL();
}
// la flecha amarilla que dice "aquí"
export const flecha = () => new PIXI.Graphics().poly([-13, -50, 13, -50, 13, -24, 30, -24, 0, 8, -30, -24, -13, -24]).fill({ color: 0xffd23f }).stroke({ width: 5, color: 0x051d5e, join: "round" });
