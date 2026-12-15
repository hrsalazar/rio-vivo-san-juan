"""Pruebas de scripts/equipo_aprobar.py: lo que valida, lo que escribe y lo que se niega a tocar."""
import json
import os
import pathlib
import sys
import tempfile
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2] / "scripts"))
import equipo_aprobar as ea  # noqa: E402

BUENA = {"op": "aprobar", "id": "01-uno", "slug": "uno", "kind": "carrusel", "n": 2, "publish_at": "2026-12-24T09:30",
         "caption": "Hola #a #b", "alt": ["x", "y"], "collaborators": ["wwf_mexico"]}


def intenta(c):
    try:
        ea.validar(c)
    except SystemExit as e:
        return str(e)
    return None


class Validar(unittest.TestCase):
    def test_buena(self):
        self.assertIsNone(intenta(BUENA))

    def test_rechaza(self):
        malos = [
            {**BUENA, "op": "borrar"}, {**BUENA, "id": "../x"}, {**BUENA, "slug": "../../.github"}, {**BUENA, "slug": "otro"},
            {**BUENA, "kind": "video"}, {**BUENA, "n": 0}, {**BUENA, "n": 99}, {**BUENA, "n": True},
            {**BUENA, "publish_at": "mañana"}, {**BUENA, "publish_at": "2026-13-40T99:99"}, {**BUENA, "caption": ""},
            {**BUENA, "caption": "x" * 2201}, {**BUENA, "caption": "#1 #2 #3 #4 #5 #6"}, {**BUENA, "caption": "falta [X]"},
            {**BUENA, "alt": "no es lista"}, {**BUENA, "collaborators": ["a", "b", "c", "d"]}, {**BUENA, "collaborators": ["../x"]}, "texto", None,
        ]
        for m in malos:
            self.assertIsNotNone(intenta(m), m)

    def test_quitar_solo_pide_id_y_slug(self):
        self.assertIsNone(intenta({"op": "quitar", "id": "01-uno", "slug": "uno"}))


class Aplicar(unittest.TestCase):
    def setUp(self):
        self.d = tempfile.TemporaryDirectory()
        self.raiz = pathlib.Path(self.d.name)
        (self.raiz / "posts").mkdir()
        self.copiado = []

    def tearDown(self):
        self.d.cleanup()

    def copiar(self, clave, destino):
        self.copiado.append(clave)
        pathlib.Path(destino).write_bytes(b"x")

    def test_carrusel(self):
        msg = ea.aplicar(ea.validar(BUENA), self.raiz, self.copiar)
        self.assertEqual(msg, "Equipo: Aprueba 01-uno")
        carpeta = self.raiz / "posts" / "2026-12-24-uno"
        self.assertEqual(sorted(p.name for p in carpeta.iterdir()), ["post.json", "slide-01.jpg", "slide-02.jpg"])
        self.assertEqual(self.copiado, ["media/01-uno/01.jpg", "media/01-uno/02.jpg"])
        post = json.loads((carpeta / "post.json").read_text(encoding="utf-8"))
        self.assertEqual((post["type"], post["status"], post["borrador"]), ("carousel", "scheduled", "01-uno"))

    def test_una_lamina_es_image(self):
        ea.aplicar(ea.validar({**BUENA, "n": 1}), self.raiz, self.copiar)
        self.assertEqual(json.loads((self.raiz / "posts/2026-12-24-uno/post.json").read_text(encoding="utf-8"))["type"], "image")

    def test_reescribir_cambia_de_fecha_sin_dejar_la_vieja(self):
        ea.aplicar(ea.validar(BUENA), self.raiz, self.copiar)
        ea.aplicar(ea.validar({**BUENA, "publish_at": "2026-12-26T10:00"}), self.raiz, self.copiar)
        self.assertEqual([p.name for p in (self.raiz / "posts").iterdir()], ["2026-12-26-uno"])

    def test_quitar(self):
        ea.aplicar(ea.validar(BUENA), self.raiz, self.copiar)
        self.assertEqual(ea.aplicar(ea.validar({"op": "quitar", "id": "01-uno", "slug": "uno"}), self.raiz, self.copiar), "Equipo: Saca de la cola 01-uno")
        self.assertEqual(list((self.raiz / "posts").iterdir()), [])

    def test_no_toca_lo_publicado(self):
        f = self.raiz / "posts" / "2026-12-15-uno"
        f.mkdir()
        (f / "post.json").write_text(json.dumps({"status": "published"}), encoding="utf-8")
        with self.assertRaises(SystemExit):
            ea.aplicar(ea.validar(BUENA), self.raiz, self.copiar)
        ea.aplicar(ea.validar({"op": "quitar", "id": "01-uno", "slug": "uno"}), self.raiz, self.copiar)
        self.assertTrue(f.exists(), "quitar tampoco borra lo publicado")

    def test_no_confunde_slugs_parecidos(self):
        f = self.raiz / "posts" / "2026-12-15-reel-uno"
        f.mkdir()
        (f / "post.json").write_text(json.dumps({"status": "scheduled"}), encoding="utf-8")
        ea.aplicar(ea.validar({"op": "quitar", "id": "01-uno", "slug": "uno"}), self.raiz, self.copiar)
        self.assertTrue(f.exists())


if __name__ == "__main__":
    unittest.main()
