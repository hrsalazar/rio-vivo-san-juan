// Las reglas del río. Una simplificación para jugar, no un modelo científico.
// Sin gráficos ni azar: las mismas piezas dan siempre el mismo río.
export const FILAS = 24, COLS = 9;
export const GOTAS = 12;
export const TIPOS = ["arbol", "piedra", "humedal", "planta", "botella"];
export const COSTO = { arbol: 2, piedra: 1, humedal: 2, planta: 3, botella: 1 };
export const RIEGOS = 3;

// Lugares: 10 alturas × 5 columnas (orilla izq., borde izq., centro, borde der., orilla der.) + 2 especiales
export const POS_PLANTA = 50, POS_BOTELLA = 51;
export const S_TUBO = 0.27, S_COCINA = 0.47, S_HUERTO = 0.68;
const COL_DE = { arbol: [0, 4], piedra: [2], humedal: [1, 3] };
const OCUPADO = new Set([1 * 5 + 4, 2 * 5 + 4, 4 * 5, 5 * 5, 7 * 5 + 4, 8 * 5 + 4]); // tubo, cocina y huerto
export const sDeFila = (i) => 0.17 + i * 0.066;
export const fila = (pos) => Math.floor(pos / 5);
export const col = (pos) => pos % 5;
export const ESPERA = { sucio: 0.35, aceite: 0.08, oxi: 0.5, caudal: 0.9 }; // un río que empieza

export function lugares(tipo) {
  if (tipo === "planta") return [POS_PLANTA];
  if (tipo === "botella") return [POS_BOTELLA];
  const r = [];
  for (let f = 0; f < 10; f++) for (const c of COL_DE[tipo] || []) {
    const p = f * 5 + c;
    if (!OCUPADO.has(p)) r.push(p);
  }
  return r;
}
export const valida = (pz) => !!pz && TIPOS.includes(pz.tipo) && lugares(pz.tipo).includes(pz.pos);
export function gastadas(piezas, riegos = 0) {
  return piezas.reduce((n, p) => n + COSTO[p.tipo], 0) + riegos;
}
// Un humedal junto al huerto también lo riega: cuidar a los dos es posible.
export function aguaHuerto(piezas, riegos) {
  const cerca = piezas.some((p) => p.tipo === "humedal" && col(p.pos) === 3 && fila(p.pos) >= 6 && fila(p.pos) <= 9);
  return Math.min(RIEGOS, riegos + (cerca ? 2 : 0));
}

const lim = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const nuevo = (v) => new Float32Array(FILAS * COLS).fill(v);
export function estadoInicial(e = ESPERA) {
  return { sucio: nuevo(e.sucio), aceite: nuevo(e.aceite), oxi: nuevo(e.oxi) };
}

export function efectos(piezas) {
  const mS = nuevo(1), mA = nuevo(1), aO = nuevo(0);
  for (const p of piezas) {
    if (p.pos >= POS_PLANTA) continue;
    const f0 = Math.round(sDeFila(fila(p.pos)) * FILAS), c = col(p.pos);
    for (let df = 0; df < 5; df++) for (let k = 0; k < COLS; k++) {
      const f = f0 + df;
      if (f >= FILAS) continue;
      const i = f * COLS + k, lado = k / (COLS - 1);
      const cerca = c <= 1 ? 1 - lado : c >= 3 ? lado : 1 - Math.abs(lado - 0.5);
      if (p.tipo === "arbol" && df < 4) { aO[i] += 0.035 * (0.4 + cerca); mS[i] *= 1 - 0.03 * cerca; }
      if (p.tipo === "piedra" && df < 3) aO[i] += 0.1 * (0.4 + cerca);
      if (p.tipo === "humedal" && df < 4) { mS[i] *= 1 - 0.2 * (0.35 + cerca * 0.65); mA[i] *= 1 - 0.09 * (0.35 + cerca * 0.65); aO[i] += 0.015; }
    }
  }
  return { mS, mA, aO };
}

// Un paso: cada fila recibe el agua de la fila de arriba y le pasa lo que le toca.
export function paso(est, entrada, piezas, riegos, ef = efectos(piezas)) {
  const tratada = piezas.some((p) => p.tipo === "planta"), guardado = piezas.some((p) => p.tipo === "botella");
  const diluye = 1 / (0.55 + 0.45 * lim(entrada.caudal - 0.08 * riegos)); // con menos agua, lo mismo ensucia más
  const fT = Math.round(S_TUBO * FILAS), fC = Math.round(S_COCINA * FILAS);
  const S = new Float32Array(est.sucio.length), A = new Float32Array(S.length), O = new Float32Array(S.length);
  for (let f = 0; f < FILAS; f++) for (let k = 0; k < COLS; k++) {
    const i = f * COLS + k;
    const de = (m, q, v0) => {
      if (f === 0) return v0;
      const j = i - COLS, a = k ? m[j - 1] : m[j], b = k < COLS - 1 ? m[j + 1] : m[j];
      return m[j] * (1 - 2 * q) + (a + b) * q;
    };
    let s = de(est.sucio, 0.17, entrada.sucio), a = de(est.aceite, 0.3, entrada.aceite), o = de(est.oxi, 0.2, entrada.oxi);
    const lado = k / (COLS - 1);
    if (f === fT || f === fT + 1) s += (tratada ? 0.03 : 0.42) * diluye * Math.pow(lado, 1.3);
    if (f === fC || f === fC + 1) a += (guardado ? 0 : 0.42) * diluye * Math.pow(1 - lado, 1.3);
    s = lim(s * 0.992 * ef.mS[i]); a = lim(a * 0.992 * ef.mA[i]);
    o = lim(o + (lim(1.02 - s * 1.15 - a * 0.7) - o) * 0.14 + ef.aO[i]);
    S[i] = s; A[i] = a; O[i] = o;
  }
  est.sucio = S; est.aceite = A; est.oxi = O;
  return est;
}

const media = (m, f0, f1) => {
  let t = 0;
  for (let i = f0 * COLS; i < f1 * COLS; i++) t += m[i];
  return t / ((f1 - f0) * COLS);
};
export function salida(est, entrada, riegos) {
  return {
    sucio: media(est.sucio, FILAS - 3, FILAS), aceite: media(est.aceite, FILAS - 3, FILAS), oxi: media(est.oxi, FILAS - 3, FILAS),
    caudal: lim(entrada.caudal + 0.1 - 0.1 * riegos), // manantiales y lluvia devuelven un poco
  };
}
export function resolver(entrada, piezas, riegos = 0) {
  const est = estadoInicial(entrada), ef = efectos(piezas);
  for (let i = 0; i < FILAS + 2; i++) paso(est, entrada, piezas, riegos, ef);
  return { est, sal: salida(est, entrada, riegos) };
}

// Entre una persona y otra el río se recupera un poco solo. Así nadie recibe un río imposible.
export function recibir(sal) {
  return { sucio: lim(sal.sucio * 0.6), aceite: lim(sal.aceite * 0.3), oxi: lim(sal.oxi + (0.85 - sal.oxi) * 0.4), caudal: Math.max(0.55, sal.caudal) };
}

// Cuatro señales de vida, de 0 a 1
export function senales(est, entrada, piezas, riegos) {
  const s = salida(est, entrada, riegos);
  const verde = piezas.reduce((n, p) => n + (p.tipo === "arbol" ? 0.2 : p.tipo === "humedal" ? 0.14 : 0), 0);
  return {
    clara: lim(1 - s.sucio * 1.2 - s.aceite * 0.9), respira: lim(s.oxi), corre: s.caudal,
    vida: lim(0.1 + verde + 0.35 * lim(s.oxi - 0.35)),
  };
}
export function vuelveLaGarza(est, entrada, piezas, riegos) {
  const s = salida(est, entrada, riegos);
  return s.sucio < 0.26 && s.aceite < 0.12 && s.oxi > 0.66 && piezas.some((p) => p.tipo === "arbol");
}
