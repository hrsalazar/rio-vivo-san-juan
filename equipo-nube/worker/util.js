export const json = (datos, status = 200, extra = {}) =>
  new Response(JSON.stringify(datos), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extra } });

export const ahora = () => new Date().toISOString();
export const parse = (s, defecto) => { try { return s == null ? defecto : JSON.parse(s); } catch { return defecto; } };
export const MAX_TAGS = 5; // límite de Instagram desde diciembre de 2025; el publicador rechaza más
export const hashtags = (t) => new Set((t.match(/#[\p{L}\p{N}_]+/gu) || []).map((h) => h.toLowerCase())).size;
export const nowQro = () => new Date(Date.now() - 6 * 3600e3).toISOString().slice(0, 16); // Querétaro, UTC-6 todo el año

/** Mismas reglas que el publicador (scripts/publish_instagram.py) y que la página anterior. */
export function problemas(f, aprobando) {
  const out = [];
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(f.publish_at || "")) out.push("Falta la fecha y hora de publicación.");
  if (aprobando) {
    const c = f.caption || "";
    if (!c) out.push("El texto está vacío.");
    if (c.length > 2200) out.push("El texto pasa de 2,200 caracteres (límite de Instagram).");
    const n = hashtags(c);
    if (n > MAX_TAGS) out.push(`Hay ${n} hashtags e Instagram acepta ${MAX_TAGS}. Quita ${n - MAX_TAGS}.`);
    if (/\[X\]|\[ *\]/.test(c + (f.alt || []).join(" "))) out.push("Todavía hay espacios por llenar [X].");
    if ((f.collaborators || []).length > 3) out.push("Instagram permite máximo 3 colaboradores.");
  }
  return out;
}
