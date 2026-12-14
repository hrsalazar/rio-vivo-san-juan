// Agua de verdad: cada gota empuja a sus vecinas, cae, se junta y se mezcla (relajación de doble densidad, Clavet 2005).
// La tierra es una cuadrícula suave que se puede excavar. Nada aquí dibuja: se puede probar sin pantalla.
export const ANCHO = 720, ALTO = 1600, CEL = 8, TX = ANCHO / CEL, TY = ALTO / CEL; // mundo: x 0..720, y 0..1600
export const H = 25; // hasta dónde se sienten dos gotas
const GX = Math.ceil(ANCHO / H) + 2, GY = Math.ceil(ALTO / H) + 2;
const suave = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export class Tierra {
  constructor() {
    this.d = new Float32Array(TX * TY).fill(1); // 1 tierra, 0 hueco
    this.roca = new Uint8Array(TX * TY);        // lo que no se puede excavar
    this.humeda = new Float32Array(TX * TY);    // dónde ha pasado agua limpia: ahí nace la vida
    this.cambio = true;
  }
  // recorre las celdas cercanas a un segmento
  cerca(x0, y0, x1, y1, r, f) {
    const i0 = Math.max(0, ((Math.min(x0, x1) - r) / CEL) | 0), i1 = Math.min(TX - 1, Math.ceil((Math.max(x0, x1) + r) / CEL));
    const j0 = Math.max(0, ((Math.min(y0, y1) - r) / CEL) | 0), j1 = Math.min(TY - 1, Math.ceil((Math.max(y0, y1) + r) / CEL));
    const dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy || 1;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const px = (i + 0.5) * CEL, py = (j + 0.5) * CEL, t = Math.min(1, Math.max(0, ((px - x0) * dx + (py - y0) * dy) / l2));
      f(j * TX + i, Math.hypot(px - x0 - t * dx, py - y0 - t * dy));
    }
  }
  // devuelve cuánta tierra se quitó
  excava(x0, y0, x1, y1, r, forzar = false) {
    let quitada = 0;
    this.cerca(x0, y0, x1, y1, r + 10, (k, dist) => {
      if (this.roca[k] && !forzar) return;
      const v = suave(r - 9, r + 9, dist);
      if (v < this.d[k]) { quitada += this.d[k] - v; this.d[k] = v; }
    });
    if (quitada > 0.01) this.cambio = true;
    return quitada;
  }
  hueco(x, y, w, h, r = 30) { // caja redondeada abierta
    r = Math.min(r, w / 2, h / 2);
    for (let yy = y + r; yy <= y + h - r + 0.1; yy += 14) this.excava(x + r, yy, x + w - r, yy, r, true);
    this.excava(x + r, y + h - r, x + w - r, y + h - r, r, true);
  }
  piedra(x0, y0, x1, y1, r) { this.cerca(x0, y0, x1, y1, r + 10, (k, dist) => { const v = 1 - suave(r - 9, r + 9, dist); if (v > 0.45) this.roca[k] = 1; if (v > this.d[k]) this.d[k] = v; }); }
  en(x, y) {
    const fx = Math.min(TX - 1.001, Math.max(0, x / CEL - 0.5)), fy = Math.min(TY - 1.001, Math.max(0, y / CEL - 0.5)), i = fx | 0, j = fy | 0, a = fx - i, b = fy - j, k = j * TX + i, d = this.d;
    return (d[k] * (1 - a) + d[k + 1] * a) * (1 - b) + (d[k + TX] * (1 - a) + d[k + TX + 1] * a) * b;
  }
}

export class Fluido {
  constructor(tierra, max = 1000) {
    this.tierra = tierra; this.max = max; this.n = 0;
    for (const c of ["x", "y", "px", "py", "vx", "vy", "sucio", "aceite", "edad"]) this[c] = new Float32Array(max);
    this.inicio = new Int32Array(GX * GY + 1); this.orden = new Int32Array(max); this.celda = new Int32Array(max);
    this.vec = new Int32Array(64); this.vq = new Float32Array(64);
  }
  nueva(x, y, sucio = 0, aceite = 0, vx = 0, vy = 0) {
    if (this.n >= this.max) return false;
    const i = this.n++;
    this.x[i] = this.px[i] = x; this.y[i] = this.py[i] = y; this.vx[i] = vx; this.vy[i] = vy; this.sucio[i] = sucio; this.aceite[i] = aceite; this.edad[i] = 0;
    return true;
  }
  quita(i) {
    const u = --this.n;
    if (i !== u) for (const c of ["x", "y", "px", "py", "vx", "vy", "sucio", "aceite", "edad"]) this[c][i] = this[c][u];
  }
  ordena() {
    const { n, x, y, inicio, orden, celda } = this;
    inicio.fill(0);
    for (let i = 0; i < n; i++) {
      const c = Math.min(GY - 1, Math.max(0, (y[i] / H) | 0)) * GX + Math.min(GX - 1, Math.max(0, (x[i] / H) | 0));
      celda[i] = c; inicio[c + 1]++;
    }
    for (let c = 0; c < GX * GY; c++) inicio[c + 1] += inicio[c];
    const pos = this.pos ||= new Int32Array(GX * GY + 1); pos.set(inicio);
    for (let i = 0; i < n; i++) orden[pos[celda[i]]++] = i;
  }
  paso(dt) { // dt fijo: 1/120
    const { n, x, y, px, py, vx, vy, sucio, aceite, inicio, orden, vec, vq, tierra } = this;
    const G = 760, VMAX = 430; // el agua baja por la ladera, no cae
    for (let i = 0; i < n; i++) {
      vy[i] += G * dt;
      const v = Math.hypot(vx[i], vy[i]); if (v > VMAX) { vx[i] *= VMAX / v; vy[i] *= VMAX / v; }
      px[i] = x[i]; py[i] = y[i]; x[i] += vx[i] * dt; y[i] += vy[i] * dt; this.edad[i] += dt;
    }
    this.ordena();
    const R0 = 1.75, K = 0.30, KN = 1.55;
    for (let i = 0; i < n; i++) {
      const xi = x[i], yi = y[i], cx = Math.min(GX - 1, Math.max(0, (xi / H) | 0)), cy = Math.min(GY - 1, Math.max(0, (yi / H) | 0));
      let rho = 0, rhoN = 0, m = 0;
      for (let gy = Math.max(0, cy - 1); gy <= Math.min(GY - 1, cy + 1); gy++) for (let gx = Math.max(0, cx - 1); gx <= Math.min(GX - 1, cx + 1); gx++) {
        const c = gy * GX + gx;
        for (let a = inicio[c]; a < inicio[c + 1]; a++) {
          const j = orden[a]; if (j === i) continue;
          const dx = x[j] - xi, dy = y[j] - yi, d2 = dx * dx + dy * dy;
          if (d2 >= H * H || m >= 64) continue;
          const q = 1 - Math.sqrt(d2) / H; rho += q * q; rhoN += q * q * q; vec[m] = j; vq[m++] = q;
        }
      }
      const P = K * (rho - R0), PN = KN * rhoN;
      let ax = 0, ay = 0;
      for (let k = 0; k < m; k++) {
        const j = vec[k], q = vq[k], r = (1 - q) * H + 0.0001;
        const D = Math.max(-0.5, Math.min(2.2, P * q + PN * q * q)) * 0.5, dx = ((x[j] - xi) / r) * D, dy = ((y[j] - yi) / r) * D;
        x[j] += dx; y[j] += dy; ax -= dx; ay -= dy;
        if (j > i) {
          const s = (sucio[j] - sucio[i]) * 0.012; sucio[i] += s; sucio[j] -= s; // se mezclan
          const A = aceite[i], B = aceite[j];                                    // el aceite no se diluye: se extiende
          if (A > B * 1.25 + 0.02) aceite[j] += (A * 0.8 - B) * 0.03; else if (B > A * 1.25 + 0.02) aceite[i] += (B * 0.8 - A) * 0.03;
          const vs = 0.018; const ux = (vx[j] - vx[i]) * vs, uy = (vy[j] - vy[i]) * vs; vx[i] += ux; vy[i] += uy; vx[j] -= ux; vy[j] -= uy; // viscosidad
        }
      }
      x[i] += ax; y[i] += ay;
    }
    const e = 5;
    for (let i = 0; i < n; i++) {
      for (let v = 0; v < 2; v++) {
        const d = tierra.en(x[i], y[i]); if (d <= 0.42) break;
        const gx = tierra.en(x[i] + e, y[i]) - tierra.en(x[i] - e, y[i]), gy = tierra.en(x[i], y[i] + e) - tierra.en(x[i], y[i] - e), g = Math.hypot(gx, gy);
        if (g < 0.02) { x[i] = px[i]; y[i] = py[i]; y[i] -= d > 0.9 ? 1.2 : 0; break; }
        const emp = Math.min(7, ((d - 0.42) / g) * 2 * e); x[i] -= (gx / g) * emp; y[i] -= (gy / g) * emp;
      }
      if (x[i] < 4) x[i] = 4; else if (x[i] > ANCHO - 4) x[i] = ANCHO - 4;
      if (y[i] < 4) y[i] = 4;
      vx[i] = (x[i] - px[i]) / dt; vy[i] = (y[i] - py[i]) / dt;
    }
  }
}
