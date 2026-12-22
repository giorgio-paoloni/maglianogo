"""Test del controllo quotidiano: python -m unittest discover -s backend/tests -p "*_test.py"

Rete e lettura dei PDF sono finte: si prova cosa succede ai file in ogni caso.
"""
import copy
import hashlib
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

RADICE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RADICE))
import controlla_fonti as c  # noqa: E402
import estrai_orari as e  # noqa: E402

BASE = json.loads((RADICE.parent / "frontend" / "tests" / "orari_di_prova.json").read_text(encoding="utf-8"))
SITO = "https://www.tmobility.biz/wp-content/uploads/2027/01/"
OGGI = "2027-01-20"


def pdf(codice, dal, extra=""):
    return f"%PDF-{codice} {dal} {extra}".encode()


class Controllo(unittest.TestCase):
    def setUp(self):
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        self.radice = Path(t.name)
        (self.radice / "data").mkdir()
        (self.radice / "fonti").mkdir()
        self.orari = copy.deepcopy(BASE)
        for l in self.orari["linee"]:
            contenuto = pdf(l["codice"], BASE["valido_dal"])
            l["fonte"]["sha256"] = hashlib.sha256(contenuto).hexdigest()
            (self.radice / l["fonte"]["file"]).write_bytes(contenuto)
        self.sito = {l["codice"]: (f"{l['codice']}-3.pdf", pdf(l["codice"], BASE["valido_dal"])) for l in BASE["linee"]}
        self.html = None
        for nome, valore in (("RADICE", self.radice), ("scarica", self.scarica), ("estrai", self.estrai)):
            p = mock.patch.object(c, nome, valore)
            p.start()
            self.addCleanup(p.stop)
        p = mock.patch.object(e, "ORARI", self.radice / "data" / "orari.json")
        p.start()
        self.addCleanup(p.stop)
        e.scrivi(self.orari)

    def scarica(self, url):
        if url == c.PAGINA:
            return (self.html or "".join(f'<a href="{SITO}{n}">' for n, _ in self.sito.values())).encode()
        return next(b for n, b in self.sito.values() if url.endswith("/" + n))

    def estrai(self, codice, nome, file, url):
        """Un PDF finto dice la data e, con "tolta", ha una corsa feriale in meno."""
        contenuto = file.read_bytes()
        _, dal, extra = contenuto.decode().split(" ")
        linea = copy.deepcopy(next(l for l in BASE["linee"] if l["codice"] == codice))
        if extra == "tolta":
            linea["direzioni"][0]["corse"]["feriale"].pop()
        linea["fonte"] = {"file": file.name, "url": url, "sha256": hashlib.sha256(contenuto).hexdigest()}
        return dal, linea

    def pubblica(self, dal, extra="tolta", codici=("TU257", "TU255", "TU256"), nome="{}-3.pdf"):
        for k in codici:
            self.sito[k] = (nome.format(k), pdf(k, dal, extra))

    def controlla(self, oggi=OGGI):
        with tempfile.TemporaryDirectory() as t:
            return c.controlla(self.salvati(), Path(t), oggi)

    def salvati(self):
        return json.loads((self.radice / "data" / "orari.json").read_text(encoding="utf-8"))

    def file(self):
        return sorted(p.relative_to(self.radice).as_posix() for p in (self.radice / "fonti").rglob("*.pdf"))

    def verifica(self, valido_al):
        orari = self.salvati()
        (orari.get("prossimo") or orari).update(valido_al=valido_al, verificato_il=OGGI)
        e.scrivi(orari)

    def assertFermo(self, testo):
        prima = self.salvati(), self.file()
        with self.assertRaises(SystemExit) as x:
            self.controlla()
        self.assertIn(testo, str(x.exception))
        self.assertEqual(prima, (self.salvati(), self.file()))

    def test_invariati(self):
        self.assertIsNone(self.controlla())

    def test_orari_futuri_affiancano_quelli_in_vigore(self):
        self.pubblica("2027-02-01")
        dati, nuovo, righe = self.controlla()
        self.assertEqual({k: v for k, v in self.salvati().items() if k != "prossimo"}, self.orari)
        self.assertEqual(self.salvati()["prossimo"], nuovo)
        self.assertEqual((nuovo["valido_dal"], nuovo["valido_al"], nuovo["verificato_il"], nuovo["eccezioni"]),
                         ("2027-02-01", None, None, []))
        # Stesso nome sul sito, ma i due PDF convivono.
        self.assertIn("fonti/TU257-3.pdf", self.file())
        self.assertIn("fonti/2027-02-01/TU257-3.pdf", self.file())
        testo = c.riepilogo(dati, nuovo, righe)
        self.assertIn("passa da sola", testo)
        self.assertIn("(8 → 7 corse)", testo)

    def test_orari_gia_validi_sostituiscono(self):
        self.pubblica("2027-01-18")
        dati, nuovo, righe = self.controlla()
        self.assertNotIn("prossimo", dati)
        self.assertEqual((dati["valido_dal"], dati["valido_al"], dati["gestore"]), ("2027-01-18", None, "T-Mobility"))
        self.assertEqual(len(self.file()), 3)
        self.assertIn("al più presto", c.riepilogo(dati, nuovo, righe))

    def test_cambia_solo_il_file(self):
        self.pubblica(BASE["valido_dal"], extra="")
        self.sito["TU257"] = ("TU257-3.pdf", pdf("TU257", BASE["valido_dal"], "x"))
        dati, _, righe = self.controlla()
        self.assertEqual((righe, dati["valido_al"], dati["eccezioni"]), ([], BASE["valido_al"], BASE["eccezioni"]))

    def test_una_sola_linea_cambia(self):
        self.pubblica("2027-02-01", codici=("TU255",))
        _, nuovo, righe = self.controlla()
        self.assertEqual(nuovo["valido_dal"], "2027-02-01")
        self.assertEqual(len(nuovo["linee"]), 3)
        self.assertTrue(all("TU255" in r for r in righe[1:]))

    def test_dopo_il_cambio_il_vecchio_periodo_esce(self):
        self.pubblica("2027-02-01")
        self.controlla()
        self.verifica("2027-06-08")
        self.assertIsNone(self.controlla())
        self.pubblica("2027-06-09", extra="", nome="{}-4.pdf")
        dati, _, _ = self.controlla("2027-05-30")
        self.assertEqual((dati["valido_dal"], dati["valido_al"], dati["prossimo"]["valido_dal"]),
                         ("2027-02-01", "2027-06-08", "2027-06-09"))
        self.assertEqual({Path(f).parent.name for f in self.file()}, {"2027-02-01", "2027-06-09"})

    def test_correzione_dei_prossimi_orari(self):
        self.pubblica("2027-02-01")
        self.controlla()
        self.verifica("2027-06-08")
        self.pubblica("2027-02-01", extra="")
        dati, nuovo, _ = self.controlla()
        self.assertEqual((dati["valido_dal"], nuovo["valido_dal"], nuovo["valido_al"]), (BASE["valido_dal"], "2027-02-01", None))
        self.assertEqual(len(self.file()), 6)

    def test_nel_dubbio_si_ferma(self):
        self.pubblica("2027-02-01", codici=("TU255",))
        self.pubblica("2027-02-08", codici=("TU256",))
        self.assertFermo("date di inizio diverse")
        self.html = f'<a href="{SITO}TU257-3.pdf"><a href="{SITO}TU257-4.pdf">'
        self.assertFermo("trovati 2")
        self.html = '<a href="https://male.example/TU257-3.pdf">'
        self.assertFermo("trovati 0")
        self.html = None
        self.sito["TU257"] = ("TU257-3.pdf", b"<html>")
        self.assertFermo("non è un PDF")

    def test_preavviso(self):
        self.assertFalse(c.in_scadenza(BASE, "2027-01-16"))
        self.assertTrue(c.in_scadenza(BASE, "2027-01-17"))


if __name__ == "__main__":
    unittest.main()
