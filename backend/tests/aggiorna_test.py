"""Test dell'aggiornamento automatico, su una copia ridotta del portale ASTRAL del 22/12/2026."""
import copy
import datetime as dt
import json
import sys
import unittest
from pathlib import Path

QUI = Path(__file__).resolve().parent
sys.path.insert(0, str(QUI.parent))
import aggiorna as a  # noqa: E402

VERI = json.loads((QUI / "portale_di_prova.json").read_text(encoding="utf-8"))
BASE = json.loads((QUI.parent.parent / "frontend" / "tests" / "orari_di_prova.json").read_text(encoding="utf-8"))
OGGI = dt.date(2026, 12, 22)


def pdf_da(orari, dal=None):
    """PDF finti che dicono quello che dicono gli orari dati."""
    return lambda codici, cartella: ({l["codice"]: (dal or orari["valido_dal"], l) for l in orari["linee"]}, [])


def futuro(blocco, dal="20270201", al="20270228"):
    """Lo stesso orario, spostato in un nuovo periodo."""
    b = copy.deepcopy(blocco)
    b["periodo"] = {"dal": dal, "al": al}
    giorni = [a.portale.data(dal) + dt.timedelta(i) for i in range((a.portale.data(al) - a.portale.data(dal)).days + 1)]
    per = {"udr6_10": lambda g: g.weekday() < 5, "udr6_20": lambda g: g.weekday() == 5}
    for s, servizio in b["servizi"].items():
        servizio["date"] = [g.strftime("%Y%m%d") for g in giorni if s in per and per[s](g)]
    return b


class Aggiorna(unittest.TestCase):
    def setUp(self):
        self.p = copy.deepcopy(VERI)

    def calcola(self, vecchi=BASE, oggi=OGGI, leggi=None):
        return a.calcola(f"<script>const ORARI = {json.dumps(self.p)};</script>", vecchi, oggi, leggi or pdf_da(BASE))

    def tabelle(self, codice, blocchi=None):
        return [t for b in blocchi or self.p for l in b["linee"] if l["id"] == codice for t in l["tab"]]

    def assertFermo(self, testo, **k):
        with self.assertRaises(SystemExit) as x:
            self.calcola(**k)
        self.assertIn(testo, str(x.exception))

    def test_riproduce_gli_orari_verificati_a_mano(self):
        dati, fermate, percorsi, note = self.calcola()
        self.assertEqual(a.orari_di(dati), a.orari_di(BASE))
        for campo in ("valido_dal", "valido_al", "eccezioni"):
            self.assertEqual(dati[campo], BASE[campo])
        self.assertEqual([l["nome"] for l in dati["linee"]], ["Linea FS", "Linea A", "Linea B"])
        self.assertEqual((len(percorsi), note, dati["confronto_pdf"]), (7, [], True))
        self.assertEqual({f for l in dati["linee"] for d in l["direzioni"] for f in d["fermate"]}, set(fermate))
        # Rifacendolo non cambia nulla, nemmeno quando il portale toglie il periodo passato.
        self.p = self.p[1:]
        self.assertEqual(a.senza_verifica(self.calcola(vecchi=dati)[0]), a.senza_verifica(dati))

    def test_periodo_futuro(self):
        nuovo = futuro(self.p[1])
        for t in self.tabelle("TU257", [nuovo]):
            t["corse"].pop()
        self.p.append(nuovo)
        dati = self.calcola()[0]
        self.assertEqual((dati["valido_al"], dati["prossimo"]["valido_dal"], dati["prossimo"]["valido_al"]), ("2027-01-31", "2027-02-01", "2027-02-28"))
        self.assertEqual((dati["confronto_pdf"], dati["prossimo"]["confronto_pdf"]), (True, False))
        dopo = self.calcola(vecchi=dati, oggi=dt.date(2027, 2, 3), leggi=pdf_da(dati["prossimo"]))[0]
        self.assertEqual((dopo["valido_dal"], "prossimo" in dopo), ("2027-02-01", False))

    def test_proroga_con_gli_stessi_orari(self):
        self.p.append(futuro(self.p[1]))
        dati = self.calcola()[0]
        self.assertEqual((dati["valido_dal"], dati["valido_al"], "prossimo" in dati), ("2026-12-16", "2027-02-28", False))

    def test_fermata_nuova_e_fermata_tolta(self):
        for b in self.p:
            b["fermate"].append(["nuova", "Piazza Nuova", "Magliano Sabina", 42.3655, 12.4685])
            for t in self.tabelle("TU257", [b]):
                nomi = [b["fermate"][i][1] for i in t["fermate"]]
                if nomi[0] == "Madonna Grande":
                    k = nomi.index("Frangelini")
                    t["fermate"].insert(k + 1, len(b["fermate"]) - 1)
                    for c in t["corse"]:
                        c["o"].insert(k + 1, c["o"][k] + 1)
                        c["o"][k + 2] += 0
        dati, fermate, _, note = self.calcola()
        self.assertEqual(dati["linee"][0]["direzioni"][0]["fermate"],
                         ["Madonna Grande", "Ospedale", "Madonna Grande", "Frangelini", "Piazza Nuova", "Borghetto Stazione FS"])
        self.assertEqual((fermate["Piazza Nuova"], note), ([[42.3655, 12.4685]], []))
        for b in self.p:
            for t in self.tabelle("TU255", [b]):
                nomi = [b["fermate"][i][1] for i in t["fermate"]]
                if "Berardelli" in nomi and nomi[0] == "Madonna Grande":
                    k = nomi.index("Berardelli")
                    t["fermate"].pop(k)
                    for c in t["corse"]:
                        c["o"].pop(k)
        senza = self.calcola(leggi=lambda *_: ({}, ["PDF non letti"]))[0]
        self.assertNotIn("Berardelli", senza["linee"][1]["direzioni"][0]["fermate"])

    def test_linea_nuova(self):
        for b in self.p:
            b["linee"].append({**copy.deepcopy(next(l for l in b["linee"] if l["id"] == "TU257")), "id": "TU299"})
        dati = self.calcola()[0]
        self.assertEqual((dati["linee"][-1]["codice"], dati["linee"][-1]["nome"], dati["confronto_pdf"]), ("TU299", "TU299", False))

    def test_pdf_illeggibile_non_ferma(self):
        dati, _, _, note = self.calcola(leggi=lambda *_: ({}, ["PDF TU257 non letto"]))
        self.assertEqual((dati["confronto_pdf"], note), (False, ["PDF TU257 non letto"]))
        self.assertEqual(a.orari_di(dati), a.orari_di(BASE))

    def test_pdf_di_un_periodo_non_ancora_sul_portale(self):
        self.assertIn("non ancora sul portale", self.calcola(leggi=pdf_da(BASE, "2027-03-01"))[3][0])

    def test_fonti_in_contrasto(self):
        altri = copy.deepcopy(BASE)
        altri["linee"][0]["direzioni"][0]["corse"]["feriale"][0][0] = "05:49"
        self.assertFermo("non concordano", leggi=pdf_da(altri))
        altri = copy.deepcopy(BASE)
        altri["linee"][2]["direzioni"][1]["corse"]["sabato"].pop()
        self.assertFermo("non concordano", leggi=pdf_da(altri))

    def test_dati_sospetti(self):
        vero = self.p
        self.p = [{"altro": 1}]
        self.assertFermo("cambiato formato")
        with self.assertRaises(SystemExit):
            a.calcola("<html></html>", BASE, OGGI, pdf_da(BASE))
        self.p = vero
        self.assertFermo("non ci sono orari validi", oggi=dt.date(2027, 5, 1))
        self.p = copy.deepcopy(vero)
        for b in self.p:
            b["linee"] = [l for l in b["linee"] if l["id"] != "TU256"]
        self.assertFermo("sparite dal portale", leggi=lambda *_: ({}, []))
        self.p = copy.deepcopy(vero)
        for t in self.tabelle("TU257"):
            t["corse"] = t["corse"][:2]
        self.assertFermo("troppo per crederci", leggi=lambda *_: ({}, []))
        self.p = copy.deepcopy(vero)
        self.p[1]["servizi"]["udr6_10"]["date"] = self.p[1]["servizi"]["udr6_10"]["date"][:9]
        self.assertFermo("giorni feriali senza corse")
        self.p = copy.deepcopy(vero)
        for t in self.tabelle("TU257", self.p[1:]):
            if t["svc"] == "udr6_42":
                t["corse"].pop()
        self.assertFermo("orario diverso sia dal feriale sia dal sabato")

    def test_link_dei_pdf(self):
        s = "https://www.tmobility.biz/x/"
        self.assertEqual(a.trova_link(f'<a href="{s}TU257-3.pdf">', "TU257"), f"{s}TU257-3.pdf")
        for html in (f'<a href="{s}TU257-3.pdf"><a href="{s}TU257-4.pdf">', '<a href="https://male.example/TU257-3.pdf">'):
            with self.assertRaises(SystemExit):
                a.trova_link(html, "TU257")


if __name__ == "__main__":
    unittest.main()
