"""Legge i PDF degli orari di T-Mobility, che aggiorna.py usa come controprova del portale.

Richiede pdftotext (Xpdf, incluso in Git per Windows) nel PATH. Se una riga non è
riconosciuta si ferma: non completa né corregge mai un orario.
"""
import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path

RADICE = Path(__file__).resolve().parent
# Unico punto di contatto con il frontend, che legge questo file e non sa come nasce.
ORARI = RADICE.parent / "frontend" / "data" / "orari.json"

ORA = r"(?:\d{1,2}:\d{2}|[-–])"
RIGA = re.compile(rf"^(.+?)((?:\s+{ORA})+)$")
COMUNE = re.compile(r"^(?:CIVITA CASTELLANA|MAGLIANO SABINA|MAGLIANO S\.)\s*/\s*")


def errore(messaggio):
    sys.exit(f"ERRORE: {messaggio}")


def ora(testo):
    if testo in "-–":
        return None
    h, m = testo.split(":")
    if int(h) > 23 or int(m) > 59:
        errore(f"orario impossibile: {testo}")
    return f"{int(h):02d}:{m}"


def estrai(codice, nome, pdf, url):
    """Legge un PDF e restituisce (inizio validità, linea)."""
    testo = subprocess.run(
        ["pdftotext", "-raw", "-enc", "UTF-8", str(pdf), "-"],
        check=True, capture_output=True,
    ).stdout.decode("utf-8")
    tabelle, giorno, valido_dal = [], None, set()
    for riga in (r.strip() for r in testo.replace("\f", "\n").splitlines()):
        if m := re.match(r"^Orario (Feriale|Sabato)(?: \w+)? dal (\d\d)\.(\d\d)\.(\d{4})$", riga):
            giorno = m[1].lower()
            valido_dal.add(f"{m[4]}-{m[3]}-{m[2]}")
        elif re.match(rf"^LINEA {codice} (Andata|Ritorno)$", riga):
            tabelle.append((giorno, []))
        elif m := RIGA.match(riga):
            if not COMUNE.match(m[1]):
                errore(f"{codice}: fermata non riconosciuta: {riga}")
            tabelle[-1][1].append((COMUNE.sub("", m[1]), [ora(t) for t in m[2].split()]))
        elif riga and riga != codice and not re.match(
            r"^(Orari in vigore dal .*|(Civita Castellana|Magliano Sabina) ?- ?.*)$", riga
        ):
            errore(f"{codice}: riga non riconosciuta: {riga}")
    if len(tabelle) != 4 or len(valido_dal) != 1:
        errore(f"{codice}: attese 4 tabelle e una data, trovate {len(tabelle)} e {valido_dal}")

    direzioni = {}
    for giorno, righe in tabelle:
        fermate = [f for f, _ in righe]
        if len({len(o) for _, o in righe}) != 1:
            errore(f"{codice}: colonne disallineate ({giorno})")
        # La direzione viene dall'ordine delle fermate: nel PDF della TU256 il
        # ritorno del sabato è intitolato "Andata" per errore.
        chiave = "verso-magliano" if fermate[0] == "Borghetto Stazione FS" else "verso-borghetto"
        d = direzioni.setdefault(chiave, {
            "id": chiave, "da": fermate[0], "a": fermate[-1], "fermate": fermate, "corse": {}})
        if d["fermate"] != fermate or giorno in d["corse"]:
            errore(f"{codice}: tabelle incoerenti ({chiave}, {giorno})")
        d["corse"][giorno] = [list(c) for c in zip(*(o for _, o in righe))]
    return valido_dal.pop(), {
        "codice": codice,
        "nome": nome,
        "fonte": {"url": url, "sha256": hashlib.sha256(pdf.read_bytes()).hexdigest()},
        "direzioni": [direzioni["verso-borghetto"], direzioni["verso-magliano"]],
    }


def scrivi(dati):
    testo = json.dumps(dati, ensure_ascii=False, indent=2)
    # Una corsa per riga, così le differenze in git si leggono.
    testo = re.sub(r'\[\s+((?:(?:"\d\d:\d\d"|null),?\s+)+)\]',
                   lambda m: "[" + " ".join(m[1].split()) + "]", testo)
    ORARI.write_text(testo + "\n", encoding="utf-8", newline="\n")
