// El contador anónimo: solo suma cuántas veces pasa cada momento en cada juego.
// No manda nombres, textos, dispositivos, ubicación ni nada que identifique a alguien,
// y cada momento se cuenta una sola vez por pestaña.
// Mientras SERVICIO esté vacío, no se manda nada.
export const SERVICIO = "https://rio-cuenta.riovivosanjuan.workers.dev"; // la dirección del contador (contador/LEEME.md)
export const JUEGOS = ["a", "b", "c"];
// abre: abrió el juego · llega: lo abrió desde un río que le mandaron · juega: tocó Jugar
// aprende: terminó la guía del principio · termina: llegó al final · pasa: mandó o copió el río
export const MOMENTOS = ["abre", "llega", "juega", "aprende", "termina", "pasa"];
const CASA = "riovivosanjuan.org";

export function debeContar(juego, momento, { servicio = SERVICIO, host = location.hostname, nav = navigator } = {}) {
  return !!servicio && host === CASA && !nav.globalPrivacyControl && JUEGOS.includes(juego) && MOMENTOS.includes(momento);
}

export function cuenta(juego, momento, op = {}) {
  try {
    if (!debeContar(juego, momento, op)) return false;
    const guarda = op.guarda ?? sessionStorage, k = `cuenta-${juego}-${momento}`;
    if (guarda.getItem(k)) return false;
    guarda.setItem(k, "1");
    return (op.nav ?? navigator).sendBeacon(`${op.servicio ?? SERVICIO}/c?j=${juego}&m=${momento}`);
  } catch { return false; } // si algo falla, el juego sigue igual
}
