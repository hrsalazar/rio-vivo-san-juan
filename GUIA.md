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
3. Buy a short domain, such as `riovivosanjuan.org` or `riovivo.mx` (about $15 USD a year), and connect it under the repo's Settings → Pages. A real domain makes people trust the link more when it's shared on WhatsApp.

### Before launch
- **Photos:** done. The three photos are saved in `img/` and the site no longer depends on Lovable for them.
- **Project PDF:** the old site's "Descargar PDF" button was broken, because the file was never uploaded there (it returns 404). Save the PDF as `docs/proyecto-rio-san-juan.pdf`. The two PDF links (in "Quiénes somos" and the footer) stay hidden until that file exists, then appear automatically.
- **Share image:** make a 1200×630 px image (the ahuehuetes photo with the logo sticker on top works well), save it as `img/og.jpg` and point the `og:image` and `twitter:image` tags at the full URL. This is the picture people see when the link is pasted into WhatsApp or Facebook.
- **Social accounts:** the old site's icons pointed at facebook.com and instagram.com with no real profile, so I left them out. Once the NGO has real accounts, add them to the footer and to `sameAs` in the JSON-LD block.
- **More photos:** the site can take many more. Before and after shots of clean-ups, kids at workshops and the 2021 flood will make it much stronger.

## Instagram → website (automatic, on GitHub)

The page reads `data/instagram.json` and builds three things from it:
- the **"Lo último desde el río"** cards (6 newest posts)
- the clean-up figures in **Jornadas** (12 jornadas · ~300 people · 7.5 t)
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
2. **Get an access token** at developers.facebook.com → My Apps → your app. *App ID* and *App Secret* (under App settings → Basic) are **not** needed: don't paste them anywhere.
   1. If the app has no business portfolio, connect one in *App settings → Basic*. New apps only show the Instagram setup to apps owned by a portfolio.
   2. Left menu: **Use cases** → *Manage messaging & content on Instagram* → **Customize**. If that use case isn't listed, add it with *Add use case*.
   3. Open **API setup with Unified login** (older apps show *API setup with Instagram login* instead; either works).
   4. *Configure your app*: **Create new configuration** → **Use this configuration**. For the redirect URL use the site address (`https://hrsalazar.github.io/rio-vivo-san-juan/`), then **Save**. The default permissions are enough.
   5. *Generate access tokens*: **Add account** and invite @riovivo.sanjuan as an *Instagram Tester*. Accept the invite on instagram.com → Settings → Website permissions → Apps and websites → *Tester invites*.
   6. Back in the dashboard click **Generate token**, log in as @riovivo.sanjuan and **copy the token right away**. It's shown only once. Check the configuration preview for when it expires.
   The app can stay in *Development* mode: no App Review or business verification is needed to read your own account. Meta's official guide: https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/migration-guide
3. **GitHub repository:** done, at github.com/hrsalazar/rio-vivo-san-juan.
4. In the repo, go to *Settings → Secrets and variables → Actions → New repository secret*, name it `IG_ACCESS_TOKEN` and paste the token.
   If a run fails saying it can't find the account, add a secret `IG_USER_ID` with the account's numeric id (shown next to the account in the dashboard).
5. **Optional (auto-renewal, older "Instagram login" tokens only):** create a fine-grained personal access token at github.com/settings/personal-access-tokens. Give it access to this repo only, with the permission *Secrets: Read and write*. Save it as a second secret, `GH_SECRETS_TOKEN`. The Action then renews the Instagram token every Monday. Tokens from *Unified login* follow the expiry shown in Meta's configuration preview instead. If yours expires, repeat step 2.6 and update the secret.
6. Pages is already set to publish from GitHub Actions.
7. Go to *Actions → "Instagram → web" → Run workflow* to test it. The site will be at `https://<user>.github.io/<repo>/`, or on your own domain if you add one under Settings → Pages.

### Good to know
- If the token is missing or expired, the run fails with a clear message and GitHub emails the repo owner. The site stays online with the last data.
- GitHub pauses scheduled workflows after 60 days with no commits. It emails a warning, and you can turn it back on with one click under Actions.
- **Prefer Netlify?** Connect the repo to Netlify and delete the `deploy` job from the workflow. Netlify republishes on every commit the Action makes.
- Summaries are generated by rules, not AI, so a caption with an odd first line may give an odd title. Fix it in `data/instagram.json` once and it's kept.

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
