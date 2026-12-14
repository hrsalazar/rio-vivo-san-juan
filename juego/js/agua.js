// El agua viva: un solo shader dibuja orillas, lecho, corriente, espuma, ondas y el despertar del color.
// Lo que se ve sale del estado real del río (suciedad, aceite, oxígeno).
// Se mira en perspectiva (2.5D): una malla con relieve, montañas al fondo y el río entre sus orillas.
const PIXI = window.PIXI;
export const ALTO = 1600; // alto del mundo; x = 0 es el centro de la pantalla
const TAU = Math.PI * 2;
export const centro = (y) => 78 * Math.sin((TAU * y) / ALTO) + 26 * Math.sin((2 * TAU * y) / ALTO);
export const medio = (y) => 150 + 16 * Math.sin((2 * TAU * y) / ALTO + 1);
export const P = 0.00042; // cuánto se achica lo lejano
export const N_ONDAS = 6, N_PIEDRAS = 12;

// ---- el relieve, igual para la malla y para el color
const RELIEVE = `
uniform sampler2D uRuido; uniform float uOff; uniform float uMira; uniform float uCorre;
const float TAU = 6.2831853;
float cx(float y){ float s = y / ${ALTO}.0; return 78.0*sin(TAU*s) + 26.0*sin(2.0*TAU*s); }
float hw(float y){ return 150.0 + 16.0*sin(2.0*TAU*y/${ALTO}.0 + 1.0); }
float curso(float v){ return uOff + mix(v, ${ALTO}.0 - v, uMira); } // dónde del río estamos: río arriba o río abajo
float loma(float x, float y, float c){ return smoothstep(380.0, 1100.0, abs(x - c)) * (46.0 + 34.0*sin(y*0.006 + x*0.004)); }`;
const loma = (x, y, c) => { const t = Math.min(1, Math.max(0, (Math.abs(x - c) - 380) / 720)); return t * t * (3 - 2 * t) * (46 + 34 * Math.sin(y * 0.006 + x * 0.004)); };
const VERT = `
#define texture texture2D
precision highp float;` + RELIEVE + `
in vec2 aPosition; in vec2 aUV; out vec2 vP; out float vH; out float vLuz;
uniform vec4 uVista; uniform float uAlto; uniform float uCam;
uniform mat3 uProjectionMatrix; uniform mat3 uWorldTransformMatrix; uniform mat3 uTransformMatrix;
float monte(vec2 p){ // montañas al fondo, con un valle por donde pasa el río
  float a = sin(p.x*0.0093 + 1.7)*0.5 + sin(p.x*0.0213 + p.y*0.004)*0.3 + sin(p.x*0.047)*0.14 + 0.78;
  return smoothstep(240.0, 30.0, p.y) * smoothstep(215.0, 520.0, abs(p.x)) * (50.0 + 150.0*a);
}
void main(){
  float y = curso(aPosition.y), c = cx(y), h0 = hw(y) * mix(0.86, 1.0, uCorre);
  vec2 p = vec2(aPosition.x + c, aPosition.y); // la malla sigue las curvas del río: orillas nítidas con pocos puntos
  float b = (texture(uRuido, vec2(y*0.0019, p.x > c ? 0.21 : 0.73)).r - 0.5) * 46.0, d = abs(p.x - c) - (h0 + b);
  float m = monte(p), h = mix(-26.0, 0.0, smoothstep(-6.0, 24.0, d)) + loma(p.x, y, c) * (1.0 - smoothstep(300.0, 120.0, p.y)) + m;
  float dx = monte(p + vec2(9.0, 0.0)) - monte(p - vec2(9.0, 0.0)), dy = monte(p + vec2(0.0, 9.0)) - monte(p - vec2(0.0, 9.0));
  vLuz = dot(normalize(vec3(-dx, -dy, 18.0)), normalize(vec3(-0.55, -0.35, 0.80)));
  float u = ${ALTO}.0 - p.y, w = 1.0 + u*${P};
  vec2 s = vec2(uVista.x + (p.x - uCam)*uVista.z/w, uVista.y - uVista.w*u/w - h*uAlto/w);
  gl_Position = vec4((uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(s, 1.0)).xy, 0.0, 1.0);
  vP = p; vH = m;
}`;
const VERT_CIELO = `
in vec2 aPosition; in vec2 aUV; out vec2 vP;
uniform mat3 uProjectionMatrix; uniform mat3 uWorldTransformMatrix; uniform mat3 uTransformMatrix;
void main(){ gl_Position = vec4((uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(aPosition, 1.0)).xy, 0.0, 1.0); vP = aPosition; }`;
const FRAG_CIELO = `
precision highp float; in vec2 vP; out vec4 finalColor;
uniform sampler2D uRuido; uniform float uT; uniform float uRadio; uniform float uCam; uniform vec4 uVista; uniform float uFondo;
float sierra(float x, float f){ return sin(x*0.8 + f)*0.5 + sin(x*1.9 + f*2.3)*0.28 + sin(x*4.3 + f)*0.12 + sin(x*9.7)*0.04; }
void main(){
  float h = clamp(vP.y / uFondo, 0.0, 1.0), x = (vP.x - uVista.x) / uFondo;
  vec3 c = mix(vec3(0.13,0.52,0.95), vec3(0.83,0.96,1.0), h);
  vec2 sol = vec2(x - 0.30, vP.y / uFondo - 0.60);
  c += vec3(1.0,0.86,0.50) * (0.55*exp(-dot(sol, sol)*9.0) + smoothstep(0.125, 0.11, length(sol)));
  float n = smoothstep(0.50, 0.78, texture(uRuido, vec2(vP.x*0.0016 + uT*0.004, vP.y*0.0046)).r*0.65 + texture(uRuido, vec2(vP.x*0.006 - uT*0.003, vP.y*0.013)).g*0.35);
  c = mix(c, vec3(1.0), n*0.8);
  float y = 1.0 - vP.y / uFondo; // sierras lejanas, que se mueven menos que el valle
  c = mix(c, vec3(0.60,0.79,0.90), smoothstep(0.0, 0.012, 0.24 + 0.13*sierra(x*1.3 + uCam*0.0002, 1.0) - y));
  c = mix(c, vec3(0.45,0.69,0.78), smoothstep(0.0, 0.012, 0.13 + 0.10*sierra(x*1.7 + uCam*0.0006, 4.0) - y));
  float vivo = smoothstep(500.0, 2300.0, uRadio), g = dot(c, vec3(0.30,0.59,0.11));
  finalColor = vec4(mix(mix(vec3(g), vec3(0.42,0.47,0.55), 0.35)*0.72, c, vivo), 1.0);
}`;

const FRAG = `
precision highp float;` + RELIEVE + `
in vec2 vP; in float vH; in float vLuz; out vec4 finalColor;
uniform sampler2D uLecho; uniform sampler2D uEstado;
uniform float uT; uniform float uRadio; uniform float uVida; uniform float uCalma;
uniform vec2 uOrigen; uniform vec4 uOndas[${N_ONDAS}]; uniform vec4 uPiedras[${N_PIEDRAS}];
void main(){
  vec2 p = vP, desp = vec2(0.0);
  float onda = 0.0;
  for (int i = 0; i < ${N_ONDAS}; i++) {
    vec4 o = uOndas[i];
    if (o.w <= 0.0) continue;
    float edad = uT - o.z; vec2 d = p - o.xy; float r = length(d) + 0.001;
    float fr = r - edad * 230.0;
    float e = exp(-fr*fr/2600.0) * exp(-edad*1.5) * o.w, w = sin(fr*0.085);
    desp += d / r * w * e * 16.0; onda += w * e;
  }
  vec2 q = p + desp * uCalma;
  float y = curso(q.y), c = cx(y), h = hw(y) * mix(0.86, 1.0, uCorre);
  float b = (texture(uRuido, vec2(y*0.0019, q.x > c ? 0.21 : 0.73)).r - 0.5) * 46.0;
  float d = abs(q.x - c) - (h + b), t = (q.x - c) / h;
  vec4 orla = texture(uRuido, vec2(q.x, y)*0.0042); // bordes irregulares, como en el agua de verdad
  vec4 e = texture(uEstado, vec2(clamp(t*0.5+0.5 + (orla.r-0.5)*0.16, 0.06, 0.94), clamp(p.y/${ALTO}.0 + (orla.g-0.5)*0.055, 0.02, 0.98)));
  vec3 col;

  // ---- tierra
  float g0 = texture(uRuido, vec2(y*0.00041 + q.x*0.00023, q.x*0.00047 + 0.3)).r;
  float g1 = clamp(mix(texture(uRuido, vec2(q.x, y)*0.0016).g, texture(uRuido, vec2(y + q.x*0.6, q.x - y*0.35)*0.00093 + 0.17).b, 0.45) + (g0 - 0.5)*0.7, 0.0, 1.0), g2 = texture(uRuido, vec2(q.x, y)*0.0105).b;
  float humeda = smoothstep(330.0, 10.0, d);
  float verde = clamp(0.16 + uVida*0.85 + humeda*0.35*(0.3+uVida) + (g1-0.5)*0.55, 0.0, 1.0);
  float m2 = texture(uRuido, vec2(q.x, y)*0.0063).g, m3 = texture(uRuido, vec2(q.x*0.022, y*0.034)).b;
  vec3 tierra = mix(vec3(0.83,0.73,0.43), vec3(0.40,0.69,0.28), verde) * (0.89 + 0.22*m3);
  tierra = mix(tierra, tierra*vec3(0.80,0.93,0.72), smoothstep(0.55, 0.75, m2)*0.5);
  vec2 cel = floor(vec2(q.x, y)/15.0); float az = fract(sin(dot(mod(cel, 211.0), vec2(12.9898, 78.233)))*43758.5453);
  float flor = step(0.94, az)*smoothstep(3.9, 2.4, length(mod(vec2(q.x, y), 15.0) - 7.5))*smoothstep(0.35, 0.8, uVida)*smoothstep(250.0, 420.0, p.y);
  tierra = mix(tierra, mix(vec3(1.0,0.84,0.28), vec3(1.0,0.50,0.64), step(0.97, az)), flor);
  tierra = mix(tierra, vec3(0.60,0.44,0.28)*(0.8+0.35*g2), smoothstep(34.0, 8.0, d + (g2-0.5)*16.0)*0.85);
  // relieve: el sol viene de arriba a la izquierda; una orilla brilla y la otra queda en sombra
  float hL = texture(uRuido, vec2(q.x + 22.0, y + 14.0)*0.0016).g - texture(uRuido, vec2(q.x - 22.0, y - 14.0)*0.0016).g;
  tierra *= 1.0 + hL*0.30 + 0.26*sign(q.x - c)*smoothstep(36.0, 14.0, d);
  float monta = smoothstep(14.0, 60.0, vH);
  tierra = mix(tierra, mix(vec3(0.34,0.55,0.38), vec3(0.47,0.57,0.63), smoothstep(45.0, 130.0, vH)) * (1.0 + (g2 - 0.5)*0.5), monta);
  tierra *= mix(1.0, 0.45 + 0.72*vLuz, smoothstep(2.0, 30.0, vH));

  // ---- agua
  float u = q.x - c, prof = smoothstep(-4.0, -120.0, d);
  float espPiedra = 0.0;
  for (int i = 0; i < ${N_PIEDRAS}; i++) {
    vec4 s = uPiedras[i];
    if (s.w <= 0.0) continue;
    vec2 r = vec2(q.x - s.x, p.y - s.y); float l = length(r*vec2(1.0,1.25));
    u += sign(r.x) * exp(-l*l/5200.0) * 34.0 * s.w;
    float anillo = smoothstep(s.z+26.0, s.z+2.0, l), est = r.y / 190.0;
    float cola = smoothstep(0.0,0.12,est)*smoothstep(1.0,0.2,est)*smoothstep(26.0+46.0*est, 4.0, abs(abs(r.x) - s.z*(0.75+est*0.9)));
    espPiedra = max(espPiedra, max(anillo, cola*0.85) * s.w);
  }
  float vel = uT * mix(0.45, 1.0, uCorre);
  float n1 = texture(uRuido, vec2(u*0.0036, (y - vel*66.0)*0.0019)).r;
  float n2 = texture(uRuido, vec2(u*0.0052 + 0.37, (y - vel*104.0)*0.0027)).g;
  float n3 = texture(uRuido, vec2(u*0.0125 + 0.11, (y - vel*128.0)*0.0058)).b;
  float claro = smoothstep(0.02, 0.92, 1.0 - e.r), lisa = smoothstep(0.08, 0.6, e.g);
  vec2 ref = vec2(n1 - 0.5, n2 - 0.5) * 46.0 + desp * 1.5;
  vec3 lecho = texture(uLecho, (vec2(q.x, y) + ref) * 0.0021).rgb;
  vec3 limpia = mix(vec3(0.20,0.90,0.80), vec3(0.02,0.36,0.80), smoothstep(0.0, 1.0, prof*(0.80 + (n1-0.5)*0.5)));
  vec3 turbia = mix(vec3(0.52,0.50,0.42), vec3(0.31,0.33,0.30), prof);
  vec3 agua = mix(turbia, limpia, claro);
  float ver = claro * claro * (1.0 - prof*0.50) * 0.86;
  agua = mix(agua, lecho * (0.40 + agua*0.95), ver);
  float caus = pow(clamp(1.0 - abs(n1 - n2)*5.5, 0.0, 1.0), 5.0);
  agua += caus * vec3(0.62,0.95,0.80) * claro * (0.42 - 0.20*prof);
  agua += (n3 - 0.5) * 0.13 * (0.4 + claro);
  float brillo = smoothstep(0.60, 0.74, n3) * smoothstep(0.52, 0.66, n2);
  agua += brillo * (0.10 + 0.80*claro) * (1.0 - lisa);
  agua += onda * vec3(0.30,0.42,0.42);
  // aceite: opaco y quieto, nunca bonito
  float veta = texture(uRuido, vec2(u*0.0030, (y - vel*38.0)*0.0016) + (n1-0.5)*0.12).b;
  float film = smoothstep(0.62 - e.g*0.85, 0.80 - e.g*0.60, veta + 0.10) * smoothstep(0.03, 0.22, e.g);
  agua = mix(agua, mix(vec3(0.36,0.32,0.30), vec3(0.24,0.22,0.24), n1) + (veta-0.5)*0.16, film*0.86);
  // espuma de orilla y piedras
  float esp = smoothstep(-20.0, -3.0, d + (n3-0.5)*34.0) * 0.75;
  esp = max(esp, espPiedra * smoothstep(0.34, 0.62, n3 + espPiedra*0.22));
  agua = mix(agua, mix(vec3(0.72,0.71,0.65), vec3(0.95,1.0,0.99), claro), esp * (0.55 + 0.45*claro) * (1.0 - film*0.7));

  col = mix(agua, tierra, smoothstep(-2.5, 2.5, d));
  col *= 1.0 - 0.34 * smoothstep(0.0, -34.0, d) * smoothstep(-70.0, -20.0, d) * step(q.x, c); // sombra de la orilla sobre el agua
  col = mix(col, vec3(0.74,0.90,0.97), smoothstep(560.0, 10.0, p.y)*0.50 + smoothstep(110.0, -40.0, p.y)*0.42*(1.0 - smoothstep(10.0, 50.0, vH)));            // el aire aclara lo lejano

  // ---- el despertar: el color se extiende desde el primer toque
  float dist = distance(p, uOrigen) + (g1 - 0.5) * 230.0;
  float vivo = 1.0 - smoothstep(uRadio - 190.0, uRadio, dist);
  float gris = dot(col, vec3(0.30,0.59,0.11));
  vec3 dormido = mix(vec3(gris), vec3(0.42,0.47,0.55), 0.35) * 0.72;
  col = mix(dormido, col, vivo);
  float fr2 = (dist - uRadio + 80.0)/64.0;
  float frente = exp(-fr2*fr2) * step(1.0, uRadio) * smoothstep(3600.0, 700.0, uRadio);
  col += frente * vec3(0.10,0.62,0.55);
  finalColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

function generador(a) {
  return () => ((a = (Math.imul(a, 1664525) + 1013904223) >>> 0) / 4294967296);
}

// Ruido suave que se repite sin costuras, siempre igual
export function ruido(n = 256) {
  const r = generador(20261214), sv = (x) => x * x * (3 - 2 * x);
  const capa = (cel) => {
    const g = Float32Array.from({ length: cel * cel }, r), o = new Float32Array(n * n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const fx = (x / n) * cel, fy = (y / n) * cel, ix = fx | 0, iy = fy | 0, tx = sv(fx - ix), ty = sv(fy - iy);
      const v = (i, j) => g[((iy + j) % cel) * cel + ((ix + i) % cel)];
      o[y * n + x] = (v(0, 0) * (1 - tx) + v(1, 0) * tx) * (1 - ty) + (v(0, 1) * (1 - tx) + v(1, 1) * tx) * ty;
    }
    return o;
  };
  const cv = document.createElement("canvas");
  cv.width = cv.height = n;
  const ctx = cv.getContext("2d"), im = ctx.createImageData(n, n);
  for (let k = 0; k < 3; k++) {
    const os = [[5, 0.5], [11, 0.28], [23, 0.15], [47, 0.07]].map(([c, p]) => [capa(c + k), p]);
    const t = new Float32Array(n * n);
    let mn = 9, mx = -9;
    for (let i = 0; i < t.length; i++) {
      for (const [m, p] of os) t[i] += m[i] * p;
      mn = Math.min(mn, t[i]); mx = Math.max(mx, t[i]);
    }
    for (let i = 0; i < t.length; i++) im.data[i * 4 + k] = ((t[i] - mn) / (mx - mn)) * 255;
  }
  for (let i = 3; i < im.data.length; i += 4) im.data[i] = 255;
  ctx.putImageData(im, 0, 0);
  return cv;
}

// Piedritas del fondo, que se ven cuando el agua se aclara
export function lecho(n = 512) {
  const r = generador(77), cv = document.createElement("canvas");
  cv.width = cv.height = n;
  const c = cv.getContext("2d");
  c.fillStyle = "#8d7c5c"; c.fillRect(0, 0, n, n);
  const tonos = ["#c9b88f", "#a8946c", "#e2d5b1", "#8f9a86", "#bfa67a", "#7d8f8a", "#d9c7a0", "#b5846a"];
  for (let i = 0; i < 620; i++) {
    const x = r() * n, y = r() * n, w = 7 + r() * r() * 26, h = w * (0.6 + r() * 0.3), g = r() * 3.14, t = tonos[(r() * tonos.length) | 0];
    for (const dx of [-n, 0, n]) for (const dy of [-n, 0, n]) {
      if (x + dx < -40 || x + dx > n + 40 || y + dy < -40 || y + dy > n + 40) continue;
      c.save(); c.translate(x + dx, y + dy); c.rotate(g);
      c.fillStyle = "rgba(40,35,30,.38)"; c.beginPath(); c.ellipse(2, 4, w, h, 0, 0, 7); c.fill();
      c.fillStyle = t; c.beginPath(); c.ellipse(0, 0, w, h, 0, 0, 7); c.fill();
      c.fillStyle = "rgba(255,255,255,.20)"; c.beginPath(); c.ellipse(-w * 0.2, -h * 0.28, w * 0.55, h * 0.4, 0, 0, 7); c.fill();
      c.restore();
    }
  }
  return cv;
}

export function textura(cv, lejos) { // lejos: versiones pequeñas para que lo lejano no parpadee
  const source = new PIXI.CanvasSource({ resource: cv, addressMode: "repeat", scaleMode: "linear", autoGenerateMipmaps: !!lejos, mipmapFilter: "linear" });
  return new PIXI.Texture({ source });
}

export class Agua {
  constructor(filas, cols, mira = 0) { // mira 0: el río viene hacia ti · 1: vas con él, río abajo
    this.v = { cx: 0, yb: 0, s: 1, k: 1, cam: 0 }; this.mira = mira;
    this.filas = filas; this.cols = cols;
    this.datos = new Uint8Array(filas * cols * 4).fill(255);
    this.vista = new Float32Array(filas * cols * 3);
    this.fuente = new PIXI.BufferImageSource({
      resource: this.datos, width: cols, height: filas, format: "rgba8unorm",
      alphaMode: "no-premultiply-alpha", scaleMode: "linear", addressMode: "clamp-to-edge",
    });
    this.ondas = new Float32Array(N_ONDAS * 4);
    this.piedras = new Float32Array(N_PIEDRAS * 4);
    this.iOnda = 0;
    this.u = new PIXI.UniformGroup({
      uT: { value: 0, type: "f32" }, uOff: { value: 0, type: "f32" }, uRadio: { value: 0, type: "f32" },
      uVida: { value: 0, type: "f32" }, uCorre: { value: 1, type: "f32" }, uCalma: { value: 1, type: "f32" },
      uMira: { value: mira, type: "f32" }, uVista: { value: new Float32Array(4), type: "vec4<f32>" }, uAlto: { value: 1, type: "f32" }, uCam: { value: 0, type: "f32" }, uFondo: { value: 200, type: "f32" },
      uOrigen: { value: new Float32Array([0, 800]), type: "vec2<f32>" },
      uOndas: { value: this.ondas, type: "vec4<f32>", size: N_ONDAS },
      uPiedras: { value: this.piedras, type: "vec4<f32>", size: N_PIEDRAS },
    });
    const r = textura(ruido(), true).source;
    const malla = (geometry, vertex, fragment, resources) => { const m = new PIXI.Mesh({ geometry, shader: new PIXI.Shader({ glProgram: PIXI.GlProgram.from({ vertex, fragment }), resources }) }); m.eventMode = "none"; return m; };
    this.malla = malla(this.hazMalla(), VERT, FRAG, { rio: this.u, uRuido: r, uLecho: textura(lecho(), true).source, uEstado: this.fuente });
    this.gC = new PIXI.MeshGeometry({ positions: new Float32Array(8), uvs: new Float32Array(8), indices: new Uint32Array([0, 1, 2, 0, 2, 3]) });
    this.cielo = malla(this.gC, VERT_CIELO, FRAG_CIELO, { rio: this.u, uRuido: r });
  }
  hazMalla() { // filas de lejos a cerca: lo cercano tapa a lo lejano
    const lado = [0, 40, 80, 105]; for (let x = 115; x <= 225; x += 6) lado.push(x); lado.push(245, 270, 300, 340, 390, 450, 520, 600, 700, 820, 980, 1200, 1500, 1900, 2500, 3400);
    const xs = [...lado.slice(1).reverse().map((x) => -x), ...lado], ys = []; for (let y = -40; y <= ALTO + 280; y += y < 250 ? 11 : 13) ys.push(y);
    const nx = xs.length, pos = new Float32Array(nx * ys.length * 2), ix = new Uint32Array((nx - 1) * (ys.length - 1) * 6);
    let k = 0; for (const y of ys) for (const x of xs) { pos[k++] = x; pos[k++] = y; }
    k = 0; for (let j = 0; j < ys.length - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = j * nx + i; ix.set([a, a + 1, a + nx + 1, a, a + nx + 1, a + nx], k); k += 6; }
    return new PIXI.MeshGeometry({ positions: pos, uvs: new Float32Array(pos.length), indices: ix });
  }

  tamano(w, h, pie = 0) { // pie: lo que tapan los botones de abajo
    const v = this.v, u = this.u.uniforms, cielo = Math.min(196, h * 0.25);
    v.yb = h + 14 - pie; v.cx = w / 2; v.k = (v.yb - cielo) / (1500 / (1 + 1500 * P)); v.s = Math.min((w / 720) * 1.02, v.k * 1.2);
    u.uVista.set([v.cx, v.yb, v.s, v.k]); u.uAlto = v.s * 0.95; u.uFondo = this.ve(0, -30).y + 6;
    this.gC.positions = new Float32Array([0, 0, w, 0, w, u.uFondo + 40, 0, u.uFondo + 40]);
  }
  curso(y) { return this.u.uniforms.uOff + (this.mira ? ALTO - y : y); }
  camara(x) { this.v.cam = this.u.uniforms.uCam = x; }
  // del mundo a la pantalla (h = altura sobre el suelo) y de regreso
  ve(x, y, h = 0) { const v = this.v, u = ALTO - y, w = Math.max(0.2, 1 + u * P); return { x: v.cx + ((x - v.cam) * v.s) / w, y: v.yb - (v.k * u) / w - (h * v.s * 0.95) / w, s: v.s / w }; }
  toca(px, py) { const v = this.v, t = (v.yb - py) / v.k, u = Math.min(ALTO + 40, t / Math.max(0.05, 1 - t * P)); return { x: v.cam + ((px - v.cx) * (1 + u * P)) / v.s, y: ALTO - u }; }
  loma(x, y) { const q = this.curso(y); return loma(x, q, centro(q)); }

  // est: {sucio, aceite, oxi}. Se acerca poco a poco para que el cambio fluya.
  estado(est, k = 1) {
    const { vista: v, datos: d } = this;
    for (let i = 0, n = this.filas * this.cols; i < n; i++) {
      v[i * 3] += (est.sucio[i] - v[i * 3]) * k;
      v[i * 3 + 1] += (est.aceite[i] - v[i * 3 + 1]) * k;
      v[i * 3 + 2] += (est.oxi[i] - v[i * 3 + 2]) * k;
      d[i * 4] = v[i * 3] * 255; d[i * 4 + 1] = v[i * 3 + 1] * 255; d[i * 4 + 2] = v[i * 3 + 2] * 255;
    }
    this.fuente.update();
  }

  onda(x, y, fuerza = 1) {
    this.ondas.set([x, y, this.u.uniforms.uT, fuerza], this.iOnda * 4);
    this.iOnda = (this.iOnda + 1) % N_ONDAS;
  }

  bajarOndas(dy) {
    for (let i = 0; i < N_ONDAS; i++) this.ondas[i * 4 + 1] -= dy;
  }

  ponPiedras(lista) { // [{x, y, r, v}]
    this.piedras.fill(0);
    lista.slice(0, N_PIEDRAS).forEach((p, i) => this.piedras.set([p.x, p.y, p.r, p.v ?? 1], i * 4));
  }

  avanza(dt) { this.u.uniforms.uT += dt; }
}
