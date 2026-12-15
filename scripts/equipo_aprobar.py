#!/usr/bin/env python3
"""Escribe o quita una publicación en posts/ cuando el equipo la aprueba (o la pone en espera) en la página del equipo.

Lo corre el flujo .github/workflows/equipo-aprobar.yml, que enciende el Worker de la página (equipo.riovivosanjuan.org)
con la llave de GitHub que solo puede encender ese flujo. Este script es lo único que escribe en posts/ por el equipo,
y por eso vuelve a validar todo lo que recibe: no confía en el Worker.

  carga (variable CARGA, JSON): {op: "aprobar"|"quitar", id, slug, kind, n, publish_at, caption, alt, collaborators}
  aprobar: copia las imágenes (o el video) del borrador desde el almacén privado R2 y crea posts/<fecha>-<slug>/
           con el mismo post.json de siempre (status "scheduled" = aprobado).
  quitar:  borra la carpeta de la cola (si todavía no se publicó).
  Lo ya publicado nunca se toca.

  --medios <carpeta>   usa archivos locales (<carpeta>/<id>/NN.jpg, v.mp4) en vez de R2 (pruebas)
  --mensaje <archivo>  escribe ahí el mensaje del commit
"""
import argparse
import datetime as dt
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
MAX_TAGS = 5  # límite de Instagram desde diciembre de 2025; scripts/publish_instagram.py rechaza más


def falla(msg):
    sys.exit("equipo_aprobar: " + msg)


def validar(c):
    if not isinstance(c, dict):
        falla("la carga no es un objeto")
    op = c.get("op")
    if op not in ("aprobar", "quitar"):
        falla("op no válida")
    id_, slug = c.get("id"), c.get("slug")
    if not (isinstance(id_, str) and re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,79}", id_)):
        falla("id no válido")
    if not (isinstance(slug, str) and re.fullmatch(r"[a-z0-9][a-z0-9-]{0,80}", slug)) or id_.split("-", 1)[-1] != slug:
        falla("slug no válido")
    if op == "quitar":
        return {"op": op, "id": id_, "slug": slug}
    kind, n = c.get("kind"), c.get("n")
    if kind not in ("reel", "carrusel"):
        falla("kind no válido")
    if not (isinstance(n, int) and not isinstance(n, bool) and 1 <= n <= 20):
        falla("n no válido")
    at = c.get("publish_at")
    if not (isinstance(at, str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}", at)):
        falla("publish_at no válido")
    try:
        dt.datetime.strptime(at, "%Y-%m-%dT%H:%M")
    except ValueError:
        falla("publish_at no es una fecha real")
    cap = c.get("caption")
    if not (isinstance(cap, str) and cap.strip()) or len(cap) > 2200:
        falla("caption vacío o de más de 2,200 caracteres")
    if len(set(h.lower() for h in re.findall(r"#\w+", cap))) > MAX_TAGS:
        falla(f"más de {MAX_TAGS} hashtags")
    alt = c.get("alt", [])
    if not (isinstance(alt, list) and len(alt) <= 40 and all(isinstance(a, str) and len(a) <= 1000 for a in alt)):
        falla("alt no válido")
    if re.search(r"\[X\]|\[ *\]", cap + " ".join(alt)):
        falla("quedan espacios por llenar [X]")
    col = c.get("collaborators", [])
    if not (isinstance(col, list) and len(col) <= 3 and all(isinstance(a, str) and re.fullmatch(r"[A-Za-z0-9._]{1,30}", a) for a in col)):
        falla("collaborators no válido")
    return {"op": op, "id": id_, "slug": slug, "kind": kind, "n": n, "publish_at": at, "caption": cap, "alt": alt, "collaborators": col}


def carpetas_de(slug, raiz):
    """Carpetas de posts/ de esta publicación: <aaaa-mm-dd>-<slug>, con su estado."""
    out = []
    for d in sorted((raiz / "posts").glob("????-??-??-*")):
        if d.name[11:] == slug and (d / "post.json").exists():
            try:
                estado = json.loads((d / "post.json").read_text(encoding="utf-8")).get("status")
            except ValueError:
                estado = "?"
            out.append((d, estado))
    return out


def copiar_r2(clave, destino):
    bucket = os.environ.get("R2_BUCKET", "rvsj-equipo")
    cuenta = os.environ["R2_ACCOUNT_ID"]
    subprocess.run(["aws", "s3", "cp", f"s3://{bucket}/{clave}", str(destino), "--endpoint-url", f"https://{cuenta}.r2.cloudflarestorage.com", "--only-show-errors"],
                   check=True, env={**os.environ, "AWS_DEFAULT_REGION": "auto"})


def ahora_iso():
    return dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


def aplicar(c, raiz, copiar):
    """Devuelve el mensaje del commit. copiar(clave, destino) trae un archivo del borrador."""
    actuales = carpetas_de(c["slug"], raiz)
    if c["op"] == "aprobar" and any(e == "published" for _, e in actuales):
        falla("ya se publicó en Instagram; no se puede cambiar")
    for d, estado in actuales:
        if estado != "published":
            shutil.rmtree(d)
    if c["op"] == "quitar":
        return f"Equipo: Saca de la cola {c['id']}"
    dest = raiz / "posts" / f"{c['publish_at'][:10]}-{c['slug']}"
    dest.mkdir(parents=True, exist_ok=True)
    base = {"publish_at": c["publish_at"], "caption": c["caption"]}
    if c["kind"] == "reel":
        copiar(f"media/{c['id']}/v.mp4", dest / "video.mp4")
        copiar(f"media/{c['id']}/01.jpg", dest / "portada.jpg")
        post = {**base, "type": "reel", "video": "video.mp4", "cover": "portada.jpg", "images": [], "alt": [],
                "collaborators": c["collaborators"], "share_to_feed": True}
    else:
        nombres = []
        for i in range(1, c["n"] + 1):
            copiar(f"media/{c['id']}/{i:02d}.jpg", dest / f"slide-{i:02d}.jpg")
            nombres.append(f"slide-{i:02d}.jpg")
        post = {**base, "type": "image" if len(nombres) == 1 else "carousel", "alt": c["alt"][:len(nombres)], "images": nombres,
                "collaborators": c["collaborators"]}
    post.update(status="scheduled", aprobado_en=ahora_iso(), borrador=c["id"])
    (dest / "post.json").write_text(json.dumps(post, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return f"Equipo: Aprueba {c['id']}"


def main():
    a = argparse.ArgumentParser()
    a.add_argument("--medios")
    a.add_argument("--mensaje")
    a.add_argument("--raiz", default=str(ROOT))
    args = a.parse_args()
    try:
        c = validar(json.loads(os.environ["CARGA"]))
    except (KeyError, ValueError):
        falla("falta la carga o no es JSON")
    if args.medios:
        def copiar(clave, destino):
            shutil.copyfile(pathlib.Path(args.medios) / clave.split("/", 1)[1], destino)
    else:
        copiar = copiar_r2
    msg = aplicar(c, pathlib.Path(args.raiz), copiar)
    if args.mensaje:
        pathlib.Path(args.mensaje).write_text(msg + "\n", encoding="utf-8")
    print(msg)


if __name__ == "__main__":
    main()
