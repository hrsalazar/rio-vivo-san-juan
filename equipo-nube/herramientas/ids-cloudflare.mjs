// Muestra los números de Cloudflare que hacen falta en wrangler.toml: la cuenta y el grupo de Access "equipo".
// Pide la llave de Cloudflare SIN mostrarla (la escribes o la pegas y das Enter); no la guarda ni la imprime.
//   node equipo-nube/herramientas/ids-cloudflare.mjs
// La llave necesita permiso de lectura de "Access: Groups" (la misma de CF_API_TOKEN sirve).
import readline from "node:readline";

function pideSecreto(pregunta) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (t) => { if (t.includes(pregunta)) rl.output.write(t); };  // no repite lo que se escribe
    rl.question(pregunta, (v) => { rl.close(); process.stdout.write("\n"); resolve(v.trim()); });
  });
}

const token = await pideSecreto("Llave de Cloudflare (no se ve al escribir): ");
const api = async (ruta) => {
  const r = await fetch("https://api.cloudflare.com/client/v4" + ruta, { headers: { Authorization: "Bearer " + token } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.success === false) { console.error(`Cloudflare respondió ${r.status}: ${(j.errors || []).map((e) => e.message).join("; ") || "sin detalle"}`); process.exit(1); }
  return j.result;
};
const cuentas = await api("/accounts");
for (const c of cuentas) {
  console.log(`\nCuenta: ${c.name}\n  CF_ACCOUNT_ID = "${c.id}"`);
  const grupos = await api(`/accounts/${c.id}/access/groups`).catch(() => []);
  for (const g of grupos) console.log(`  Grupo de Access «${g.name}»: ACCESS_GROUP_ID = "${g.id}"`);
  const apps = await api(`/accounts/${c.id}/access/apps`).catch(() => []);
  for (const a of apps) console.log(`  Aplicación de Access «${a.name}» (${a.domain}): ACCESS_AUD = "${a.aud}"`);
}
