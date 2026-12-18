# Team page on Cloudflare: setup and cutover (for the administrator)

This is the one-time setup for `equipo.riovivosanjuan.org`. Everything the **team** does afterwards is in the Spanish guide in `GUIA.md`.
Nothing here is done by Claude: each step that touches your accounts, DNS, secrets or the live site is yours (or happens only after you say so).

**Never paste a key into a chat, a file in the repo, or a command line.** Every key below goes into a hidden prompt (`wrangler secret put`, `gh secret set`, or a script that asks without echoing).

## What you are building

```
person → Cloudflare Access (email code) → Worker (checks the person and their role)
                                            ├─ page (web/)
                                            ├─ D1: people, decisions, comments, votes, history
                                            ├─ R2 (private): images and videos of the drafts
                                            └─ "approve" → starts the GitHub Action equipo-aprobar.yml
                                                 → writes posts/<date>-<slug>/ (or boletin/<month>/) and starts the clock
```

The Worker's GitHub key can only **start that one Action** (permission "Actions"). It cannot read private data or change files. What the Action does is fixed in the repository (`scripts/equipo_aprobar.py`, `scripts/equipo_boletin.mjs`), and it re-checks everything it receives. The Instagram publishing workflows are untouched.

## Costs and what Cloudflare asks for

- Cloudflare Zero Trust **Free** (up to 50 people), Workers Free, D1 Free and R2 Free cover a team of this size at 3–8 hours a week.
- Cloudflare's own page says a **card is required to sign up for Zero Trust Free**; it is not charged within the free limits. R2 normally asks for a card too. Tell Claude what the signup screens actually say. Set a billing notification in the dashboard (Notifications → Billing).
- The Workers Free plan allows 10 ms of CPU per request. That is why approvals go through the GitHub Action (encoding a 15 MB Reel inside the Worker took 25–270 ms in local tests). Everything the Worker itself does is small.

## Order matters (DNS first)

The domain must be on Cloudflare before the Worker can answer on `equipo.riovivosanjuan.org`. **Moving the domain is the risky part**, because the same domain carries the website (GitHub Pages) and the email (Namecheap Private Email).

### 1. Create the Cloudflare account
Sign up at cloudflare.com (free). Verify your email. If it asks for a card, see above.

### 2. Log wrangler in (once)
```powershell
cd equipo-nube
npm install
npx wrangler login
```
A browser tab opens; click **Allow**. The login stays on your computer.

### 3. Before touching DNS: save how everything looks now
- Namecheap → **Domain List** → **Manage** → **Advanced DNS**. Export or screenshot **every** record (including MX, TXT, CNAME `autodiscover`, `autoconfig`, and anything else) and keep it in a private folder, not in the repository.
- Save a snapshot of what the internet sees:
  ```powershell
  .\herramientas\verificar-dns.ps1 -Guardar antes.json
  ```
  On 15 December 2026 this showed: website A/AAAA records pointing at GitHub Pages (185.199.108–111.153 and 2606:50c0:8000–8003::153), `www` → `hrsalazar.github.io`, MX `mx1/mx2.privateemail.com`, SPF `v=spf1 include:spf.privateemail.com ~all`, `autodiscover`/`autoconfig` → `privateemail.com`, and **DNSSEC on** (a DS record, key tag 26321). Namecheap's export is the authority: it may show records nobody can see from outside.

### 4. Turn DNSSEC off at Namecheap, and wait 24 hours
Namecheap → Domain → **Advanced DNS** → **DNSSEC** → off. If you change the nameservers while the DS record is still published, validating resolvers refuse every answer and **both the site and the email go down**. Wait about 24 hours, then run `verificar-dns.ps1` again: the DS line should now be empty.

### 5. Add the domain to Cloudflare and move the nameservers
1. Cloudflare dashboard → **Add a domain** → `riovivosanjuan.org` → **Free** plan.
2. Cloudflare imports the records it can see. **Compare them one by one with your Namecheap export**; add anything missing.
3. For the website and mail records, make sure the cloud is **grey ("DNS only")**, not orange: the four A and four AAAA records of GitHub Pages, `www`, `autodiscover`, `autoconfig`, and the MX/TXT records (those are grey by default). An orange cloud in front of GitHub Pages breaks its HTTPS certificate.
4. Namecheap → Domain → **Nameservers** → **Custom DNS** → the two Cloudflare names it shows you.
5. After a few minutes to a few hours, Cloudflare emails you that the domain is active. Then:
   ```powershell
   .\herramientas\verificar-dns.ps1 -Comparar antes.json
   ```
   Only the nameservers should differ. **Send and receive one test email** (the script cannot do that part). Open `https://riovivosanjuan.org` and `https://www.riovivosanjuan.org`.

**If anything breaks:** put Namecheap back on "Namecheap BasicDNS" (nameservers `dns1/dns2.registrar-servers.com`). It recovers within the hour. Do not turn DNSSEC back on until the next attempt is stable.

### 6. Zero Trust and Access
1. Dashboard → **Zero Trust**. Choose a team name (it becomes `<team>.cloudflareaccess.com`). Pick the **Free** plan.
2. **Settings → Authentication**: keep **One-time PIN** as the only login method (people get a code by email). Google can be added later.
3. **Access → Access groups → Add a group**: name `equipo`, rule *Include → Emails* with **your own email** only. (The page's "Personas" screen keeps this list in sync afterwards.)
4. **Access → Applications → Add an application → Self-hosted**:
   - Name: `Equipo`; Session duration: **7 days**.
   - Application domain: `equipo.riovivosanjuan.org` (no path, so the whole host is protected, including `/api`).
   - Policy: **Allow** → Include → *Access group* `equipo`.
   - Identity providers: One-time PIN only.
5. Copy the application's **Audience (AUD) tag** (Overview tab).

### 7. Create the storage and fill in `wrangler.toml`
```powershell
npx wrangler d1 create rvsj-equipo
npx wrangler r2 bucket create rvsj-equipo
```
Copy the `database_id` that the first command prints. Then edit `wrangler.toml` and replace every `COMPLETAR`:
- `database_id`
- `ACCESS_TEAM` (the team name from step 6)
- `ACCESS_AUD` (the AUD tag)
- `ACCESS_GROUP_ID` and `CF_ACCOUNT_ID`: run `node herramientas/ids-cloudflare.mjs` after step 8 (it asks for the Cloudflare key without showing it and prints both numbers; the account id is also in the address bar of the dashboard).

Then create the tables:
```powershell
npx wrangler d1 migrations apply rvsj-equipo --remote
```
And add yourself as the first person (use your own email and name; this is the only time you write SQL):
```powershell
npx wrangler d1 execute rvsj-equipo --remote --command "INSERT INTO personas (email, nombre, roles, activo, creado_en) VALUES ('tu-correo@ejemplo.com', 'Tu nombre', '[\"coordinacion\"]', 1, datetime('now'))"
```

### 8. Keys (each goes into a hidden prompt)
| Key | Where it comes from | How you store it |
|---|---|---|
| **GitHub key for the Worker** | github.com/settings/personal-access-tokens/new → *Fine-grained*, **only this repository**, permission **Actions: Read and write** and nothing else. Longest expiry allowed; note the date. | `npx wrangler secret put GITHUB_TOKEN` |
| **Cloudflare key** (people list) | dash.cloudflare.com/profile/api-tokens → *Create token* → custom: **Account → Access: Organizations, Identity Providers, and Groups → Edit** (needed to change the group and close sessions). Limit it to your account. | `npx wrangler secret put CF_API_TOKEN` |
| **Learning-report key** | made by a script, never shown | `python equipo-nube/herramientas/llave-aprendizaje.py` (saves the public half in `aprendizaje/publica.pem`, the private half in `estrategia/equipo/` and as the Worker secret `APRENDIZAJE_PRIVADA`) |
| **OpenRouter key** («Revisar comentarios con IA», optional) | openrouter.ai → *Keys* → *Create key*. Give it a **credit limit** (a few dollars is plenty: one review costs about a cent). In *Settings → Privacy*, turn off the options that allow providers that keep or train on your prompts. | `npx wrangler secret put OPENROUTER_API_KEY` (no redeploy needed). Without it the button simply does not appear. |
| **R2 read-only key** for the Action | R2 → **Manage API tokens** → *Create* → **Object Read only**, only the bucket `rvsj-equipo`. It shows an Access Key ID and a Secret Access Key once. | `gh secret set R2_ACCESS_KEY_ID`, `gh secret set R2_SECRET_ACCESS_KEY`, and `gh secret set R2_ACCOUNT_ID` (the account id is not secret, but the Action needs it) |

`gh secret set NAME` asks for the value without showing it. After the learning-key script, commit `aprendizaje/publica.pem` (it is public). Until the next daily report, the Aprendizaje panel says today's report still uses the old key.

### 9. Upload the drafts and try it on a test branch first
```powershell
python estrategia/plantillas/equipo.py nube-subir     # images, videos, text, and the newsletter → R2 and D1
```
The pull request with this work must be merged into `main` first (GitHub only lets you start a workflow whose file is on the default branch; nothing changes on the live site, because `equipo-nube/` is not published to Pages). Then set `GITHUB_BRANCH = "prueba-equipo"` in `wrangler.toml`, create that branch from `main`, and deploy:
```powershell
npx wrangler deploy
```
On a test branch the Action writes to that branch only, and `reloj.yml` / `instagram-sync.yml` only react to `main`, so **nothing can be published to Instagram**. Try the page with two of your own email aliases (one *Revisión*, one *Lectura*) and remove one of them to check that access ends immediately. When it all works, delete the branch, set `GITHUB_BRANCH = "main"` and deploy again.

### 10. Bring in the old decisions (once)
One person who knows the old team password runs:
```powershell
python estrategia/plantillas/equipo.py exportar-decisiones
python estrategia/plantillas/equipo.py nube-importar-decisiones
```
The first one reads the encrypted decisions and writes a **plain** file in the private `estrategia/equipo/` (outside git). Delete that file afterwards.

### 11. Cutover (only after you confirm everything works)
1. Pick a freeze date: stop using the old `/equipo` page and tell the team.
2. Claude removes the old encrypted files from `equipo/datos/` (everything except `aprendizaje.bin`, which `instagram-sync.yml` still updates) and turns `/equipo` into a redirect page.
3. **Revoke the old GitHub key** (github.com/settings/personal-access-tokens). The old password still opens the old files in git history, so this step is what actually closes the door. Retire the old password.
4. Invite the team in **Personas** (email, name, role), and tell them to read the guide in `GUIA.md`.

## Roles

| | Lectura | Revisión | Especialista | Coordinación |
|---|---|---|---|---|
| See drafts, comments, history, learning panel, results | ✓ | ✓ | ✓ | ✓ |
| Comment | | ✓ | ✓ | ✓ |
| Edit captions, alt text, newsletter text; vote | | ✓ | | ✓ |
| Mark facts as checked | | | ✓ | |
| Set date/time, Collab, approve, hold, reject; approve the newsletter | | | | ✓ |
| Manage people, see activity | | | | ✓ |
| «Revisar comentarios con IA» (suggests a caption from the comments; saves nothing) | | | | ✓ |

A person can have several roles. Coordination **can** approve a post that no specialist has checked; the page only warns ("Nadie ha revisado los datos"). The newsletter needs two different approvers; a saved change clears the approvals.

## Known gap (outside this work)
`instagram-sync.yml` builds the Pages site from a fixed list of folders (`index.html css js img data docs equipo juego`). It does not copy `boletin/`, so the **web version of the newsletter** that approval writes to `boletin/<month>/` will not be visible at `riovivosanjuan.org/boletin/<month>/` until that line is added. The email version (`correo.html`) and the approval itself are unaffected.

## Routine tasks
- **New drafts:** `python estrategia/plantillas/equipo.py nube-subir` (only changed files are uploaded).
- **Open a vote:** `nube-voces "fecha"` / `nube-historias "fecha"`; **see results:** `nube-estado`, `nube-votos-serie`; **sync decisions to the local files:** `nube-sincronizar`.
- **Renew the GitHub key before it expires:** create a new one (same permissions), `npx wrangler secret put GITHUB_TOKEN`, then revoke the old one.
- **«Revisar comentarios con IA»:** the model is `OPENROUTER_MODEL` in `wrangler.toml` (now `anthropic/claude-haiku-5.5`, the cheap one; if its writing is not good enough, `anthropic/claude-sonnet-5.5` costs about 20 times more and writes better). Change it and `npx wrangler deploy`. Limits: 15 reviews per person and 60 for the whole team every 24 hours (`worker/revisar.js`). The model only sees the caption and the comments, with commenters shown as "Persona 1, 2…" (names written *inside* a comment are not removed), and the request asks OpenRouter to use only providers that do not keep or train on prompts. Each use appears in the draft's history. To switch it off, delete the secret: `npx wrangler secret delete OPENROUTER_API_KEY`.
- **Someone leaves:** Personas → Quitar. Their access ends on the next request, and their open sessions are closed.

## Tests (no accounts needed)
```powershell
cd equipo-nube
npm test                          # Node + Python tests: roles, approvals, newsletter, security, tools
node pruebas/humo-wrangler.mjs    # the same Worker on the real Workers runtime, local D1/R2
node pruebas/servidor-dev.mjs     # the page at http://localhost:8790, signing in as test people (see the file's header)
```
Not covered until the Cloudflare account exists: Access login itself (email codes), the real GitHub Action run, and the real DNS move. Steps 6, 9 and 5 are where those get checked.
