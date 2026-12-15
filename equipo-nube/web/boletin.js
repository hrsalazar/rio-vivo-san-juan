// Lógica del boletín que comparten la página (vista previa y revisión), el Worker (que repite la revisión)
// y el flujo de GitHub (que escribe boletin/<mes>/): así lo que se aprueba es exactamente lo que se ve.
// Sin dependencias ni acceso a la página: solo funciones.
const te = new TextEncoder();
export const GRUPOS = [
  ["Bandeja de entrada", [["asunto", "Asunto (máx. 45 caracteres)", 1, 45], ["previa", "Línea de vista previa (máx. 90)", 1, 90], ["numero", "Número", 1], ["mes", "Mes", 1]]],
  ["Carta", [["carta_titulo", "Título", 1], ["carta", "Carta (unas 150 palabras)", 10], ["foto", "Foto (dirección https)", 1], ["foto_alt", "Descripción de la foto", 2], ["foto_credito", "Crédito de la foto (opcional)", 1]]],
  ["Lo que logramos juntos", [["c1_n", "Cifra 1", 1], ["c1_t", "Qué cuenta la cifra 1", 1], ["c2_n", "Cifra 2", 1], ["c2_t", "Qué cuenta la cifra 2", 1], ["c3_n", "Cifra 3", 1], ["c3_t", "Qué cuenta la cifra 3", 1], ["gracias", "Gracias", 3], ["del_grupo", "Lo que salió del grupo", 3]]],
  ["Pásala", [["wa_texto", "Mensaje de WhatsApp (el enlace se agrega solo)", 3]]],
  ["El agua en las noticias", [["local_titulo", "Noticia local: título", 1], ["local_texto", "Noticia local: texto", 6], ["local_que_hacer", "Qué puedes hacer", 3], ["local_url", "Fuente (dirección)", 1], ["local_fuente", "Fuente (nombre)", 1], ["esperanza_titulo", "Noticia de esperanza: título", 1], ["esperanza_texto", "Noticia de esperanza: texto", 5], ["esperanza_url", "Fuente (dirección)", 1], ["esperanza_fuente", "Fuente (nombre)", 1]]],
  ["Nos vemos en el río", [["jornada_fecha", "Fecha", 1], ["jornada_hora", "Hora", 1], ["jornada_lugar", "Lugar", 1], ["jornada_llevar", "Qué llevar", 2]]],
  ["Cierre", [["rio_dice", "El río dice…", 3], ["ingles", "In English (2 líneas)", 3]]]
];
export const CLAVES = GRUPOS.flatMap(([, fs]) => fs.map((f) => f[0]));
export const OBLIGA = ["asunto", "previa", "numero", "mes", "carta_titulo", "carta", "c1_n", "c1_t", "c2_n", "c2_t", "c3_n", "c3_t", "wa_texto", "jornada_fecha", "jornada_hora", "jornada_lugar"];
export const ENLACES = new Set(["foto", "web_url", "wa_url", "local_url", "esperanza_url", "baja_url"]);
export const NOMBRE_CAMPO = Object.fromEntries(GRUPOS.flatMap(([, fs]) => fs.map((f) => [f[0], f[1].replace(/ \(.*\)$/, "")])));
export const MAX_CAMPO = 8000;
export const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export const webUrl = (id) => `https://riovivosanjuan.org/boletin/${id}/`;
// modo: "correo" (lo que se envía), "web" (boletin/<id>/) o "vista" (la vista previa de aquí)
export function pinta(plantilla, c, id, modo) {
  const v = { ...c, web_url: webUrl(id), wa_url: "https://wa.me/?text=" + encodeURIComponent(`${(c.wa_texto || "").trim()} ${webUrl(id)}`), baja_url: modo === "correo" ? "[[BAJA_URL]]" : "#" };
  const si = (k) => k === "email" ? modo !== "web" : k === "web" ? modo === "web" : !!String(v[k] ?? "").trim();
  let h = plantilla.replace(/^<!DOCTYPE html>\s*<!--[\s\S]*?-->/, "<!DOCTYPE html>"), antes;
  do { antes = h; h = h.replace(/<!--si:(\w+)-->([\s\S]*?)<!--\/si:\1-->/g, (_, k, cuerpo) => si(k) ? cuerpo : ""); } while (h !== antes);
  h = h.replace(/\{\{(\w+)\}\}/g, (_, k) => ENLACES.has(k) ? esc(v[k]) : esc(v[k]).replace(/\r?\n/g, "<br>"));
  return h;
}
export function cambios(n, c) { // solo lo que difiere del borrador original
  const x = {};
  CLAVES.forEach((k) => { if ((c[k] ?? "") !== (n.campos[k] ?? "")) x[k] = c[k]; });
  return x;
}
/** ¿Dos juegos de cambios son lo mismo? (sin depender del orden de las claves) */
export const mismosCambios = (a, b) => CLAVES.every((k) => (k in a) === (k in b) && a[k] === b[k]);
export function revisa(plantilla, c, id) {
  const out = [];
  OBLIGA.filter((k) => !String(c[k] || "").trim()).forEach((k) => out.push(`Falta: ${NOMBRE_CAMPO[k]}.`));
  if ((c.asunto || "").length > 45) out.push(`El asunto tiene ${c.asunto.length} caracteres; el máximo es 45 para que se lea completo en el teléfono.`);
  if ((c.previa || "").length > 90) out.push("La línea de vista previa pasa de 90 caracteres.");
  const todo = CLAVES.map((k) => c[k] || "").join(" ");
  if (/_{3,}|\[X\]|\[ *\]|\{\{|por verificar/i.test(todo)) out.push("Todavía hay espacios por llenar (___, [X] o «por verificar»).");
  ["foto", "local_url", "esperanza_url"].forEach((k) => { if (c[k] && !/^https?:\/\/[^\s"'<>]+$/.test(c[k].trim())) out.push(`${NOMBRE_CAMPO[k]}: la dirección debe empezar con https://.`); });
  if (c.local_url && !c.local_fuente) out.push("Falta el nombre de la fuente de la noticia local.");
  if (c.esperanza_url && !c.esperanza_fuente) out.push("Falta el nombre de la fuente de la noticia de esperanza.");
  const kb = te.encode(pinta(plantilla, c, id, "correo")).length / 1024;
  if (kb > 95) out.push(`El correo pesa ${kb.toFixed(0)} KB; Gmail lo corta arriba de 100 KB. Acorta el texto.`);
  return out;
}

/** Revisa lo que llega de fuera (Worker y flujo): solo campos conocidos, texto, de tamaño razonable. */
export function limpiaCampos(c) {
  if (!c || typeof c !== "object" || Array.isArray(c)) return null;
  const out = {};
  for (const k of CLAVES) {
    const v = c[k] ?? "";
    if (typeof v !== "string" || v.length > MAX_CAMPO) return null;
    out[k] = v;
  }
  return out;
}
