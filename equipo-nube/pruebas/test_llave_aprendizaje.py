"""La llave que crea herramientas/llave-aprendizaje.py abre lo que cifra scripts/aprende.py (el Worker usa la misma cuenta)."""
import base64
import importlib.util
import pathlib
import subprocess
import sys
import tempfile
import unittest

RAIZ = pathlib.Path(__file__).resolve().parents[2]


class Llave(unittest.TestCase):
    def test_cifra_y_abre(self):
        with tempfile.TemporaryDirectory() as d:
            d = pathlib.Path(d)
            pub, priv = d / "publica.pem", d / "privada.der"
            r = subprocess.run([sys.executable, "-I", str(RAIZ / "equipo-nube" / "herramientas" / "llave-aprendizaje.py"), "--sin-cloudflare", "--publica", str(pub), "--privada", str(priv)], capture_output=True, text=True)
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertNotIn(base64.b64encode(priv.read_bytes()).decode(), r.stdout + r.stderr, "no imprime la llave")
            r2 = subprocess.run([sys.executable, "-I", str(RAIZ / "equipo-nube" / "herramientas" / "llave-aprendizaje.py"), "--sin-cloudflare", "--publica", str(pub), "--privada", str(priv)], capture_output=True, text=True)
            self.assertNotEqual(r2.returncode, 0, "no pisa una llave existente")
            spec = importlib.util.spec_from_file_location("aprende", RAIZ / "scripts" / "aprende.py")
            m = importlib.util.module_from_spec(spec)
            sys.path.insert(0, str(RAIZ / "scripts"))
            try:
                spec.loader.exec_module(m)
            finally:
                sys.path.pop(0)
            m.PUB = pub
            blob = m.cifrar(b'{"hola": "mundo"}')
            from cryptography.hazmat.primitives import hashes, serialization
            from cryptography.hazmat.primitives.asymmetric import ec
            from cryptography.hazmat.primitives.ciphers.aead import AESGCM
            from cryptography.hazmat.primitives.kdf.hkdf import HKDF
            k = serialization.load_der_private_key(priv.read_bytes(), None)
            eph = ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), blob[:65])
            clave = HKDF(algorithm=hashes.SHA256(), length=32, salt=b"rvsj-aprendizaje", info=b"v1").derive(k.exchange(ec.ECDH(), eph))
            self.assertEqual(AESGCM(clave).decrypt(blob[65:77], blob[77:], None), b'{"hola": "mundo"}')


if __name__ == "__main__":
    unittest.main()
