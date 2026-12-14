// El valle de "Ábrele paso al río", visto en perspectiva: montañas al fondo, río abajo cerca de ti.
// El terreno es una malla con relieve de verdad. Se dibuja de lejos a cerca, así lo cercano tapa a lo lejano.
import { ANCHO, ALTO, TX, TY } from "./fluido.js";
import { ruido, textura } from "./agua.js";
const PIXI = window.PIXI, MAX = 950, HONDO = 25;
export const P = 0.00046; // cuánto se achica lo lejano

const VERT_GOTA = `
in vec2 aPosition; in vec2 aUV; in vec2 aTinte; out vec2 vS; out vec2 vK;
uniform mat3 uProjectionMatrix; uniform mat3 uWorldTransformMatrix; uniform mat3 uTransformMatrix;
void main(){ gl_Position = vec4((uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(aPosition, 1.0)).xy, 0.0, 1.0); vS = aUV; vK = aTinte; }`;
const FRAG_GOTA = `
precision highp float; in vec2 vS; in vec2 vK; out vec4 finalColor;
void main(){ float r = 1.0 - dot(vS, vS); if (r <= 0.0) discard; float a = r*r*0.46; finalColor = vec4(vK*a, 0.0, a); }`;

const RELIEVE = `
precision highp float;
uniform sampler2D uTierra; uniform sampler2D uRuido; uniform sampler2D uGotas;
uniform float uT; uniform float uVida; uniform float uLluvia; uniform float uFuente;
const vec2 M = vec2(${ANCHO}.0, ${ALTO}.0);
vec4 T(vec2 p){ return texture(uTierra, p / M); }
vec4 G(vec2 p){ vec4 g = texture(uGotas, p / M); return g * step(0.0, p.x) * step(p.x, M.x); }
float monte(vec2 p){ // lomas a los lados y montañas al fondo, con un valle por donde entra el río
  float lado = smoothstep(20.0, 420.0, max(-p.x, p.x - M.x));
  float fondo = smoothstep(235.0, 40.0, p.y);
  float valle = smoothstep(35.0, 260.0, abs(p.x - uFuente));
  float a = sin(p.x*0.0093 + 1.7)*0.5 + sin(p.x*0.0213 + p.y*0.004)*0.3 + sin(p.x*0.047)*0.12 + 0.75;
  return fondo*valle*(60.0 + 130.0*a) + lado*(26.0 + 30.0*a)*(1.0 - fondo*0.5);
}
float piso(vec2 p){ vec4 t = T(p); return (t.r - 1.0)*${HONDO}.0 + smoothstep(0.25, 0.9, t.g)*(30.0 + 10.0*sin(p.x*0.11)*sin(p.y*0.09)); }
float agua(vec2 p){ return mix(${-HONDO}.0, -6.0, smoothstep(0.06, 0.60, G(p).a)); }`;

const VERT = "\n#define texture texture2D\n" + RELIEVE + `
in vec2 aPosition; in vec2 aUV; out vec2 vP; out float vH;
uniform vec4 uVista; uniform float uAlto;
uniform mat3 uProjectionMatrix; uniform mat3 uWorldTransformMatrix; uniform mat3 uTransformMatrix;
void main(){
  vec2 p = aPosition; float m = monte(p), h = max(piso(p), agua(p)) + m;
  float u = ${ALTO}.0 - p.y, w = 1.0 + u*${P};
  vec2 s = vec2(uVista.x + (p.x - ${ANCHO / 2}.0)*uVista.z/w, uVista.y - uVista.w*u/w - h*uAlto/w);
  gl_Position = vec4((uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(s, 1.0)).xy, 0.0, 1.0);
  vP = p; vH = m;
}`;
const FRAG = RELIEVE + `
in vec2 vP; in float vH; out vec4 finalColor;
void main(){
  vec2 p = vP; vec4 t = T(p); float dentro = step(0.0, p.x)*step(p.x, M.x);
  float n1 = texture(uRuido, p*0.0017).r, n2 = texture(uRuido, p*0.0063).g, n3 = texture(uRuido, p*vec2(0.022, 0.034)).b;
  // ---- luz del sol, desde arriba a la izquierda
  const float e = 7.0;
  float hx = (piso(p + vec2(e, 0.0)) + monte(p + vec2(e, 0.0))) - (piso(p - vec2(e, 0.0)) + monte(p - vec2(e, 0.0)));
  float hy = (piso(p + vec2(0.0, e)) + monte(p + vec2(0.0, e))) - (piso(p - vec2(0.0, e)) + monte(p - vec2(0.0, e)));
  vec3 N = normalize(vec3(-hx + (n3 - 0.5)*3.0, -hy + (n2 - 0.5)*3.0, 2.0*e));
  float luz = 0.52 + 0.62*max(0.0, dot(N, normalize(vec3(-0.55, -0.35, 0.80))));
  // ---- pasto: seco al principio, verde donde pasa agua limpia
  float hum = t.b*dentro, verde = clamp(0.30 + 0.45*uVida + (n1 - 0.5)*0.9 + hum*0.9, 0.0, 1.0);
  vec3 c = mix(vec3(0.83,0.73,0.42), vec3(0.40,0.69,0.27), verde);
  c *= 0.90 + 0.22*n3; c = mix(c, c*vec3(0.80,0.93,0.72), smoothstep(0.55, 0.75, n2)*0.5);
  float celda = fract(sin(dot(floor(p/13.0), vec2(12.9898, 78.233)))*43758.5453);
  float flor = step(0.90, celda)*smoothstep(3.6, 2.2, length(mod(p, 13.0) - 6.5))*smoothstep(0.45, 0.8, hum)*step(0.93, t.r);
  c = mix(c, mix(vec3(1.0,0.84,0.28), vec3(1.0,0.50,0.64), step(0.95, celda)), flor);
  // ---- orilla de tierra y lecho
  float d = mix(1.0, t.r, dentro) + (n3 - 0.5)*0.10;
  vec3 tierra = mix(vec3(0.62,0.45,0.28), vec3(0.86,0.75,0.54), smoothstep(0.75, 0.15, d))*(0.90 + 0.20*n3); // arena clara: un cauce seco, no un hoyo
  tierra *= 1.0 - 0.16*smoothstep(0.62, 0.74, n2)*smoothstep(0.4, 0.1, d);
  c = mix(tierra, c, smoothstep(0.80, 0.94, d));
  float sombra = smoothstep(0.35, 0.9, T(p - vec2(16.0, 15.0)).r)*(1.0 - smoothstep(0.35, 0.7, d));
  c *= 1.0 - 0.30*sombra;
  float roca = smoothstep(0.35, 0.65, t.g)*dentro;
  c = mix(c, mix(vec3(0.60,0.64,0.69), vec3(0.83,0.86,0.88), n3), roca);
  // ---- montañas
  float alto = smoothstep(45.0, 130.0, vH);
  c = mix(c, mix(vec3(0.34,0.55,0.38), vec3(0.45,0.55,0.62), alto), smoothstep(14.0, 60.0, vH)*smoothstep(330.0, 170.0, p.y));
  c *= 1.0 + (n3 - 0.5)*0.5*smoothstep(25.0, 70.0, vH)*smoothstep(330.0, 170.0, p.y);
  c *= luz;
  // ---- agua
  vec4 g = G(p); float ag = smoothstep(0.10, 0.17, g.a)*smoothstep(0.66, 0.52, d)*dentro;
  if (ag > 0.003) {
    vec3 k = g.rgb/max(g.a, 0.001);
    float suc = smoothstep(0.04, 0.90, k.r), ace = smoothstep(0.05, 0.5, k.g);
    float a1 = texture(uRuido, vec2(p.x*0.0085, p.y*0.0042 - uT*0.26)).g, a2 = texture(uRuido, vec2(p.x*0.017 + uT*0.03, p.y*0.0085 - uT*0.36)).b;
    float prof = smoothstep(0.50, 0.08, d);
    vec3 limpia = mix(vec3(0.36,0.90,0.92), vec3(0.05,0.50,0.90), prof*0.8 + (a1 - 0.5)*0.5);
    vec3 usada = mix(vec3(0.70,0.69,0.26), vec3(0.40,0.41,0.12), prof*0.6 + (a1 - 0.5)*0.7);
    usada = mix(usada, vec3(0.23,0.23,0.08), smoothstep(0.72, 0.80, texture(uRuido, vec2(p.x*0.021, p.y*0.017 - uT*0.16)).g)*0.8);
    vec3 q = mix(limpia, usada, suc);
    q += pow(clamp(1.0 - abs(a1 - a2)*4.5, 0.0, 1.0), 4.0)*mix(vec3(0.38,0.40,0.36), vec3(0.08,0.08,0.04), suc);
    q = mix(q, vec3(0.13,0.11,0.12) + (a2 - 0.5)*0.15, ace*0.9);
    float espuma = smoothstep(0.30, 0.46, d + (a2 - 0.5)*0.22);
    q = mix(q, mix(vec3(0.94,1.0,1.0), vec3(0.86,0.85,0.52), suc), espuma*0.75*(1.0 - ace*0.7));
    q *= 1.0 - 0.20*sombra;
    c = mix(c, q, ag*mix(0.92, 0.98, max(suc, ace)));
  }
  c = mix(c, mix(vec3(0.74,0.90,0.97), vec3(0.62,0.71,0.78), uLluvia), smoothstep(520.0, 30.0, p.y)*0.48); // el aire aclara lo lejano
  c = mix(c, c*vec3(0.80,0.86,0.94), uLluvia*0.7);
  finalColor = vec4(c, 1.0);
}`;
const VERT_CIELO = `
in vec2 aPosition; in vec2 aUV; out vec2 vP;
uniform mat3 uProjectionMatrix; uniform mat3 uWorldTransformMatrix; uniform mat3 uTransformMatrix;
void main(){ gl_Position = vec4((uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(aPosition, 1.0)).xy, 0.0, 1.0); vP = aPosition; }`;
const FRAG_CIELO = `
precision highp float; in vec2 vP; out vec4 finalColor; uniform sampler2D uRuido; uniform float uT; uniform float uLluvia;
void main(){
  float h = clamp(vP.y/230.0, 0.0, 1.0);
  vec3 c = mix(mix(vec3(0.16,0.55,0.95), vec3(0.36,0.47,0.60), uLluvia), mix(vec3(0.82,0.96,1.0), vec3(0.68,0.76,0.82), uLluvia), h);
  float n = smoothstep(0.50, 0.78, texture(uRuido, vec2(vP.x*0.0016 + uT*0.004, vP.y*0.0046)).r*0.65 + texture(uRuido, vec2(vP.x*0.006 - uT*0.003, vP.y*0.013)).g*0.35);
  finalColor = vec4(mix(c, mix(vec3(1.0), vec3(0.52,0.59,0.67), uLluvia), n*0.8), 1.0);
}`;

export class Valle {
  constructor(app) {
    this.app = app; this.v = { cx: 0, yb: 0, s: 1, k: 1 };
    this.datos = new Uint8Array(TX * TY * 4);
    this.fuente = new PIXI.BufferImageSource({ resource: this.datos, width: TX, height: TY, format: "rgba8unorm", alphaMode: "no-premultiply-alpha", scaleMode: "linear", addressMode: "clamp-to-edge" });
    const r = textura(ruido()).source, f = (value) => ({ value, type: "f32" });
    this.u = new PIXI.UniformGroup({ uT: f(0), uVida: f(0), uLluvia: f(0), uFuente: f(360), uAlto: f(1), uVista: { value: new Float32Array(4), type: "vec4<f32>" } });
    // gotas → textura pequeña del mundo entero → agua continua
    this.rt = PIXI.RenderTexture.create({ width: 288, height: 640, resolution: 1, antialias: false });
    const xs = [-1700, -1100, -700, -460, -300, -190, -110, -50]; for (let x = 0; x <= ANCHO; x += 9) xs.push(x); for (const x of [50, 110, 190, 300, 460, 700, 1100, 1700]) xs.push(ANCHO + x);
    const ys = []; for (let y = -30; y <= ALTO + 90; y += y < 200 ? 14 : 9) ys.push(y);
    const nx = xs.length, pos = new Float32Array(nx * ys.length * 2), ix = new Uint32Array((nx - 1) * (ys.length - 1) * 6);
    let k = 0; for (const y of ys) for (const x of xs) { pos[k++] = x; pos[k++] = y; }
    k = 0; for (let j = 0; j < ys.length - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = j * nx + i; ix.set([a, a + 1, a + nx + 1, a, a + nx + 1, a + nx], k); k += 6; }
    const malla = (geometry, vertex, fragment, resources) => { const m = new PIXI.Mesh({ geometry, shader: new PIXI.Shader({ glProgram: PIXI.GlProgram.from({ vertex, fragment }), resources }) }); m.eventMode = "none"; return m; };
    this.terreno = malla(new PIXI.MeshGeometry({ positions: pos, uvs: new Float32Array(pos.length), indices: ix }), VERT, FRAG, { a: this.u, uTierra: this.fuente, uRuido: r, uGotas: this.rt.source });
    this.gC = new PIXI.MeshGeometry({ positions: new Float32Array(8), uvs: new Float32Array(8), indices: new Uint32Array([0, 1, 2, 0, 2, 3]) });
    this.cielo = malla(this.gC, VERT_CIELO, FRAG_CIELO, { a: this.u, uRuido: r });
    // cada gota es un cuadrito suave; se mandan todas juntas (el ParticleContainer de PixiJS no cabe en la política de seguridad)
    const uv = new Float32Array(MAX * 8), iy = new Uint32Array(MAX * 6);
    for (let i = 0; i < MAX; i++) { uv.set([-1, -1, 1, -1, 1, 1, -1, 1], i * 8); iy.set([0, 1, 2, 0, 2, 3].map((q) => q + i * 4), i * 6); }
    this.pos = new Float32Array(MAX * 8).fill(-99); this.tinte = new Float32Array(MAX * 8);
    this.gG = new PIXI.MeshGeometry({ positions: this.pos, uvs: uv, indices: iy });
    this.bT = new PIXI.Buffer({ data: this.tinte, usage: PIXI.BufferUsage.VERTEX | PIXI.BufferUsage.COPY_DST });
    this.gG.addAttribute("aTinte", { buffer: this.bT, format: "float32x2", stride: 8, offset: 0 });
    this.esc = new PIXI.Container(); this.esc.scale.set(0.4);
    this.esc.addChild(new PIXI.Mesh({ geometry: this.gG, shader: new PIXI.Shader({ glProgram: PIXI.GlProgram.from({ vertex: VERT_GOTA, fragment: FRAG_GOTA }), resources: {} }) }));
  }
  tamano(w, h) {
    const v = this.v; v.yb = h + 10 - Math.max(0, 700 - h) * 0.28; /* en pantallas bajitas sube un poco, para no quedar tras los botones */ v.cx = w / 2; v.k = (v.yb - Math.min(196, h * 0.29)) / 870; v.s = Math.min((w / ANCHO) * 1.02, v.k * 1.15);
    this.u.uniforms.uVista.set([v.cx, v.yb, v.s, v.k]); this.u.uniforms.uAlto = v.s * 0.95; this.u.update();
    this.gC.positions = new Float32Array([0, 0, w, 0, w, h * 0.5, 0, h * 0.5]);
  }
  // del mundo a la pantalla (h = altura sobre el suelo) y de regreso
  ve(x, y, h = 0) { const v = this.v, u = ALTO - y, w = 1 + u * P; return { x: v.cx + ((x - ANCHO / 2) * v.s) / w, y: v.yb - (v.k * u) / w - (h * v.s * 0.95) / w, s: v.s / w }; }
  toca(px, py) { const v = this.v, t = (v.yb - py) / v.k, u = t / Math.max(0.05, 1 - t * P); return { x: ANCHO / 2 + ((px - v.cx) * (1 + u * P)) / v.s, y: ALTO - u }; }
  sube(tierra) {
    const { d, roca, humeda } = tierra, o = this.datos;
    for (let i = 0; i < d.length; i++) { const k = i * 4; o[k] = d[i] * 255; o[k + 1] = roca[i] * 255; o[k + 2] = humeda[i] * 255; o[k + 3] = 255; }
    this.fuente.update();
  }
  dibuja(f, t) {
    const { pos: p, tinte: c } = this, R = 54;
    for (let i = 0; i < MAX; i++) {
      const k = i * 8;
      if (i >= f.n) { if (p[k] === -99) break; p.fill(-99, k, k + 8); continue; }
      const x = f.x[i], y = f.y[i];
      p[k] = p[k + 6] = x - R; p[k + 2] = p[k + 4] = x + R; p[k + 1] = p[k + 3] = y - R; p[k + 5] = p[k + 7] = y + R;
      c[k] = c[k + 2] = c[k + 4] = c[k + 6] = f.sucio[i]; c[k + 1] = c[k + 3] = c[k + 5] = c[k + 7] = f.aceite[i];
    }
    this.gG.getBuffer("aPosition").update(); this.bT.update();
    this.u.uniforms.uT = t % 600;
    this.app.renderer.render({ container: this.esc, target: this.rt, clear: true, clearColor: [0, 0, 0, 0] });
  }
}
