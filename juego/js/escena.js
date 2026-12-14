// Lo que comparten "Río vivo" y "Sé la gota": la cámara, el despertar, los peces, las partículas y la calidad automática.
import { Agua, ALTO, centro, medio } from "./agua.js";
import { sprite, luz, rayo, matita, nuevoPez, garza, azar } from "./arte.js";
const PIXI = window.PIXI, gsap = window.gsap;
export const calma = matchMedia("(prefers-reduced-motion: reduce)").matches || new URLSearchParams(location.search).has("calma");

export async function crearEscena(nodo, filas, cols, { mira = 0, pie = () => 0 } = {}) {
  const app = new PIXI.Application();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  try {
    await app.init({ resizeTo: nodo, preference: "webgl", antialias: false, resolution: dpr, autoDensity: true, background: "#47525f", powerPreference: "high-performance" });
  } catch (e) {
    document.querySelector("#de").textContent = "Este teléfono no pudo dibujar el río.";
    document.querySelector("#frase").textContent = "Prueba con otro navegador u otro teléfono.";
    throw e;
  }
  app.canvas.setAttribute("aria-hidden", "true");
  nodo.append(app.canvas);

  // Todo se mueve en el mundo del río (x, y). Cada cosa va en un marco que la pone de pie en la perspectiva:
  // o.alto es su altura sobre el suelo; "acostado" es lo que se ve desde arriba, como los peces.
  const capa = (alto = 0, acostado = 1) => {
    const c = new PIXI.Container(), suma = c.addChildAt.bind(c);
    const pon = (o, i) => { const m = new PIXI.Container(); m.o = o; m.addChild(o); suma(m, i); return o; };
    c.addChild = (...os) => { os.forEach((o) => pon(o, c.children.length)); return os[0]; };
    c.addChildAt = (o, i) => pon(o, i);
    c.proyecta = () => {
      for (let i = c.children.length - 1; i >= 0; i--) {
        const m = c.children[i], o = m.o;
        if (!m.children.length || o.destroyed) { m.destroy(); continue; }
        m.visible = o.visible; if (!o.visible) continue;
        const q = agua.ve(o.x, o.y, (o.alto ?? alto) + agua.loma(o.x, o.y)), sy = q.s * acostado;
        m.scale.set(q.s, sy); m.position.set(q.x - o.x * q.s, q.y - o.y * sy);
        m.alpha = Math.min(1, Math.max(0, (o.y + 30) / 170)); // lo que llega del horizonte aparece poco a poco
        if (c.sortableChildren && m.zIndex !== o.zIndex) m.zIndex = o.zIndex;
      }
    };
    return c;
  };
  const agua = new Agua(filas, cols, mira);
  const mundo = new PIXI.Container(), suelo = capa(), bajo = capa(-22, 0.66), cosas = capa(), aire = capa(), frente = new PIXI.Container(), capas = [suelo, bajo, cosas, aire];
  cosas.sortableChildren = true;
  agua.u.uniforms.uCalma = calma ? 0.35 : 1;
  mundo.addChild(agua.cielo, agua.malla, suelo, bajo, cosas, aire, frente);
  app.stage.addChild(mundo);

  const esc = {
    app, mundo, suelo, bajo, cosas, aire, agua, t: 0, despierto: false, ancho: 0, dedo: null, alRedimensionar: [],
    aPantalla: (x, y, h) => agua.ve(x, y, h), aMundo: (px, py) => agua.toca(px, py),
    proyecta: () => capas.forEach((c) => c.proyecta()),
  };
  const medir = () => {
    const { width: w, height: h } = app.screen;
    agua.tamano(w, h, pie(h));
    esc.ancho = (w / agua.v.s) * 1.45; // lo que se ve a media distancia
    esc.alRedimensionar.forEach((f) => f());
  };
  app.renderer.on("resize", medir); medir();

  // ---- gris mientras duerme
  const gris = new PIXI.ColorMatrixFilter();
  gris.saturate(-0.92); gris.brightness(0.82, true);
  for (const c of [suelo, cosas]) c.filters = [gris];
  esc.despertar = (x, y) => {
    if (esc.despierto) return;
    esc.despierto = true;
    const u = agua.u.uniforms;
    u.uOrigen[0] = x; u.uOrigen[1] = y;
    const k = { v: 0 };
    gsap.to(u, { uRadio: 3800, duration: calma ? 1.2 : 4.2, ease: "power1.in", onComplete() { u.uRadio = 99999; } });
    gsap.to(k, {
      v: 1, duration: calma ? 1 : 1.7, delay: calma ? 0 : 0.8,
      onUpdate() { gris.reset(); gris.saturate(-0.92 * (1 - k.v)); gris.brightness(0.82 + 0.18 * k.v, true); },
      onComplete() { for (const c of [suelo, cosas]) c.filters = []; },
    });
  };

  // ---- partículas
  esc.chispas = (textura, x, y, { n = 10, color = 0xffffff, radio = 90, sube = 0, tam = 1, dur = 0.9, capa = aire } = {}) => {
    if (calma) n = Math.min(n, 3);
    for (let i = 0; i < n; i++) {
      const s = sprite(textura), a = Math.random() * 6.283, r = radio * (0.35 + Math.random() * 0.65), k = s.scale.x * tam * (0.6 + Math.random() * 0.7);
      s.position.set(x, y); s.tint = color; s.scale.set(k); s.rotation = a;
      capa.addChild(s);
      gsap.to(s, { x: x + Math.cos(a) * r, y: y + Math.sin(a) * r * 0.65 - sube * (0.5 + Math.random()), duration: dur * (0.7 + Math.random() * 0.6), ease: "power2.out" });
      gsap.to(s, { alpha: 0, duration: dur * 0.55, delay: dur * 0.5, onComplete: () => { gsap.killTweensOf(s); s.destroy(); } });
    }
  };
  esc.matas = (n, alto = ALTO, semilla = 4) => {
    const r = azar(semilla), lista = [];
    for (let i = 0; i < n; i++) {
      const y = r() * alto, lado = r() < 0.5 ? -1 : 1, s = sprite(matita(i % 4), 0.5, 1);
      const yc = agua.mira ? y : agua.curso(y);
      s.position.set(centro(yc) + lado * (medio(yc) + 46 + Math.pow(r(), 1.6) * Math.max(160, esc.ancho / 2 - 190)), y);
      s.scale.set(s.scale.x * (0.8 + r() * 0.7)); s.alpha = 0.75;
      suelo.addChild(s); lista.push(s);
    }
    return lista;
  };

  // ---- rayos de luz, desde el sol
  esc.rayos = () => {
    const g = new PIXI.Container(), { width: w, height: h } = app.screen; g.position.set(w / 2 + agua.u.uniforms.uFondo * 0.30, agua.u.uniforms.uFondo * 0.5); g.scale.set(h / 1500); g.rotation = 0.12; g.alpha = 0; frente.addChild(g);
    for (let i = 0; i < 6; i++) {
      const s = sprite(rayo(), 0.5, 0); s.blendMode = "add"; s.rotation = (i - 2.5) * 0.23; s.alpha = 0.55 + (i % 2) * 0.3;
      s.scale.set(0.9 + (i % 3) * 0.25, 1.9); g.addChild(s);
      if (!calma) gsap.to(s, { rotation: s.rotation + 0.07, duration: 5 + i, yoyo: true, repeat: -1, ease: "sine.inOut" });
    }
    gsap.to(g, { alpha: 0.22, duration: 2 });
    return g;
  };

  // ---- la garza llega volando y se posa
  esc.llegaGarza = (x, y, alPosar) => {
    const g = garza(); g.zIndex = 99999; aire.addChild(g);
    const desde = esc.ancho / 2 + 160;
    if (calma) {
      g.posa(); g.position.set(x, y); g.alpha = 0;
      gsap.to(g, { alpha: 1, duration: 0.8, onComplete: alPosar });
      return g;
    }
    g.position.set(-desde, y - 700); g.alto = 330; g.scale.set(1.35); // viene desde las montañas
    g.volando = true;
    const halo = sprite(luz()); halo.tint = 0xfff3c4; halo.alpha = 0; halo.scale.set(2.4); halo.blendMode = "add"; aire.addChildAt(halo, 0);
    gsap.timeline()
      .to(g, { x, duration: 3.1, ease: "power1.out" }, 0)
      .to(g, { y, alto: 70, duration: 3.1, ease: "power2.inOut" }, 0)
      .to(g.scale, { x: 1, y: 1, duration: 3.1 }, 0)
      .to(g, { alto: 0, duration: 0.45, ease: "power2.in", onComplete() { g.volando = false; g.posa(); agua.onda(x, y, 1.2); halo.position.set(x, y - 90); alPosar?.(); } })
      .to(halo, { alpha: 0.5, duration: 1.2 });
    return g;
  };

  const vigila = calidadAuto(app, esc, dpr);

  const pasos = [];
  esc.cada = (f) => pasos.push(f);
  app.ticker.add((tk) => {
    vigila(tk.elapsedMS);
    const dt = Math.min(0.05, tk.deltaMS / 1000);
    esc.t += dt;
    agua.avanza(dt * (calma ? 0.5 : 1));
    for (const f of pasos) f(dt, esc.t);
    esc.proyecta();
  });
  document.addEventListener("visibilitychange", () => { if (document.hidden) app.ticker.stop(); else app.ticker.start(); });
  return esc;
}

// ---- calidad automática: si el teléfono se esfuerza, se dibuja con menos detalle
export function calidadAuto(app, esc, dpr) {
  const niveles = [dpr, 1.5, 1.25, 1, 0.75].filter((r, i) => !i || r < dpr);
  let nivel = 0, suma = 0, cuadros = 0, antes = 0, fija = false;
  esc.calidad = () => ({ resolucion: app.renderer.resolution, fps: Math.round(app.ticker.FPS), nivel, fija });
  const pon = (n) => { nivel = n; app.renderer.resize(app.screen.width, app.screen.height, niveles[n]); };
  const vigila = (ms) => {
    if (fija || document.hidden || ms > 250 || esc.t < 1.5) { suma = cuadros = 0; return; }
    suma += ms; cuadros++;
    if (cuadros < 70) return;
    const media = suma / cuadros;
    suma = cuadros = 0;
    // Si bajar el detalle no ayudó, el límite es otro (ahorro de batería): se regresa y se deja así.
    if (antes && media > antes * 0.88) { pon(nivel - 1); fija = true; return; }
    antes = 0;
    if (media > 24 && nivel < niveles.length - 1) { antes = media; pon(nivel + 1); }
  };
  return vigila;
}

// Peces en cardumen: se juntan, siguen al grupo, esquivan el dedo y buscan el agua con oxígeno.
export class Cardumen {
  constructor(esc, n, { semilla = 9, capa = esc.bajo, tam = 1.2 } = {}) {
    const r = azar(semilla);
    this.esc = esc;
    this.peces = Array.from({ length: n }, (_, i) => {
      const s = nuevoPez(i % 4, (0.8 + r() * 0.45) * tam); s.alpha = 0; capa.addChild(s);
      return { s, x: (r() - 0.5) * 150, y: ALTO * (0.2 + r() * 0.6), vx: 0, vy: (r() < 0.5 ? -1 : 1) * 40, f: r() * 6, i };
    });
  }
  // bueno(y) → 0..1: qué tan bien se respira ahí. meta: punto que siguen (versión B)
  mueve(dt, t, bueno, meta = null) {
    const curso = (y) => this.esc.agua.curso(y);
    const ps = this.peces, dedo = this.esc.dedo;
    for (const p of ps) {
      let ax = Math.sin(t * 0.7 + p.f) * 26, ay = Math.cos(t * 0.43 + p.f * 2) * 24, cxm = 0, cym = 0, n = 0;
      for (const o of ps) {
        if (o === p || o.s.alpha < 0.1) continue;
        const dx = o.x - p.x, dy = o.y - p.y, d2 = dx * dx + dy * dy;
        if (d2 < 5200) { const k = 5200 / (d2 + 120); ax -= dx * k * 0.6; ay -= dy * k * 0.6; }
        if (d2 < 60000) { cxm += dx + (o.vx - p.vx) * 0.5; cym += dy + (o.vy - p.vy) * 0.5; n++; }
      }
      if (n) { ax += (cxm / n) * 0.35; ay += (cym / n) * 0.35; }
      if (meta) { ax += (meta.x - p.x) * 5; ay += (meta.y - p.y) * 5; }
      else { const g = bueno(p.y + 110) - bueno(p.y - 110); ay += g * 190; if (p.y < 250) ay += 130; if (p.y > 1290) ay -= 130; }
      const c = centro(curso(p.y)), m = medio(curso(p.y)) - 34, u = p.x - c;
      if (Math.abs(u) > m - 30) ax -= Math.sign(u) * (Math.abs(u) - m + 30) * 13;
      if (dedo && !meta) { const dx = p.x - dedo.x, dy = p.y - dedo.y, d = Math.hypot(dx, dy) + 1; if (d < 170) { const k = ((170 - d) / d) * 14; ax += dx * k; ay += dy * k; } }
      p.vx += ax * dt; p.vy += ay * dt;
      const v = Math.hypot(p.vx, p.vy) + 0.01, max = meta ? 420 : dedo ? 230 : 95;
      const nv = v > max ? v + (max - v) * Math.min(1, dt * 5) : Math.max(v, 26);
      p.vx *= nv / v; p.vy *= nv / v;
      p.x += p.vx * dt; p.y += p.vy * dt;
      const cc = centro(curso(p.y)), mm = medio(curso(p.y)) - 30;
      p.x = Math.max(cc - mm, Math.min(cc + mm, p.x)); // nunca salen del agua
      const a = p.activo === false ? 0 : Math.min(1, Math.max(0, (bueno(p.y) - 0.42) * 5)) * (p.i < (this.max ?? 99) ? 0.95 : 0);
      p.s.alpha += (a - p.s.alpha) * Math.min(1, dt * 1.6);
      p.s.position.set(p.x, p.y);
      const giro = Math.atan2(p.vy, p.vx) - p.s.rotation;
      p.s.rotation += Math.atan2(Math.sin(giro), Math.cos(giro)) * Math.min(1, dt * 6);
      p.s.al.rotation = Math.sin(t * (6 + v * 0.05) + p.f) * 0.55;
    }
  }
}
