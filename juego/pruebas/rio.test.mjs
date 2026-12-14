// node --test juego/pruebas/
import test from "node:test";
import assert from "node:assert/strict";
import * as R from "../js/rio.js";
import { codificar, decodificar, MAX_TRAMOS } from "../js/enlace.js";

function azar(semilla) { let a = semilla; return () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; }; }
function alAzar(rnd, riegosFijos) {
  const piezas = [], usado = new Set(); let riegos = riegosFijos ?? Math.floor(rnd() * 4), intentos = 0;
  while (intentos++ < 40) {
    const tipo = R.TIPOS[Math.floor(rnd() * 5)], l = R.lugares(tipo).filter((p) => !usado.has(p));
    if (!l.length || R.gastadas(piezas, riegos) + R.COSTO[tipo] > R.GOTAS) continue;
    const pos = l[Math.floor(rnd() * l.length)]; usado.add(pos); piezas.push({ tipo, pos });
  }
  return { piezas, riegos };
}
// El peor río posible: 40 personas seguidas que solo riegan su huerto.
let peor = R.ESPERA;
for (let i = 0; i < 40; i++) peor = R.recibir(R.resolver(peor, [], 3).sal);
console.log("  peor río que puede llegar:", Object.entries(peor).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(", "));
const ENTRADAS = { nuevo: R.ESPERA, limpio: { sucio: 0.12, aceite: 0.02, oxi: 0.8, caudal: 1 }, peor };

test("la meta nunca empieza cumplida", () => {
  for (const e of Object.values(ENTRADAS)) assert.equal(R.vuelveLaGarza(R.resolver(e, []).est, e, [], 0), false);
});
test("la meta se logra de muchas maneras, también con el peor río", () => {
  for (const [n, e] of Object.entries(ENTRADAS)) {
    const rnd = azar(7), formas = new Set(); let total = 0;
    for (let i = 0; i < 3000; i++) {
      const t = alAzar(rnd);
      if (R.vuelveLaGarza(R.resolver(e, t.piezas, t.riegos).est, e, t.piezas, t.riegos)) { total++; formas.add(t.piezas.map((p) => p.tipo).sort().join()); }
    }
    console.log(`  ${n}: ${(total / 30).toFixed(1)} % de tramos al azar lo logran, ${formas.size} combinaciones distintas`);
    assert.ok(formas.size >= 5, n);
  }
});
test("siempre se puede cuidar el huerto y dejar agua limpia", () => {
  for (const [n, e] of Object.entries(ENTRADAS)) {
    const rnd = azar(11); let ok = 0;
    for (let i = 0; i < 6000; i++) {
      const t = alAzar(rnd);
      if (R.aguaHuerto(t.piezas, t.riegos) >= 3 && R.vuelveLaGarza(R.resolver(e, t.piezas, t.riegos).est, e, t.piezas, t.riegos)) ok++;
    }
    console.log(`  ${n}: ${ok}`); assert.ok(ok > 0, n);
  }
});
test("el mismo tramo da siempre el mismo río", () => {
  const t = alAzar(azar(3)); assert.deepEqual(R.resolver(R.ESPERA, t.piezas, t.riegos), R.resolver(R.ESPERA, t.piezas, t.riegos));
});
test("cada causa empeora su señal y su solución la revierte", () => {
  const b = R.resolver(R.ESPERA, []).sal, p = R.resolver(R.ESPERA, [{ tipo: "planta", pos: 50 }]).sal, a = R.resolver(R.ESPERA, [{ tipo: "botella", pos: 51 }]).sal;
  assert.ok(p.sucio < b.sucio * 0.75 && p.oxi > b.oxi); assert.ok(a.aceite < b.aceite * 0.5);
});
test("cada pieza ayuda y ninguna empeora el agua", () => {
  const b = R.resolver(R.ESPERA, []).sal;
  for (const tipo of R.TIPOS) for (const pos of R.lugares(tipo)) {
    const s = R.resolver(R.ESPERA, [{ tipo, pos }]).sal;
    assert.ok(s.sucio <= b.sucio + 1e-6 && s.aceite <= b.aceite + 1e-6 && s.oxi >= b.oxi - 1e-6, tipo + pos);
  }
});
test("regar el huerto deja menos agua a quien sigue", () => {
  assert.ok(R.resolver(R.ESPERA, [], 3).sal.caudal < R.resolver(R.ESPERA, [], 0).sal.caudal);
});
test("el enlace va y vuelve; alterado, se ignora", () => {
  const rnd = azar(5);
  for (let i = 0; i < 300; i++) {
    const r = { juego: i % 2 ? "a" : "b", sucio: rnd(), aceite: rnd(), oxi: rnd(), caudal: rnd(), personas: 1 + i * 40, quien: i & 255, rio: Math.floor(rnd() * 0xffffff), frase: i & 3, tramos: Array.from({ length: i % 8 }, () => alAzar(rnd)) };
    const t = codificar(r), v = decodificar(t);
    assert.ok(v); assert.ok(Math.abs(v.sucio - r.sucio) < 0.01); assert.equal(v.personas, r.personas); assert.equal(v.rio, r.rio);
    assert.deepEqual(v.tramos, r.tramos.slice(-MAX_TRAMOS)); assert.ok(t.length < 220);
    const j = Math.floor(rnd() * t.length), malo = t.slice(0, j) + (t[j] === "A" ? "B" : "A") + t.slice(j + 1);
    if (j < t.length - 1) assert.equal(decodificar(malo), null);
  }
  for (const x of ["", null, "hola", "<script>", "A".repeat(50), "a".repeat(900)]) assert.equal(decodificar(x), null);
});
