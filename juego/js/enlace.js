// El río viaja dentro del enlace: solo números. Un enlace alterado se ignora.
import { TIPOS, RIEGOS, GOTAS, valida, gastadas } from "./rio.js";

export const ANIMALES = ["Garza", "Rana", "Libélula", "Nutria", "Tortuga", "Golondrina", "Ardilla", "Mariposa", "Trucha", "Luciérnaga", "Liebre", "Lechuza", "Abeja", "Salamandra", "Codorniz", "Coneja"];
export const CUALIDADES = ["Valiente", "Alegre", "Paciente", "Brillante", "Tranquila", "Veloz", "Curiosa", "Fuerte", "Amable", "Soñadora", "Azul", "Dorada", "Cantora", "Viajera", "Sabia", "Traviesa"];
export const apodo = (n) => `${ANIMALES[(n >> 4) & 15]} ${CUALIDADES[n & 15]}`;
export const FRASES = [
  "Te lo dejo lo más limpio que pude.", "Ahora te toca a ti. Yo confío.", "Mira quién volvió al río.", "Cuídalo y pásalo.",
];
export const MAX_TRAMOS = 5;
const VERSION = 1, VERSION_C = 2; // la 2 es "Ábrele paso al río"

function escritor() {
  const bits = [];
  return { pon(v, n) { for (let i = n - 1; i >= 0; i--) bits.push((v >> i) & 1); }, bits };
}
function lector(bytes) {
  let p = 0;
  return (n) => {
    if (p + n > bytes.length * 8) throw new Error("corto");
    let v = 0;
    for (let i = 0; i < n; i++, p++) v = (v << 1) | ((bytes[p >> 3] >> (7 - (p & 7))) & 1);
    return v;
  };
}
const suma = (b) => b.reduce((h, x) => (Math.imul(h ^ x, 16777619) >>> 0), 2166136261) & 0xffff;
const a6 = (x) => Math.round(Math.min(1, Math.max(0, x)) * 63);
const b64 = {
  de: (b) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""),
  a: (t) => Uint8Array.from(atob(t.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)),
};

// r = { juego:"a"|"b"|"c", sucio, aceite, oxi, caudal, personas, quien, rio, frase, tramos:[{piezas:[{tipo,pos}], riegos}] }
export function codificar(r) {
  const w = escritor();
  w.pon(r.juego === "c" ? VERSION_C : VERSION, 4); w.pon(r.juego === "b" ? 1 : 0, 1);
  for (const k of ["sucio", "aceite", "oxi", "caudal"]) w.pon(a6(r[k]), 6);
  w.pon(Math.min(16383, r.personas), 14); w.pon(r.quien & 255, 8); w.pon(r.rio & 0xffffff, 24); w.pon(r.frase & 3, 2);
  const tr = (r.tramos || []).slice(-MAX_TRAMOS);
  w.pon(tr.length, 3);
  for (const t of tr) {
    w.pon(t.riegos, 2); w.pon(t.piezas.length, 4);
    for (const p of t.piezas) { w.pon(TIPOS.indexOf(p.tipo), 3); w.pon(p.pos, 6); }
  }
  const bytes = new Uint8Array(Math.ceil(w.bits.length / 8));
  w.bits.forEach((b, i) => { bytes[i >> 3] |= b << (7 - (i & 7)); });
  const h = suma(bytes);
  return b64.de([...bytes, h >> 8, h & 255]);
}
export function decodificar(texto) {
  try {
    if (!/^[A-Za-z0-9_-]{10,400}$/.test(texto || "")) return null;
    const todo = b64.a(texto), bytes = todo.slice(0, -2);
    if (suma(bytes) !== ((todo[todo.length - 2] << 8) | todo[todo.length - 1])) return null;
    const lee = lector(bytes);
    const ver = lee(4), bit = lee(1);
    if (ver !== VERSION && ver !== VERSION_C) return null;
    const r = { juego: ver === VERSION_C ? "c" : bit ? "b" : "a" };
    for (const k of ["sucio", "aceite", "oxi", "caudal"]) r[k] = lee(6) / 63;
    r.personas = lee(14); r.quien = lee(8); r.rio = lee(24); r.frase = lee(2);
    const n = lee(3);
    if (n > MAX_TRAMOS || r.personas < 1) return null;
    r.tramos = [];
    for (let i = 0; i < n; i++) {
      const riegos = lee(2), m = lee(4), piezas = [];
      for (let j = 0; j < m; j++) piezas.push({ tipo: TIPOS[lee(3)], pos: lee(6) });
      const lug = new Set(piezas.map((p) => p.pos));
      if (riegos > RIEGOS || !piezas.every(valida) || lug.size !== m || gastadas(piezas, riegos) > GOTAS) return null;
      r.tramos.push({ riegos, piezas });
    }
    return r;
  } catch { return null; }
}
