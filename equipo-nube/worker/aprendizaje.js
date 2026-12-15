// El reporte de aprendizaje lo cifra GitHub cada mañana con una llave pública (ECDH P-256 + HKDF + AES-GCM).
// La llave privada es un secreto del Worker (APRENDIZAJE_PRIVADA, PKCS8 en base64): el navegador solo recibe el reporte ya abierto.
const te = new TextEncoder(), td = new TextDecoder();
const b64d = (s) => Uint8Array.from(atob(s.replace(/\s/g, "")), (c) => c.charCodeAt(0));

export async function reporte(env) {
  if (!env.APRENDIZAJE_PRIVADA) { const e = new Error("Falta la llave del reporte en el servidor."); e.status = 503; throw e; }
  const url = env.APRENDIZAJE_URL ||
    `https://raw.githubusercontent.com/${env.GITHUB_OWNER}/${env.GITHUB_REPO}/main/equipo/datos/aprendizaje.bin`;
  const r = await fetch(url);
  if (r.status === 404) { const e = new Error("Todavía no hay reporte: GitHub lo genera cada mañana."); e.status = 404; throw e; }
  if (!r.ok) throw new Error(`aprendizaje.bin: ${r.status}`);
  const blob = new Uint8Array(await r.arrayBuffer());
  try {
    const priv = await crypto.subtle.importKey("pkcs8", b64d(env.APRENDIZAJE_PRIVADA), { name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]);
    const eph = await crypto.subtle.importKey("raw", blob.slice(0, 65), { name: "ECDH", namedCurve: "P-256" }, false, []);
    const bits = await crypto.subtle.deriveBits({ name: "ECDH", public: eph }, priv, 256);
    const hk = await crypto.subtle.importKey("raw", bits, "HKDF", false, ["deriveKey"]);
    const k = await crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: te.encode("rvsj-aprendizaje"), info: te.encode("v1") }, hk, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
    return JSON.parse(td.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: blob.slice(65, 77) }, k, blob.slice(77))));
  } catch {
    const e = new Error("El reporte de hoy todavía está cifrado con la llave anterior; se podrá abrir cuando GitHub lo genere de nuevo."); e.status = 409; throw e;
  }
}
