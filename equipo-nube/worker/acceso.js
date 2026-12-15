// Cloudflare Access: la lista de correos permitidos es un grupo ("equipo"). Al invitar o quitar a alguien
// se actualiza ese grupo y, al quitar, se cierran sus sesiones abiertas.
const base = (env) => env.CF_API || "https://api.cloudflare.com/client/v4";

async function cf(env, path, opts = {}) {
  if (!env.CF_API_TOKEN) throw new Error("Falta la llave de Cloudflare en el servidor.");
  const r = await fetch(base(env) + path, { ...opts, headers: { Authorization: "Bearer " + env.CF_API_TOKEN, "Content-Type": "application/json" } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.success === false) throw new Error(`Cloudflare respondió ${r.status}.`);
  return j.result;
}

async function cambiarGrupo(env, fn) {
  const ruta = `/accounts/${env.CF_ACCOUNT_ID}/access/groups/${env.ACCESS_GROUP_ID}`;
  const g = await cf(env, ruta);
  const correos = (g.include || []).filter((x) => x.email).map((x) => x.email.email.toLowerCase());
  const otros = (g.include || []).filter((x) => !x.email);
  const nuevos = fn([...new Set(correos)]);
  await cf(env, ruta, {
    method: "PUT",
    body: JSON.stringify({ name: g.name, include: [...otros, ...nuevos.map((email) => ({ email: { email } }))], exclude: g.exclude || [], require: g.require || [] }),
  });
}

export const agregarCorreo = (env, email) => cambiarGrupo(env, (l) => (l.includes(email) ? l : [...l, email]));
export const quitarCorreo = (env, email) => cambiarGrupo(env, (l) => l.filter((x) => x !== email));
export const cerrarSesiones = (env, email) =>
  cf(env, `/accounts/${env.CF_ACCOUNT_ID}/access/organizations/revoke_user`, { method: "POST", body: JSON.stringify({ email }) });
