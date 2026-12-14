// El agua viva: un solo shader dibuja orillas, lecho, corriente, espuma, ondas y el despertar del color.
// Lo que se ve sale del estado real del río (suciedad, aceite, oxígeno).
const PIXI = window.PIXI;
export const ALTO = 1600; // alto del mundo; x = 0 es el centro de la pantalla
const TAU = Math.PI * 2;
export const centro = (y) => 78 * Math.sin((TAU * y) / ALTO) + 26 * Math.sin((2 * TAU * y) / ALTO);
export const medio = (y) => 150 + 16 * Math.sin((2 * TAU * y) / ALTO + 1);
export const N_ONDAS = 6, N_PIEDRAS = 12;

const VERT = `
in vec2 aPosition; in vec2 aUV; out vec2 vP;
uniform mat3 uProjectionMatrix; uniform mat3 uWorldTransformMatrix; uniform mat3 uTransformMatrix;
void main(){
  mat3 m = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  gl_Position = vec4((m * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
  vP = aUV;
}`;

const FRAG = `
precision highp float;
in vec2 vP; out vec4 finalColor;
uniform sampler2D uRuido; uniform sampler2D uLecho; uniform sampler2D uEstado;
uniform float uT; uniform float uOff; uniform float uRadio; uniform float uVida; uniform float uCorre; uniform float uCalma;
uniform vec2 uOrigen; uniform vec4 uOndas[${N_ONDAS}]; uniform vec4 uPiedras[${N_PIEDRAS}];
const float TAU = 6.2831853;
float cx(float y){ float s = y / ${ALTO}.0; return 78.0*sin(TAU*s) + 26.0*sin(2.0*TAU*s); }
float hw(float y){ return 150.0 + 16.0*sin(2.0*TAU*y/${ALTO}.0 + 1.0); }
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
  float y = q.y + uOff, c = cx(y), h = hw(y) * mix(0.86, 1.0, uCorre);
  float b = (texture(uRuido, vec2(y*0.0019, q.x > c ? 0.21 : 0.73)).r - 0.5) * 46.0;
  float d = abs(q.x - c) - (h + b), t = (q.x - c) / h;
  vec4 e = texture(uEstado, vec2(clamp(t*0.5+0.5, 0.06, 0.94), clamp(p.y/${ALTO}.0, 0.02, 0.98)));
  vec3 col;

  // ---- tierra
  float g0 = texture(uRuido, vec2(y*0.00041 + q.x*0.00023, q.x*0.00047 + 0.3)).r;
  float g1 = clamp(mix(texture(uRuido, vec2(q.x, y)*0.0016).g, texture(uRuido, vec2(y + q.x*0.6, q.x - y*0.35)*0.00093 + 0.17).b, 0.45) + (g0 - 0.5)*0.7, 0.0, 1.0), g2 = texture(uRuido, vec2(q.x, y)*0.0105).b;
  float humeda = smoothstep(330.0, 10.0, d);
  float verde = clamp(uVida*1.15 + humeda*0.28*(0.35+uVida) + (g1-0.5)*0.75, 0.0, 1.0);
  vec3 seco = mix(vec3(0.80,0.70,0.47), vec3(0.69,0.58,0.38), g1);
  vec3 pasto = mix(vec3(0.45,0.73,0.31), vec3(0.15,0.50,0.33), g1*0.8 + humeda*0.3);
  vec3 tierra = mix(seco, pasto, verde) * (0.86 + 0.28*g2);
  tierra = mix(tierra, vec3(0.45,0.35,0.25)*(0.8+0.35*g2), smoothstep(30.0, 6.0, d + (g2-0.5)*16.0)*0.85);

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
  col *= 1.0 - 0.30 * smoothstep(46.0, 0.0, abs(d - 4.0)) * step(0.0, d);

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
function ruido(n = 256) {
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
function lecho(n = 512) {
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

function textura(cv) {
  const t = PIXI.Texture.from(cv);
  t.source.style.addressMode = "repeat"; t.source.style.scaleMode = "linear";
  return t;
}

export class Agua {
  constructor(filas, cols) {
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
      uOrigen: { value: new Float32Array([0, 800]), type: "vec2<f32>" },
      uOndas: { value: this.ondas, type: "vec4<f32>", size: N_ONDAS },
      uPiedras: { value: this.piedras, type: "vec4<f32>", size: N_PIEDRAS },
    });
    this.geo = new PIXI.MeshGeometry({ positions: new Float32Array(8), uvs: new Float32Array(8), indices: new Uint32Array([0, 1, 2, 0, 2, 3]) });
    this.malla = new PIXI.Mesh({
      geometry: this.geo,
      shader: new PIXI.Shader({
        glProgram: PIXI.GlProgram.from({ vertex: VERT, fragment: FRAG }),
        resources: { rio: this.u, uRuido: textura(ruido()).source, uLecho: textura(lecho()).source, uEstado: this.fuente },
      }),
    });
    this.malla.eventMode = "none";
  }

  tamano(ancho) {
    const a = ancho / 2 + 2, p = new Float32Array([-a, -2, a, -2, a, ALTO + 2, -a, ALTO + 2]);
    this.geo.positions = p;
    this.geo.uvs = p.slice();
  }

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
