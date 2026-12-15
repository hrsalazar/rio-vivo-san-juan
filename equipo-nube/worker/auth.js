// Identidad: Cloudflare Access firma un JWT (RS256) en la cabecera Cf-Access-Jwt-Assertion.
// Se valida la firma contra las llaves públicas del equipo de Access, y además "aud", "iss" y "exp".
// Después se busca el correo en la tabla personas: si no está o fue quitada, no entra aunque Access la deje pasar.
import { permisosDe } from "./roles.js";

const b64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const td = new TextDecoder();

let cache = { at: 0, keys: null, intento: 0 };

async function llaves(env, forzar) {
  // Solo en pruebas y en desarrollo local (ENTORNO=dev) se acepta una lista de llaves puesta a mano.
  if (env.ENTORNO === "dev" && env.JWKS_PRUEBA) return JSON.parse(env.JWKS_PRUEBA).keys;
  if (!forzar && cache.keys && Date.now() - cache.at < 3600e3) return cache.keys;
  // una llave desconocida puede ser una rotación de Access, pero no se vuelve a pedir la lista más de una vez por minuto
  if (forzar && cache.keys && Date.now() - cache.intento < 60e3) return cache.keys;
  cache.intento = Date.now();
  const r = await fetch(`https://${env.ACCESS_TEAM}.cloudflareaccess.com/cdn-cgi/access/certs`);
  if (!r.ok) throw new Error("No se pudieron leer las llaves de Access");
  cache = { at: Date.now(), intento: Date.now(), keys: (await r.json()).keys };
  return cache.keys;
}

export class Rechazo extends Error {
  constructor(status, mensaje) { super(mensaje); this.status = status; }
}

export async function verificarJwt(token, env) {
  const partes = (token || "").split(".");
  if (partes.length !== 3) throw new Rechazo(401, "Falta iniciar sesión.");
  let cabecera, datos;
  try { cabecera = JSON.parse(td.decode(b64u(partes[0]))); datos = JSON.parse(td.decode(b64u(partes[1]))); }
  catch { throw new Rechazo(401, "Sesión no válida."); }
  if (cabecera.alg !== "RS256") throw new Rechazo(401, "Sesión no válida.");
  let jwk = (await llaves(env)).find((k) => k.kid === cabecera.kid);
  if (!jwk && env.ENTORNO !== "dev") jwk = (await llaves(env, true)).find((k) => k.kid === cabecera.kid);
  if (!jwk) throw new Rechazo(401, "Sesión no válida.");
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const firmado = new TextEncoder().encode(partes[0] + "." + partes[1]);
  if (!await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64u(partes[2]), firmado)) throw new Rechazo(401, "Sesión no válida.");
  const ahora = Math.floor(Date.now() / 1000);
  if (typeof datos.exp !== "number" || datos.exp < ahora) throw new Rechazo(401, "La sesión venció. Vuelve a entrar.");
  if (typeof datos.nbf === "number" && datos.nbf > ahora + 60) throw new Rechazo(401, "Sesión no válida.");
  if (datos.iss !== `https://${env.ACCESS_TEAM}.cloudflareaccess.com`) throw new Rechazo(401, "Sesión no válida.");
  const aud = Array.isArray(datos.aud) ? datos.aud : [datos.aud];
  if (!env.ACCESS_AUD || !aud.includes(env.ACCESS_AUD)) throw new Rechazo(401, "Sesión no válida.");
  if (typeof datos.email !== "string" || !datos.email.includes("@")) throw new Rechazo(403, "Esta entrada no es de una persona.");
  return datos.email.trim().toLowerCase();
}

/** Devuelve { email, nombre, roles, permisos } o lanza Rechazo. */
export async function persona(request, env) {
  const email = await verificarJwt(request.headers.get("Cf-Access-Jwt-Assertion"), env);
  const fila = await env.DB.prepare("SELECT email, nombre, roles, activo FROM personas WHERE email = ?").bind(email).first();
  if (!fila || !fila.activo) throw new Rechazo(403, "Tu correo no tiene acceso a esta página. Pide a coordinación que te invite.");
  const roles = JSON.parse(fila.roles);
  return { email, nombre: fila.nombre, roles, permisos: permisosDe(roles) };
}

export function exige(p, permiso) {
  if (!p.permisos.includes(permiso)) throw new Rechazo(403, "Tu rol no permite hacer esto.");
}
