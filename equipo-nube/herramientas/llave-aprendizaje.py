#!/usr/bin/env python3
"""Crea la llave nueva del reporte de aprendizaje y la deja en su lugar. La corre UNA persona, una sola vez.

  python equipo-nube/herramientas/llave-aprendizaje.py

Qué hace (nadie ve la llave privada, ni se imprime):
  1. Genera un par de llaves (ECDH P-256).
  2. La llave PÚBLICA se guarda en aprendizaje/publica.pem (es pública; luego se sube a GitHub con un commit).
     Con ella, scripts/aprende.py cifra el reporte cada mañana.
  3. La llave PRIVADA se guarda en estrategia/equipo/aprendizaje-privada.der (carpeta privada, fuera de git;
     la usa aprende_local.py) y se manda directo al servidor como secreto APRENDIZAJE_PRIVADA
     (npx wrangler secret put). Quien administra la página nunca la lee.

Si ya existe una llave privada no la pisa, salvo que se agregue --nueva (los reportes viejos ya no se podrían abrir).
Opciones para pruebas: --sin-cloudflare (no manda el secreto), --publica <archivo>, --privada <archivo>.
"""
import argparse
import base64
import pathlib
import subprocess
import sys

AQUI = pathlib.Path(__file__).resolve().parent
NUBE = AQUI.parent


def raiz_con_estrategia():
    for p in [NUBE, *NUBE.parents]:
        if (p / "estrategia").is_dir():
            return p
    return NUBE.parent


def main():
    a = argparse.ArgumentParser()
    a.add_argument("--nueva", action="store_true")
    a.add_argument("--sin-cloudflare", action="store_true")
    a.add_argument("--publica")
    a.add_argument("--privada")
    args = a.parse_args()
    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric import ec

    privada = pathlib.Path(args.privada) if args.privada else raiz_con_estrategia() / "estrategia" / "equipo" / "aprendizaje-privada.der"
    publica = pathlib.Path(args.publica) if args.publica else NUBE.parent / "aprendizaje" / "publica.pem"
    if privada.exists() and not args.nueva:
        sys.exit(f"Ya existe {privada}. Si de verdad quieres otra llave (los reportes anteriores ya no se podrían abrir), agrega --nueva.")
    llave = ec.generate_private_key(ec.SECP256R1())
    der = llave.private_bytes(serialization.Encoding.DER, serialization.PrivateFormat.PKCS8, serialization.NoEncryption())
    privada.parent.mkdir(parents=True, exist_ok=True)
    privada.write_bytes(der)
    publica.parent.mkdir(parents=True, exist_ok=True)
    publica.write_bytes(llave.public_key().public_bytes(serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo))
    print(f"Llave pública: {publica}\nLlave privada (solo en tu computadora, fuera de git): {privada}")
    if args.sin_cloudflare:
        return
    r = subprocess.run(["npx", "wrangler", "secret", "put", "APRENDIZAJE_PRIVADA"], cwd=NUBE, input=base64.b64encode(der), shell=sys.platform == "win32")
    if r.returncode:
        sys.exit("No se pudo mandar la llave al servidor. Revisa que hayas entrado con  npx wrangler login  y que el Worker exista; vuelve a correr esto con --nueva.")
    print("Listo: el servidor ya tiene la llave. Falta subir aprendizaje/publica.pem a GitHub (commit y push). "
          "Hasta el siguiente reporte diario, el panel de Aprendizaje dirá que el reporte de hoy todavía usa la llave anterior.")


if __name__ == "__main__":
    main()
