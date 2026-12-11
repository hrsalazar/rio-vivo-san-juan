#!/usr/bin/env python3
"""
Sincroniza data/instagram.json con las publicaciones de @riovivo.sanjuan
usando la API oficial de Instagram (Instagram API with Instagram Login).

Lo ejecuta la GitHub Action .github/workflows/instagram-sync.yml todos los días.

Variables de entorno:
  IG_ACCESS_TOKEN   token de larga duración de la cuenta de Instagram (obligatorio)

Uso:
  python scripts/sync_instagram.py                    # sincroniza
  python scripts/sync_instagram.py --refresh-token F  # renueva el token y lo escribe en el archivo F
  python scripts/sync_instagram.py --from-file R.json # usa una respuesta de la API guardada (pruebas)

Qué actualiza (y nada más):
  - posts: las 12 publicaciones más recientes, con título y resumen en español
  - img/ig/<shortcode>.jpg: miniaturas (las portadas en blanco o negro se omiten)
  - stats: solo cuando una publicación da cifras acumuladas de las jornadas
  - next_cleanup: cuando una publicación anuncia la fecha de la próxima jornada
"""
import argparse
import datetime as dt
import io
import json
import os
import pathlib
import re
import sys
import unicodedata
import urllib.error
import urllib.parse
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA = ROOT / "data" / "instagram.json"
IGDIR = ROOT / "img" / "ig"
API = "https://graph.instagram.com"
FB_API = "https://graph.facebook.com/v27.0"
ACCOUNT = "riovivo.sanjuan"
MAX_POSTS = 12
FIELDS = "id,caption,media_type,media_url,thumbnail_url,permalink,timestamp"

MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio",
         "agosto", "septiembre", "octubre", "noviembre", "diciembre"]
PROPIOS = {  # nombres que deben conservar mayúsculas al pasar un título a minúsculas
    "río san juan": "Río San Juan", "san juan del río": "San Juan del Río",
    "tequisquiapan": "Tequisquiapan", "tequis": "Tequis", "querétaro": "Querétaro",
    "conagua": "CONAGUA", "profepa": "PROFEPA", "semarnat": "SEMARNAT",
    "unam": "UNAM", "uaq": "UAQ", "cideteq": "CIDETEQ", "méxico": "México",
    "doña lupita": "Doña Lupita", "puente juárez": "Puente Juárez",
}


# ---------------------------------------------------------------- red
def http_get(url, binary=False, timeout=30):
    req = urllib.request.Request(url, headers={"User-Agent": "rio-vivo-sync/1.0"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        body = r.read()
    return body if binary else json.loads(body.decode("utf-8"))


def _api_error(e):
    # El cuerpo del error de la API no incluye el token; se muestra para diagnosticar.
    return f"({e.code}) {e.read().decode('utf-8', 'replace')[:300]}"


def fetch_media(token):
    """Lee las publicaciones con cualquiera de los dos tipos de token de Meta:
    1) Instagram Login (apps antiguas): graph.instagram.com/me/media
    2) Unified Login (apps nuevas, token de 'Business Integration System User'):
       graph.facebook.com/{ig-user-id}/media, con el id de IG_USER_ID o de /me/assigned_instagram_accounts
    """
    q = urllib.parse.urlencode({"fields": FIELDS, "limit": 25, "access_token": token})
    errors = []
    ig_user = os.environ.get("IG_USER_ID", "").strip()
    if not ig_user:
        try:
            return http_get(f"{API}/me/media?{q}").get("data", [])
        except urllib.error.HTTPError as e:
            errors.append("graph.instagram.com " + _api_error(e))
        try:
            qa = urllib.parse.urlencode({"access_token": token})
            accts = http_get(f"{FB_API}/me/assigned_instagram_accounts?{qa}").get("data", [])
            ig_user = next((a["id"] for a in accts if a.get("username") == ACCOUNT), accts[0]["id"] if accts else "")
            if not ig_user:
                errors.append("graph.facebook.com: el token no tiene cuentas de Instagram asignadas")
        except urllib.error.HTTPError as e:
            errors.append("graph.facebook.com assigned_instagram_accounts " + _api_error(e))
    if ig_user:
        try:
            return http_get(f"{FB_API}/{ig_user}/media?{q}").get("data", [])
        except urllib.error.HTTPError as e:
            errors.append(f"graph.facebook.com/{ig_user}/media " + _api_error(e))
    sys.exit("No se pudieron leer las publicaciones de Instagram:\n  " + "\n  ".join(errors))


def check_token(token):
    """Comprobación de solo lectura: ¿qué cuenta ve el token y puede publicar?
    content_publishing_limit solo responde si el token tiene instagram_content_publish. No publica nada."""
    qa = urllib.parse.urlencode({"access_token": token})
    ok_read = ok_publish = False
    # 1) ¿Qué cuenta y por qué servidor?
    routes = []
    try:
        me = http_get(f"{API}/me?fields=user_id,username&{qa}")
        routes.append(("graph.instagram.com", API, me.get("user_id") or me.get("id"), me.get("username")))
    except urllib.error.HTTPError as e:
        print("graph.instagram.com /me: no aplica " + _api_error(e)[:160])
    try:
        accts = http_get(f"{FB_API}/me/assigned_instagram_accounts?fields=id,username&{qa}").get("data", [])
        for a in accts:
            routes.append(("graph.facebook.com", FB_API, a.get("id"), a.get("username")))
    except urllib.error.HTTPError as e:
        print("graph.facebook.com assigned_instagram_accounts: no aplica " + _api_error(e)[:160])
    if not routes:
        sys.exit("RESULTADO: el token no da acceso a ninguna cuenta de Instagram.")
    for host, base, uid, user in routes:
        print(f"\nCuenta vista por {host}: @{user} (id {uid})")
        q = urllib.parse.urlencode({"fields": "id", "limit": 1, "access_token": token})
        try:
            http_get(f"{base}/{uid}/media?{q}")
            print("  Leer publicaciones: SÍ")
            ok_read = True
        except urllib.error.HTTPError as e:
            print("  Leer publicaciones: NO " + _api_error(e)[:200])
        q = urllib.parse.urlencode({"fields": "config,quota_usage", "access_token": token})
        try:
            lim = http_get(f"{base}/{uid}/content_publishing_limit?{q}").get("data", [{}])[0]
            cfg = lim.get("config", {})
            print(f"  Publicar: SÍ — usadas {lim.get('quota_usage', 0)} de {cfg.get('quota_total', '?')} "
                  f"publicaciones por API en {int(cfg.get('quota_duration', 0)) // 3600 or '?'} h")
            ok_publish = True
        except urllib.error.HTTPError as e:
            print("  Publicar: NO " + _api_error(e)[:300])
    print(f"\nRESULTADO: leer={'sí' if ok_read else 'no'}, publicar={'sí' if ok_publish else 'no'} (no se publicó nada)")


def refresh_token(token, out_path):
    """Solo los tokens de Instagram Login vencen a los 60 días y se renuevan así.
    Los tokens de Unified Login no usan este método: si falla, no se cambia nada."""
    q = urllib.parse.urlencode({"grant_type": "ig_refresh_token", "access_token": token})
    try:
        res = http_get(f"{API}/refresh_access_token?{q}")
    except urllib.error.HTTPError as e:
        print("Este token no se renueva por esta vía (normal en apps nuevas de Unified Login); "
              "revisa su vencimiento en el panel de Meta. Detalle: " + _api_error(e))
        sys.exit(3)
    new = res.get("access_token")
    if not new:
        sys.exit("No se pudo renovar el token.")
    pathlib.Path(out_path).write_text(new, encoding="utf-8")
    days = int(res.get("expires_in", 0)) // 86400
    print(f"Token renovado; vence en unos {days} días.")


# ---------------------------------------------------------------- texto
def strip_symbols(s):
    """Quita emoji y símbolos decorativos, conserva letras, números y puntuación."""
    out = []
    for ch in s:
        cat = unicodedata.category(ch)
        if cat in ("So", "Sk", "Cs", "Co", "Cn") or ch in "‍️⃣":
            continue
        out.append(ch)
    return "".join(out)


def clean_caption(raw):
    s = strip_symbols(raw or "")
    s = re.sub(r"https?://\S+", "", s)
    s = re.sub(r"[#@][\w.áéíóúñÁÉÍÓÚÑü]+", "", s)
    lines = [re.sub(r"[ \t]+", " ", ln).strip(" -–—•*") for ln in s.splitlines()]
    return [ln for ln in lines if ln]


def fix_case(s):
    letters = [c for c in s if c.isalpha()]
    if letters and sum(c.isupper() for c in letters) / len(letters) > 0.7:
        s = s.lower()
        for k, v in PROPIOS.items():
            s = re.sub(rf"\b{re.escape(k)}\b", v, s)
        for i, c in enumerate(s):
            if c.isalpha():
                s = s[:i] + c.upper() + s[i + 1:]
                break
    return s


def cut(s, n):
    if len(s) <= n:
        return s
    s = s[: n - 1].rsplit(" ", 1)[0].rstrip(",;:.- ")
    return s + "…"


def title_and_excerpt(raw):
    lines = clean_caption(raw)
    if not lines:
        return "Nueva publicación", "Mira la publicación completa en Instagram."
    first = lines[0]
    rest = lines[1:]
    # el título quedó partido por un salto de línea ("¡Victoria ciudadana y ambiental para" / "Tequisquiapan!")
    while rest and not re.search(r"[.!?:…]$", first) and len(first) + len(rest[0]) < 110:
        first = f"{first} {rest.pop(0)}"
    if len(first) > 70:  # primera línea larga: usa su primera oración como título
        parts = re.split(r"(?<=[.!?])\s+", first, maxsplit=1)
        first, rest = parts[0], ([parts[1]] if len(parts) > 1 else []) + rest
    title = cut(fix_case(first).rstrip(":"), 60)
    excerpt = cut(" ".join(fix_case(x) for x in rest), 240) or "Mira la publicación completa en Instagram."
    return title, excerpt


# ---------------------------------------------------------------- datos
def shortcode_of(permalink):
    m = re.search(r"/(?:p|reel|tv)/([\w-]+)", permalink or "")
    return m.group(1) if m else None


def parse_next_cleanup(raw, post_date):
    """Busca un anuncio de jornada: 'domingo 29 de noviembre', '9:00 a. m.', 'Puente ...'."""
    if not raw or not re.search(r"jornada", raw, re.I) or not re.search(r"limpieza", raw, re.I):
        return None
    m = re.search(r"(?:domingo|sábado|sabado)\s+(\d{1,2})\s+de\s+(" + "|".join(MESES) + r")", raw, re.I)
    if not m:
        return None
    day, month = int(m.group(1)), MESES.index(m.group(2).lower()) + 1
    year = post_date.year + (1 if month < post_date.month - 1 else 0)
    try:
        date = dt.date(year, month, day)
    except ValueError:
        return None
    if date < post_date:
        return None
    res = {"date": date.isoformat()}
    t = re.search(r"\b(\d{1,2})(?::(\d{2}))?\s*(a\.?\s*m\.?|am\b|hrs?\b)", raw, re.I)
    if t:
        res["time"] = f"{int(t.group(1))}:{t.group(2) or '00'} a. m."
    p = re.search(r"(?:punto de reuni[oó]n\s*:?|📍)\s*([^\n]+)", raw, re.I)
    if p:
        place = strip_symbols(p.group(1)).strip(" .:")
        if 3 < len(place) < 120:
            res["place"] = place
    return res


def parse_stats(raw):
    """Cifras acumuladas: necesita jornadas y toneladas en la misma publicación."""
    if not raw:
        return None
    j = re.search(r"\b(\d{1,3})\s+jornadas\b", raw, re.I)
    t = re.search(r"\b(\d{1,3}(?:[.,]\d+)?)\s*toneladas\b", raw, re.I)
    if not (j and t):
        return None
    res = {"cleanups": int(j.group(1)), "tonnes": float(t.group(1).replace(",", "."))}
    p = re.search(r"(aprox\w*\.?\s+)?(\d{1,3}(?:[.,]\d{3})*|\d+)\s+(?:participantes|personas|voluntari)", raw, re.I)
    if p:
        n = p.group(2).replace(",", "").replace(".", "")
        res["participants"] = ("~" if p.group(1) else "") + n
    return res


def save_thumb(url, code):
    """Descarga la miniatura; devuelve la ruta relativa o None si es una portada vacía."""
    if not url:
        return None
    try:
        data = http_get(url, binary=True)
    except Exception as e:  # noqa: BLE001
        print(f"  miniatura no disponible para {code}: {e}")
        return None
    path = IGDIR / f"{code}.jpg"
    try:
        from PIL import Image, ImageStat
        img = Image.open(io.BytesIO(data)).convert("RGB")
        small = img.convert("L").resize((64, 64))
        if ImageStat.Stat(small).stddev[0] < 4:  # todo negro, blanco o un solo color
            print(f"  portada vacía en {code}; se usará el panel de color")
            return None
        img.thumbnail((800, 800))
        img.save(path, "JPEG", quality=82, optimize=True, progressive=True)
    except ImportError:
        path.write_bytes(data)
    return f"img/ig/{code}.jpg"


# ---------------------------------------------------------------- main
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--refresh-token", metavar="ARCHIVO")
    ap.add_argument("--from-file", metavar="RESPUESTA_JSON")
    ap.add_argument("--check", action="store_true", help="comprueba permisos del token sin cambiar nada")
    args = ap.parse_args()

    token = os.environ.get("IG_ACCESS_TOKEN", "").strip()
    if args.check:
        if not token:
            sys.exit("Falta IG_ACCESS_TOKEN.")
        return check_token(token)
    if args.refresh_token:
        if not token:
            sys.exit("Falta IG_ACCESS_TOKEN.")
        return refresh_token(token, args.refresh_token)

    if args.from_file:
        media = json.loads(pathlib.Path(args.from_file).read_text(encoding="utf-8")).get("data", [])
    else:
        if not token:
            sys.exit("Falta el secreto IG_ACCESS_TOKEN. Ver GUIA.md, sección 'Instagram → website'.")
        media = fetch_media(token)

    data = json.loads(DATA.read_text(encoding="utf-8"))
    before = json.dumps({k: data.get(k) for k in ("posts", "stats", "next_cleanup")}, ensure_ascii=False, sort_keys=True)
    known = {p["shortcode"]: p for p in data.get("posts", [])}
    today = dt.date.today()
    IGDIR.mkdir(parents=True, exist_ok=True)

    items = sorted(media, key=lambda m: m.get("timestamp", ""), reverse=True)
    posts, added = [], []
    for m in items:
        code = shortcode_of(m.get("permalink"))
        if not code:
            continue
        post_date = dt.datetime.strptime(m["timestamp"][:10], "%Y-%m-%d").date()
        caption = m.get("caption", "")

        # cifras y próxima jornada (solo de publicaciones más nuevas que lo guardado)
        st = parse_stats(caption)
        if st and post_date.isoformat() > (data.get("stats") or {}).get("as_of", ""):
            data["stats"] = {**{k: v for k, v in (data.get("stats") or {}).items() if k != "source"}, **st, "as_of": post_date.isoformat(), "source_url": m["permalink"]}
        nx = parse_next_cleanup(caption, post_date)
        if nx and nx["date"] >= today.isoformat():
            cur = data.get("next_cleanup") or {}
            if not cur.get("date") or cur.get("date") < nx["date"] or cur.get("source_url") != m["permalink"]:
                data["next_cleanup"] = {**cur, **nx, "source_url": m["permalink"]}

        if len(posts) >= MAX_POSTS:
            continue
        if code in known:  # conserva título, resumen y miniatura ya guardados
            posts.append(known[code])
            continue
        title, excerpt = title_and_excerpt(caption)
        thumb = m.get("thumbnail_url") if m.get("media_type") == "VIDEO" else m.get("media_url")
        posts.append({
            "shortcode": code,
            "url": m["permalink"],
            "type": "reel" if "/reel/" in m["permalink"] or m.get("media_type") == "VIDEO" else "post",
            "date": post_date.isoformat(),
            "title": title,
            "excerpt": excerpt,
            "image": save_thumb(thumb, code),
        })
        added.append(f"{post_date} {title}")

    if posts:
        data["posts"] = posts
        data["last_shortcode"] = posts[0]["shortcode"]

    nc = data.get("next_cleanup") or {}
    if nc.get("date") and nc["date"] < today.isoformat():
        nc["date"], nc["source_url"] = None, None

    # borra miniaturas de publicaciones que ya no están en la lista
    keep = {pathlib.Path(p["image"]).name for p in data["posts"] if p.get("image")}
    for f in IGDIR.glob("*.jpg"):
        if f.name not in keep:
            f.unlink()

    after = json.dumps({k: data.get(k) for k in ("posts", "stats", "next_cleanup")}, ensure_ascii=False, sort_keys=True)
    if after != before:
        data["last_checked"] = today.isoformat()
        DATA.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print("Cambios guardados.")
    else:
        print("Sin publicaciones nuevas.")
    for a in added:
        print("  + " + a)


if __name__ == "__main__":
    main()
