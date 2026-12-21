"""Controlla se il gestore ha pubblicato nuovi PDF e, se sì, prepara gli orari.

Uso, dalla cartella del progetto:  python strumenti/controlla_fonti.py [riepilogo.md]
Non cambia nulla se i PDF sono gli stessi o se qualcosa non torna. Se gli orari
cambiano svuota "valido_al" e "verificato_il": finché una persona non li compila
i test falliscono e il sito non viene pubblicato.
"""
import datetime
import hashlib
import json
import os
import re
import sys
import tempfile
import urllib.request
from pathlib import Path
from urllib.parse import urljoin, urlsplit

from estrai_orari import ORARI, RADICE, componi, errore, estrai, scrivi

PAGINA = "https://www.tmobility.biz/servizi/trasporto-pubblico-locale/"
MASSIMO = 10_000_000
GIORNI_PREAVVISO = 14


def scarica(url):
    richiesta = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (compatible; controllo-orari)"})
    try:
        with urllib.request.urlopen(richiesta, timeout=60) as r:
            contenuto = r.read(MASSIMO + 1)
    except OSError as e:
        errore(f"{url} non raggiungibile: {e}")
    if len(contenuto) > MASSIMO:
        errore(f"{url}: file troppo grande")
    return contenuto


def trova_link(html, codice):
    """L'unico PDF della linea sulla pagina del gestore; con zero o più di uno si ferma."""
    link = {urljoin(PAGINA, h) for h in re.findall(r'href=["\']([^"\']+)["\']', html)}
    adatti = sorted(
        u for u in link
        if urlsplit(u).scheme == "https" and urlsplit(u).netloc == urlsplit(PAGINA).netloc
        and re.fullmatch(rf"{codice}(?!\d)[\w.-]*\.pdf", urlsplit(u).path.rsplit("/", 1)[-1], re.I))
    if len(adatti) != 1:
        errore(f"{codice}: atteso un solo PDF sulla pagina del gestore, trovati {len(adatti)} {adatti}")
    return adatti[0]


def differenze(prima, dopo):
    """Elenco leggibile delle differenze tra due serie di orari."""
    righe = []
    if prima["valido_dal"] != dopo["valido_dal"]:
        righe.append(f"- Validità: dal `{prima['valido_dal']}` al nuovo inizio `{dopo['valido_dal']}`")
    for lp, ld in zip(prima["linee"], dopo["linee"]):
        for dp, dd in zip(lp["direzioni"], ld["direzioni"]):
            dove = f"{ld['codice']} {dd['id'].replace('-', ' ')}"
            if dp["fermate"] != dd["fermate"]:
                righe.append(f"- **{dove}**: fermate ora `{' → '.join(dd['fermate'])}`")
            for giorno in ("feriale", "sabato"):
                cp, cd = dp["corse"][giorno], dd["corse"][giorno]
                if cp == cd:
                    continue
                via, nuove = ([c[0] for c in a if c not in b] for a, b in ((cp, cd), (cd, cp)))
                righe.append(f"- **{dove}, {giorno}** ({len(cp)} → {len(cd)} corse): "
                             f"tolte o modificate `{' '.join(via) or '–'}`, nuove o modificate `{' '.join(nuove) or '–'}`")
    return righe


def controlla(attuali, cartella):
    html = scarica(PAGINA).decode("utf-8", "replace")
    nuovi = {}
    for linea in attuali["linee"]:
        url = trova_link(html, linea["codice"])
        contenuto = scarica(url)
        if not contenuto.startswith(b"%PDF-"):
            errore(f"{url}: non è un PDF")
        nuovi[linea["codice"]] = (url, contenuto)
    if all(hashlib.sha256(nuovi[l["codice"]][1]).hexdigest() == l["fonte"]["sha256"] for l in attuali["linee"]):
        return None, None

    estratte = []
    for linea in attuali["linee"]:
        url, contenuto = nuovi[linea["codice"]]
        pdf = cartella / urlsplit(url).path.rsplit("/", 1)[-1]
        pdf.write_bytes(contenuto)
        estratte.append(estrai(linea["codice"], linea["nome"], pdf, url))
    dati = componi(attuali, estratte)
    righe = differenze(attuali, dati)
    if righe:
        dati["valido_al"] = dati["verificato_il"] = None

    # Da qui in poi è tutto letto e coerente: si possono sostituire i file.
    for linea in attuali["linee"]:
        (RADICE / linea["fonte"]["file"]).unlink()
    for linea in dati["linee"]:
        (RADICE / linea["fonte"]["file"]).write_bytes(nuovi[linea["codice"]][1])
    scrivi(dati)
    return dati, righe


def riepilogo(dati, righe):
    testo = ["Il gestore ha cambiato i PDF degli orari. Questa modifica è stata preparata in automatico: "
             "**va controllata prima di unirla**.", "", "## Cosa cambia", ""]
    testo += righe or ["Orari e fermate sono identici: è cambiato solo il file PDF."]
    testo += ["", "## PDF", ""] + [f"- {l['codice']}: {l['fonte']['url']}" for l in dati["linee"]]
    if righe:
        testo += ["", "## Da fare prima di unire", "",
                  "- [ ] Confrontare le corse qui sopra con i PDF",
                  "- [ ] Controllare il calendario su https://udr6.astralspa.it",
                  "- [ ] In `data/orari.json` compilare `valido_al` e `verificato_il` e aggiornare `eccezioni`",
                  "- [ ] Aggiornare `data/avvisi.json`",
                  f"- [ ] Unire non prima del `{dati['valido_dal']}`: l'app tiene un solo periodo alla volta",
                  "", "Finché le due date sono vuote i test falliscono apposta e il sito resta com'è."]
    return "\n".join(testo) + "\n"


def in_scadenza(dati, oggi):
    fine = datetime.date.fromisoformat(dati["valido_al"])
    return (fine - oggi).days <= GIORNI_PREAVVISO


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    attuali = json.loads(ORARI.read_text(encoding="utf-8"))
    if not attuali["valido_al"]:
        errore("data/orari.json contiene un aggiornamento ancora da verificare")
    with tempfile.TemporaryDirectory() as cartella:
        dati, righe = controlla(attuali, Path(cartella))
    esito = {
        "cambiato": "true" if dati else "false",
        "scadenza": attuali["valido_al"] if not dati and in_scadenza(attuali, datetime.date.today()) else "",
    }
    if dati:
        impronte = "".join(l["fonte"]["sha256"] for l in dati["linee"])
        esito["ramo"] = "orari/" + hashlib.sha256(impronte.encode()).hexdigest()[:10]
        testo = riepilogo(dati, righe)
        if len(sys.argv) > 1:
            Path(sys.argv[1]).write_text(testo, encoding="utf-8")
        print(testo)
    else:
        print("PDF invariati.")
    if uscita := os.environ.get("GITHUB_OUTPUT"):
        with open(uscita, "a", encoding="utf-8", newline="\n") as f:
            f.writelines(f"{k}={v}\n" for k, v in esito.items())


if __name__ == "__main__":
    main()
