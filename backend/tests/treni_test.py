"""Test della lettura del quadro orario RFI, su pagine finte."""
import datetime as dt
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import estrai_treni as t  # noqa: E402

DAL, AL = dt.date(2026, 12, 13), dt.date(2027, 6, 12)  # il 13 dicembre 2026 è domenica


def riga(ora, treno, luogo="ORTE (08.13)", binario="2 .", tipo="Treno Regionale", frasi=(), dopo=""):
    nota = f'<h5> Periodicit&agrave; </h5><br />{"".join(f"*{f}<br />" for f in frasi)}</div><div class="Dx">' if frasi else ""
    return (f'<tr><td class="cellauno center">{ora}</td><td><img alt="{tipo}" />{treno}</td><td>{luogo}</td><td>{binario}</td>'
            f'<td></td><td>TI</td><td></td><td>{dopo}</td><td></td></tr><tr><td colspan="10"><div>{nota}</div></td></tr>')


def pagina(*righe):
    return f"<h2>{t.STAZIONE}</h2><div>ORARIO PROGRAMMATO 13 Dicembre 2026 - 12 Giugno 2027</div><table>{''.join(righe)}</table>"


TANTI = [riga(f"{6 + i:02d}.00", str(100 + i)) for i in range(t.MINIMO)]


class Treni(unittest.TestCase):
    def date(self, *frasi):
        g = t.giorni(frasi, DAL, AL)
        self.assertEqual(len(g), 182)
        return {DAL + dt.timedelta(i) for i, c in enumerate(g) if c == "1"}

    def test_periodicita(self):
        g = dt.date
        self.assertEqual(len(self.date()), 182)
        self.assertNotIn(g(2026, 12, 25), self.date("NON CIRCOLA NEI GIORNI FESTIVI"))
        self.assertNotIn(g(2027, 3, 29), self.date("NON CIRCOLA NEI GIORNI FESTIVI"))  # Pasquetta
        self.assertIn(g(2026, 12, 25), self.date("NON CIRCOLA DOMENICA"))
        self.assertEqual(self.date("CIRCOLA DOMENICA DAL 13 DIC AL 17 DIC"), {DAL})
        self.assertNotIn(DAL, self.date("CIRCOLA DOMENICA", "NON CIRCOLA DAL 13 DIC AL 17 DIC"))
        fuori = self.date("NON CIRCOLA DAL 13 DIC AL 17 DIC, NONCHE IL 24 DIC E IL 31 DIC")
        self.assertEqual(len(fuori), 182 - 7)
        lunga = self.date("CIRCOLA DAL 18 DIC AL 19 DIC, GIORNALMENTE IL 21 DIC E IL 22 DIC, DAL 3 GEN AL 12 GIU",
                          "NON CIRCOLA NEI GIORNI FESTIVI, NONCHE IL 4 GEN E IL 5 GEN")
        self.assertEqual(sorted(lunga)[:5], [g(2026, 12, 18), g(2026, 12, 19), g(2026, 12, 21), g(2026, 12, 22), g(2027, 1, 7)])

    def test_frasi_sconosciute(self):
        for frase in ("SOSPESO", "CIRCOLA", "CIRCOLA SABATO", "CIRCOLA NEI GIORNI FESTIVI E FORSE IL 3 GEN", "NON CIRCOLA IL 3 LUG", "CIRCOLA DAL 5 GEN AL 3 GEN"):
            with self.subTest(frase), self.assertRaises(SystemExit):
                self.date(frase)

    def test_lettura(self):
        dati = t.componi({"partenze": pagina(
            riga("05.10", "7", "FIUMICINO AEROP. (07.18)", "1 .", dopo="Fidene (06.11) Roma Tiburtina (06.27)"),
            riga("05.30", "RM1", binario="", tipo="Bus Sostitutivo", frasi=["NON CIRCOLA DOMENICA"]), *TANTI), "arrivi": pagina(*TANTI)})
        prima, bus = dati["partenze"][:2]
        self.assertEqual((prima["ora"], prima["luogo"], prima["binario"], prima["tappa"]["ora"]), ("05:10", "Fiumicino Aeroporto", "1", "06:27"))
        self.assertEqual((bus["bus"], bus["binario"], dati["calendari"][bus["calendario"]]["giorni"][:3]), (True, None, "011"))
        self.assertEqual((dati["valido_dal"], dati["valido_al"]), ("2026-12-13", "2027-06-12"))

    def test_si_ferma_nel_dubbio(self):
        casi = {
            "altra stazione": pagina(*TANTI).replace(t.STAZIONE, "ORTE"),
            "senza periodo": pagina(*TANTI).replace("ORARIO PROGRAMMATO", ""),
            "luogo nuovo": pagina(*TANTI, riga("22.00", "9", "MARTE (23.00)")),
            "ora impossibile": pagina(*TANTI, riga("25.00", "9")),
            "stesso treno due volte": pagina(*TANTI, riga("22.00", "100")),
            "pochi treni": pagina(*TANTI[1:]),
            "periodicità persa": pagina(*TANTI, riga("22.00", "9", dopo="NON CIRCOLA NEI GIORNI FESTIVI")),
        }
        for nome, html in casi.items():
            with self.subTest(nome), self.assertRaises(SystemExit):
                t.componi({"partenze": html, "arrivi": pagina(*TANTI)})


if __name__ == "__main__":
    unittest.main()
