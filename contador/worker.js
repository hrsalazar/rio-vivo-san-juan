// El contador de «Yo soy Río: el juego». Solo guarda cuántas veces pasó cada momento,
// por día, juego y momento. No guarda direcciones IP, dispositivos, cookies ni nada
// que identifique a una persona.
export const ORIGEN = "https://riovivosanjuan.org";
export const JUEGOS = ["a", "b", "c"];
export const MOMENTOS = ["abre", "llega", "juega", "aprende", "termina", "pasa"];
const cabeceras = { "Access-Control-Allow-Origin": ORIGEN, "Cache-Control": "no-store" };
const hoy = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City" }).format(new Date()); // AAAA-MM-DD

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === "/c" && req.method === "POST") {
      const j = url.searchParams.get("j"), m = url.searchParams.get("m");
      // solo cuenta lo que llega desde el sitio y con valores conocidos; lo demás se ignora sin avisar
      if (req.headers.get("Origin") === ORIGEN && JUEGOS.includes(j) && MOMENTOS.includes(m)) {
        await env.DB.prepare("INSERT INTO cuentas (dia, juego, momento, n) VALUES (?1, ?2, ?3, 1) ON CONFLICT (dia, juego, momento) DO UPDATE SET n = n + 1").bind(hoy(), j, m).run();
      }
      return new Response(null, { status: 204, headers: cabeceras });
    }
    if (url.pathname === "/totales" && req.method === "GET") {
      const d = url.searchParams.get("desde") ?? "", desde = /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : "2000-01-01";
      const { results } = await env.DB.prepare("SELECT juego, momento, SUM(n) AS n FROM cuentas WHERE dia >= ?1 GROUP BY juego, momento").bind(desde).all();
      const totales = Object.fromEntries(JUEGOS.map((j) => [j, Object.fromEntries(MOMENTOS.map((m) => [m, 0]))]));
      for (const r of results) if (totales[r.juego] && r.momento in totales[r.juego]) totales[r.juego][r.momento] = Number(r.n);
      return Response.json({ desde, hoy: hoy(), totales }, { headers: cabeceras });
    }
    return new Response("No encontrado", { status: 404, headers: cabeceras });
  },
};
