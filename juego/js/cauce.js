// Reglas y niveles de "Ábrele paso al río". Sin gráficos: se prueban con node.
import { Tierra, Fluido, ANCHO } from "./fluido.js";
export const DT = 1 / 120;
const LIMPIA = 0.4, ACEITADA = 0.3, POZO = 185;

// El valle se ve desde río abajo: y = 0 son las montañas, y = 1600 está cerca de ti, y la pendiente baja hacia ti.
// Cada nivel enseña una sola cosa, paso a paso:
// paso = { k: qué se mide, texto: la tarea, en: dónde va la flecha, ruta: un camino posible (hay muchos) }
// charcos = [x, y, ancho, alto] · casas, arbolEn y plantaEn = [x, y, tamaño] de lo que está de pie junto al agua
export const NIVELES = [
  {
    id: "abre", titulo: "Ábrele paso al río",
    charco: [200, 250, 260, 110], entra: [[350, 60, 358, 170], [358, 170, 330, 280]], manantial: [351, 75], nombre: "Río",
    huecos: [[390, 640, 200, 120]], piedras: [[190, 690, 255, 705, 40], [390, 1060, 480, 1045, 38]],
    arbol: { x: 390, y: 640, w: 200, h: 120, meta: 120 }, arbolEn: [642, 730, 0.85], salida: { meta: 190 },
    pasos: [
      { k: "arbol", texto: "Arrastra desde el río hasta el ahuehuete", en: [490, 690], ruta: [[340, 335], [400, 490], [480, 670]] },
      { k: "salida", texto: "Ahora llévale agua a quien vive río abajo", en: [270, 1420], ruta: [[520, 735], [600, 900], [590, 1070], [450, 1230], [320, 1400]] },
    ],
  },
  {
    id: "pueblo", titulo: "Todos usamos agua",
    charco: [330, 250, 260, 110], entra: [[425, 60, 420, 170], [420, 170, 450, 280]], manantial: [425, 75], nombre: "Río",
    huecos: [[235, 620, 190, 100]], piedras: [[540, 660, 605, 675, 42], [500, 1010, 570, 1000, 40]],
    canal: [[345, 845, 270, 980], [270, 980, 345, 1150], [345, 1150, 270, 1410]],
    pueblo: { x: 235, y: 620, w: 190, h: 100, meta: 110, sale: [345, 850] }, casas: [[70, 630, 0.8], [165, 690, 0.86], [55, 760, 0.95]], tubo: [[190, 735], [250, 775], [320, 800], [345, 842]], salida: { meta: 170 },
    pasos: [
      { k: "pueblo", texto: "Llévale agua al pueblo", en: [330, 665], ruta: [[420, 340], [350, 490], [330, 650]] },
      { k: "salida", texto: "Mira a dónde va el agua que ya se usó", en: [270, 1420] },
    ],
  },
  {
    id: "planta", titulo: "Ahora tú vives río abajo", llega: true,
    charco: [330, 250, 260, 110], entra: [[425, 60, 420, 170], [420, 170, 450, 280]], manantial: [425, 75], nombre: "Agua usada",
    huecos: [[170, 550, 210, 95], [385, 765, 85, 65], [430, 960, 190, 120]], piedras: [[570, 560, 625, 580, 42], [120, 1010, 190, 1025, 42]],
    planta: { x: 170, y: 550, w: 210, h: 95, sale: [425, 785] }, plantaEn: [235, 800, 1.35], tuboLimpio: [[320, 770], [365, 762], [400, 768], [422, 782]],
    arbol: { x: 430, y: 960, w: 190, h: 120, meta: 120 }, arbolEn: [655, 1060, 0.8], salida: { meta: 190 },
    pasos: [
      { k: "planta", texto: "Lleva el agua sucia a la planta que la limpia", en: [275, 595], ruta: [[420, 340], [350, 450], [290, 570]] },
      { k: "arbol", texto: "Ya está limpia. Llévala al ahuehuete", en: [525, 1010], ruta: [[435, 815], [470, 890], [515, 985]] },
      { k: "salida", texto: "Y ahora, a quien vive río abajo", en: [270, 1420], ruta: [[490, 1060], [420, 1220], [310, 1400]] },
    ],
  },
  {
    id: "lluvia", titulo: "Llegó la lluvia", lluvia: true,
    charco: [170, 230, 390, 115], nombre: "Agua de lluvia",
    huecos: [[215, 480, 180, 90], [385, 660, 80, 60], [470, 770, 195, 90], [345, 930, 80, 60], [150, 1080, 190, 115]],
    piedras: [[560, 520, 625, 535, 40], [430, 1250, 480, 1240, 38]],
    pueblo: { x: 215, y: 480, w: 180, h: 90, meta: 110, sale: [425, 678], aceite: true }, casas: [[62, 470, 0.75], [150, 530, 0.82], [45, 610, 0.9]], tubo: [[175, 570], [250, 615], [345, 640], [420, 668]], botellaEn: [225, 700],
    planta: { x: 470, y: 770, w: 195, h: 90, sale: [385, 950] }, plantaEn: [590, 1000, 1.25], tuboLimpio: [[500, 965], [460, 940], [425, 935], [390, 946]],
    arbol: { x: 150, y: 1080, w: 190, h: 115, meta: 110 }, arbolEn: [85, 1175, 0.8], salida: { meta: 190 },
    pasos: [
      { k: "pueblo", texto: "Llévale agua de lluvia al pueblo", en: [305, 520], ruta: [[330, 330], [290, 410], [305, 505]] },
      { k: "aceite", texto: "Guarda el aceite: toca la botella", en: [225, 610] },
      { k: "planta", texto: "Lleva el agua usada a la planta", en: [567, 810], ruta: [[430, 705], [490, 745], [550, 800]] },
      { k: "arbol", texto: "Lleva el agua limpia al ahuehuete", en: [245, 1130], ruta: [[385, 975], [330, 1040], [260, 1105]] },
      { k: "salida", texto: "Y ahora, a quien vive río abajo", en: [270, 1420], ruta: [[245, 1180], [255, 1290], [265, 1400]] },
    ],
  },
];
const HUMEDAL_1 = { x: 400, y: 430, w: 230, h: 115, meta: 60 };
const CON_HUMEDAL = [
  { k: "humedal", texto: "El agua te llegó sucia. Pásala por el humedal", en: [515, 480], ruta: [[400, 335], [450, 400], [490, 460]] },
  { k: "arbol", texto: "Ya está más limpia. Llévala al ahuehuete", en: [490, 690], ruta: [[520, 530], [500, 590], [490, 670]] },
];
export const SALIDA = [85, 1375, 370, 120], VECINO = [565, 1425]; // el pozo y donde espera quien vive río abajo

export class Partida {
  constructor(nivel, agua = { sucio: 0, aceite: 0 }, semilla = 7) {
    let N = NIVELES[nivel];
    // si quien te pasó el río te lo dejó sucio, el primer tramo trae un humedal para ayudarlo
    if (nivel === 0 && (agua.sucio >= LIMPIA - 0.05 || agua.aceite >= ACEITADA - 0.05)) { const H = HUMEDAL_1; N = { ...N, huecos: [...N.huecos, [H.x, H.y, H.w, H.h]], humedal: H, nombre: "Así te llegó", pasos: [...CON_HUMEDAL, N.pasos[1]] }; }
    this.nivel = N; const t = this.tierra = new Tierra();
    let a = semilla; this.azar = () => ((a = (Math.imul(a, 1664525) + 1013904223) >>> 0) / 4294967296);
    this.agua = agua; this.t = 0; this.pasos = 0; this.avisos = [];
    for (const c of [...N.huecos, N.charco, SALIDA]) t.hueco(...c, 58);
    for (const c of N.entra || []) t.excava(...c, 24, true);
    for (const c of N.canal || []) t.excava(...c, 25, true);
    for (const p of N.piedras) t.piedra(...p);
    this.fluido = new Fluido(t, 950);
    { const [x, y, w, h] = N.charco; for (let yy = y + 26; yy < y + h - 8; yy += 11) for (let xx = x + 16; xx < x + w - 12; xx += 11) if (t.en(xx, yy) < 0.1) this.gota(xx, yy); }
    const suelo = (z, alto) => z && { x: z.x + 6, y: z.y + z.h - alto, w: z.w - 12, h: alto };
    this.zArbol = suelo(N.arbol, 58); this.zPueblo = suelo(N.pueblo, 52); this.zCopa = N.arbol && { x: N.arbol.x, y: N.arbol.y + 14, w: N.arbol.w, h: N.arbol.h - 72 }; this.zPlanta = suelo(N.planta, 48); this.zHumedal = N.humedal && { ...N.humedal };
    this.zSalida = { x: 60, y: SALIDA[1] + 10, w: 430, h: 150 };
    this.arbol = 0; this.pueblo = 0; this.pozo = 0; this.fuera = 0; this.cola = 0; this.enPlanta = 0; this.tratadas = 0; this.lavadas = 0; this.botella = false; this.hubo = {};
    this.mezcla = { sucio: agua.sucio, aceite: agua.aceite };
  }
  gota(x, y, s = this.agua.sucio, a = this.agua.aceite, vx = 0, vy = 0) { return this.fluido.nueva(x + this.azar() - 0.5, y + this.azar() - 0.5, s, a, vx, vy); }
  // si la salida del tubo está llena, el agua espera: a presión atravesaría la tierra y se iría río arriba
  cabe([x, y]) { const f = this.fluido; let n = 0; for (let i = 0; i < f.n; i++) if (Math.abs(f.x[i] - x) < 45 && Math.abs(f.y[i] - y) < 45 && ++n > 34) return false; return true; }
  avisa(que) { if (!this.hubo[que]) { this.hubo[que] = true; this.avisos.push(que); } }
  excava(x0, y0, x1, y1, r = 27) { return this.tierra.excava(x0, y0, x1, y1, r); }
  paso() {
    const { nivel: N, fluido: f } = this, p = this.pasos++;
    this.t += DT;
    // ---- entra agua: manantial o lluvia
    if (N.manantial && p % 3 === 0 && f.n < 780) this.gota(N.manantial[0], N.manantial[1], undefined, undefined, (this.azar() - 0.5) * 30, 160);
    if (N.lluvia && p % 3 === 0 && f.n < 780) this.gota(N.charco[0] + 50 + this.azar() * (N.charco[2] - 100), N.charco[1] + 30 + this.azar() * 40, 0, 0);
    f.paso(DT);
    let n = 0, s = 0, a = 0;
    const dentro = (z, i) => z && f.x[i] > z.x && f.x[i] < z.x + z.w && f.y[i] > z.y && f.y[i] < z.y + z.h;
    for (let i = f.n - 1; i >= 0; i--) {
      const limpia = f.sucio[i] < LIMPIA && f.aceite[i] < ACEITADA;
      if (f.y[i] > 1590) { f.quita(i); continue; }
      if (N.arbol && this.arbol < N.arbol.meta && dentro(this.zArbol, i)) { if (limpia) { f.quita(i); if (++this.arbol === N.arbol.meta) this.avisa("arbol"); continue; } if (f.edad[i] > 3) this.avisa("arbolNo"); }
      if (N.arbol && Math.abs(f.vy[i]) < 120 && this.azar() < 0.03 && dentro(this.zCopa, i)) { f.quita(i); continue; } // el árbol sigue bebiendo: el agua no tapa la copa
      if (N.pueblo && dentro(this.zPueblo, i)) { // las casas usan toda el agua que les llega: nunca se inundan
        f.quita(i); if (this.cola < 90) this.cola++;
        if (this.pueblo < N.pueblo.meta && ++this.pueblo === N.pueblo.meta) this.avisa("pueblo");
        continue;
      }
      if (N.planta && this.enPlanta < 240 && dentro(this.zPlanta, i)) { this.enPlanta++; f.quita(i); this.avisa("planta"); continue; }
      if (this.zHumedal && dentro(this.zHumedal, i)) { const antes = f.sucio[i]; f.sucio[i] *= 0.978; if (antes >= LIMPIA && f.sucio[i] < LIMPIA) this.lavadas++; f.aceite[i] *= 0.978; f.vx[i] *= 0.985; f.vy[i] *= 0.985; // las raíces frenan el agua y la limpian poco a poco
        if (f.sucio[i] > 0.3) this.avisa("humedal"); }
      if (dentro(this.zSalida, i)) { // el pozo se llena primero; lo que sobra sigue río abajo
        n++; s += f.sucio[i]; a += f.aceite[i];
        if (this.pozo > POZO && this.azar() < 0.004) { this.fuera++; f.quita(i); }
      }
    }
    this.pozo = n;
    if (n > 5) { this.mezcla.sucio += (s / n - this.mezcla.sucio) * 0.02; this.mezcla.aceite += (a / n - this.mezcla.aceite) * 0.02; }
    // ---- el agua que usó el pueblo regresa, usada
    if (this.cola > 0 && this.t > 1 && p % 5 === 0 && this.cabe(N.pueblo.sale)) {
      const con = N.pueblo.aceite && !this.botella && (this.usadas = (this.usadas || 0) + 1) % 4 === 0;
      if (this.gota(...N.pueblo.sale, 0.95, con ? 1 : 0, 30, 60)) { this.cola--; this.avisa("usada"); }
    }
    if (this.enPlanta > 0 && p % 3 === 0 && this.cabe(N.planta.sale) && this.gota(...N.planta.sale, 0.02, 0, 30, 40)) { this.enPlanta--; this.tratadas++; }
  }
  // lo limpia que sale el agua (0 a 1) y lo que falta
  get salida() { return this.pozo + this.fuera; }
  get calidad() { return Math.max(0, 1 - this.mezcla.sucio - this.mezcla.aceite * 0.8); }
  avance(k) {
    const N = this.nivel;
    return Math.min(1, { arbol: () => this.arbol / N.arbol.meta, pueblo: () => this.pueblo / N.pueblo.meta, salida: () => this.salida / N.salida.meta, planta: () => this.tratadas / 50, humedal: () => this.lavadas / N.humedal.meta, aceite: () => (this.botella ? 1 : 0) }[k]());
  }
  get metas() { return this.nivel.pasos.map((q) => [q.k, this.avance(q.k)]); }
  get lista() { return this.metas.every((m) => m[1] >= 1); }
}
