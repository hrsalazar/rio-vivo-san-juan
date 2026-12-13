"""Aprendizaje continuo de @riovivo.sanjuan.

Corre todos los días en GitHub Actions, después de sincronizar Instagram. En cada corrida:

1. RECOLECTA (solo lectura, API oficial de Instagram):
   - todas nuestras publicaciones con me gusta y comentarios, y los seguidores del día;
   - comentarios recientes (quién comenta, si ya respondimos);
   - publicaciones de otras cuentas que nos etiquetan, y las cuentas y hashtags que usan;
   - alcance, guardados y compartidos, si el token tiene el permiso de estadísticas.
   Lo que el token no permite se salta y el reporte dice cómo activarlo.
2. APRENDE: compara cada publicación con el promedio reciente de la cuenta (así no le gana
   lo nuevo a lo viejo solo porque hay más seguidores) y calcula el efecto de cada hashtag,
   cuenta etiquetada, formato, tema, día y hora. Los efectos con pocos datos se acercan a
   "neutral" hasta que haya evidencia (no se sacan conclusiones de un solo post).
3. DESCUBRE: personas y cuentas que interactúan con nosotros, cuentas nuevas que aparecen
   junto a nosotros y hashtags que usa nuestra comunidad.
4. GUARDA:
   - aprendizaje/historial.json  (público: solo cifras de nuestras propias publicaciones,
     que ya son públicas en Instagram; sin nombres de personas);
   - equipo/datos/aprendizaje.bin  (el reporte completo, cifrado con la llave pública del
     equipo: solo se lee con la contraseña del equipo, en riovivosanjuan.org/equipo).

Uso:
  python scripts/aprende.py                      # en Actions (IG_ACCESS_TOKEN en el entorno)
  python scripts/aprende.py --fixture datos.json # prueba local con datos de ejemplo, sin API
"""
import argparse
import base64
import datetime as dt
import json
import math
import os
import pathlib
import re
import statistics
import sys
import urllib.error
import urllib.parse

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from sync_instagram import ACCOUNT, FB_API, ROOT, _api_error, http_get  # noqa: E402

DIR = pathlib.Path(os.environ.get("RVSJ_APRENDIZAJE", ROOT / "aprendizaje"))
HIST = DIR / "historial.json"
PUB = DIR / "publica.pem"  # llave pública del equipo (la privada va cifrada en equipo/datos)
OUT = pathlib.Path(os.environ.get("RVSJ_EQUIPO_DATOS", ROOT / "equipo" / "datos")) / "aprendizaje.bin"
QRO = dt.timezone(dt.timedelta(hours=-6))  # Querétaro, UTC-6 todo el año
META, META_FECHA = 1000, dt.date(2027, 2, 28)
VENTANA_COMENTARIOS = 60  # días
FRANJAS = ((6, "madrugada"), (12, "mañana (6–12)"), (15, "mediodía (12–15)"), (18, "tarde (15–18)"),
           (21, "noche (18–21)"), (24, "noche tarde (21–24)"))
K = 6  # fuerza del "acercar a neutral": un efecto necesita ~6 posts para pesar la mitad

TEMAS = {  # tema -> palabras clave (en minúsculas, sin acentos)
    "jornada": ["jornada", "limpieza", "voluntari", "bolsas", "basura", "kilos", "toneladas"],
    "agua": ["acuifero", "manantial", "agua", "descarga", "saneamiento", "tratamiento", "conagua"],
    "exigencia": ["denuncia", "exigimos", "profepa", "poel", "zaanse", "libramiento", "ley de aguas", "infórmate", "informate"],
    "turismo": ["pueblo magico", "visita", "vacaciones", "turista", "anfitrion", "balneario", "huesped"],
    "naturaleza": ["ahuehuete", "aves", "garza", "arbol", "bosque", "reforest", "plantar", "plantamos", "especie", "nativ"],
    "educacion": ["escuela", "dibuj", "taller", "alumnos", "cetis", "maestr", "salon"],
    "comunidad": ["festival", "gracias", "aliados", "negocios", "familia", "equipo"],
    "global": ["walking rivers", "world", "sidney", "sydney", "parramatta", "mundial"],
}


def sin_acentos(s):
    return s.lower().translate(str.maketrans("áéíóúüñ", "aeiouun"))


def temas_de(caption):
    """Temas ordenados por peso: solo los que pesan al menos la mitad del principal."""
    base = sin_acentos(caption or "")
    cuenta = {k: sum(base.count(w) for w in ws) for k, ws in TEMAS.items()}
    mx = max(cuenta.values())
    return [k for k, v in sorted(cuenta.items(), key=lambda x: -x[1]) if v and v >= mx / 2] or ["otro"]


def rasgos(caption, tipo, ts):
    """Lo que describe una publicación (todo sale del texto público de nuestro propio post)."""
    c = caption or ""
    base = sin_acentos(c)
    t = dt.datetime.fromisoformat(ts.replace("Z", "+00:00").replace("+0000", "+00:00")).astimezone(QRO)
    temas = temas_de(c)
    primera = c.strip().split("\n")[0][:90]
    return {
        "hashtags": sorted({h.lower() for h in re.findall(r"#\w+", c)}),
        "menciones": sorted({m.lower().rstrip(".") for m in re.findall(r"(?<![\w@])@[\w.]{3,30}", c)} - {"@" + ACCOUNT}),
        "formato": {"CAROUSEL_ALBUM": "carrusel", "VIDEO": "reel", "REELS": "reel", "IMAGE": "foto"}.get(tipo, tipo.lower()),
        "temas": temas,
        "dia": ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"][t.weekday()],
        "hora": next(n for tope, n in FRANJAS if t.hour < tope),
        "pregunta": "?" in primera,
        "largo": "corto (<400)" if len(c) < 400 else "medio (400–1000)" if len(c) < 1000 else "largo (>1000)",
        "primera": primera,
        "fecha": t.strftime("%Y-%m-%d %H:%M"),
    }


# ---------------------------------------------------------------- recolectar
class Fuente:
    """Llamadas a la API que pueden no estar permitidas: guardan el error para el reporte."""

    def __init__(self, token, uid):
        self.token, self.uid, self.estado = token, uid, {}

    def get(self, path, params, etiqueta):
        q = urllib.parse.urlencode({**params, "access_token": self.token})
        try:
            d = http_get(f"{FB_API}/{path}?{q}")
            self.estado.setdefault(etiqueta, "ok")
            return d
        except urllib.error.HTTPError as e:
            self.estado[etiqueta] = _api_error(e)[:200]
        except Exception as e:  # red, tiempo de espera…
            self.estado[etiqueta] = type(e).__name__
        return None

    def paginas(self, path, params, etiqueta, maximo=1000):
        out, after = [], None
        while len(out) < maximo:
            p = dict(params, limit=50)
            if after:
                p["after"] = after
            d = self.get(path, p, etiqueta)
            if not d:
                break
            out += d.get("data", [])
            after = d.get("paging", {}).get("cursors", {}).get("after")
            if not after or "next" not in d.get("paging", {}):
                break
        return out


def recolectar(token):
    uid = os.environ.get("IG_USER_ID", "").strip()
    if not uid:
        q = urllib.parse.urlencode({"fields": "id,username", "access_token": token})
        accts = http_get(f"{FB_API}/me/assigned_instagram_accounts?{q}").get("data", [])
        if not accts:
            sys.exit("El token no tiene cuentas de Instagram asignadas.")
        uid = accts[0]["id"]
    f = Fuente(token, uid)
    perfil = f.get(uid, {"fields": "followers_count,follows_count,media_count,username"}, "perfil") or {}
    media = f.paginas(f"{uid}/media", {"fields": "id,caption,media_type,timestamp,permalink,like_count,comments_count"}, "publicaciones")
    hoy = dt.datetime.now(dt.timezone.utc)
    recientes = [m for m in media if (hoy - dt.datetime.fromisoformat(m["timestamp"].replace("+0000", "+00:00"))).days <= VENTANA_COMENTARIOS]
    comentarios = []
    for m in recientes:
        for c in f.paginas(f"{m['id']}/comments", {"fields": "id,username,text,timestamp,like_count,replies{username,timestamp}"}, "comentarios", 200):
            c["media"] = m["id"]
            comentarios.append(c)
    estad = {}
    for m in recientes:
        metr = "reach,saved,shares,total_interactions" + (",views" if m.get("media_type") in ("VIDEO", "REELS") else "")
        d = f.get(f"{m['id']}/insights", {"metric": metr}, "estadisticas")
        if not d:
            break  # sin permiso: no insistir con cada post
        estad[m["id"]] = {x["name"]: (x.get("values") or [{}])[0].get("value", x.get("total_value", {}).get("value")) for x in d.get("data", [])}
    etiquetas = f.paginas(f"{uid}/tags", {"fields": "id,username,caption,timestamp,permalink,media_type,like_count,comments_count"}, "etiquetas", 300)
    return {"perfil": perfil, "media": media, "comentarios": comentarios, "estadisticas": estad,
            "etiquetas": etiquetas, "fuentes": f.estado}


# ---------------------------------------------------------------- historial (público)
def actualizar_historial(datos, hoy):
    h = json.loads(HIST.read_text(encoding="utf-8")) if HIST.exists() else {"seguidores": {}, "posts": {}}
    seg = (datos["perfil"] or {}).get("followers_count")
    if seg is not None:
        h["seguidores"][hoy] = seg
    for m in datos["media"]:
        p = h["posts"].setdefault(m["id"], {})
        p.update({"t": m["timestamp"], "tipo": m.get("media_type", ""), "link": m.get("permalink", ""),
                  **{k: v for k, v in rasgos(m.get("caption", ""), m.get("media_type", ""), m["timestamp"]).items()}})
        snaps = p.setdefault("snaps", {})
        edad = (dt.date.fromisoformat(hoy) - dt.date.fromisoformat(m["timestamp"][:10])).days
        if edad <= 30 or not snaps:  # foto diaria del primer mes; después basta el total
            snaps[hoy] = [m.get("like_count", 0) or 0, m.get("comments_count", 0) or 0]
        p["total"] = [m.get("like_count", 0) or 0, m.get("comments_count", 0) or 0]
    HIST.parent.mkdir(parents=True, exist_ok=True)
    HIST.write_text(json.dumps(h, ensure_ascii=False, indent=1, sort_keys=True), encoding="utf-8")
    return h


def interaccion_7d(p):
    """Me gusta + comentarios a los ~7 días (o el total, si el post ya era viejo al empezar a medir)."""
    t0 = dt.date.fromisoformat(p["t"][:10])
    snaps = sorted(p.get("snaps", {}).items())
    cerca = [(abs((dt.date.fromisoformat(d) - t0).days - 7), v) for d, v in snaps if (dt.date.fromisoformat(d) - t0).days >= 5]
    v = min(cerca)[1] if cerca else p.get("total", [0, 0])
    return v[0] + 2 * v[1]  # un comentario vale más que un me gusta


def seguidores_ganados(h, p):
    s = h["seguidores"]
    d0 = dt.date.fromisoformat(p["t"][:10])
    antes = [s[d] for d in sorted(s) if dt.date.fromisoformat(d) <= d0]
    despues = [s[d] for d in sorted(s) if dt.date.fromisoformat(d) >= d0 + dt.timedelta(days=2)]
    return (despues[0] - antes[-1]) if antes and despues else None


# ---------------------------------------------------------------- aprender
def aprender(h):
    posts = sorted(h["posts"].values(), key=lambda p: p["t"])
    puntajes, previos = [], []
    for p in posts:
        e = interaccion_7d(p)
        base = statistics.median(previos[-15:]) if len(previos) >= 3 else (statistics.median(previos) if previos else e)
        s = math.log1p(e) - math.log1p(base)  # >0: mejor que lo normal en ese momento
        puntajes.append((p, e, s))
        previos.append(e)

    def efectos(clave, minimo=1):
        grupos = {}
        for p, _, s in puntajes:
            vals = p.get(clave)
            vals = vals if isinstance(vals, list) else [vals]
            for v in vals:
                grupos.setdefault(str(v), []).append(s)
        out = []
        for v, ss in grupos.items():
            if len(ss) < minimo:
                continue
            media = sum(ss) / (len(ss) + K)  # se acerca a 0 (neutral) cuando hay pocos datos
            sd = statistics.pstdev(ss) if len(ss) > 1 else 1.0
            out.append({"valor": v, "n": len(ss), "efecto": round(math.exp(media), 2),
                        "señal": "clara" if len(ss) >= 5 and abs(media) > 1.5 * sd / math.sqrt(len(ss)) else "por confirmar"})
        return sorted(out, key=lambda x: -x["efecto"])

    tabla = {k: efectos(k, 2 if k in ("hashtags", "menciones") else 1)
             for k in ("hashtags", "menciones", "formato", "temas", "dia", "hora", "largo", "pregunta")}
    mejores = sorted(puntajes, key=lambda x: -x[2])[:8]
    top = [{"fecha": p["fecha"], "primera": p["primera"], "formato": p["formato"], "interaccion": e,
            "vs_normal": round(math.exp(s), 1), "seguidores_48h": seguidores_ganados(h, p), "link": p["link"]}
           for p, e, s in mejores]
    ultimos = [{"fecha": p["fecha"], "primera": p["primera"], "formato": p["formato"], "interaccion": e,
                "vs_normal": round(math.exp(s), 1), "seguidores_48h": seguidores_ganados(h, p), "link": p["link"]}
               for p, e, s in puntajes[-10:]][::-1]
    return tabla, top, ultimos


def ritmo(h, hoy):
    s = sorted(h["seguidores"].items())
    if not s:
        return {}
    actual = s[-1][1]
    hace7 = [v for d, v in s if dt.date.fromisoformat(d) <= dt.date.fromisoformat(hoy) - dt.timedelta(days=7)]
    semana = actual - hace7[-1] if hace7 else None
    semanas = max((META_FECHA - dt.date.fromisoformat(hoy)).days / 7, 0.1)
    return {"seguidores": actual, "meta": META, "meta_fecha": META_FECHA.isoformat(),
            "ganados_7d": semana, "necesarios_por_semana": max(0, math.ceil((META - actual) / semanas)),
            "serie": s[-120:]}


def comunidad(datos):
    yo = ACCOUNT.lower()
    personas = {}
    pendientes = []
    for c in datos["comentarios"]:
        u = (c.get("username") or "").lower()
        if not u or u == yo:
            continue
        p = personas.setdefault(u, {"usuario": u, "comentarios": 0, "etiquetas": 0, "ultima": ""})
        p["comentarios"] += 1
        p["ultima"] = max(p["ultima"], c.get("timestamp", ""))
        respondido = any((r.get("username") or "").lower() == yo for r in (c.get("replies") or {}).get("data", []))
        if not respondido:
            pendientes.append({"usuario": u, "texto": (c.get("text") or "")[:200], "fecha": c.get("timestamp", "")[:10], "media": c.get("media")})
    nuevas, tags_com = {}, {}
    for t in datos["etiquetas"]:
        u = (t.get("username") or "").lower()
        if u and u != yo:
            p = personas.setdefault(u, {"usuario": u, "comentarios": 0, "etiquetas": 0, "ultima": ""})
            p["etiquetas"] += 1
            p["ultima"] = max(p["ultima"], t.get("timestamp", ""))
        cap = t.get("caption") or ""
        for m in {x.lower().rstrip(".") for x in re.findall(r"(?<![\w@])@[\w.]{3,30}", cap)} - {"@" + yo, "@" + u}:
            n = nuevas.setdefault(m, {"cuenta": m, "veces": 0, "via": set()})
            n["veces"] += 1
            n["via"].add("@" + u)
        for x in {x.lower() for x in re.findall(r"#\w+", cap)}:
            tags_com[x] = tags_com.get(x, 0) + 1
    links = {m["id"]: m.get("permalink", "") for m in datos["media"]}
    for p in pendientes:
        p["link"] = links.get(p.pop("media"), "")
    gente = sorted(personas.values(), key=lambda p: (-(p["comentarios"] + 3 * p["etiquetas"]), p["usuario"]))
    return {
        "personas": gente[:60],
        "sin_responder": sorted(pendientes, key=lambda p: p["fecha"], reverse=True)[:25],
        "cuentas_nuevas": [{**n, "via": sorted(n["via"])[:5]} for n in sorted(nuevas.values(), key=lambda n: -n["veces"])][:40],
        "hashtags_comunidad": [{"tag": k, "n": v} for k, v in sorted(tags_com.items(), key=lambda x: -x[1])][:30],
    }


def recomendaciones(r, tabla, com, fuentes, estad):
    out = []
    if r:
        if r.get("ganados_7d") is not None:
            ok = r["ganados_7d"] >= r["necesarios_por_semana"]
            out.append(f"Ritmo: +{r['ganados_7d']} seguidores esta semana; hacen falta {r['necesarios_por_semana']} por semana para llegar a {META} el {META_FECHA:%d/%m/%Y}. "
                       + ("Vamos a tiempo." if ok else "Vamos atrasados: reforzar la palanca que mejor funcionó (ver «Lo que funciona»)."))
    for clave, nombre in (("formato", "formato"), ("temas", "tema"), ("hora", "horario"), ("dia", "día")):
        claras = [x for x in tabla.get(clave, []) if x["n"] >= 3]
        if len(claras) >= 2:
            a, b = claras[0], claras[-1]
            seguro = "clara" in (a["señal"], b["señal"])
            out.append(f"{'Mejor' if seguro else 'Pista, sin confirmar: mejor'} {nombre}: {a['valor']} (×{a['efecto']} vs. lo normal, {a['n']} posts). "
                       f"Más flojo: {b['valor']} (×{b['efecto']}, {b['n']} posts)." + ("" if seguro else " La diferencia todavía puede ser casualidad."))
    if com["sin_responder"]:
        out.append(f"Hay {len(com['sin_responder'])} comentarios recientes sin respuesta. Responder en las primeras horas ayuda a que Instagram muestre más el post.")
    nuevos = [p for p in com["personas"] if p["etiquetas"]]
    if nuevos:
        out.append(f"{len(nuevos)} cuentas nos etiquetaron: agradecer, compartir en historias y considerar invitarlas a un Collab.")
    if com["cuentas_nuevas"]:
        out.append("Cuentas que aparecen junto a nosotros y aún no conocemos: " + ", ".join(n["cuenta"] for n in com["cuentas_nuevas"][:6]) + ". Revisarlas: pueden ser aliadas o audiencia nueva.")
    out.append("Explorar siempre: en cada post, 1 de los 5 hashtags y 1 cuenta nueva por semana deben ser algo que nunca hayamos probado. Así el sistema aprende más allá de lo que ya hacemos.")
    if fuentes.get("estadisticas", "ok") != "ok":
        out.append("Falta el permiso instagram_manage_insights: con él aprenderíamos de alcance, guardados y compartidos (lo que más pesa en Instagram). Lo activa quien administra la app en Meta.")
    if fuentes.get("comentarios", "ok") != "ok" or fuentes.get("etiquetas", "ok") != "ok":
        out.append("Falta el permiso instagram_manage_comments: con él veríamos quién comenta y quién nos etiqueta, para descubrir cuentas nuevas.")
    return out


# ---------------------------------------------------------------- fechas que vienen
def fechas_proximas(hoy, dias=60):
    """Fechas locales, nacionales y globales de data/fechas.json que están pasando o faltan `dias` días o menos."""
    f = ROOT / "data" / "fechas.json"
    if not f.exists():
        return []
    d0, out = dt.date.fromisoformat(hoy), []
    for x in json.loads(f.read_text(encoding="utf-8"))["fechas"]:
        ini, fin = dt.date.fromisoformat(x["fecha"]), dt.date.fromisoformat(x.get("hasta", x["fecha"]))
        if fin >= d0 and (ini - d0).days <= dias:
            out.append({**x, "faltan": max(0, (ini - d0).days)})
    return out


def aviso_fecha(x):
    d = dt.date.fromisoformat(x["fecha"])
    cuando = "ya empezó o es hoy" if not x["faltan"] else "es mañana" if x["faltan"] == 1 else f"faltan {x['faltan']} días"
    return (f"Se acerca: {x['nombre']} ({d:%d/%m}, {cuando}{'; confirmar la fecha' if x.get('confirmar') else ''}). {x['idea']}")


# ---------------------------------------------------------------- cifras al día
def cifras_actuales():
    try:
        return json.loads((ROOT / "data" / "instagram.json").read_text(encoding="utf-8")).get("stats") or {}
    except (OSError, ValueError):
        return {}


def cifras_viejas(texto, st):
    """Cifras acumuladas que se quedaron atrás (toneladas o número de jornadas menores a las actuales)."""
    avisos = []
    t, j = st.get("tonnes"), st.get("cleanups")
    if t:
        for m in re.finditer(r"(\d+(?:[.,]\d+)?)\s*(?:toneladas|tons?\b|t\b)", texto, re.I):
            v = float(m.group(1).replace(",", "."))
            if t * 0.5 <= v < t:
                avisos.append(f"dice «{m.group(0)}» y la cifra actual es {t:g} toneladas")
    if j:
        for m in re.finditer(r"\b(\d{1,3})\s+jornadas\b", texto, re.I):
            if j - 3 <= int(m.group(1)) < j:
                avisos.append(f"dice «{m.group(0)}» y ya van {j} jornadas")
    return avisos


def revisar_cola():
    """Publicaciones en la cola (posts/) que aún no salen y tienen cifras viejas."""
    st, out = cifras_actuales(), []
    for f in sorted((ROOT / "posts").glob("*/post.json")):
        try:
            p = json.loads(f.read_text(encoding="utf-8"))
        except ValueError:
            continue
        if p.get("status") in ("published", "publicado"):
            continue
        avisos = cifras_viejas(" ".join([p.get("caption", "")] + list(p.get("alt") or [])), st)
        if avisos:
            out.append({"post": f.parent.name, "avisos": avisos})
    return out


# ---------------------------------------------------------------- cifrar
def cifrar(datos: bytes) -> bytes:
    """ECDH P-256 + HKDF-SHA256 + AES-256-GCM con la llave pública del equipo.
    Salida: llave efímera (65 bytes) + iv (12) + texto cifrado. Solo la página del equipo lo abre."""
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import ec
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    from cryptography.hazmat.primitives.kdf.hkdf import HKDF
    pub = serialization.load_pem_public_key(PUB.read_bytes())
    eph = ec.generate_private_key(ec.SECP256R1())
    clave = HKDF(algorithm=hashes.SHA256(), length=32, salt=b"rvsj-aprendizaje", info=b"v1").derive(eph.exchange(ec.ECDH(), pub))
    iv = os.urandom(12)
    epub = eph.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
    return epub + iv + AESGCM(clave).encrypt(iv, datos, None)


def main():
    a = argparse.ArgumentParser()
    a.add_argument("--fixture", help="JSON con datos de ejemplo (perfil, media, comentarios, etiquetas…), sin API")
    a.add_argument("--hoy", help="fecha AAAA-MM-DD (pruebas)")
    args = a.parse_args()
    hoy = args.hoy or dt.datetime.now(QRO).date().isoformat()
    if args.fixture:
        datos = json.loads(pathlib.Path(args.fixture).read_text(encoding="utf-8"))
        datos.setdefault("fuentes", {})
    else:
        token = os.environ.get("IG_ACCESS_TOKEN", "").strip()
        if not token:
            sys.exit("Falta IG_ACCESS_TOKEN.")
        datos = recolectar(token)
    h = actualizar_historial(datos, hoy)
    tabla, top, ultimos = aprender(h)
    r = ritmo(h, hoy)
    com = comunidad(datos)
    links = {m["id"]: m.get("permalink", "") for m in datos["media"]}
    estad = [{"link": links.get(k, ""), **v} for k, v in datos.get("estadisticas", {}).items()]
    reporte = {
        "generado": dt.datetime.now(QRO).strftime("%Y-%m-%d %H:%M"),
        "ritmo": r, "aprendido": tabla, "mejores": top, "ultimos": ultimos,
        "estadisticas": estad, "comunidad": com,
        "fuentes": datos.get("fuentes", {}),
        "recomendaciones": recomendaciones(r, tabla, com, datos.get("fuentes", {}), estad),
        "cifras_viejas": revisar_cola(),
        "fechas": fechas_proximas(hoy),
        "posts_analizados": len(h["posts"]),
    }
    # avisa con 3 a 21 días: lo que ya empezó se ve en la lista, no como pendiente
    cerca = [x for x in reporte["fechas"] if 3 <= x["faltan"] <= 21][:4]
    reporte["recomendaciones"][1:1] = [aviso_fecha(x) for x in cerca]
    for c in reporte["cifras_viejas"]:
        reporte["recomendaciones"].insert(0, f"Cifra desactualizada en la publicación programada {c['post']}: " + "; ".join(c["avisos"]) + ". Corregirla antes de que salga.")
        print(f"AVISO cifras: {c['post']}: " + "; ".join(c["avisos"]))
    print(f"Aprendizaje: {len(h['posts'])} publicaciones, {len(com['personas'])} cuentas que interactúan, "
          f"{len(com['cuentas_nuevas'])} cuentas nuevas, fuentes: " + ", ".join(f"{k}={'ok' if v == 'ok' else 'sin permiso'}" for k, v in reporte["fuentes"].items()))
    if not PUB.exists():
        print("Sin aprendizaje/publica.pem: no se guarda el reporte cifrado (solo el historial).")
        return
    OUT.write_bytes(cifrar(json.dumps(reporte, ensure_ascii=False).encode("utf-8")))
    print(f"Reporte cifrado en {OUT}")


if __name__ == "__main__":
    main()
