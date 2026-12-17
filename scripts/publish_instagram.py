#!/usr/bin/env python3
"""
Publica en @riovivo.sanjuan las publicaciones APROBADAS de la carpeta posts/.

Cada publicación vive en posts/<AAAA-MM-DD-tema>/ con:
  post.json   {"publish_at": "2026-12-15T19:00", "type": "carousel"|"image"|"reel", "caption": "...",
               "alt": ["...", ...], "images": ["slide-01.png", ...], "collaborators": ["cuenta"],
               "status": "scheduled"}
  imágenes    PNG o JPG. Al publicar la web se convierten a JPG en
              https://riovivosanjuan.org/posts/<carpeta>/<nombre>.jpg (la API solo acepta JPEG).
  Reel        "type": "reel", "video": "video.mp4" (H.264 + AAC, 9:16), "cover": "portada.jpg" (opcional),
              "share_to_feed": true. El video se sirve tal cual en https://riovivosanjuan.org/posts/<carpeta>/video.mp4.

Solo se publica lo que está en el repositorio con status "scheduled" y cuya hora
(publish_at, hora de Querétaro, UTC-6) ya pasó. Estar en posts/ = estar aprobado.

Uso:
  python scripts/publish_instagram.py                 # publica lo que toque (máximo 2 por corrida)
  python scripts/publish_instagram.py --dry-run       # crea los contenedores y espera a que estén listos, NO publica
  python scripts/publish_instagram.py --dry-run --test-image URL   # prueba de punta a punta con una imagen pública
  python scripts/publish_instagram.py --dry-run --test-video URL   # lo mismo con un Reel (video MP4 público)
"""
import argparse
import datetime as dt
import json
import os
import pathlib
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
MAX_HASHTAGS = 5  # límite de Instagram desde diciembre de 2025

from sync_instagram import FB_API, ROOT, _api_error, http_get  # noqa: E402

POSTS = ROOT / "posts"
SITE = "https://riovivosanjuan.org"
QRO = dt.timezone(dt.timedelta(hours=-6))  # Querétaro no usa horario de verano desde 2022
MAX_PER_RUN = 2
MAX_ATTEMPTS = 3


def http_post(url, params):
    data = urllib.parse.urlencode(params).encode()
    req = urllib.request.Request(url, data=data, headers={"User-Agent": "rio-vivo-publish/1.0"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read().decode("utf-8"))


def ig_user_id(token):
    uid = os.environ.get("IG_USER_ID", "").strip()
    if uid:
        return uid
    q = urllib.parse.urlencode({"fields": "id,username", "access_token": token})
    accts = http_get(f"{FB_API}/me/assigned_instagram_accounts?{q}").get("data", [])
    if not accts:
        sys.exit("El token no tiene ninguna cuenta de Instagram asignada.")
    return accts[0]["id"]


def quota(uid, token):
    q = urllib.parse.urlencode({"fields": "quota_usage,config", "access_token": token})
    d = http_get(f"{FB_API}/{uid}/content_publishing_limit?{q}").get("data", [{}])[0]
    used, total = d.get("quota_usage", 0), d.get("config", {}).get("quota_total", 100)
    print(f"Cuota de publicación: {used}/{total} en las últimas 24 h")
    return total - used


def url_ok(url, kind="image/jpeg"):
    try:
        req = urllib.request.Request(url, method="HEAD", headers={"User-Agent": "rio-vivo-publish/1.0"})
        with urllib.request.urlopen(req, timeout=20) as r:
            return r.status == 200 and kind in r.headers.get("Content-Type", "")
    except Exception:
        return False


def create_container(uid, token, params):
    """Crea un contenedor; si la API no reconoce alt_text o is_ai_generated, reintenta sin ese campo."""
    p = dict(params, access_token=token)
    for _ in range(3):
        try:
            return http_post(f"{FB_API}/{uid}/media", p)["id"]
        except urllib.error.HTTPError as e:
            msg = _api_error(e)
            extra = next((k for k in ("alt_text", "is_ai_generated") if k in p and k in msg), None)
            if not extra:
                raise RuntimeError("crear contenedor " + msg) from None
            if extra == "is_ai_generated":
                print("AVISO: la API no aceptó la etiqueta de IA; ponla a mano en la app (Editar > Etiqueta de IA).")
            p.pop(extra)
    raise RuntimeError("crear contenedor: demasiados reintentos")


AI_MARK = "voz de ia"


def uses_ai(p):
    """Desde el 2 dic 2026 Instagram deja de recomendar contenido realista hecho con IA sin etiqueta.
    Se marca si el post lo dice ("ai": true) o si el pie de foto avisa de la narración con voz de IA."""
    return bool(p.get("ai")) or AI_MARK in p.get("caption", "").lower()


def wait_ready(cid, token, timeout=180):
    q = urllib.parse.urlencode({"fields": "status_code,status", "access_token": token})
    t0 = time.time()
    while time.time() - t0 < timeout:
        d = http_get(f"{FB_API}/{cid}?{q}")
        code = d.get("status_code")
        if code == "FINISHED":
            return
        if code in ("ERROR", "EXPIRED"):
            raise RuntimeError(f"contenedor {code}: {d.get('status', '')}")
        time.sleep(5)
    raise RuntimeError("el contenedor no estuvo listo a tiempo")


def build(uid, token, urls, caption, alts, collaborators, ai=False):
    """Devuelve el id del contenedor final, ya en FINISHED."""
    extra = {"is_ai_generated": "true"} if ai else {}
    if collaborators:
        extra["collaborators"] = json.dumps(collaborators)
    if len(urls) == 1:
        p = {"image_url": urls[0], "caption": caption, **extra}
        if alts:
            p["alt_text"] = alts[0]
        cid = create_container(uid, token, p)
    else:
        children = []
        for i, u in enumerate(urls):
            p = {"image_url": u, "is_carousel_item": "true"}
            if i < len(alts):
                p["alt_text"] = alts[i]
            c = create_container(uid, token, p)
            wait_ready(c, token)
            children.append(c)
        cid = create_container(uid, token, {"media_type": "CAROUSEL", "children": ",".join(children),
                                            "caption": caption, **extra})
    wait_ready(cid, token)
    return cid


def build_reel(uid, token, video_url, cover_url, caption, collaborators, share_to_feed=True, ai=False):
    """Reel: Instagram descarga y procesa el video; puede tardar varios minutos."""
    p = {"media_type": "REELS", "video_url": video_url, "caption": caption,
         "share_to_feed": "true" if share_to_feed else "false"}
    if ai:
        p["is_ai_generated"] = "true"
    if cover_url:
        p["cover_url"] = cover_url
    if collaborators:
        p["collaborators"] = json.dumps(collaborators)
    cid = create_container(uid, token, p)
    wait_ready(cid, token, timeout=900)
    return cid


def rejected_collaborator(msg, collaborators):
    """Si Instagram rechazó el contenedor por un colaborador, dice cuál (o todos si no lo nombra)."""
    if "2207066" not in msg and "cannot be tagged" not in msg:
        return []
    m = re.search(r"The user @?([\w.]+?) cannot be tagged", msg)
    named = [c for c in collaborators if m and c.lower() == m.group(1).lower()]
    return named or list(collaborators)


def with_collaborators(make, collaborators):
    """make(lista) crea el contenedor. Si una cuenta no acepta la invitación, sale sin ella
    (la publicación no se pierde) y devuelve también las cuentas que se quitaron."""
    keep, dropped = list(collaborators), []
    while True:
        try:
            return make(keep), dropped
        except RuntimeError as e:
            bad = rejected_collaborator(str(e), keep)
            if not bad:
                raise
            print(f"Instagram no permite invitar a {', '.join(bad)} como colaborador; se intenta sin esa cuenta.")
            dropped += bad
            keep = [c for c in keep if c not in bad]


def publish(uid, token, cid):
    try:
        mid = http_post(f"{FB_API}/{uid}/media_publish", {"creation_id": cid, "access_token": token})["id"]
    except urllib.error.HTTPError as e:
        raise RuntimeError("publicar " + _api_error(e)) from None
    q = urllib.parse.urlencode({"fields": "permalink", "access_token": token})
    return mid, http_get(f"{FB_API}/{mid}?{q}").get("permalink", "")


def due_posts(now):
    out = []
    for f in sorted(POSTS.glob("*/post.json")):
        p = json.loads(f.read_text(encoding="utf-8"))
        if p.get("status") != "scheduled":
            continue
        at = dt.datetime.fromisoformat(p["publish_at"])
        if at.tzinfo is None:
            at = at.replace(tzinfo=QRO)
        if at <= now:
            out.append((at, f, p))
    return sorted(out)


def image_urls(folder, p):
    return [f"{SITE}/posts/{folder.name}/{pathlib.Path(n).stem}.jpg" for n in p["images"]]


def reel_urls(folder, p):
    v = f"{SITE}/posts/{folder.name}/{p['video']}"
    c = f"{SITE}/posts/{folder.name}/{pathlib.Path(p['cover']).stem}.jpg" if p.get("cover") else None
    return v, c


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true", help="crea contenedores pero no publica")
    ap.add_argument("--test-image", help="URL pública de una imagen JPEG para probar (solo con --dry-run)")
    ap.add_argument("--test-video", help="URL pública de un video MP4 para probar un Reel (solo con --dry-run)")
    a = ap.parse_args()
    test = a.test_image or a.test_video
    if test and not a.dry_run:
        sys.exit("--test-image y --test-video solo se permiten con --dry-run.")

    now = dt.datetime.now(QRO)
    todo = [] if test else due_posts(now)
    if not todo and not test:
        print(f"{now:%Y-%m-%d %H:%M} (Querétaro): nada pendiente de publicar.")
        return

    token = os.environ.get("IG_ACCESS_TOKEN", "").strip()
    if not token:
        sys.exit("Falta IG_ACCESS_TOKEN.")
    try:
        uid = ig_user_id(token)
        left = quota(uid, token)
    except urllib.error.HTTPError as e:
        sys.exit("No se pudo leer la cuenta: " + _api_error(e))

    if test:
        try:
            if a.test_video:
                cid = build_reel(uid, token, a.test_video, None, "Prueba (no se publica)", [])
            else:
                cid = build(uid, token, [a.test_image], "Prueba (no se publica)", ["Prueba"], [])
        except (RuntimeError, urllib.error.HTTPError) as e:
            sys.exit("PRUEBA FALLÓ: " + (_api_error(e) if isinstance(e, urllib.error.HTTPError) else str(e)))
        print(f"PRUEBA OK: contenedor {cid} listo (FINISHED). No se publicó nada.")
        return

    if left <= 0:
        sys.exit("Sin cuota de publicación disponible: se intentará en la próxima corrida.")

    done, failed = 0, 0
    for at, f, p in todo[:min(MAX_PER_RUN, left)]:
        folder = f.parent
        reel = p.get("type") == "reel"
        tags = {h.lower() for h in re.findall(r"#\w+", p.get("caption", ""))}
        if len(tags) > MAX_HASHTAGS:
            p.update(status="error", last_error=f"Tiene {len(tags)} hashtags; Instagram acepta {MAX_HASHTAGS}.")
            print(f"{folder.name}: {p['last_error']} No se publicó.")
            if not a.dry_run:
                f.write_text(json.dumps(p, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            failed += 1
            continue
        if reel:
            vurl, curl = reel_urls(folder, p)
            ready = url_ok(vurl, "video/mp4") and (curl is None or url_ok(curl))
        else:
            urls = image_urls(folder, p)
            ready = bool(urls) and all(url_ok(u) for u in urls)
        if not ready:
            print(f"{folder.name}: los archivos aún no están en {SITE} (¿falta publicar la web?). Se reintenta luego.")
            continue
        try:
            if reel:
                make = lambda col: build_reel(uid, token, vurl, curl, p["caption"], col, p.get("share_to_feed", True), uses_ai(p))
            else:
                make = lambda col: build(uid, token, urls, p["caption"], p.get("alt", []), col, uses_ai(p))
            cid, dropped = with_collaborators(make, p.get("collaborators", []))
            if dropped:
                p["aviso"] = ("Salió sin colaboración: Instagram no permite invitar a " + ", ".join("@" + c for c in dropped) + ".")
            if a.dry_run:
                print(f"{folder.name}: contenedor {cid} listo (FINISHED). --dry-run: NO se publicó.")
                continue
            mid, link = publish(uid, token, cid)
            p.update(status="published", media_id=mid, permalink=link,
                     published_at=dt.datetime.now(QRO).isoformat(timespec="minutes"))
            p.pop("last_error", None)
            print(f"{folder.name}: PUBLICADO {link}")
            done += 1
        except (RuntimeError, urllib.error.HTTPError, urllib.error.URLError) as e:
            msg = _api_error(e) if isinstance(e, urllib.error.HTTPError) else str(e)
            p["attempts"] = p.get("attempts", 0) + 1
            p["last_error"] = msg[:300]
            if p["attempts"] >= MAX_ATTEMPTS:
                p["status"] = "error"
            print(f"{folder.name}: ERROR (intento {p['attempts']}): {msg[:300]}")
            failed += 1
        f.write_text(json.dumps(p, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Publicadas: {done} · con error: {failed}")
    if failed and not done:
        sys.exit(1)


if __name__ == "__main__":
    main()
