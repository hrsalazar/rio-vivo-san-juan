# El contador anónimo del juego

Sirve para comparar las tres versiones de «Yo soy Río: el juego». Solo suma cuántas veces pasa cada momento, por día y por juego:

| Momento | Qué significa |
|---|---|
| `abre` | Alguien abrió el juego |
| `llega` | Lo abrió desde un río que le mandaron |
| `juega` | Tocó «Jugar» |
| `aprende` | Terminó la guía del principio |
| `termina` | Llegó al final |
| `pasa` | Mandó o copió el río para alguien |

**Lo que no guarda:** nombres, textos, direcciones IP, dispositivos, cookies, ubicación ni registros de cada visita. Cada momento se cuenta una vez por pestaña. No cuenta si el navegador pide no ser rastreado (Global Privacy Control) ni fuera de riovivosanjuan.org.

Los resultados se ven en `riovivosanjuan.org/juego/cuentas.html`.

## Cómo encenderlo (una sola vez)

Usa el plan gratuito de Cloudflare Workers, con una base D1. No pide tarjeta.

1. **Crear la cuenta** en dash.cloudflare.com/sign-up con el correo de la organización, no uno personal. Activar la verificación en dos pasos. La contraseña y los códigos los pone solo quien crea la cuenta.
2. **Conectar esta computadora:** en una terminal, dentro de esta carpeta, correr `npx wrangler login` y aceptar en el navegador.
3. **Crear la base** (lo puede hacer Claude). Hecho el 15 dic 2026, en Norteamérica (oeste):
   - `npx wrangler d1 create rio-cuenta --location=wnam`, y copiar el `database_id` que responde en `wrangler.toml`.
   - `npx wrangler d1 execute rio-cuenta --remote --file esquema.sql`
4. **Elegir el subdominio y publicar.** La primera vez, la cuenta necesita un subdominio de `workers.dev`, que forma parte de la dirección pública. Lo elige quien creó la cuenta, en su propia terminal, porque Wrangler lo pregunta:
   - Dentro de esta carpeta, correr `npx wrangler deploy`.
   - A «Would you like to register a workers.dev subdomain now?», responder `y`.
   - Escribir `riovivosanjuan` (si está ocupado, `rio-vivo-san-juan`). Nada con nombres de personas.
   - Al terminar, responde con la dirección del contador: `https://rio-cuenta.riovivosanjuan.workers.dev`.
   - Si Wrangler no lo pregunta, la página que indica su error (`dash.cloudflare.com/…/workers/onboarding`) permite elegirlo; luego se vuelve a correr `npx wrangler deploy`.
   - Para no mandar a Cloudflare reportes de uso de Wrangler: `npx wrangler telemetry disable`.
5. **Apuntar el juego al contador:**
   - Poner esa dirección en `SERVICIO`, en `juego/js/cuenta.js`.
   - Agregarla a `connect-src` en la línea `Content-Security-Policy` de `juego/a.html`, `b.html`, `c.html` y `cuentas.html`.
   - Publicar el sitio.

## Límites del plan gratuito

100 000 peticiones al día para el servicio y 100 000 filas escritas al día en la base. Una partida completa usa como máximo 6 peticiones, así que alcanza para miles de partidas diarias. Si se pasa del límite, el juego sigue funcionando y solo se pierden cuentas de ese día.

## Cómo apagarlo

Dejar `SERVICIO` vacío en `juego/js/cuenta.js` y publicar. Para borrar todo: `npx wrangler delete` y `npx wrangler d1 delete rio-cuenta`.

## Pruebas

`node --test juego/pruebas/*.mjs` revisa que el juego mande solo lo permitido y que el servicio solo sume totales.
