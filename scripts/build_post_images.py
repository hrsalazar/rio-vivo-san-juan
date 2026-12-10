#!/usr/bin/env python3
"""
Copia las imágenes de posts/ a la web como JPEG (la API de Instagram solo acepta JPEG).
  python scripts/build_post_images.py _site     ->  _site/posts/<carpeta>/<nombre>.jpg
Las publicaciones ya publicadas también se copian (sus enlaces siguen funcionando).
"""
import json
import pathlib
import sys

from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent
out_root = pathlib.Path(sys.argv[1]) / "posts"
n = 0
for f in sorted((ROOT / "posts").glob("*/post.json")):
    post = json.loads(f.read_text(encoding="utf-8"))
    dest = out_root / f.parent.name
    dest.mkdir(parents=True, exist_ok=True)
    for name in post.get("images", []):
        im = Image.open(f.parent / name).convert("RGB")
        im.save(dest / (pathlib.Path(name).stem + ".jpg"), "JPEG", quality=92, optimize=True)
        n += 1
print(f"{n} imágenes listas en {out_root}")
