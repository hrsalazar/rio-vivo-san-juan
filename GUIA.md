# Río Vivo San Juan: new website, brand and launch guide

## What's in this folder

```
rio-vivo-san-juan/
  img/              logo + the three photos
  docs/             put proyecto-rio-san-juan.pdf here
  data/instagram.json  latest Instagram posts, clean-up figures, next clean-up
  scripts/sync_instagram.py      reads Instagram's API and updates that file
  .github/workflows/instagram-sync.yml  the daily GitHub Action (sync + publish)
  img/ig/           thumbnails of those posts
  index.html        the whole site (one page, in Spanish)
  css/estilos.css   all styles: colours and fonts are at the top
  js/app.js         committees, pledge card, share kit, river map
                    (all the text you might edit is at the top, under "DATOS")
```

It's plain HTML, CSS and JS. There's no build step and nothing to install.

## Publish it (free, about 10 minutes)

1. **GitHub Pages** (recommended): it's free, and the daily Instagram Action publishes there automatically. See "One-time setup" below.
2. **Netlify Drop** for a quick preview: go to app.netlify.com/drop and drag the `rio-vivo-san-juan` folder onto the page. It won't pick up Instagram updates by itself.
3. **Domain:** done. **riovivosanjuan.org** is connected under the repo's Settings → Pages, with a free HTTPS certificate (renewed automatically by GitHub) and *Enforce HTTPS* on. Keep the DNS records at the registrar as they are.

### Before launch
- **Photos:** done. The three photos are saved in `img/` and the site no longer depends on Lovable for them.
- **Project PDF:** the old site's "Descargar PDF" button was broken, because the file was never uploaded there (it returns 404). Save the PDF as `docs/proyecto-rio-san-juan.pdf`. The two PDF links (in "Quiénes somos" and the footer) stay hidden until that file exists, then appear automatically.
- **Share image:** make a 1200×630 px image (the ahuehuetes photo with the logo sticker on top works well), save it as `img/og.jpg` and point the `og:image` and `twitter:image` tags at the full URL. This is the picture people see when the link is pasted into WhatsApp or Facebook.
- **Social accounts:** the old site's icons pointed at facebook.com and instagram.com with no real profile, so I left them out. Once the NGO has real accounts, add them to the footer and to `sameAs` in the JSON-LD block.
- **More photos:** the site can take many more. Before and after shots of clean-ups, kids at workshops and the 2021 flood will make it much stronger.

## Instagram → website (automatic, on GitHub)

The page reads `data/instagram.json` and builds three things from it:
- the **"Lo último desde el río"** cards (6 newest posts)
- the clean-up figures in **Jornadas** (12 jornadas · ~300 people · 8 t)
- the **"Próxima jornada"** card. With no announced date it shows "Último domingo de cada mes".

A **GitHub Action** (`.github/workflows/instagram-sync.yml`) keeps that file up to date. It runs on GitHub's servers every day at 7:15 a.m. (Querétaro time), so no computer or Claude session needs to be open. Each run:
1. reads the account's latest posts through **Instagram's official API** (`scripts/sync_instagram.py`)
2. adds new posts with a title (the caption's first line) and a short summary (the rest, without emoji, hashtags or @mentions)
3. saves thumbnails into `img/ig/`. Blank video covers get a branded colour panel instead.
4. updates the figures only when a post states cumulative totals ("13 jornadas … 8.1 toneladas")
5. sets the next clean-up when a post announces "domingo 27 de diciembre … 9:00 a. m. … Punto de reunión: …"
6. commits the changes and publishes the site to **GitHub Pages**.

It never touches the page's fixed text, and it never overwrites a post already in the file. You can hand-edit any title or summary in `data/instagram.json` and it stays that way.

### One-time setup (about 30 minutes)
1. **Make the Instagram account professional** (free): in the Instagram app go to *Settings → Account type and tools → Switch to professional account* (Business or Creator). The API only works with professional accounts.
2. **Get an access token.** Checked against the real dashboard on 10 Dec 2026. The app is **"API with Login"** (App ID 1516582417200091), owned by the *riovivo.sanjuan* business portfolio. *App ID* and *App Secret* are **not** needed: don't paste them anywhere.
   1. **Accept the tester invite** (done on the Instagram side). @riovivo.sanjuan is already invited as *Instagram Tester*, status **Pending** (dashboard → *App roles → Roles*). Log in to instagram.com as @riovivo.sanjuan → Settings → *Website permissions* → *Apps and websites* → **Tester invites** → Accept.
   2. In the dashboard: **Use cases** → *Manage messaging & content on Instagram* → **Customize** → tab **API setup with Unified login**. ("API setup with Instagram login is not available for newer apps", as the dashboard itself says.)
   3. **1. Configure your app** → **Create new configuration**. It uses a *System-user access token (SUAT)* with **Expiration: Never**. The website only needs *instagram_basic*; the other default permissions (ads, messages, comments, publishing) aren't used and can be removed if offered.
   4. **Redirect URL**: select `https://hrsalazar.github.io/rio-vivo-san-juan` (already registered) → **Save**.
   5. **2. Generate access tokens** → add @riovivo.sanjuan → **Generate token** → log in → **copy the token right away** (it's shown only once).
   Ignore *3. Configure webhooks*. *4. Complete App Review* is only needed to read *other* people's accounts; in Development mode the app can read accounts that have a role on it, which is ours. If the first run fails with a permissions error, that assumption is wrong and App Review is needed: paste the error to Claude.
3. **GitHub repository:** done, at github.com/hrsalazar/rio-vivo-san-juan.
4. In the repo, go to *Settings → Secrets and variables → Actions → New repository secret*, name it `IG_ACCESS_TOKEN` and paste the token.
   If a run fails saying it can't find the account, add a secret `IG_USER_ID` with the account's numeric id (shown next to the account in the dashboard).
5. **No renewal needed:** the Unified-login token never expires. Generate a new one only if someone removes the app's access or changes the Instagram password, then update the `IG_ACCESS_TOKEN` secret.
6. Pages is already set to publish from GitHub Actions.
7. Go to *Actions → "Instagram → web" → Run workflow* to test it. The site is at **https://riovivosanjuan.org** (custom domain with HTTPS enforced; the github.io address redirects there).

### Good to know
- If the token is missing or expired, the run fails with a clear message and GitHub emails the repo owner. The site stays online with the last data.
- GitHub pauses scheduled workflows after 60 days with no commits. It emails a warning, and you can turn it back on with one click under Actions.
- **Prefer Netlify?** Connect the repo to Netlify and delete the `deploy` job from the workflow. Netlify republishes on every commit the Action makes.
- Summaries are generated by rules, not AI, so a caption with an odd first line may give an odd title. Fix it in `data/instagram.json` once and it's kept.

## Website → Instagram: scheduled posts (only approved ones)
Posts in `posts/` are published to @riovivo.sanjuan automatically at their time. **A post being in `posts/` means it is approved**; drafts never live in this public repo.

1. **Approve.** Add a folder `posts/AAAA-MM-DD-tema/` with the images (PNG or JPG, 1080×1350, at most 20) and a `post.json`:
   ```json
   {"publish_at": "2026-12-15T19:00", "type": "carousel", "caption": "…",
    "alt": ["image 1 description", "…"], "images": ["slide-01.png", "slide-02.png"],
    "collaborators": [], "status": "scheduled"}
   ```
   `publish_at` is Querétaro time. `collaborators` (optional) invites accounts to a Collab post; they must accept in the app.
2. **Commit and push.** The website republishes and puts the images online as JPEG at `riovivosanjuan.org/posts/…`, which is where Instagram fetches them.
3. **It publishes itself.** *Actions → "Instagram ← publicar aprobadas"* is started at the right minute by *"Reloj de publicación"* (`reloj.yml`), because GitHub's own hourly schedule skips many runs. It publishes whatever is due, at most 2 per run, after checking the daily quota. It then writes `status: "published"` and the `permalink` into `post.json`.
4. **Cancel:** before the time, delete the folder or set `"status": "cancelled"`, then push. **Change the time:** edit `publish_at`.
5. **Test without publishing:** *Run workflow* with "Prueba" ticked creates the post in Instagram's system and checks it is valid, but never publishes it.

If something fails, the error is saved in `last_error` and it retries up to 3 times. After that, `status` changes to `"error"` and GitHub emails the repo owner.

### Reels (video)
A post can also be a Reel. Its `post.json` uses `"type": "reel"`, `"video": "video.mp4"` (9:16, H.264 + AAC), `"cover": "portada.jpg"` (optional) and `"share_to_feed": true`, with `"images": []`. The website serves the MP4 as is at `riovivosanjuan.org/posts/<folder>/video.mp4`. Instagram downloads and processes it, which can take a few minutes. To test without publishing: *Run workflow* with "Prueba" ticked and a public MP4 link in "test_video".

Reels are made from a carousel's slides plus a short narration script, using `estrategia/plantillas/video.py` (private). The narration comes first, from `voz_eleven.py` (ElevenLabs), with one of the team's three voices named in the Reel's `"voice"` field. Without a narration the video isn't made. It needs `ffmpeg` and an ElevenLabs key.

### Team review page: equipo.riovivosanjuan.org
The team reviews drafts at **equipo.riovivosanjuan.org**. Each person signs in with their own email (a code arrives by email; there are no passwords), and has a role. The old shared-password page at `riovivosanjuan.org/equipo` is retired.
- **Roles:** *Lectura* (sees), *Revisión* (comments, edits captions and newsletter text, votes), *Especialista* (comments and marks facts as checked), *Coordinación* (everything: approves, schedules, invites and removes people). A person can have more than one.
- **What the page does:** see the slides (or watch the Reel and read its script) and caption; edit caption, alt text, time and Collab accounts (per role); comment; **Approve** ("Aprobar y programar"), **On hold** ("En espera") or **Reject** ("Rechazar"); vote on the voices and on the series story; read the learning report; review the monthly newsletter (two different people must approve it); and, for coordination, manage people.
- **Approve** starts a GitHub Action (`equipo-aprobar.yml`) that writes the post into `posts/` (or the newsletter into `boletin/<month>/`) with the same `post.json` as always, then the publishing clock takes it from there. It takes about a minute; the page shows "Actualizando…" meanwhile. **On hold** or **Reject** removes an approved post from the queue. Posts already published can't be changed.
- **Who did what:** every action is recorded with the person and the time (Coordinación sees it under *Personas*). Names and emails are never written to the public repository.
- **How it stays private:** the page, the drafts and the people list sit behind Cloudflare Access; the images and videos are in a private R2 bucket; decisions and comments are in a D1 database. The GitHub key lives only on the server and can only start the approval Action; it is not in any file the browser receives. A removed person loses access at once.
- **Set it up, change the keys, invite people, move the domain:** `equipo-nube/SETUP.md` (step by step).
- **Publish new drafts to the page:** `python estrategia/plantillas/equipo.py nube-subir` (uploads only what changed). Votes: `nube-voces` / `nube-historias`; results: `nube-estado`, `nube-votos-serie`, `nube-sincronizar`.

#### Guía para el equipo (en español)
**Cómo entrar**
1. Abre **equipo.riovivosanjuan.org**.
2. Escribe tu correo (el mismo con el que te invitaron) y toca *Enviar código*.
3. Te llega un código de 6 números. Escríbelo y listo. La sesión dura 7 días en ese dispositivo.
- **¿No te llega el código?** Revisa *spam* o *Promociones*, espera un minuto y pide otro. Usa exactamente el correo con el que te invitaron. Si sigue sin llegar, escríbele a coordinación: puede que tu correo esté escrito distinto en la lista.
- Para salir, toca **Salir** (arriba a la derecha).

**Qué puedo hacer según mi rol**
- **Lectura:** ver los borradores, comentarios y resultados. No cambia nada.
- **Revisión:** además, comentar, corregir textos (descripción, texto alternativo, boletín) y votar.
- **Especialista:** comentar y tocar **Marcar los datos como revisados** cuando verificaste las cifras, fechas, nombres y fuentes. Si alguien cambia el texto después, la marca se quita y hay que revisar de nuevo.
- **Coordinación:** además, poner fecha y hora, agregar cuentas Collab, **Aprobar y programar**, **En espera** o **Rechazar**, aprobar el boletín, y en **Personas** invitar o quitar gente. También puede pedir **Revisar comentarios con IA**.

**Cosas útiles**
- Si ves *Datos sin revisar*, nadie con rol de especialista ha marcado ese borrador. Coordinación puede aprobar igual, pero la página avisa.
- Un borrador aprobado aparece como *Actualizando…* un minuto y luego como *Aprobado*. Si dice *Error al actualizar el sitio*, avisa a quien administra la página.
- **Revisar comentarios con IA** (solo Coordinación): cuando un borrador tiene comentarios, el botón de debajo de ellos resume lo que pide el equipo y propone un texto nuevo. No guarda ni publica nada. **Usar este texto** lo pone en el cuadro de texto; revísalo y toca **Guardar cambios**. Revisa siempre las cifras y cuentas que marque en amarillo. Lo que pide cambiar en imágenes, videos, voz o fechas no lo hace la IA: sale en «Lo que no se resuelve con texto». Cada persona puede usarlo 15 veces al día.
- El **boletín** lo aprueban dos personas distintas. Si alguien cambia algo después de una aprobación, las aprobaciones se borran.
- Las horas son de Querétaro.

## Brand

| | |
|---|---|
| **Logo** | `img/logo.png`. It's shown as a white "sticker" with a rounded border and coloured splashes around it, in the hero, the nav (once you scroll), the footer and on the pledge card. **It's only 150×150 px with a white background.** Ask the designer for an SVG or a large PNG (at least 1000 px, transparent background) so it stays sharp on phones and printed material. |
| **Idea** | The logo's paint splashes: the river gets its colour back as people join. The splash drops come back in the hero, the committee "streams", the numbered steps and the pledge card. |
| **Display font** | **Baloo 2**, 800 (Google Fonts). It's rounded and chunky like the logo's lettering. Use it for headlines, big numbers and hashtags. |
| **Text font** | **Nunito**, 400 / 700 / 800. It's rounded too, so it pairs well with Baloo. Use it for everything else. |
| **Logo cobalt** `#0B3CB4` | The main colour, taken from the logo letters. Use it for dark bands, headlines on white and buttons on light backgrounds. |
| **Deep cobalt** `#051D5E` / `#072A86` | Hero, journey, footer, and the shadow under buttons. |
| **Turquoise** `#00E2C0` | The main accent: buttons, "Río" on the card, highlights. |
| **Splash colours** cyan `#00C3F5`, coral `#FF4F62`, orchid `#D95FD8`, orange `#FF8A1F`, sun `#FFD23F` | Taken from the logo. Use them for drops, icons and numbers, never for long text. Sun yellow is the background of the urgent 2021 section. |
| **Paper** `#FFFFFF` / **Sky** `#EEF5FF` / **Ink** `#0B1F4D` | Reading sections. |

**Voice:** speak to people as "tú", warm and direct, in short sentences. Talk about what people can see (trash, bad smells, flooding) and what they can do today. Avoid jargon like "microcuencas" in headlines and keep it for the body text.

**Taglines to reuse:**
- *Lo que tiramos en San Juan del Río llega al Golfo de México.*
- *Yo soy Río.*
- *Un río vivo depende de ti.*
- *En 2021 el río nos habló.*

## How the site is built to spread

1. **"Yo soy Río" pledge card:** visitors type their name, pick a commitment and get a 1080×1350 image to post in their stories. On phones, "Compartir" opens the share sheet directly. Nothing is stored, which makes privacy easy to explain.
2. **Copy-paste kit:** ready-made messages for WhatsApp, Instagram/Facebook and X, plus one-tap share buttons.
3. **The river map:** a plastic bottle floats from San Juan del Río to the Gulf of Mexico. It's an easy image for reels and talks.
4. **Hashtags:** `#RíoVivoSanJuan` (main) and `#YoSoyRío` (the challenge).

## Four-week launch plan

**Week 1: seed it.** Every member signs their own card and posts it on the same day. Ask the four partner institutions (UNAM-CEIEPAA, UAQ, CIDETEQ, Narciso Bassols) to share it on their channels.

**Week 2: the #YoSoyRío challenge.** Each person who posts tags three friends. Start with local names people know: teachers, cooks in Tequis, the cheese and wine fair, artisans. Share one striking reel from the riverbank: start with a still shot of the ahuehuetes, then pan to the trash.

**Week 3: tell the story.** Run a "2021 → hoy" series of flood photos next to pictures of the river today. Pitch the story to *El Sol de San Juan del Río*, *El Universal Querétaro*, *AM Querétaro* and local radio, using the website as the press kit.

**Week 4: show up in person.** Hold a public clean-up. Print the pledge card as a photo frame, take a portrait of every volunteer and post them all with the hashtag.

**Dates to plan around:**
- 22 de marzo: World Water Day
- 5 de junio: World Environment Day
- 19 de septiembre: anniversary of the 2021 flood
- The national tree day in July: the ahuehuete is Mexico's national tree and lines this river

**Content that works:** before-and-after shots, one face and one story at a time ("Don X has fished here for 50 years"), short facts with a source, and kids. Avoid posts that only show the problem. Always finish with something people can do.

## Facts used on the site, with sources
- Overflow on 19 Sep 2021; up to 1.30 m of water in central Tequisquiapan; 124 homes damaged in colonia La Rueda; a flow of 216.7 m³/s forecast for 1 Oct. Sources: ADN40, UnoTV.
- The latest public water-quality studies we found are from 2015, and some communities have no treatment plant. Source: agua.org.mx.
- If the NGO has more recent measurements, put them in. Their own data will always beat press figures.


## Learning loop (daily)

Every morning, after the Instagram sync, `scripts/aprende.py` reads (read-only) our posts, follower count, comments and posts that tag us. It compares each post with the account's normal level at the time, works out which hashtags, tagged accounts, formats, topics, days and times do better, and spots accounts that interact with us or appear next to us.

- `aprendizaje/historial.json` (public): only our own posts' public numbers. No names.
- `equipo/datos/aprendizaje.bin`: the full report, encrypted with the team's public key (`aprendizaje/publica.pem`). Only the team page can open it, with the team password, under **Aprendizaje**.
- If the step fails, the site still updates. Permissions it can use if the Meta app has them: `instagram_manage_comments` (comments and tags) and `instagram_manage_insights` (reach, saves, shares).
- `data/fechas.json` lists local, national and global dates worth planning for. The report shows the next 60 days and flags anything 3 to 21 days away. To add one, copy an entry; `"confirmar": true` marks dates that still need checking. Local fiestas and school holidays change, so review the list every December.
- Day and time effects are labelled as unconfirmed until there is enough data.
- The publisher refuses posts with more than 5 hashtags (Instagram's limit since December 2025).

## Clean-up figures (12 jornadas · people · tonnes)

The sync reads them from the newest Instagram post that gives cumulative figures. To set figures confirmed by the team before a post says them, edit `stats` in `data/instagram.json` with today's date in `as_of`, `source_url: null` and `"source": "equipo"`. The site then shows "Cifras del equipo al …", and the next Instagram post with newer figures replaces them automatically.
