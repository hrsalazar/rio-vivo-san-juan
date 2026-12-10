#!/usr/bin/env python3
"""
Datos públicos para la estrategia de @riovivo.sanjuan (solo lectura, no publica nada).

  python scripts/ig_research.py --research salida.json   # publicaciones propias + cuentas de referencia
  python scripts/ig_research.py --metrics                 # agrega una fila semanal a data/metrics.json

Usa el mismo secreto IG_ACCESS_TOKEN que la sincronización. Todos los datos que lee
(seguidores, me gusta, comentarios, textos) ya son públicos en Instagram.
"""
import argparse
import collections
import datetime as dt
import json
import os
import pathlib
import re
import sys
import urllib.error
import urllib.parse

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from sync_instagram import ACCOUNT, API, FB_API, ROOT, _api_error, http_get  # noqa: E402

METRICS = ROOT / "data" / "metrics.json"
MEDIA_FIELDS = "id,caption,media_type,media_product_type,timestamp,permalink,like_count,comments_count"

# Cuentas de referencia a evaluar (si una no existe o no es profesional, solo se reporta).
BENCHMARK = [
    # México y Querétaro
    "greenpeacemx", "wwfmexico", "reforestamosmx", "islaurbana", "cantaroazul", "aguaorgmx",
    "mongabaylatam", "limpiemosnuestromexico", "fmcn_mx", "pronaturamx", "conagua_mx", "profepa_mx",
    "turismoqueretaro", "tequisquiapanpueblomagico", "visitatequisquiapan", "uaq_oficial", "uaq.mx",
    "unam_mx", "cideteq", "peacecorpsmexico",
    # Global ríos / basura / océano
    "worldriversday", "worldcleanupday", "rivercleanup", "breakfreefromplastic", "waterkeeperalliance",
    "internationalrivers", "theoceancleanup", "4ocean", "surfriderfoundation", "mrtrashwheel",
    "trashheroworld", "oceanconservancy", "5gyres", "plasticfreejuly", "globalgreengrants",
    # Australia (puente Sídney)
    "take3forthesea", "cleanupaustralia", "tangaroablue", "seabinproject", "ozfishunlimited",
    "landcareaustralia", "parramattariver", "cooksriveralliance",
]


def resolve_account(token):
    """Devuelve (base_url, ig_user_id) para cualquiera de los dos tipos de token."""
    uid = os.environ.get("IG_USER_ID", "").strip()
    qa = urllib.parse.urlencode({"access_token": token})
    if uid:
        return FB_API, uid
    try:
        accts = http_get(f"{FB_API}/me/assigned_instagram_accounts?fields=id,username&{qa}").get("data", [])
        if accts:
            a = next((x for x in accts if x.get("username") == ACCOUNT), accts[0])
            return FB_API, a["id"]
    except urllib.error.HTTPError:
        pass
    me = http_get(f"{API}/me?fields=user_id,username&{qa}")
    return API, me.get("user_id") or me["id"]


def get(base, path, token, **params):
    params["access_token"] = token
    return http_get(f"{base}/{path}?{urllib.parse.urlencode(params)}")


def own_media(base, uid, token, limit=200):
    out, url = [], f"{base}/{uid}/media?" + urllib.parse.urlencode(
        {"fields": MEDIA_FIELDS, "limit": 50, "access_token": token})
    while url and len(out) < limit:
        page = http_get(url)
        out += page.get("data", [])
        url = page.get("paging", {}).get("next")
    return out[:limit]


def tags_and_mentions(text):
    text = text or ""
    tags = [t.lower() for t in re.findall(r"#([\wáéíóúñü]+)", text, re.I)]
    mentions = [m.lower().rstrip(".") for m in re.findall(r"@([\w.]+)", text)]
    return tags, mentions


def summarize_media(media):
    rows, tags, mentions = [], collections.Counter(), collections.Counter()
    for m in media:
        t, me = tags_and_mentions(m.get("caption"))
        tags.update(t)
        mentions.update(me)
        rows.append({
            "date": (m.get("timestamp") or "")[:10],
            "type": m.get("media_product_type") or m.get("media_type"),
            "likes": m.get("like_count", 0),
            "comments": m.get("comments_count", 0),
            "permalink": m.get("permalink"),
            "caption": (m.get("caption") or "")[:600],
        })
    return rows, tags, mentions


def discovery(base, uid, token, username):
    fields = (f"business_discovery.username({username})"
              "{username,name,followers_count,follows_count,media_count,biography,website,"
              "media.limit(12){caption,like_count,comments_count,timestamp,media_type,media_product_type,permalink}}")
    try:
        bd = get(base, uid, token, fields=fields)["business_discovery"]
    except urllib.error.HTTPError as e:
        return {"username": username, "error": _api_error(e)[:160]}
    media = bd.get("media", {}).get("data", [])
    rows, tags, _ = summarize_media(media)
    n = max(len(rows), 1)
    avg_l = sum(r["likes"] or 0 for r in rows) / n
    avg_c = sum(r["comments"] or 0 for r in rows) / n
    f = bd.get("followers_count") or 0
    return {
        "username": bd.get("username"), "name": bd.get("name"), "followers": f,
        "media_count": bd.get("media_count"), "bio": bd.get("biography"), "website": bd.get("website"),
        "avg_likes": round(avg_l, 1), "avg_comments": round(avg_c, 1),
        "engagement_rate_pct": round(100 * (avg_l + avg_c) / f, 2) if f else None,
        "top_hashtags": tags.most_common(15),
        "formats": collections.Counter(r["type"] for r in rows).most_common(),
        "recent": sorted(rows, key=lambda r: -(r["likes"] or 0))[:4],
    }


def research(token, out_path):
    base, uid = resolve_account(token)
    acct = get(base, uid, token, fields="username,name,followers_count,follows_count,media_count,biography,website")
    media = own_media(base, uid, token)
    rows, tags, mentions = summarize_media(media)
    for r in rows:
        r["engagement"] = (r["likes"] or 0) + (r["comments"] or 0)
    by_type = collections.defaultdict(list)
    for r in rows:
        by_type[r["type"]].append(r["engagement"])
    handles = list(dict.fromkeys([m for m, _ in mentions.most_common(40) if m != ACCOUNT] + BENCHMARK))
    bench = [discovery(base, uid, token, h) for h in handles]
    result = {
        "generated": dt.datetime.utcnow().isoformat(timespec="seconds") + "Z",
        "account": acct,
        "posts_analysed": len(rows),
        "avg_engagement_by_format": {k: round(sum(v) / len(v), 1) for k, v in by_type.items()},
        "top_posts": sorted(rows, key=lambda r: -r["engagement"])[:15],
        "bottom_posts": sorted(rows, key=lambda r: r["engagement"])[:8],
        "all_posts": rows,
        "own_hashtags": tags.most_common(60),
        "own_mentions": mentions.most_common(60),
        "benchmarks": sorted([b for b in bench if "error" not in b], key=lambda b: -(b["followers"] or 0)),
        "benchmark_errors": [b for b in bench if "error" in b],
    }
    pathlib.Path(out_path).write_text(json.dumps(result, ensure_ascii=False, indent=1), encoding="utf-8")
    ok = len(result["benchmarks"])
    print(f"@{acct.get('username')}: {acct.get('followers_count')} seguidores, {acct.get('media_count')} publicaciones; "
          f"analizadas {len(rows)}. Referencias encontradas: {ok}/{len(handles)}.")


def metrics(token):
    base, uid = resolve_account(token)
    acct = get(base, uid, token, fields="followers_count,media_count")
    media = own_media(base, uid, token, limit=50)
    today = dt.date.today()
    week = [m for m in media if (m.get("timestamp") or "")[:10] >= (today - dt.timedelta(days=7)).isoformat()]
    rows = json.loads(METRICS.read_text(encoding="utf-8")) if METRICS.exists() else []
    rows = [r for r in rows if r.get("date") != today.isoformat()]
    prev = rows[-1]["followers"] if rows else None
    row = {
        "date": today.isoformat(),
        "followers": acct.get("followers_count"),
        "gain": (acct.get("followers_count") - prev) if prev is not None else None,
        "media_count": acct.get("media_count"),
        "posts_7d": len(week),
        "likes_7d": sum(m.get("like_count", 0) for m in week),
        "comments_7d": sum(m.get("comments_count", 0) for m in week),
        "goal": 1000,
    }
    rows.append(row)
    METRICS.write_text(json.dumps(rows, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(json.dumps(row, ensure_ascii=False))


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--research", metavar="SALIDA_JSON")
    ap.add_argument("--metrics", action="store_true")
    a = ap.parse_args()
    tok = os.environ.get("IG_ACCESS_TOKEN", "").strip()
    if not tok:
        sys.exit("Falta IG_ACCESS_TOKEN.")
    if a.research:
        research(tok, a.research)
    if a.metrics:
        metrics(tok)
