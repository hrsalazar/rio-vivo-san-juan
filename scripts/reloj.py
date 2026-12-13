#!/usr/bin/env python3
"""
Reloj de la cola de publicación: hace que lo aprobado salga a su hora.

El horario (cron) de GitHub se salta muchas corridas: en diciembre de 2026 corrió 3 veces en 45 horas. Por eso este
reloj no depende de él. Lo corre .github/workflows/reloj.yml:
  1. Arranca cuando cambia algo en posts/ (por ejemplo, cuando alguien aprueba en la página del equipo).
  2. Si una publicación toca en los próximos VENTANA minutos, espera y a su hora enciende
     "Instagram ← publicar aprobadas". Si no salió, insiste.
  3. Si queda algo programado para después, la corrida descansa 1 hora (ambiente "reloj", no gasta servidor) y se releva.
Si hay dos relojes a la vez, sigue solo el más nuevo. Este archivo nunca publica ni usa el token de Instagram.

  python scripts/reloj.py              # revisar (y esperar si algo toca pronto)
  python scripts/reloj.py --relevo     # después del descanso: enciende la siguiente corrida
  python scripts/reloj.py --prueba 2   # finge una publicación en 2 minutos; enciende el publicador en modo PRUEBA
"""
import argparse
import datetime as dt
import json
import os
import pathlib
import subprocess
import sys
import time

ROOT = pathlib.Path(os.environ.get("RVSJ_RAIZ", pathlib.Path(__file__).resolve().parent.parent))
QRO = dt.timezone(dt.timedelta(hours=-6))
VENTANA = 70       # minutos: un poco más que el descanso de 60
ENTRE = 180        # segundos entre un intento y otro
INTENTOS = 5       # veces que insiste por corrida
MINIMO = 600       # segundos mínimos entre un relevo y otro, por si alguien borra el descanso del ambiente
PUBLICADOR, RELOJ = "instagram-publish.yml", "reloj.yml"


def ahora():
    return dt.datetime.now(QRO)


def gh(*args):
    return subprocess.run(["gh", *args], check=True, capture_output=True, text=True).stdout


def vivas(workflow):
    """Corridas sin terminar de un workflow."""
    runs = json.loads(gh("run", "list", "--workflow", workflow, "--limit", "30", "--json", "databaseId,status"))
    return [r["databaseId"] for r in runs if r["status"] != "completed"]


def relevado():
    """¿Hay un reloj más nuevo que este?"""
    yo = int(os.environ.get("GITHUB_RUN_ID", "0"))
    return any(i > yo for i in vivas(RELOJ))


def refrescar():
    """Trae lo último de la cola: alguien pudo cambiar la hora o ponerla en espera."""
    if os.environ.get("GITHUB_ACTIONS"):
        subprocess.run(["git", "fetch", "-q", "--depth", "1", "origin", "main"], check=True)
        subprocess.run(["git", "reset", "-q", "--hard", "FETCH_HEAD"], check=True)


def programadas():
    out = []
    for f in (ROOT / "posts").glob("*/post.json"):
        p = json.loads(f.read_text(encoding="utf-8"))
        if p.get("status") == "scheduled":
            at = dt.datetime.fromisoformat(p["publish_at"])
            out.append((at if at.tzinfo else at.replace(tzinfo=QRO), f.parent.name))
    return sorted(out)


def encender(prueba=False):
    if vivas(PUBLICADOR):
        print("  El publicador ya está corriendo.", flush=True)
        return False
    gh("workflow", "run", PUBLICADOR, "--ref", "main", "-f", f"dry_run={'true' if prueba else 'false'}")
    print(f"  {ahora():%H:%M:%S}: publicador encendido{' (PRUEBA, no publica)' if prueba else ''}.", flush=True)
    return True


def revisar(prueba=None):
    """Devuelve True si queda algo programado y hay que seguir."""
    limite = ahora() + dt.timedelta(minutes=VENTANA)
    if prueba is not None:
        at = ahora() + dt.timedelta(minutes=prueba)
        print(f"PRUEBA: finge una publicación a las {at:%H:%M:%S}.", flush=True)
        time.sleep(max(0, (at - ahora()).total_seconds()))
        encender(prueba=True)
    intentos, avisado = 0, None
    while True:
        refrescar()
        cola = programadas()
        if not cola:
            print("No queda nada programado. El reloj se detiene hasta la próxima aprobación.")
            return False
        if relevado():
            print("Hay un reloj más nuevo: este se detiene.")
            return False
        at, nombre = cola[0]
        falta = (at - ahora()).total_seconds()
        if falta <= 0:
            tope = INTENTOS if falta > -7200 else 1  # lo muy atrasado se intenta una vez por hora
            if intentos >= tope:
                print(f"{nombre} no ha salido después de {intentos} intento(s). Se vuelve a intentar en la próxima hora.")
                return True
            print(f"Toca publicar {nombre} (programada {at:%Y-%m-%d %H:%M}).", flush=True)
            intentos += encender()
            time.sleep(ENTRE)
            continue
        if at > limite:
            print(f"Lo próximo es {nombre}, {at:%Y-%m-%d %H:%M} (Querétaro). Faltan {falta / 3600:.1f} horas.")
            return True
        if avisado != (at, nombre):
            print(f"Esperando a las {at:%H:%M} para {nombre} ({falta / 60:.0f} minutos).", flush=True)
            avisado, intentos = (at, nombre), 0
        time.sleep(min(60, falta + 1))


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("--relevo", action="store_true")
    ap.add_argument("--prueba", type=float)
    a = ap.parse_args()
    if a.relevo:
        if relevado():
            print("Hay un reloj más nuevo: este termina aquí.")
        else:
            nacio = json.loads(gh("run", "view", os.environ["GITHUB_RUN_ID"], "--json", "createdAt"))["createdAt"]
            lleva = (ahora() - dt.datetime.fromisoformat(nacio.replace("Z", "+00:00"))).total_seconds()
            time.sleep(max(0, MINIMO - lleva))
            gh("workflow", "run", RELOJ, "--ref", "main")
            print("Relevo encendido.")
        return
    sigue = revisar(a.prueba)
    if os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as f:
            f.write(f"sigue={'si' if sigue else 'no'}\n")


if __name__ == "__main__":
    main()
