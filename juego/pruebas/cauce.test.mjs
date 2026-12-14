import test from "node:test";
import assert from "node:assert/strict";
import { Partida, NIVELES } from "../js/cauce.js";

// Caminos de ejemplo: [segundo, [puntos]]. Hay muchos otros.
const CAMINOS = NIVELES.map((N) => N.pasos.filter((q) => q.ruta).map((q, i) => [[0, 7, 15][i] ?? 20, q.ruta])); // los mismos que enseña la guía de puntos
export function juega(n, agua, cam = CAMINOS[n], seg = 90, antes) {
  const p = new Partida(n, agua), cola = cam.map((c) => [...c]);
  if (n === 3) p.botella = true;
  antes?.(p);
  while (p.t < seg && !p.lista) {
    while (cola.length && cola[0][0] <= p.t) { const pts = cola.shift()[1]; for (let i = 1; i < pts.length; i++) p.excava(...pts[i - 1], ...pts[i]); }
    p.paso();
  }
  return p;
}
test("sin excavar no se cumple ninguna meta", () => { for (let n = 0; n < 4; n++) { const p = juega(n, { sucio: 0, aceite: 0 }, [], 12); assert.ok(!p.lista); assert.equal(p.arbol, 0); } });
test("cada nivel se puede lograr", () => { for (let n = 0; n < 4; n++) { const p = juega(n, { sucio: n === 2 ? 0.7 : 0, aceite: 0 }); assert.ok(p.lista, `${NIVELES[n].id}: ${JSON.stringify(p.metas)} n=${p.fluido.n}`); console.log(NIVELES[n].id, p.t.toFixed(0) + "s", p.mezcla, "tratadas", p.tratadas); } });
test("sin tratamiento, el agua usada llega a quien sigue", () => { const p = juega(1, { sucio: 0, aceite: 0 }); assert.ok(p.mezcla.sucio > 0.35, `${p.mezcla.sucio}`); });
test("la planta limpia lo que le llega", () => { const p = juega(2, { sucio: 0.8, aceite: 0.2 }); assert.ok(p.mezcla.sucio < 0.2, `${p.mezcla.sucio}`); });
test("si el agua no pasa por la planta, sigue sucia y el árbol no bebe", () => { const p = juega(2, { sucio: 0.8, aceite: 0 }, [[0, [[500, 340], [500, 640], [525, 985]]], [8, [[490, 1060], [420, 1220], [310, 1400]]]], 40); assert.equal(p.arbol, 0); assert.ok(p.mezcla.sucio > 0.6); });
test("guardar el aceite en la botella evita que salga", () => { const p = juega(3, { sucio: 0, aceite: 0 }, undefined, 90, (q) => { q.botella = true; }); assert.ok(p.lista && p.mezcla.aceite < 0.02); });
test("los mismos trazos dan siempre el mismo río", () => { const a = juega(0, { sucio: 0, aceite: 0 }), b = juega(0, { sucio: 0, aceite: 0 }); assert.equal(a.t, b.t); assert.equal(a.fluido.x[5], b.fluido.x[5]); });
test("las casas nunca se inundan", () => { for (const n of [1, 3]) { const p = juega(n, { sucio: 0, aceite: 0 }, undefined, 60); const z = p.zPueblo, f = p.fluido; for (let k = 0; k < 2400; k++) p.paso(); let c = 0; for (let i = 0; i < f.n; i++) if (f.x[i] > z.x && f.x[i] < z.x + z.w && f.y[i] > z.y && f.y[i] < z.y + z.h) c++; assert.ok(c < 6, `${c}`); } });
test("si el río llega sucio, el primer tramo se puede limpiar", () => { const q = new Partida(0, { sucio: 1, aceite: 0.6 }).nivel.pasos, p = juega(0, { sucio: 1, aceite: 0.6 }, [[0, q[0].ruta], [2, q[1].ruta], [10, q[2].ruta]]); assert.ok(p.lista, JSON.stringify(p.metas)); assert.ok(p.mezcla.sucio < 0.45, `${p.mezcla.sucio}`); console.log("recibido sucio", p.t.toFixed(0) + "s", p.mezcla); });
test("cada nivel pide una tarea a la vez y la flecha cae dentro del mundo", () => { for (const N of NIVELES) for (const q of N.pasos) { assert.ok(q.texto.length <= 48, q.texto); assert.ok(q.en[0] > 0 && q.en[0] < 720 && q.en[1] < 1500); } });
test("si no guardas el aceite, el tramo de lluvia no termina", () => { const p = juega(3, { sucio: 0, aceite: 0 }, undefined, 40, (q) => { q.botella = false; }); assert.ok(!p.lista); });

test("el agua usada nunca se va río arriba, aunque nadie le abra camino", () => {
  for (const i of [1, 3]) {
    const p = juega(i, { sucio: 0, aceite: 0 }, [[0, NIVELES[i].pasos[0].ruta]], 40), f = p.fluido, techo = NIVELES[i].pueblo.sale[1] - 75;
    for (let k = 0; k < f.n; k++) if (f.y[k] < techo) assert.ok(f.sucio[k] < 0.05 && f.aceite[k] < 0.05, `tramo ${i + 1}: gota sucia en y=${f.y[k].toFixed(0)}`);
  }
});
